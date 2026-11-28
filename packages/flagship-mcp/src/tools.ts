import {
  BayesianEvaluationReport,
  evaluateExperimentHealth,
  ExperimentPlanInput,
  ExperimentPlanInputSchema,
  FlagsmithExpClient,
  RolloutDecisionPayload,
} from '@flagship/exp-client';
import { ProposalRecord, ProposalStore } from './approvals.js';

export interface FlagshipToolboxConfig {
  client: FlagsmithExpClient;
  store: ProposalStore;
  defaultProjectId?: string;
  defaultEnvKey?: string;
}

export class FlagshipToolbox {
  private readonly client: FlagsmithExpClient;
  private readonly store: ProposalStore;
  private readonly defaultProjectId?: string;
  private readonly defaultEnvKey?: string;

  constructor(config: FlagshipToolboxConfig) {
    this.client = config.client;
    this.store = config.store;
    this.defaultProjectId = config.defaultProjectId;
    this.defaultEnvKey = config.defaultEnvKey;
  }

  private resolveEnvKey(envKey?: string): string {
    const resolved = envKey || this.defaultEnvKey;
    if (!resolved) throw new Error('envKey is required (or set FLAGSMITH_ENVIRONMENT_KEY).');
    return resolved;
  }

  private resolveProjectId(projectId?: string | number): string | number {
    const resolved = projectId ?? this.defaultProjectId;
    if (!resolved) throw new Error('projectId is required (or set FLAGSMITH_PROJECT_ID).');
    return resolved;
  }

  async checkWarehouse(envKey?: string) {
    const key = this.resolveEnvKey(envKey);
    const connections = await this.client.listWarehouseConnections(key);
    return {
      environmentKey: key,
      connected: connections.some((c) => c.status === 'connected'),
      connections,
    };
  }

  async listExperiments(envKey?: string) {
    const key = this.resolveEnvKey(envKey);
    return this.client.listExperiments(key);
  }

  async getExperimentDetail(experimentId: number, envKey?: string) {
    const key = this.resolveEnvKey(envKey);
    const [experiment, exposuresRes, resultsRes] = await Promise.all([
      this.client.getExperiment(key, experimentId),
      this.client.getExposures(key, experimentId),
      this.client.getResults(key, experimentId),
    ]);
    return {
      experiment,
      exposures: exposuresRes.exposures,
      results: resultsRes.results,
    };
  }

  async diagnoseExperimentHealth(experimentId: number, envKey?: string): Promise<BayesianEvaluationReport> {
    const detail = await this.getExperimentDetail(experimentId, envKey);
    return evaluateExperimentHealth({
      experiment: detail.experiment,
      exposuresPayload: detail.exposures?.payload ?? null,
      resultsPayload: detail.results?.payload ?? null,
      asOf: detail.results?.as_of ?? detail.exposures?.as_of ?? null,
    });
  }

  async refreshExperiment(experimentId: number, envKey?: string) {
    const key = this.resolveEnvKey(envKey);
    const [exposuresRefresh, resultsRefresh] = await Promise.all([
      this.client.refreshExposures(key, experimentId),
      this.client.refreshResults(key, experimentId),
    ]);
    return {
      experimentId,
      exposuresRefresh,
      resultsRefresh,
    };
  }

  getApprovalStatus(proposalId: string): ProposalRecord | null {
    return this.store.getProposal(proposalId);
  }

