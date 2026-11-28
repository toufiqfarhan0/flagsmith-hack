import {
  BayesianEvaluationReport,
  FLAGSMITH_EXP_CONSTANTS,
  FlagsmithExperiment,
  ExposuresSummaryPayload,
  MetricEvaluationSummary,
  ResultsSummaryPayload,
  VariantMetricBreakdown,
} from './types.js';

function getExposuresFromTimeseries(
  points: Array<{ new_identities: Record<string, number> }> | undefined
): Record<string, number> {
  const counts: Record<string, number> = {};
  if (!points) return counts;
  for (const pt of points) {
    for (const [variantKey, count] of Object.entries(pt.new_identities || {})) {
      counts[variantKey] = (counts[variantKey] || 0) + count;
    }
  }
  return counts;
}

function getMultivariateOptions(experiment: FlagsmithExperiment) {
  if (typeof experiment.feature === 'object' && experiment.feature !== null) {
    return experiment.feature.multivariate_options || [];
  }
  return [];
}

/**
 * Evaluates Flagsmith's Bayesian inference payload + exposures + guardrail rules
 * into a deterministic shipping recommendation.
 */
export function evaluateExperimentHealth(params: {
  experiment: FlagsmithExperiment;
  exposuresPayload: ExposuresSummaryPayload | null;
  resultsPayload: ResultsSummaryPayload | null;
  asOf?: string | null;
}): BayesianEvaluationReport {
  const { experiment, exposuresPayload, resultsPayload, asOf = null } = params;

  const exposuresByVariant = getExposuresFromTimeseries(
    resultsPayload?.exposures_timeseries?.points || exposuresPayload?.timeseries?.points
  );

  // Fall back to VariantStats.n when timeseries points are absent (e.g. concise payloads)
  if (Object.keys(exposuresByVariant).length === 0 && resultsPayload?.metrics?.length) {
    const firstMetric = resultsPayload.metrics[0];
    for (const [k, stats] of Object.entries(firstMetric.variants || {})) {
      exposuresByVariant[k] = stats.n;
    }
  }

  const totalExposures = Object.values(exposuresByVariant).reduce((a, b) => a + b, 0);
  const quarantinedIdentities = exposuresPayload?.excluded_identities ?? 0;
  const srmPValue = resultsPayload?.srm_p_value ?? null;
  const srmDetected =
    totalExposures >= FLAGSMITH_EXP_CONSTANTS.SRM_MIN_TOTAL_IDENTITIES &&
    srmPValue !== null &&
    srmPValue < FLAGSMITH_EXP_CONSTANTS.SRM_P_VALUE_THRESHOLD;

  const metricRefs = experiment.metrics || [];
  const metricEvaluations: MetricEvaluationSummary[] = [];
  const reasons: string[] = [];

  for (const ref of metricRefs) {
    const payloadMetric = resultsPayload?.metrics.find((m) => m.metric_id === ref.metric);
    const isGuardrail = ref.expected_direction === 'not_increase' || ref.expected_direction === 'not_decrease';
    const variants: VariantMetricBreakdown[] = [];
    let guardrailHarmDetected = false;

    if (payloadMetric) {
      const controlStats = payloadMetric.variants[FLAGSMITH_EXP_CONSTANTS.CONTROL_VARIANT_KEY];
      for (const [variantKey, stats] of Object.entries(payloadMetric.variants)) {
        const inf = payloadMetric.inference?.[variantKey] ?? null;
        const mean = stats.n > 0 ? stats.sum / stats.n : 0;
        variants.push({
          variantKey,
          identities: stats.n,
          sum: stats.sum,
          mean,
          lift: inf ? inf.lift : null,
          ciLow: inf ? inf.ci_low : null,
          ciHigh: inf ? inf.ci_high : null,
          chanceToWin: inf ? inf.chance_to_win : null,
        });

        if (isGuardrail && variantKey !== FLAGSMITH_EXP_CONSTANTS.CONTROL_VARIANT_KEY) {
          if (inf) {
            // For `not_increase`, Flagsmith sets lower_is_better=true or reports chance_to_win relative to desired direction;
            // check both lift direction AND probabilistic certainty so harm is caught cleanly regardless of metric polarity.
            const isHarmIncrease =
              ref.expected_direction === 'not_increase' &&
              inf.lift > 0 &&
              (inf.chance_to_win <= 1 - FLAGSMITH_EXP_CONSTANTS.GUARDRAIL_HARM_PROBABILITY_THRESHOLD ||
                inf.ci_low > 0);
            const isHarmDecrease =
              ref.expected_direction === 'not_decrease' &&
              inf.lift < 0 &&
              (inf.chance_to_win <= 1 - FLAGSMITH_EXP_CONSTANTS.GUARDRAIL_HARM_PROBABILITY_THRESHOLD ||
                inf.ci_high < 0);

            if (isHarmIncrease || isHarmDecrease) {
              guardrailHarmDetected = true;
              reasons.push(
                `Guardrail "${ref.metric_name}" (${ref.expected_direction}) tripped on variant "${variantKey}" (lift ${(inf.lift * 100).toFixed(1)}%, 95% CI [${(inf.ci_low * 100).toFixed(1)}%, ${(inf.ci_high * 100).toFixed(1)}%]).`
              );
            }
          } else if (
            ref.aggregation === 'occurrence' &&
            controlStats &&
            controlStats.n >= FLAGSMITH_EXP_CONSTANTS.RESULTS_MIN_IDENTITIES_PER_VARIANT &&
            stats.n >= FLAGSMITH_EXP_CONSTANTS.RESULTS_MIN_IDENTITIES_PER_VARIANT
          ) {
            // Fallback when Flagsmith suppresses relative-lift inference (e.g. sparse control baseline sum < 5 or control = 0).
            const pControl = controlStats.sum / controlStats.n;
            const pTreat = stats.sum / stats.n;
            const se = Math.sqrt(
              Math.max(0, (pControl * (1 - pControl)) / controlStats.n + (pTreat * (1 - pTreat)) / stats.n)
            );
            if (se > 0) {
              const z = (pTreat - pControl) / se;
              const isSparseHarmIncrease =
                ref.expected_direction === 'not_increase' &&
                stats.sum >= FLAGSMITH_EXP_CONSTANTS.RESULTS_MIN_CONVERSIONS_PER_VARIANT &&
                z >= 1.96;
              const isSparseHarmDecrease =
                ref.expected_direction === 'not_decrease' &&
                controlStats.sum >= FLAGSMITH_EXP_CONSTANTS.RESULTS_MIN_CONVERSIONS_PER_VARIANT &&
                -z >= 1.96;
              if (isSparseHarmIncrease || isSparseHarmDecrease) {
                guardrailHarmDetected = true;
                reasons.push(
                  `Guardrail "${ref.metric_name}" (${ref.expected_direction}) tripped on variant "${variantKey}" via proportion z-check (${(pControl * 100).toFixed(1)}% vs ${(pTreat * 100).toFixed(1)}%, z=${z.toFixed(2)}, Flagsmith inference suppressed by sparse control baseline).`
                );
              }
            }
          }
        }
      }
    }

    metricEvaluations.push({
      metricId: ref.metric,
      metricName: ref.metric_name,
      aggregation: ref.aggregation,
      expectedDirection: ref.expected_direction,
      isGuardrail,
      guardrailHarmDetected,
      variants,
    });
  }

  // Check Flagsmith sample floor requirements across variants
  const variantKeys = Object.keys(exposuresByVariant);
  const underIdentityFloor =
    variantKeys.length < 2 ||
    variantKeys.some((k) => exposuresByVariant[k] < FLAGSMITH_EXP_CONSTANTS.RESULTS_MIN_IDENTITIES_PER_VARIANT);

  const primaryGoal = metricEvaluations.find((m) => !m.isGuardrail) || metricEvaluations[0];
  const underConversionFloor =
    primaryGoal?.aggregation === 'occurrence' &&
    primaryGoal.variants.some((v) => v.sum < FLAGSMITH_EXP_CONSTANTS.RESULTS_MIN_CONVERSIONS_PER_VARIANT);

  let verdict: BayesianEvaluationReport['verdict'] = 'inconclusive';
  let recommendedDecision: BayesianEvaluationReport['recommendedDecision'] = null;
  let recommendedVariantKey: string | null = null;
  let recommendedVariantId: number | null = null;

  const trippedGuardrail = metricEvaluations.some((m) => m.guardrailHarmDetected);
  const options = getMultivariateOptions(experiment);

  if (srmDetected) {
    verdict = 'srm_warning';
    reasons.unshift(
      `Sample Ratio Mismatch detected (srm_p_value=${srmPValue?.toFixed(4)} < ${FLAGSMITH_EXP_CONSTANTS.SRM_P_VALUE_THRESHOLD}). Traffic split is skewed; do not act on results.`
    );
  } else if (trippedGuardrail) {
    verdict = 'guardrail_tripped';
    recommendedDecision = 'control';
    reasons.push('Recommend completing the experiment with rollout_decision="control" to protect reliability.');
  } else if (!resultsPayload || underIdentityFloor || underConversionFloor) {
    verdict = 'collecting_data';
    reasons.push(
      `Waiting for Flagsmith statistical floor (${FLAGSMITH_EXP_CONSTANTS.RESULTS_MIN_IDENTITIES_PER_VARIANT}+ identities and ${FLAGSMITH_EXP_CONSTANTS.RESULTS_MIN_CONVERSIONS_PER_VARIANT}+ conversions per variant).`
    );
  } else if (primaryGoal) {
    const treatments = primaryGoal.variants.filter(
      (v) => v.variantKey !== FLAGSMITH_EXP_CONSTANTS.CONTROL_VARIANT_KEY && v.chanceToWin !== null
    );
    const sorted = [...treatments].sort((a, b) => (b.chanceToWin ?? 0) - (a.chanceToWin ?? 0));
    const best = sorted[0];

    if (
      best &&
      best.chanceToWin !== null &&
      best.chanceToWin >= FLAGSMITH_EXP_CONSTANTS.WIN_PROBABILITY_THRESHOLD &&
      (best.ciLow === null || best.ciLow > 0 || best.lift === null || best.lift > 0)
    ) {
      verdict = 'ready_to_ship';
      recommendedDecision = 'variant';
      recommendedVariantKey = best.variantKey;
      const opt = options.find((o) => o.key === best.variantKey || o.string_value === best.variantKey);
      recommendedVariantId = opt?.id ?? null;
      reasons.push(
        `Variant "${best.variantKey}" beats control with ${(best.chanceToWin * 100).toFixed(1)}% Bayesian win probability (lift ${((best.lift ?? 0) * 100).toFixed(1)}%) and clean guardrails.`
      );
    } else if (best && best.chanceToWin !== null && best.chanceToWin <= 0.05) {
      verdict = 'inconclusive';
      recommendedDecision = 'control';
      reasons.push(
        `Treatment "${best.variantKey}" is underperforming control (${(best.chanceToWin * 100).toFixed(1)}% chance to win). Consider ending on control.`
      );
    } else {
      verdict = 'inconclusive';
      reasons.push('Credible interval still crosses zero (< 95% win probability). Continue collecting exposures.');
    }
  }

  return {
    experimentId: experiment.id,
    experimentName: experiment.name,
    status: experiment.status,
    verdict,
    recommendedDecision,
    recommendedVariantKey,
    recommendedVariantId,
    totalExposures,
    exposuresByVariant,
    quarantinedIdentities,
    srmPValue,
    srmDetected,
    metrics: metricEvaluations,
    reasons,
    asOf,
  };
}
