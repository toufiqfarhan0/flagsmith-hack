import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { Request, Response } from 'express';
import { z } from 'zod';
import {
  evaluateExperimentHealth,
  FlagsmithApiError,
  FlagsmithExpClient,
} from '@flagship/exp-client';
import { ApprovalRequiredError, FlagshipToolbox, ProposalStore } from '@flagship/mcp';
import { generateExperimentPlan } from './planner.js';
import { generateStaleFlagCleanupDiff } from './cleanup.js';
import { runSdkTrafficSimulation } from './simulator.js';

function loadEnvIntoProcess(rootDir: string) {
  for (const rel of ['.env', '.env.local', 'infra/flagsmith.env']) {
    const file = path.join(rootDir, rel);
    if (!fs.existsSync(file)) continue;
    for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const cleaned = line.startsWith('export ') ? line.slice(7).trim() : line;
      const idx = cleaned.indexOf('=');
      if (idx === -1) continue;
      const k = cleaned.slice(0, idx).trim();
      let v = cleaned.slice(idx + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        v = v.slice(1, -1);
      }
      if (!process.env[k]) process.env[k] = v;
    }
  }
}

export function resolveRuntimeConfig(rootDir: string) {
  loadEnvIntoProcess(rootDir);
  const apiUrl = (process.env.FLAGSMITH_API_URL || 'http://localhost:8000').replace(/\/+$/, '');
  const eventsUrl = (process.env.FLAGSMITH_EVENTS_URL || `${apiUrl}/api/`).replace(/\/+$/, '') + '/';
  let apiKey = process.env.FLAGSMITH_API_KEY || '';
  try {
    const u = new URL(apiUrl);
    const scoped = `FLAGSMITH_API_KEY_${u.host.replace(/[^a-zA-Z0-9]/g, (c) => (c === '-' ? '__' : '_'))}`;
    if (process.env[scoped]) apiKey = process.env[scoped]!;
  } catch {
    // ignore invalid URL
  }
  return {
    apiUrl,
    eventsUrl,
    apiKey,
    projectId: process.env.FLAGSMITH_PROJECT_ID || '',
    envKey: process.env.FLAGSMITH_ENVIRONMENT_KEY || '',
    envName: process.env.FLAGSMITH_ENVIRONMENT_NAME || 'Development',
    port: Number(process.env.CONTROL_PLANE_PORT || 4041),
  };
}

export interface ControlPlaneDeps {
  rootDir: string;
  client: FlagsmithExpClient;
  store: ProposalStore;
  toolbox: FlagshipToolbox;
  config: {
    apiUrl: string;
    eventsUrl: string;
    projectId: string;
    envKey: string;
    envName: string;
  };
  simulateFn?: typeof runSdkTrafficSimulation;
}