  proposeExperimentPlan(params: {
    projectId?: string | number;
    envKey?: string;
    plannerMode?: string;
    plan: ExperimentPlanInput;
    codeDiffPreview?: string;
  }): ProposalRecord {
    const envKey = this.resolveEnvKey(params.envKey);
    const projectId = this.resolveProjectId(params.projectId);
    const validatedPlan = ExperimentPlanInputSchema.parse(params.plan);
    return this.store.createProposal(
      'provision_experiment',
      `Create & start experiment "${validatedPlan.experimentName}" on flag "${validatedPlan.featureName}"`,
      {
        kind: 'provision_experiment',
        projectId,
        envKey,
        ...(params.plannerMode ? { plannerMode: params.plannerMode } : {}),
        plan: validatedPlan,
        codeDiffPreview:
          params.codeDiffPreview ||
          `// Flagsmith SDK instrumentation:\nconst flag = useExperiment('${validatedPlan.featureName}');\nflagsmith.trackEvent('${validatedPlan.goalMetric.event}');`,
      },
      'ai-agent',
      {
        dryRun: {
          mutatesFlagsmith: false,
          projectId,
          environmentKey: '[REDACTED]',
          endpoints: [
            'POST /api/v1/environments/<ENV_KEY>/warehouse-connections/',
            'POST /api/v1/projects/<PROJECT_ID>/features/',
            'POST /api/v1/projects/<PROJECT_ID>/features/<FEATURE_ID>/mv-options/',
            'POST /api/v1/environments/<ENV_KEY>/experiment-metrics/',
            'POST /api/v1/environments/<ENV_KEY>/experiments/',
            'POST /api/v1/environments/<ENV_KEY>/experiments/<EXP_ID>/start/',
          ],
          planSummary: {
            experimentName: validatedPlan.experimentName,
            featureName: validatedPlan.featureName,
            controlValue: validatedPlan.controlValue,
            variants: validatedPlan.variants,
            goalEvent: validatedPlan.goalMetric.event,
            guardrails: validatedPlan.guardrailMetrics.map((g) => g.event),
          },
        },
        rollback: {
          primary:
            'Once running, complete experiment with rollout_decision="control" (flag disable / pause do not clear the active segment override).',
          cliTemplate:
            'printf \'{"rollout_decision":"control"}\\n\' | flagsmith api "api/v1/environments/<ENV_KEY>/experiments/<EXP_ID>/complete/" -X POST --input - --jq \'{id,status,rollout_decision}\'',
          postCompleteKillSwitch: `flagsmith flag disable ${validatedPlan.featureName} --environment <ENV_KEY> --yes`,
        },
      }
    );
  }

  async executeApprovedPlan(proposalId: string) {
    const record = this.store.assertApproved(proposalId, 'provision_experiment');
    if (record.payload.kind !== 'provision_experiment') {
      throw new Error('Invalid proposal payload.');
    }
    const provisioned = await this.client.provisionAndStartExperiment({
      projectId: record.payload.projectId,
      envKey: record.payload.envKey,
      plan: record.payload.plan,
    });
    this.store.markExecuted(proposalId, {
      experimentId: provisioned.experiment.id,
      featureId: provisioned.feature.id,
      status: provisioned.experiment.status,
    }, provisioned.experiment.id);
    return provisioned;
  }

  proposeRolloutDecision(params: {
    envKey?: string;
    experimentId: number;
    experimentName: string;
    decision: RolloutDecisionPayload;
    rationale: string;
    cleanupDiffPreview?: string;
  }): ProposalRecord {
    const envKey = this.resolveEnvKey(params.envKey);
    if (params.decision.rollout_decision === 'variant' && !params.decision.rollout_variant) {
      throw new Error('rollout_variant ID is required when rollout_decision is "variant".');
    }
    return this.store.createProposal(
      'complete_experiment',
      `Complete experiment #${params.experimentId} ("${params.experimentName}") with decision "${params.decision.rollout_decision}"`,
      {
        kind: 'complete_experiment',
        envKey,
        experimentId: params.experimentId,
        experimentName: params.experimentName,
        decision: params.decision,
        rationale: params.rationale,
        cleanupDiffPreview: params.cleanupDiffPreview,
      },
      'ai-agent',
      {
        dryRun: {
          mutatesFlagsmith: false,
          method: 'POST',
          endpoint: `POST /api/v1/environments/<ENV_KEY>/experiments/${params.experimentId}/complete/`,
          body: params.decision,
          cleanupPreviewIncluded: Boolean(params.cleanupDiffPreview),
        },
        rollback: {
          primary:
            params.decision.rollout_decision === 'control'
              ? 'Already rolling back running experiment to control and clearing its environment segment override.'
              : 'Revert feature code diff (`git revert <SHA>`) and restore via `flagsmith feature update <FLAG_NAME> --unarchive` before archival.',
          postCompleteKillSwitch: 'flagsmith flag disable <FLAG_NAME> --environment <ENV_KEY> --yes',
        },
      }
    );
  }

