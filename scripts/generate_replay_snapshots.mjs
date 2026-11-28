#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { ROOT_DIR } from './env.mjs';

function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(ROOT_DIR, rel), 'utf8'));
}

export function buildReplaySnapshot() {
  const e2e = readJson('docs/e2e-runs/latest-e2e.json');
  const summary = readJson('apps/web/public/e2e-summary.json');
  const bench = readJson('docs/e2e-runs/skill-token-benchmark.json');
  const measurePath = path.join(ROOT_DIR, 'docs', 'e2e-runs', 'skill-token-measure.json');
  const measure = fs.existsSync(measurePath) ? JSON.parse(fs.readFileSync(measurePath, 'utf8')) : null;
  const cleanupDiff = fs.readFileSync(path.join(ROOT_DIR, 'docs', 'e2e-runs', 'cleanup-pr.diff'), 'utf8').trimEnd();

  const exp2Stats = e2e.experimentStats;
  const exp3Stats = e2e.guardrailProbeStats;

  const exp2 = {
    id: e2e.experimentId,
    name: 'Interactive Checkout Estimator Conversion Experiment',
    status: 'completed',
    hypothesis:
      'Replacing static pricing tier cards with an interactive workload-to-cost estimator increases checkout_completed by at least 20% without increasing checkout_error.',
    rollout_decision: e2e.completedRolloutDecision,
    feature: { name: e2e.featureName, initial_value: 'static_tiers' },
  };

  const exp3 = {
    id: e2e.guardrailProbeExperimentId,
    name: 'Guardrail Regression Probe',
    status: 'completed',
    hypothesis:
      'Verify FlagShip automatically rolls back to control when checkout_error guardrail spikes even if conversion appears to improve.',
    rollout_decision: e2e.guardrailProbeRollbackDecision,
    feature: { name: 'checkout_guardrail_probe', initial_value: 'safe_baseline' },
  };

  const eval2 = {
    experiment: exp2,
    report: {
      verdict: e2e.bayesianVerdict,
      recommendedDecision: e2e.completedRolloutDecision,
      recommendedVariantKey: 'interactive_estimator',
      recommendedVariantId: 1,
      totalExposures: e2e.totalExposuresMeasured,
      exposuresByVariant: {
        control: exp2Stats.controlIdentities,
        interactive_estimator: exp2Stats.treatmentIdentities,
      },
      quarantinedIdentities: e2e.quarantinedIdentities ?? 0,
      srmPValue: e2e.srmPValue ?? null,
      srmDetected: false,
      reasons: [
        `Simulated 240-identity cohort cleared floors (>= 50 identities & >= 5 conversions/arm): +${e2e.liftPct}% lift, ${(e2e.winProbability * 100).toFixed(2)}% Bayesian win probability, clean checkout_error guardrail.`,
      ],
      metrics: [
        {
          metricId: 1,
          metricName: 'Checkout Completed',
          aggregation: 'occurrence',
          expectedDirection: 'increase',
          isGuardrail: false,
          guardrailHarmDetected: false,
          variants: [
            {
              variantKey: 'control',
              identities: exp2Stats.controlIdentities,
              sum: exp2Stats.controlConversions,
              mean: exp2Stats.controlConversions / exp2Stats.controlIdentities,
              lift: null,
              ciLow: null,
              ciHigh: null,
              chanceToWin: null,
            },
            {
              variantKey: 'interactive_estimator',
              identities: exp2Stats.treatmentIdentities,
              sum: exp2Stats.treatmentConversions,
              mean: exp2Stats.treatmentConversions / exp2Stats.treatmentIdentities,
              lift: e2e.liftPct / 100,
              ciLow: e2e.credibleInterval95[0] / 100,
              ciHigh: e2e.credibleInterval95[1] / 100,
              chanceToWin: e2e.winProbability,
            },
          ],
        },
        {
          metricId: 2,
          metricName: 'Checkout Validation Error',
          aggregation: 'occurrence',
          expectedDirection: 'not_increase',
          isGuardrail: true,
          guardrailHarmDetected: false,
          variants: [
            {
              variantKey: 'control',
              identities: exp2Stats.controlIdentities,
              sum: exp2Stats.controlErrors,
              mean: exp2Stats.controlErrors / exp2Stats.controlIdentities,
              lift: null,
              ciLow: null,
              ciHigh: null,
              chanceToWin: null,
            },
            {
              variantKey: 'interactive_estimator',
              identities: exp2Stats.treatmentIdentities,
              sum: exp2Stats.treatmentErrors,
              mean: exp2Stats.treatmentErrors / exp2Stats.treatmentIdentities,
              lift: null,
              ciLow: null,
              ciHigh: null,
              chanceToWin: null,
            },
          ],
        },
      ],
    },
    cleanup: {
      diff: cleanupDiff,
      cliArchiveCommand: `flagsmith feature update ${e2e.featureName} --archive`,
    },
  };

  const eval3 = {
    experiment: exp3,
    report: {
      verdict: e2e.guardrailProbeVerdict,
      recommendedDecision: e2e.guardrailProbeRollbackDecision,
      recommendedVariantKey: null,
      recommendedVariantId: null,
      totalExposures: exp3Stats.controlIdentities + exp3Stats.treatmentIdentities,
      exposuresByVariant: {
        control: exp3Stats.controlIdentities,
        [exp3Stats.treatmentVariantKey]: exp3Stats.treatmentIdentities,
      },
      quarantinedIdentities: 0,
      srmPValue: null,
      srmDetected: false,
      reasons: [
        `Guardrail metric "Checkout Validation Error" (not_increase) spiked +${exp3Stats.guardrailLiftPct}% (${exp3Stats.controlErrors}/${exp3Stats.controlIdentities} -> ${exp3Stats.treatmentErrors}/${exp3Stats.treatmentIdentities}), overriding +${exp3Stats.goalLiftPct}% goal lift and routing recommendation to "control".`,
      ],
      metrics: [
        {
          metricId: 1,
          metricName: 'Checkout Completed',
          aggregation: 'occurrence',
          expectedDirection: 'increase',
          isGuardrail: false,
          guardrailHarmDetected: false,
          variants: [
            {
              variantKey: 'control',
              identities: exp3Stats.controlIdentities,
              sum: exp3Stats.controlConversions,
              mean: exp3Stats.controlConversions / exp3Stats.controlIdentities,
              lift: null,
              ciLow: null,
              ciHigh: null,
              chanceToWin: null,
            },
            {
              variantKey: exp3Stats.treatmentVariantKey,
              identities: exp3Stats.treatmentIdentities,
              sum: exp3Stats.treatmentConversions,
              mean: exp3Stats.treatmentConversions / exp3Stats.treatmentIdentities,
              lift: exp3Stats.goalLiftPct / 100,
              ciLow: null,
              ciHigh: null,
              chanceToWin: exp3Stats.goalWinProbability,
            },
          ],
        },
        {
          metricId: 2,
          metricName: 'Checkout Validation Error',
          aggregation: 'occurrence',
          expectedDirection: 'not_increase',
          isGuardrail: true,
          guardrailHarmDetected: true,
          variants: [
            {
              variantKey: 'control',
              identities: exp3Stats.controlIdentities,
              sum: exp3Stats.controlErrors,
              mean: exp3Stats.controlErrors / exp3Stats.controlIdentities,
              lift: null,
              ciLow: null,
              ciHigh: null,
              chanceToWin: null,
            },
            {
              variantKey: exp3Stats.treatmentVariantKey,
              identities: exp3Stats.treatmentIdentities,
              sum: exp3Stats.treatmentErrors,
              mean: exp3Stats.treatmentErrors / exp3Stats.treatmentIdentities,
              lift: exp3Stats.guardrailLiftPct / 100,
              ciLow: null,
              ciHigh: null,
              chanceToWin: exp3Stats.guardrailChanceToWin,
            },
          ],
        },
      ],
    },
    cleanup: {
      diff: cleanupDiff,
      cliArchiveCommand: 'flagsmith feature update checkout_guardrail_probe --archive',
    },
  };

  const autopilotState = {
    config: {
      flagsmithApiUrl: 'Static Replay (recorded Flagsmith 2.295.2)',
      flagsmithEventsUrl: 'Static Replay (no live SDK events)',
      projectId: '1',
      environmentKey: '',
      environmentName: 'Development (Recorded)',
    },
    warehouse: {
      connected: true,
      connections: [{ status: 'connected', total_events_received: e2e.warehouseEventsIngested }],
    },
    experiments: [exp3, exp2],
    proposals: [
      {
        id: 'prop_replay_gate2_rollback',
        kind: 'complete_experiment',
        status: 'executed',
        summary: `Complete experiment #${e2e.guardrailProbeExperimentId} ("Guardrail Regression Probe") with decision "control"`,
        createdAt: e2e.timestamp,
        decidedBy: 'human-operator',
        payload: {
          kind: 'complete_experiment',
          experimentId: e2e.guardrailProbeExperimentId,
          plannerMode: 'gemini',
          decision: { rollout_decision: 'control' },
          rationale: `checkout_error guardrail tripped (+${exp3Stats.guardrailLiftPct}%); rolled back to control.`,
        },
      },
      {
        id: 'prop_replay_gate2_winner',
        kind: 'complete_experiment',
        status: 'executed',
        summary: `Complete experiment #${e2e.experimentId} ("Interactive Checkout Estimator Conversion Experiment") with decision "variant"`,
        createdAt: e2e.timestamp,
        decidedBy: 'human-operator',
        payload: {
          kind: 'complete_experiment',
          experimentId: e2e.experimentId,
          plannerMode: 'gemini',
          cleanupDiffPreview: cleanupDiff,
          decision: { rollout_decision: 'variant', rollout_variant: 1 },
          rationale: `+${e2e.liftPct}% conversion lift (${(e2e.winProbability * 100).toFixed(2)}% win prob) with clean guardrails.`,
        },
      },
    ],
    auditLog: [
      {
        id: 'aud_replay_3',
        timestamp: e2e.timestamp,
        actor: 'flagship-executor',
        action: 'EXECUTED_COMPLETE_EXPERIMENT',
        detail: `Completed Experiment #${e2e.guardrailProbeExperimentId} with rollout_decision="control" after guardrail_tripped`,
      },
      {
        id: 'aud_replay_2',
        timestamp: e2e.timestamp,
        actor: 'flagship-executor',
        action: 'EXECUTED_COMPLETE_EXPERIMENT',
        detail: `Completed Experiment #${e2e.experimentId} with rollout_decision="variant" and generated cleanup-pr.diff`,
      },
      {
        id: 'aud_replay_1',
        timestamp: e2e.timestamp,
        actor: 'sdk-simulator',
        action: 'SIMULATE_TRAFFIC',
        detail: `Simulated ${e2e.totalIdentitiesSimulated} identities (${e2e.warehouseEventsIngested} events ingested in recorded E2E run)`,
      },
    ],
    activeExperimentId: e2e.experimentId,
  };

  const recordedCheckoutEvents = [
    {
      id: 'rec_1',
      timestamp: '13:01:25',
      event: '$flag_exposure',
      detail: 'checkout_estimator_flow=interactive_estimator (recorded replay_visitor_01, inExperiment=true)',
      kind: 'exposure',
    },
    {
      id: 'rec_2',
      timestamp: '13:01:27',
      event: 'checkout_completed',
      detail: `Conversion recorded in simulated E2E cohort (${exp2Stats.treatmentConversions}/${exp2Stats.treatmentIdentities} treatment vs ${exp2Stats.controlConversions}/${exp2Stats.controlIdentities} control)`,
      kind: 'conversion',
    },
    {
      id: 'rec_3',
      timestamp: '13:01:28',
      event: 'flushEvents()',
      detail: `Flushed recorded batch to PostgreSQL flagsmith_database (${e2e.warehouseEventsIngested} total events ingested)`,
      kind: 'flush',
    },
    {
      id: 'rec_4',
      timestamp: '13:01:44',
      event: 'checkout_error',
      detail: `Exp #${e2e.guardrailProbeExperimentId} Guardrail Regression Probe tripped (+${exp3Stats.guardrailLiftPct}% error surge) -> rolled back to ${e2e.guardrailProbeRollbackDecision}`,
      kind: 'guardrail',
    },
  ];

  const payload = {
    generatedAt: e2e.timestamp,
    latestE2e: e2e,
    summary,
    benchmark: bench,
    measure,
    cleanupDiff,
    autopilotState,
    evaluations: {
      [String(e2e.experimentId)]: eval2,
      [String(e2e.guardrailProbeExperimentId)]: eval3,
    },
    recordedCheckoutEvents,
  };

  const outFile = path.join(ROOT_DIR, 'apps', 'web', 'src', 'generated', 'replaySnapshot.json');
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(payload, null, 2) + '\n');
  console.log('[replay-snapshots] Generated apps/web/src/generated/replaySnapshot.json from committed docs/e2e-runs & e2e-summary.json');
}

if (import.meta.url.endsWith(process.argv[1]?.replace(/\\/g, '/').split('/').pop() || '')) {
  buildReplaySnapshot();
}
