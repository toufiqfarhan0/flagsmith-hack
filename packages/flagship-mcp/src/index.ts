#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { ExperimentPlanInputSchema, FlagsmithExpClient } from '@flagship/exp-client';
import { ApprovalRequiredError, ProposalStore } from './approvals.js';
import { FlagshipToolbox } from './tools.js';

export * from './approvals.js';
export * from './tools.js';

function loadLocalEnvDefaults(cwd: string) {
  for (const rel of ['.env', '.env.local', 'infra/flagsmith.env']) {
    const file = path.join(cwd, rel);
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

function resolveMasterKey(apiUrl: string): string {
  try {
    const u = new URL(apiUrl);
    const scoped = `FLAGSMITH_API_KEY_${u.host.replace(/[^a-zA-Z0-9]/g, (c) => (c === '-' ? '__' : '_'))}`;
    if (process.env[scoped]) return process.env[scoped]!;
  } catch {
    // ignore malformed URL
  }
  return process.env.FLAGSMITH_API_KEY || '';
}

function asJsonContent(data: unknown, isError = false) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
    isError,
  };
}

export function createFlagshipMcpServer(toolbox: FlagshipToolbox) {
  const server = new McpServer({
    name: 'flagship-mcp',
    version: '1.0.0',
  });

  server.tool(
    'flagsmith_check_warehouse',
    'Verify whether the Flagsmith environment has a connected experimentation warehouse',
    { envKey: z.string().optional() },
    async ({ envKey }) => asJsonContent(await toolbox.checkWarehouse(envKey))
  );

  server.tool(
    'flagsmith_list_experiments',
    'List experiments in the target Flagsmith environment',
    { envKey: z.string().optional() },
    async ({ envKey }) => asJsonContent(await toolbox.listExperiments(envKey))
  );

  server.tool(
    'flagsmith_get_experiment',
    'Get detailed status, exposures, and Bayesian results for a Flagsmith experiment',
    { experimentId: z.number().int().positive(), envKey: z.string().optional() },
    async ({ experimentId, envKey }) => asJsonContent(await toolbox.getExperimentDetail(experimentId, envKey))
  );

  server.tool(
    'flagsmith_diagnose_experiment_health',
    'Evaluate statistical sample floors (50/5/100), SRM, not_increase guardrails, and win probability',
    { experimentId: z.number().int().positive(), envKey: z.string().optional() },
    async ({ experimentId, envKey }) => asJsonContent(await toolbox.diagnoseExperimentHealth(experimentId, envKey))
  );

  server.tool(
    'flagsmith_refresh_experiment',
    'Trigger Flagsmith exposures/refresh and results/refresh (respects 5-min throttle)',
    { experimentId: z.number().int().positive(), envKey: z.string().optional() },
    async ({ experimentId, envKey }) => asJsonContent(await toolbox.refreshExperiment(experimentId, envKey))
  );

  server.tool(
    'flagsmith_get_approval_status',
    'Check if a human has approved or rejected a pending proposalId in the Control Plane',
    { proposalId: z.string().min(1) },
    async ({ proposalId }) => {
      const rec = toolbox.getApprovalStatus(proposalId);
      return rec
        ? asJsonContent(rec)
        : asJsonContent({ error: `Proposal ${proposalId} not found` }, true);
    }
  );

  server.tool(
    'flagsmith_propose_experiment_plan',
    'Validate and queue an experiment provisioning plan for explicit human approval (does NOT mutate Flagsmith)',
    {
      projectId: z.union([z.string(), z.number()]).optional(),
      envKey: z.string().optional(),
      plannerMode: z.string().optional(),
      plan: ExperimentPlanInputSchema,
      codeDiffPreview: z.string().optional(),
    },
    async (args) => asJsonContent(toolbox.proposeExperimentPlan({ ...args, plannerMode: args.plannerMode || 'mcp-agent' }))
  );

  server.tool(
    'flagsmith_execute_approved_plan',
    'Create keyed multivariate flag, metrics, and start experiment ONLY after human approval',
    { proposalId: z.string().min(1) },
    async ({ proposalId }) => {
      try {
        return asJsonContent(await toolbox.executeApprovedPlan(proposalId));
      } catch (err) {
        if (err instanceof ApprovalRequiredError) {
          return asJsonContent({ error: err.code, message: err.message, proposalId: err.proposalId, status: err.currentStatus }, true);
        }
        return asJsonContent({ error: (err as Error).message }, true);
      }
    }
  );

  server.tool(
    'flagsmith_propose_rollout_decision',
    'Propose completing an experiment with variant/control/disable rollout for explicit human approval',
    {
      envKey: z.string().optional(),
      experimentId: z.number().int().positive(),
      experimentName: z.string().min(1),
      rolloutDecision: z.enum(['variant', 'control', 'disable']),
      rolloutVariantId: z.number().int().positive().optional(),
      rationale: z.string().min(5),
      cleanupDiffPreview: z.string().optional(),
    },
    async ({ envKey, experimentId, experimentName, rolloutDecision, rolloutVariantId, rationale, cleanupDiffPreview }) => {
      return asJsonContent(
        toolbox.proposeRolloutDecision({
          envKey,
          experimentId,
          experimentName,
          decision: {
            rollout_decision: rolloutDecision,
            ...(rolloutVariantId !== undefined ? { rollout_variant: rolloutVariantId } : {}),
          },
          rationale,
          cleanupDiffPreview,
        })
      );
    }
  );

  server.tool(
    'flagsmith_complete_experiment',
    'Complete a running Flagsmith experiment and roll out the decision ONLY after human approval',
    { proposalId: z.string().min(1) },
    async ({ proposalId }) => {
      try {
        return asJsonContent(await toolbox.completeApprovedExperiment(proposalId));
      } catch (err) {
        if (err instanceof ApprovalRequiredError) {
          return asJsonContent({ error: err.code, message: err.message, proposalId: err.proposalId, status: err.currentStatus }, true);
        }
        return asJsonContent({ error: (err as Error).message }, true);
      }
    }
  );

  server.tool(
    'flagsmith_propose_pause_experiment',
    'Propose pausing a running Flagsmith experiment (requires human approval)',
    {
      envKey: z.string().optional(),
      experimentId: z.number().int().positive(),
      reason: z.string().min(3),
    },
    async (args) => asJsonContent(toolbox.proposePauseExperiment(args))
  );

  server.tool(
    'flagsmith_pause_experiment',
    'Pause a running Flagsmith experiment ONLY after human approval',
    { proposalId: z.string().min(1) },
    async ({ proposalId }) => {
      try {
        return asJsonContent(await toolbox.pauseApprovedExperiment(proposalId));
      } catch (err) {
        if (err instanceof ApprovalRequiredError) {
          return asJsonContent({ error: err.code, message: err.message, proposalId: err.proposalId, status: err.currentStatus }, true);
        }
        return asJsonContent({ error: (err as Error).message }, true);
      }
    }
  );

  server.tool(
    'flagsmith_propose_rollout_update',
    'Propose changing traffic rollout % or variant weights on a live experiment (requires human approval)',
    {
      envKey: z.string().optional(),
      experimentId: z.number().int().positive(),
      rolloutPercentage: z.number().min(0).max(100),
      controlValue: z.string().min(1),
      variants: z.array(z.object({ optionId: z.number().int().positive(), percentageAllocation: z.number().min(0).max(100) })).min(1),
    },
    async (args) => asJsonContent(toolbox.proposeRolloutUpdate(args))
  );

  server.tool(
    'flagsmith_update_experiment_rollout',
    'Apply an approved rollout percentage / split update to a Flagsmith experiment',
    { proposalId: z.string().min(1) },
    async ({ proposalId }) => {
      try {
        return asJsonContent(await toolbox.executeApprovedRolloutUpdate(proposalId));
      } catch (err) {
        if (err instanceof ApprovalRequiredError) {
          return asJsonContent({ error: err.code, message: err.message, proposalId: err.proposalId, status: err.currentStatus }, true);
        }
        return asJsonContent({ error: (err as Error).message }, true);
      }
    }
  );

  return server;
}

const isEntrypoint = (() => {
  if (typeof process === 'undefined' || !process.argv[1]) return false;
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isEntrypoint && process.env.NODE_ENV !== 'test') {
  loadLocalEnvDefaults(process.cwd());
  const apiUrl = process.env.FLAGSMITH_API_URL || 'http://localhost:8000';
  const apiKey = resolveMasterKey(apiUrl);
  const client = new FlagsmithExpClient({ apiUrl, apiKey });
  const store = new ProposalStore();
  const toolbox = new FlagshipToolbox({
    client,
    store,
    defaultProjectId: process.env.FLAGSMITH_PROJECT_ID,
    defaultEnvKey: process.env.FLAGSMITH_ENVIRONMENT_KEY,
  });

  const server = createFlagshipMcpServer(toolbox);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
