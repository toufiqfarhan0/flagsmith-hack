import { z } from 'zod';

/** Flagsmith statistical & operational constants (mirrors api/experimentation/constants.py). */
export const FLAGSMITH_EXP_CONSTANTS = {
  CONTROL_VARIANT_KEY: 'control',
  RESULTS_MIN_IDENTITIES_PER_VARIANT: 50,
  RESULTS_MIN_CONVERSIONS_PER_VARIANT: 5,
  SRM_MIN_TOTAL_IDENTITIES: 100,
  SRM_P_VALUE_THRESHOLD: 0.01,
  REFRESH_MIN_INTERVAL_SECONDS: 300,
  WIN_PROBABILITY_THRESHOLD: 0.95,
  GUARDRAIL_HARM_PROBABILITY_THRESHOLD: 0.85,
} as const;

export const MetricAggregationSchema = z.enum(['occurrence', 'count', 'sum', 'mean']);
export type MetricAggregation = z.infer<typeof MetricAggregationSchema>;

export const MetricDirectionSchema = z.enum(['up', 'down', 'informational']);
export type MetricDirection = z.infer<typeof MetricDirectionSchema>;

export const ExpectedDirectionSchema = z.enum([
  'increase',
  'decrease',
  'not_increase',
  'not_decrease',
]);
export type ExpectedDirection = z.infer<typeof ExpectedDirectionSchema>;

export const VariantOptionInputSchema = z.object({
  key: z
    .string()
    .trim()
    .min(1, 'Variation key is required (options without a key record zero exposures)')
    .refine(
      (val) => val.toLowerCase() !== FLAGSMITH_EXP_CONSTANTS.CONTROL_VARIANT_KEY,
      'Variation key cannot be "control" (reserved for the baseline feature value)'
    ),
  value: z.string().min(1),
  percentageAllocation: z.number().min(0).max(100),
});
export type VariantOptionInput = z.infer<typeof VariantOptionInputSchema>;

export const MetricInputSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional().default(''),
  aggregation: MetricAggregationSchema,
  direction: MetricDirectionSchema,
  event: z.string().min(1),
  expectedDirection: ExpectedDirectionSchema,
});
export type MetricInput = z.infer<typeof MetricInputSchema>;

export const ExperimentPlanInputSchema = z
  .object({
    experimentName: z.string().min(1),
    hypothesis: z.string().min(10),
    featureName: z
      .string()
      .trim()
      .regex(/^[a-z0-9_]+$/, 'Feature name must be lowercase snake_case'),
    featureDescription: z.string().optional().default(''),
    controlValue: z.string().min(1),
    rolloutPercentage: z.number().min(1).max(100).default(100),
    variants: z.array(VariantOptionInputSchema).min(1),
    goalMetric: MetricInputSchema,
    secondaryMetrics: z.array(MetricInputSchema).optional().default([]),
    guardrailMetrics: z.array(MetricInputSchema).optional().default([]),
  })
  .refine(
    (plan) => {
      const total = plan.variants.reduce((acc, v) => acc + v.percentageAllocation, 0);
      return total > 0 && total <= 100;
    },
    { message: 'Treatment variant allocations must sum to between 1 and 100 (control receives the remainder).' }
  );
export type ExperimentPlanInput = z.infer<typeof ExperimentPlanInputSchema>;

export interface FlagsmithClientConfig {
  apiUrl: string;
  apiKey: string;
  authScheme?: 'Api-Key' | 'Token';
}

export interface WarehouseConnection {
  id: number;
  warehouse_type: string;
  status: string;
  status_detail?: string | null;
  name?: string;
  total_events_received?: number | null;
  unique_events_count?: number | null;
  last_event_received_at?: string | null;
}

export interface MultivariateOption {
  id: number;
  uuid?: string;
  type: string;
  string_value: string | null;
  integer_value: number | null;
  boolean_value: boolean | null;
  default_percentage_allocation: number;
  key: string | null;
}

export interface FlagsmithFeature {
  id: number;
  name: string;
  type: 'STANDARD' | 'MULTIVARIATE';
  initial_value: string | number | boolean | null;
  description?: string | null;
  is_archived?: boolean;
  multivariate_options?: MultivariateOption[];
}

export interface FlagsmithMetric {
  id: number;
  name: string;
  description: string;
  aggregation: MetricAggregation;
  direction: MetricDirection;
  definition: {
    version: number;
    event: string;
  };
}

export interface ExperimentMetricRef {
  id: number;
  metric: number;
  metric_name: string;
  aggregation: MetricAggregation;
  direction: MetricDirection;
  expected_direction: ExpectedDirection;
}

export interface VariantStats {
  n: number;
  sum: number;
  sum_squares: number;
}

export interface VariantInference {
  lift: number;
  ci_low: number;
  ci_high: number;
  chance_to_win: number;
}

export interface MetricResultPayload {
  metric_id: number;
  variants: Record<string, VariantStats>;
  inference: Record<string, VariantInference | null>;
}

export interface ExposuresSummaryPayload {
  excluded_identities: number;
  timeseries?: {
    granularity: string;
    points: Array<{
      bucket: string;
      new_identities: Record<string, number>;
    }>;
  };
}

export interface ResultsSummaryPayload {
  srm_p_value: number | null;
  metrics: MetricResultPayload[];
  exposures_timeseries?: {
    granularity: string;
    points: Array<{
      bucket: string;
      new_identities: Record<string, number>;
    }>;
  };
}

export interface FlagsmithExperiment {
  id: number;
  name: string;
  hypothesis: string;
  status: 'created' | 'running' | 'paused' | 'completed';
  started_at: string | null;
  ended_at: string | null;
  rollout_decision: 'control' | 'variant' | 'disable' | null;
  rollout_variant: number | null;
  feature:
    | number
    | {
        id: number;
        name: string;
        type: string;
        initial_value: string | number | boolean | null;
        multivariate_options?: MultivariateOption[];
      };
  metrics?: ExperimentMetricRef[];
}

export type HealthVerdict =
  | 'collecting_data'
  | 'srm_warning'
  | 'guardrail_tripped'
  | 'ready_to_ship'
  | 'inconclusive';

export interface VariantMetricBreakdown {
  variantKey: string;
  identities: number;
  sum: number;
  mean: number;
  lift: number | null;
  ciLow: number | null;
  ciHigh: number | null;
  chanceToWin: number | null;
}

export interface MetricEvaluationSummary {
  metricId: number;
  metricName: string;
  aggregation: MetricAggregation;
  expectedDirection: ExpectedDirection;
  isGuardrail: boolean;
  guardrailHarmDetected: boolean;
  variants: VariantMetricBreakdown[];
}

export interface BayesianEvaluationReport {
  experimentId: number;
  experimentName: string;
  status: FlagsmithExperiment['status'];
  verdict: HealthVerdict;
  recommendedDecision: 'variant' | 'control' | 'disable' | null;
  recommendedVariantKey: string | null;
  recommendedVariantId: number | null;
  totalExposures: number;
  exposuresByVariant: Record<string, number>;
  quarantinedIdentities: number;
  srmPValue: number | null;
  srmDetected: boolean;
  metrics: MetricEvaluationSummary[];
  reasons: string[];
  asOf: string | null;
}

export interface RolloutDecisionPayload {
  rollout_decision: 'control' | 'variant' | 'disable';
  rollout_variant?: number;
}