  async completeApprovedExperiment(proposalId: string) {
    const record = this.store.assertApproved(proposalId, 'complete_experiment');
    if (record.payload.kind !== 'complete_experiment') {
      throw new Error('Invalid proposal payload.');
    }
    const completed = await this.client.completeExperiment(
      record.payload.envKey,
      record.payload.experimentId,
      record.payload.decision
    );
    this.store.markExecuted(proposalId, {
      experimentId: completed.id,
      status: completed.status,
      rollout_decision: completed.rollout_decision,
      rollout_variant: completed.rollout_variant,
    });
    return completed;
  }

  proposePauseExperiment(params: {
    envKey?: string;
    experimentId: number;
    reason: string;
  }): ProposalRecord {
    const envKey = this.resolveEnvKey(params.envKey);
    return this.store.createProposal(
      'pause_experiment',
      `Pause running experiment #${params.experimentId}: ${params.reason}`,
      {
        kind: 'pause_experiment',
        envKey,
        experimentId: params.experimentId,
        reason: params.reason,
      },
      'ai-agent',
      {
        dryRun: {
          mutatesFlagsmith: false,
          method: 'POST',
          endpoint: `POST /api/v1/environments/<ENV_KEY>/experiments/${params.experimentId}/pause/`,
          note: 'Pausing records status="paused" without removing the active environment segment override.',
        },
        rollback: {
          primary: `To stop serving the treatment variant immediately, propose and complete experiment #${params.experimentId} with rollout_decision="control" (pause alone leaves SPLIT active).`,
        },
      }
    );
  }

  async pauseApprovedExperiment(proposalId: string) {
    const record = this.store.assertApproved(proposalId, 'pause_experiment');
    if (record.payload.kind !== 'pause_experiment') {
      throw new Error('Invalid proposal payload.');
    }
    const paused = await this.client.pauseExperiment(
      record.payload.envKey,
      record.payload.experimentId
    );
    this.store.markExecuted(proposalId, {
      experimentId: paused.id,
      status: paused.status,
    });
    return paused;
  }

  proposeRolloutUpdate(params: {
    envKey?: string;
    experimentId: number;
    rolloutPercentage: number;
    controlValue: string;
    variants: Array<{ optionId: number; percentageAllocation: number }>;
  }): ProposalRecord {
    const envKey = this.resolveEnvKey(params.envKey);
    return this.store.createProposal(
      'update_rollout',
      `Update experiment #${params.experimentId} rollout to ${params.rolloutPercentage}%`,
      {
        kind: 'update_rollout',
        envKey,
        experimentId: params.experimentId,
        rolloutPercentage: params.rolloutPercentage,
        controlValue: params.controlValue,
        variants: params.variants,
      },
      'ai-agent',
      {
        dryRun: {
          mutatesFlagsmith: false,
          method: 'PATCH',
          endpoint: `PATCH /api/v1/environments/<ENV_KEY>/experiments/${params.experimentId}/rollout/`,
          body: {
            enabled: true,
            rollout_percentage: params.rolloutPercentage,
            controlValue: params.controlValue,
            variants: params.variants,
          },
        },
        rollback: {
          primary: `Propose another rollout update to restore previous weights, or complete experiment #${params.experimentId} with rollout_decision="control" to remove the segment override.`,
        },
      }
    );
  }

  async executeApprovedRolloutUpdate(proposalId: string) {
    const record = this.store.assertApproved(proposalId, 'update_rollout');
    if (record.payload.kind !== 'update_rollout') {
      throw new Error('Invalid proposal payload.');
    }
    const updated = await this.client.updateExperimentRollout(
      record.payload.envKey,
      record.payload.experimentId,
      {
        enabled: true,
        rollout_percentage: record.payload.rolloutPercentage,
        feature_state_value: { type: 'string', value: record.payload.controlValue },
        multivariate_feature_state_values: record.payload.variants.map((v) => ({
          multivariate_feature_option: v.optionId,
          percentage_allocation: v.percentageAllocation,
        })),
      }
    );
    this.store.markExecuted(proposalId, {
      experimentId: updated.id,
      status: updated.status,
      rolloutPercentage: record.payload.rolloutPercentage,
    });
    return updated;
  }
}
