import {
  ExposuresSummaryPayload,
  ExperimentPlanInput,
  ExperimentPlanInputSchema,
  FlagsmithClientConfig,
  FlagsmithExperiment,
  FlagsmithFeature,
  FlagsmithMetric,
  MultivariateOption,
  ResultsSummaryPayload,
  RolloutDecisionPayload,
  WarehouseConnection,
} from './types.js';

export class FlagsmithApiError extends Error {
  readonly status: number;
  readonly body: unknown;
  readonly endpoint: string;

  constructor(endpoint: string, status: number, body: unknown) {
    super(`Flagsmith API ${endpoint} failed with HTTP ${status}: ${typeof body === 'string' ? body : JSON.stringify(body)}`);
    this.name = 'FlagsmithApiError';
    this.status = status;
    this.body = body;
    this.endpoint = endpoint;
  }
}

export class FlagsmithExpClient {
  readonly apiUrl: string;
  private readonly apiKey: string;
  private readonly authScheme: 'Api-Key' | 'Token';

  constructor(config: FlagsmithClientConfig) {
    this.apiUrl = config.apiUrl.replace(/\/+$/, '');
    this.apiKey = config.apiKey;
    this.authScheme = config.authScheme || 'Api-Key';
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<{ status: number; data: T }> {
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    const url = `${this.apiUrl}${cleanPath}`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(init.headers as Record<string, string> | undefined),
    };
    if (this.apiKey && !headers.Authorization && !headers['X-Environment-Key']) {
      headers.Authorization = `${this.authScheme} ${this.apiKey}`;
    }

    const res = await fetch(url, { ...init, headers });
    const text = await res.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = text;
    }