export function createControlPlaneApp(deps: ControlPlaneDeps) {
  const app = express();
  app.use(cors());
  app.use(express.json());

  const { client, store, toolbox, config, rootDir } = deps;
  const simulateFn = deps.simulateFn || runSdkTrafficSimulation;

  app.get('/health', async (_req: Request, res: Response) => {
    try {
      const health = await client.getHealth();
      const warehouse = config.envKey ? await toolbox.checkWarehouse(config.envKey) : null;
      res.json({
        ok: true,
        flagsmithApiUrl: config.apiUrl,
        flagsmithEventsUrl: config.eventsUrl,
        flagsmithLiveness: health.status,
        warehouseConnected: Boolean(warehouse?.connected),
        warehouse: warehouse?.connections?.[0] || null,
      });
    } catch (err) {
      res.status(503).json({
        ok: false,
        flagsmithApiUrl: config.apiUrl,
        error: (err as Error).message,
      });
    }
  });

  app.get('/v1/state', async (_req: Request, res: Response) => {
    try {
      const state = store.read();
      let experiments: unknown[] = [];
      let warehouse: unknown = null;
      if (config.envKey) {
        try {
          [experiments, warehouse] = await Promise.all([
            client.listExperiments(config.envKey),
            toolbox.checkWarehouse(config.envKey),
          ]);
        } catch {
          // Flagsmith offline -> still return local proposals & audit log
        }
      }
      res.json({
        config: {
          flagsmithApiUrl: config.apiUrl,
          flagsmithEventsUrl: config.eventsUrl,
          projectId: config.projectId,
          environmentKey: config.envKey,
          environmentName: config.envName,
        },
        warehouse,
        experiments,
        proposals: state.proposals,
        auditLog: state.auditLog,
        activeExperimentId: state.activeExperimentId ?? null,
      });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/v1/plans', async (req: Request, res: Response) => {
    try {
      const body = z
        .object({
          hypothesis: z.string().min(5),
          targetFile: z.string().optional(),
        })
        .parse(req.body);

      const generated = await generateExperimentPlan({
        hypothesis: body.hypothesis,
        targetFile: body.targetFile,
        rootDir,
      });

      const proposal = toolbox.proposeExperimentPlan({
        projectId: config.projectId || '1',
        envKey: config.envKey || 'local-env',
        plannerMode: generated.plannerMode,
        plan: generated.plan,
        codeDiffPreview: generated.codeDiffPreview,
      });

      res.status(201).json({
        proposal,
        plannerMode: generated.plannerMode,
        safetyChecks: generated.safetyChecks,
        targetFile: generated.targetFile,
      });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/v1/approvals/:id/approve', (req: Request, res: Response) => {
    try {
      const reviewer = typeof req.body?.reviewer === 'string' && req.body.reviewer.trim()
        ? req.body.reviewer.trim()
        : 'human-operator';
      const updated = store.approveProposal(String(req.params.id), reviewer);
      res.json({ proposal: updated });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/v1/approvals/:id/reject', (req: Request, res: Response) => {
    try {
      const reason = typeof req.body?.reason === 'string' && req.body.reason.trim()
        ? req.body.reason.trim()
        : 'Rejected by human operator';
      const updated = store.rejectProposal(String(req.params.id), reason, 'human-operator');
      res.json({ proposal: updated });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/v1/plans/:id/execute', async (req: Request, res: Response) => {
    try {
      const result = await toolbox.executeApprovedPlan(String(req.params.id));
      res.json({ ok: true, ...result });
    } catch (err) {
      if (err instanceof ApprovalRequiredError) {
        res.status(403).json({
          error: err.code,
          message: err.message,
          proposalId: err.proposalId,
          status: err.currentStatus,
        });
        return;
      }
      const status = err instanceof FlagsmithApiError ? err.status : 500;
      res.status(status).json({ error: (err as Error).message });
    }
  });

  app.post('/v1/experiments/:id/refresh', async (req: Request, res: Response) => {
    try {
      const experimentId = Number(req.params.id);
      const refreshed = await toolbox.refreshExperiment(experimentId, config.envKey);
      store.appendAudit('control-plane', 'REFRESH_EXPERIMENT', `Triggered Flagsmith refresh for experiment #${experimentId}`);
      res.json(refreshed);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.get('/v1/experiments/:id/evaluate', async (req: Request, res: Response) => {
    try {
      const experimentId = Number(req.params.id);
      const detail = await toolbox.getExperimentDetail(experimentId, config.envKey);
      const report = evaluateExperimentHealth({
        experiment: detail.experiment,
        exposuresPayload: detail.exposures?.payload ?? null,
        resultsPayload: detail.results?.payload ?? null,
        asOf: detail.results?.as_of ?? detail.exposures?.as_of ?? null,
      });

      const featureName =
        typeof detail.experiment.feature === 'object'
          ? detail.experiment.feature.name
          : 'checkout_estimator_flow';

      const cleanup = report.recommendedDecision
        ? generateStaleFlagCleanupDiff({
            featureName,
            winningDecision: report.recommendedDecision,
            winningVariantKey: report.recommendedVariantKey,
          })
        : null;

      res.json({
        experiment: detail.experiment,
        exposures: detail.exposures,
        results: detail.results,
        report,
        cleanup,
      });
    } catch (err) {
      const status = err instanceof FlagsmithApiError ? err.status : 500;
      res.status(status).json({ error: (err as Error).message });
    }
  });

  app.post('/v1/experiments/:id/propose-complete', async (req: Request, res: Response) => {
    try {
      const experimentId = Number(req.params.id);
      const detail = await toolbox.getExperimentDetail(experimentId, config.envKey);
      const report = evaluateExperimentHealth({
        experiment: detail.experiment,
        exposuresPayload: detail.exposures?.payload ?? null,
        resultsPayload: detail.results?.payload ?? null,
        asOf: detail.results?.as_of ?? detail.exposures?.as_of ?? null,
      });

      const requestedDecision = req.body?.rolloutDecision as 'variant' | 'control' | 'disable' | undefined;
      const decisionType = requestedDecision || report.recommendedDecision || 'control';
      const variantId =
        typeof req.body?.rolloutVariantId === 'number'
          ? req.body.rolloutVariantId
          : report.recommendedVariantId ?? undefined;

      const featureName =
        typeof detail.experiment.feature === 'object'
          ? detail.experiment.feature.name
          : 'checkout_estimator_flow';

      const cleanup = generateStaleFlagCleanupDiff({
        featureName,
        winningDecision: decisionType,
        winningVariantKey: report.recommendedVariantKey,
      });

      const proposal = toolbox.proposeRolloutDecision({
        envKey: config.envKey,
        experimentId,
        experimentName: detail.experiment.name,
        decision: {
          rollout_decision: decisionType,
          ...(decisionType === 'variant' && variantId ? { rollout_variant: variantId } : {}),
        },
        rationale:
          typeof req.body?.rationale === 'string' && req.body.rationale.trim()
            ? req.body.rationale.trim()
            : report.reasons.join(' ') || `Complete experiment #${experimentId} with ${decisionType}`,
        cleanupDiffPreview: cleanup.diff,
      });

      res.status(201).json({ proposal, report, cleanup });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/v1/experiments/:id/complete', async (req: Request, res: Response) => {
    try {
      const proposalId = String(req.body?.proposalId || '');
      if (!proposalId) {
        res.status(403).json({
          error: 'APPROVAL_REQUIRED',
          message: 'proposalId from a human-approved completion proposal is required.',
        });
        return;
      }
      const completed = await toolbox.completeApprovedExperiment(proposalId);
      res.json({ ok: true, experiment: completed });
    } catch (err) {
      if (err instanceof ApprovalRequiredError) {
        res.status(403).json({
          error: err.code,
          message: err.message,
          proposalId: err.proposalId,
          status: err.currentStatus,
        });
        return;
      }
      const status = err instanceof FlagsmithApiError ? err.status : 500;
      res.status(status).json({ error: (err as Error).message });
    }
  });

  app.post('/v1/simulate', async (req: Request, res: Response) => {
    try {
      const body = z
        .object({
          count: z.number().int().min(10).max(500).optional(),
          featureName: z.string().optional(),
          controlValue: z.string().optional(),
          simulateGuardrailSpike: z.boolean().optional(),
        })
        .parse(req.body || {});

      if (!config.envKey) {
        res.status(400).json({ error: 'FLAGSMITH_ENVIRONMENT_KEY is not configured. Run npm run bootstrap.' });
        return;
      }

      const summary = await simulateFn({
        apiUrl: config.apiUrl,
        eventsUrl: config.eventsUrl,
        environmentKey: config.envKey,
        featureName: body.featureName,
        controlValue: body.controlValue,
        count: body.count ?? 240,
        simulateGuardrailSpike: body.simulateGuardrailSpike,
      });

      store.appendAudit(
        'sdk-simulator',
        'SIMULATE_TRAFFIC',
        `Sent ${summary.totalIdentities} identities via @flagsmith/nodejs (${JSON.stringify(summary.byVariant)})`
      );
      res.json({ ok: true, summary });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  return app;
}

const isEntrypoint =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop() || '');

if (isEntrypoint && process.env.NODE_ENV !== 'test') {
  const rootDir = path.resolve(import.meta.dirname, '..', '..', '..');
  const runtime = resolveRuntimeConfig(rootDir);
  const client = new FlagsmithExpClient({ apiUrl: runtime.apiUrl, apiKey: runtime.apiKey });
  const store = new ProposalStore(path.join(rootDir, '.flagship-state.json'));
  const toolbox = new FlagshipToolbox({
    client,
    store,
    defaultProjectId: runtime.projectId,
    defaultEnvKey: runtime.envKey,
  });

  const app = createControlPlaneApp({
    rootDir,
    client,
    store,
    toolbox,
    config: {
      apiUrl: runtime.apiUrl,
      eventsUrl: runtime.eventsUrl,
      projectId: runtime.projectId,
      envKey: runtime.envKey,
      envName: runtime.envName,
    },
  });

  app.listen(runtime.port, () => {
    console.log(`[control-plane] Listening on http://localhost:${runtime.port} (Flagsmith=${runtime.apiUrl})`);
  });
}
