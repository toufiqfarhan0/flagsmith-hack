import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ExperimentPlanInputSchema,
  evaluateExperimentHealth,
  FlagsmithExperiment,
} from '../src/index.js';

const baseExperiment: FlagsmithExperiment = {
  id: 1,
  name: 'Checkout Estimator A/B',
  hypothesis: 'Interactive estimator increases completed checkouts by 20% without raising errors',
  status: 'running',
  started_at: '2026-11-27T08:00:00Z',
  ended_at: null,
  rollout_decision: null,
  rollout_variant: null,
  feature: {
    id: 10,
    name: 'checkout_estimator_flow',
    type: 'MULTIVARIATE',
    initial_value: 'static_tiers',
    multivariate_options: [
      {
        id: 101,
        type: 'unicode',
        string_value: 'interactive_estimator',
        integer_value: null,
        boolean_value: null,
        default_percentage_allocation: 50,
        key: 'interactive_estimator',
      },
    ],
  },
  metrics: [
    {
      id: 11,
      metric: 201,
      metric_name: 'Checkout Completed',
      aggregation: 'occurrence',
      direction: 'up',
      expected_direction: 'increase',
    },
    {
      id: 12,
      metric: 202,
      metric_name: 'Checkout Validation Error',
      aggregation: 'occurrence',
      direction: 'down',
      expected_direction: 'not_increase',
    },
  ],
};

describe('ExperimentPlanInputSchema', () => {
  it('rejects missing or reserved control variant keys', () => {
    assert.throws(() =>
      ExperimentPlanInputSchema.parse({
        experimentName: 'Test',
        hypothesis: 'Valid hypothesis longer than ten chars',
        featureName: 'checkout_estimator_flow',
        controlValue: 'static_tiers',
        variants: [{ key: 'control', value: 'x', percentageAllocation: 50 }],
        goalMetric: {
          name: 'Checkout',
          aggregation: 'occurrence',
          direction: 'up',
          event: 'checkout_completed',
          expectedDirection: 'increase',
        },
      })
    );
  });
});

describe('evaluateExperimentHealth', () => {
  it('reports collecting_data when below 50 identities per variant', () => {
    const report = evaluateExperimentHealth({
      experiment: baseExperiment,
      exposuresPayload: {
        excluded_identities: 0,
        timeseries: {
          granularity: 'hour',
          points: [{ bucket: '2026-11-27T08:00:00Z', new_identities: { control: 20, interactive_estimator: 22 } }],
        },
      },
      resultsPayload: {
        srm_p_value: 0.75,
        metrics: [
          {
            metric_id: 201,
            variants: {
              control: { n: 20, sum: 4, sum_squares: 4 },
              interactive_estimator: { n: 22, sum: 11, sum_squares: 11 },
            },
            inference: { control: null, interactive_estimator: null },
          },
        ],
      },
    });
    assert.equal(report.verdict, 'collecting_data');
    assert.equal(report.recommendedDecision, null);
  });

  it('trips guardrail_tripped and recommends rollback to control when error metric increases', () => {
    const report = evaluateExperimentHealth({
      experiment: baseExperiment,
      exposuresPayload: { excluded_identities: 0 },
      resultsPayload: {
        srm_p_value: 0.84,
        metrics: [
          {
            metric_id: 201,
            variants: {
              control: { n: 120, sum: 24, sum_squares: 24 },
              interactive_estimator: { n: 120, sum: 60, sum_squares: 60 },
            },
            inference: {
              control: null,
              interactive_estimator: { lift: 1.5, ci_low: 0.9, ci_high: 2.1, chance_to_win: 0.99 },
            },
          },
          {
            metric_id: 202,
            variants: {
              control: { n: 120, sum: 2, sum_squares: 2 },
              interactive_estimator: { n: 120, sum: 24, sum_squares: 24 },
            },
            inference: {
              control: null,
              interactive_estimator: { lift: 11.0, ci_low: 2.5, ci_high: 19.5, chance_to_win: 0.01 },
            },
          },
        ],
      },
    });
    assert.equal(report.verdict, 'guardrail_tripped');
    assert.equal(report.recommendedDecision, 'control');
  });

  it('trips guardrail_tripped even when Flagsmith suppresses inference due to sparse control baseline (0 vs 25 errors)', () => {
    const report = evaluateExperimentHealth({
      experiment: baseExperiment,
      exposuresPayload: { excluded_identities: 0 },
      resultsPayload: {
        srm_p_value: null,
        metrics: [
          {
            metric_id: 201,
            variants: {
              control: { n: 101, sum: 22, sum_squares: 22 },
              interactive_estimator: { n: 79, sum: 20, sum_squares: 20 },
            },
            inference: {
              control: null,
              interactive_estimator: { lift: 0.16, ci_low: -0.45, ci_high: 0.78, chance_to_win: 0.7 },
            },
          },
          {
            metric_id: 202,
            variants: {
              control: { n: 101, sum: 0, sum_squares: 0 },
              interactive_estimator: { n: 79, sum: 25, sum_squares: 25 },
            },
            inference: {
              control: null,
              interactive_estimator: null,
            },
          },
        ],
      },
    });
    assert.equal(report.verdict, 'guardrail_tripped');
    assert.equal(report.recommendedDecision, 'control');
    assert.equal(report.metrics[1]?.guardrailHarmDetected, true);
  });

  it('blocks rollout when SRM p-value is below 0.01', () => {
    const report = evaluateExperimentHealth({
      experiment: baseExperiment,
      exposuresPayload: { excluded_identities: 3 },
      resultsPayload: {
        srm_p_value: 0.002,
        metrics: [
          {
            metric_id: 201,
            variants: {
              control: { n: 80, sum: 16, sum_squares: 16 },
              interactive_estimator: { n: 160, sum: 80, sum_squares: 80 },
            },
            inference: {
              control: null,
              interactive_estimator: { lift: 1.5, ci_low: 0.8, ci_high: 2.2, chance_to_win: 0.99 },
            },
          },
        ],
      },
    });
    assert.equal(report.verdict, 'srm_warning');
    assert.equal(report.srmDetected, true);
    assert.equal(report.recommendedDecision, null);
  });

  it('recommends ready_to_ship with winner variant ID when win probability >= 95% and guardrails clean', () => {
    const report = evaluateExperimentHealth({
      experiment: baseExperiment,
      exposuresPayload: { excluded_identities: 0 },
      resultsPayload: {
        srm_p_value: 0.91,
        metrics: [
          {
            metric_id: 201,
            variants: {
              control: { n: 120, sum: 26, sum_squares: 26 },
              interactive_estimator: { n: 120, sum: 58, sum_squares: 58 },
            },
            inference: {
              control: null,
              interactive_estimator: { lift: 1.23, ci_low: 0.55, ci_high: 1.91, chance_to_win: 0.998 },
            },
          },
          {
            metric_id: 202,
            variants: {
              control: { n: 120, sum: 3, sum_squares: 3 },
              interactive_estimator: { n: 120, sum: 2, sum_squares: 2 },
            },
            inference: {
              control: null,
              interactive_estimator: { lift: -0.33, ci_low: -1.1, ci_high: 0.44, chance_to_win: 0.68 },
            },
          },
        ],
      },
    });
    assert.equal(report.verdict, 'ready_to_ship');
    assert.equal(report.recommendedDecision, 'variant');
    assert.equal(report.recommendedVariantKey, 'interactive_estimator');
    assert.equal(report.recommendedVariantId, 101);
  });
});