    if (!res.ok) {
      throw new FlagsmithApiError(cleanPath, res.status, parsed);
    }
    return { status: res.status, data: parsed as T };
  }

  async getHealth(): Promise<{ status: number; data: unknown }> {
    return this.request('/health/liveness/');
  }

  async getVersion(): Promise<Record<string, unknown>> {
    const { data } = await this.request<Record<string, unknown>>('/version/');
    return data;
  }

  async listWarehouseConnections(envKey: string): Promise<WarehouseConnection[]> {
    const { data } = await this.request<WarehouseConnection[] | { results: WarehouseConnection[] }>(
      `/api/v1/environments/${envKey}/warehouse-connections/`
    );
    return Array.isArray(data) ? data : data?.results || [];
  }

  async connectFlagsmithDatabaseWarehouse(envKey: string): Promise<WarehouseConnection> {
    const existing = await this.listWarehouseConnections(envKey);
    if (existing.length > 0) return existing[0];
    const { data } = await this.request<WarehouseConnection>(
      `/api/v1/environments/${envKey}/warehouse-connections/`,
      {
        method: 'POST',
        body: JSON.stringify({
          warehouse_type: 'postgres',
          config: { source: 'flagsmith_database' },
        }),
      }
    );
    return data;
  }

  async getWarehouseEvents(envKey: string, connectionId: number): Promise<{ events: string[]; is_truncated?: boolean }> {
    const { data } = await this.request<{ events: string[]; is_truncated?: boolean }>(
      `/api/v1/environments/${envKey}/warehouse-connections/${connectionId}/events/`
    );
    return data;
  }

  async listFeatures(projectId: number | string): Promise<FlagsmithFeature[]> {
    const { data } = await this.request<{ results?: FlagsmithFeature[] } | FlagsmithFeature[]>(
      `/api/v1/projects/${projectId}/features/`
    );
    return Array.isArray(data) ? data : data?.results || [];
  }

  async getFeatureByName(projectId: number | string, name: string): Promise<FlagsmithFeature | null> {
    const features = await this.listFeatures(projectId);
    return features.find((f) => f.name === name) || null;
  }

  async createMultivariateFeatureWithVariants(params: {
    projectId: number | string;
    name: string;
    controlValue: string;
    description?: string;
    variants: Array<{ key: string; value: string }>;
  }): Promise<FlagsmithFeature> {
    let feature = await this.getFeatureByName(params.projectId, params.name);
    if (!feature) {
      const created = await this.request<FlagsmithFeature>(
        `/api/v1/projects/${params.projectId}/features/`,
        {
          method: 'POST',
          body: JSON.stringify({
            name: params.name,
            type: 'MULTIVARIATE',
            initial_value: params.controlValue,
            default_enabled: true,
            description: params.description || '',
          }),
        }
      );
      feature = created.data;
    }

    const existingOpts = feature.multivariate_options || [];
    for (const v of params.variants) {
      if (!v.key || v.key.trim().toLowerCase() === 'control') {
        throw new Error(`Invalid variant key "${v.key}": must be non-empty and not "control".`);
      }
      const already = existingOpts.find((o) => o.key === v.key);
      if (!already) {
        await this.request<MultivariateOption>(
          `/api/v1/projects/${params.projectId}/features/${feature.id}/mv-options/`,
          {
            method: 'POST',
            body: JSON.stringify({
              feature: feature.id,
              type: 'unicode',
              string_value: v.value,
              default_percentage_allocation: 0,
              key: v.key,
            }),
          }
        );
      }
    }

    const refreshed = await this.request<FlagsmithFeature>(
      `/api/v1/projects/${params.projectId}/features/${feature.id}/`
    );
    return refreshed.data;
  }

  async listMetrics(envKey: string): Promise<FlagsmithMetric[]> {
    const { data } = await this.request<{ results?: FlagsmithMetric[] } | FlagsmithMetric[]>(
      `/api/v1/environments/${envKey}/experiment-metrics/`
    );
    return Array.isArray(data) ? data : data?.results || [];
  }

  async ensureMetric(
    envKey: string,
    input: {
      name: string;
      description?: string;
      aggregation: 'occurrence' | 'count' | 'sum' | 'mean';
      direction: 'up' | 'down' | 'informational';
      event: string;
    }
  ): Promise<FlagsmithMetric> {
    const existing = await this.listMetrics(envKey);
    const match = existing.find(
      (m) =>
        m.definition?.event === input.event &&
        m.aggregation === input.aggregation &&
        m.name === input.name
    );
    if (match) return match;

    const { data } = await this.request<FlagsmithMetric>(
      `/api/v1/environments/${envKey}/experiment-metrics/`,
      {
        method: 'POST',
        body: JSON.stringify({
          name: input.name,
          description: input.description || '',
          aggregation: input.aggregation,
          direction: input.direction,
          definition: {
            version: 1,
            event: input.event,
          },
        }),
      }
    );
    return data;
  }

  async listExperiments(envKey: string): Promise<FlagsmithExperiment[]> {
    const { data } = await this.request<{ results?: FlagsmithExperiment[] } | FlagsmithExperiment[]>(
      `/api/v1/environments/${envKey}/experiments/`
    );
    return Array.isArray(data) ? data : data?.results || [];
  }

  async getExperiment(envKey: string, experimentId: number): Promise<FlagsmithExperiment> {
    const { data } = await this.request<FlagsmithExperiment>(
      `/api/v1/environments/${envKey}/experiments/${experimentId}/`
    );
    return data;
  }

  async createExperiment(
    envKey: string,
    payload: {
      feature: number;
      name: string;
      hypothesis: string;
      metrics: Array<{ metric: number; expected_direction: string }>;
      experiment_rollout: {
        enabled: boolean;
        rollout_percentage: number;
        feature_state_value: { type: 'string'; value: string };
        multivariate_feature_state_values: Array<{
          multivariate_feature_option: number;
          percentage_allocation: number;
        }>;
      };
    }
  ): Promise<FlagsmithExperiment> {
    const { data } = await this.request<FlagsmithExperiment>(
      `/api/v1/environments/${envKey}/experiments/`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
    return data;
  }

  async startExperiment(envKey: string, experimentId: number): Promise<FlagsmithExperiment> {
    const { data } = await this.request<FlagsmithExperiment>(
      `/api/v1/environments/${envKey}/experiments/${experimentId}/start/`,
      { method: 'POST' }
    );
    return data;
  }

  async pauseExperiment(envKey: string, experimentId: number): Promise<FlagsmithExperiment> {
    const { data } = await this.request<FlagsmithExperiment>(
      `/api/v1/environments/${envKey}/experiments/${experimentId}/pause/`,
      { method: 'POST' }
    );
    return data;
  }

  async completeExperiment(
    envKey: string,
    experimentId: number,
    decision: RolloutDecisionPayload
  ): Promise<FlagsmithExperiment> {
    const { data } = await this.request<FlagsmithExperiment>(
      `/api/v1/environments/${envKey}/experiments/${experimentId}/complete/`,
      {
        method: 'POST',
        body: JSON.stringify(decision),
      }
    );
    return data;
  }

  async updateExperimentRollout(
    envKey: string,
    experimentId: number,
    rollout: {
      enabled: boolean;
      rollout_percentage: number;
      feature_state_value: { type: 'string'; value: string };
      multivariate_feature_state_values: Array<{
        multivariate_feature_option: number;
        percentage_allocation: number;
      }>;
    }
  ): Promise<FlagsmithExperiment> {
    const { data } = await this.request<FlagsmithExperiment>(
      `/api/v1/environments/${envKey}/experiments/${experimentId}/rollout/`,
      {
        method: 'PATCH',
        body: JSON.stringify(rollout),
      }
    );
    return data;
  }

  async refreshExposures(envKey: string, experimentId: number): Promise<{ accepted: boolean; throttled: boolean; detail?: string }> {
    try {
      await this.request<unknown>(
        `/api/v1/environments/${envKey}/experiments/${experimentId}/exposures/refresh/`,
        { method: 'POST' }
      );
      return { accepted: true, throttled: false };
    } catch (err) {
      if (err instanceof FlagsmithApiError && err.status === 429) {
        return { accepted: false, throttled: true, detail: err.message };
      }
      throw err;
    }
  }

  async refreshResults(envKey: string, experimentId: number): Promise<{ accepted: boolean; throttled: boolean; detail?: string }> {
    try {
      await this.request<unknown>(
        `/api/v1/environments/${envKey}/experiments/${experimentId}/results/refresh/`,
        { method: 'POST' }
      );
      return { accepted: true, throttled: false };
    } catch (err) {
      if (err instanceof FlagsmithApiError && err.status === 429) {
        return { accepted: false, throttled: true, detail: err.message };
      }
      throw err;
    }
  }

  async getExposures(
    envKey: string,
    experimentId: number
  ): Promise<{ exposures: { as_of: string | null; is_final: boolean; payload: ExposuresSummaryPayload | null } | null }> {
    const { data } = await this.request<{
      exposures: { as_of: string | null; is_final: boolean; payload: ExposuresSummaryPayload | null } | null;
    }>(`/api/v1/environments/${envKey}/experiments/${experimentId}/exposures/`);
    return data;
  }

  async getResults(
    envKey: string,
    experimentId: number
  ): Promise<{ results: { as_of: string | null; is_final: boolean; payload: ResultsSummaryPayload | null } | null }> {
    const { data } = await this.request<{
      results: { as_of: string | null; is_final: boolean; payload: ResultsSummaryPayload | null } | null;
    }>(`/api/v1/environments/${envKey}/experiments/${experimentId}/results/`);
    return data;
  }

  async provisionAndStartExperiment(params: {
    projectId: number | string;
    envKey: string;
    plan: ExperimentPlanInput;
  }): Promise<{
    warehouse: WarehouseConnection;
    feature: FlagsmithFeature;
    metrics: Array<{ role: 'goal' | 'secondary' | 'guardrail'; metric: FlagsmithMetric; expectedDirection: string }>;
    experiment: FlagsmithExperiment;
  }> {
    const validated = ExperimentPlanInputSchema.parse(params.plan);
    const warehouse = await this.connectFlagsmithDatabaseWarehouse(params.envKey);

    const feature = await this.createMultivariateFeatureWithVariants({
      projectId: params.projectId,
      name: validated.featureName,
      controlValue: validated.controlValue,
      description: validated.featureDescription,
      variants: validated.variants.map((v) => ({ key: v.key, value: v.value })),
    });

    const mvOptions = feature.multivariate_options || [];
    const mvRollouts = validated.variants.map((v) => {
      const opt = mvOptions.find((o) => o.key === v.key);
      if (!opt) {
        throw new Error(`Created feature ${feature.name} missing multivariate option with key "${v.key}"`);
      }
      return {
        multivariate_feature_option: opt.id,
        percentage_allocation: v.percentageAllocation,
      };
    });

    const metricRecords: Array<{
      role: 'goal' | 'secondary' | 'guardrail';
      metric: FlagsmithMetric;
      expectedDirection: string;
    }> = [];

    const goal = await this.ensureMetric(params.envKey, {
      name: validated.goalMetric.name,
      description: validated.goalMetric.description,
      aggregation: validated.goalMetric.aggregation,
      direction: validated.goalMetric.direction,
      event: validated.goalMetric.event,
    });
    metricRecords.push({ role: 'goal', metric: goal, expectedDirection: validated.goalMetric.expectedDirection });

    for (const sec of validated.secondaryMetrics) {
      const m = await this.ensureMetric(params.envKey, {
        name: sec.name,
        description: sec.description,
        aggregation: sec.aggregation,
        direction: sec.direction,
        event: sec.event,
      });
      metricRecords.push({ role: 'secondary', metric: m, expectedDirection: sec.expectedDirection });
    }

    for (const grd of validated.guardrailMetrics) {
      const m = await this.ensureMetric(params.envKey, {
        name: grd.name,
        description: grd.description,
        aggregation: grd.aggregation,
        direction: grd.direction,
        event: grd.event,
      });
      metricRecords.push({ role: 'guardrail', metric: m, expectedDirection: grd.expectedDirection });
    }

    const existingExps = await this.listExperiments(params.envKey);
    const activeSame = existingExps.find(
      (e) =>
        e.status !== 'completed' &&
        (typeof e.feature === 'number' ? e.feature === feature.id : e.feature?.id === feature.id)
    );

    let experiment: FlagsmithExperiment;
    if (activeSame) {
      experiment = activeSame;
    } else {
      experiment = await this.createExperiment(params.envKey, {
        feature: feature.id,
        name: validated.experimentName,
        hypothesis: validated.hypothesis,
        metrics: metricRecords.map((m) => ({
          metric: m.metric.id,
          expected_direction: m.expectedDirection,
        })),
        experiment_rollout: {
          enabled: true,
          rollout_percentage: validated.rolloutPercentage,
          feature_state_value: { type: 'string', value: validated.controlValue },
          multivariate_feature_state_values: mvRollouts,
        },
      });
    }

    if (experiment.status === 'created') {
      experiment = await this.startExperiment(params.envKey, experiment.id);
    }

    const detail = await this.getExperiment(params.envKey, experiment.id);
    return {
      warehouse,
      feature,
      metrics: metricRecords,
      experiment: detail,
    };
  }

  async evaluateIdentityFlags(
    envKey: string,
    identifier: string
  ): Promise<{ flags: Array<{ feature: { name: string }; enabled: boolean; feature_state_value: unknown }> }> {
    const { data } = await this.request<{
      flags: Array<{ feature: { name: string }; enabled: boolean; feature_state_value: unknown }>;
    }>(`/api/v1/identities/?identifier=${encodeURIComponent(identifier)}`, {
      headers: {
        'X-Environment-Key': envKey,
      },
    });
    return data;
  }
}
