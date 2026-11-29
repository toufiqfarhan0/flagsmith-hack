#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT_DIR, loadProjectEnv, getHostScopedApiKeyEnvName } from './env.mjs';

const args = new Set(process.argv.slice(2));
const prepareOnly = args.has('--prepare-only') || args.has('--no-dev');
const reseed = args.has('--seed');

function runNode(scriptRel, extraArgs = []) {
  const res = spawnSync('node', [scriptRel, ...extraArgs], {
    cwd: ROOT_DIR,
    stdio: 'inherit',
    env: process.env,
  });
  if (res.status !== 0) {
    process.exit(res.status || 1);
  }
}

function runNpm(npmArgs) {
  const isWin = process.platform === 'win32';
  const res = spawnSync(isWin ? 'npm.cmd' : 'npm', npmArgs, {
    cwd: ROOT_DIR,
    stdio: 'inherit',
    env: process.env,
    shell: isWin,
  });
  if (res.status !== 0) {
    process.exit(res.status || 1);
  }
}

async function seedIfNeeded() {
  loadProjectEnv();
  const apiUrl = (process.env.FLAGSMITH_API_URL || 'http://localhost:8000').replace(/\/+$/, '');
  const eventsUrl = (process.env.FLAGSMITH_EVENTS_URL || `${apiUrl}/api/`).replace(/\/+$/, '') + '/';
  const apiKey = process.env[getHostScopedApiKeyEnvName(apiUrl)] || process.env.FLAGSMITH_API_KEY || '';
  const projectId = process.env.FLAGSMITH_PROJECT_ID || '1';
  const envKey = process.env.FLAGSMITH_ENVIRONMENT_KEY || '';

  const { FlagsmithExpClient } = await import('../packages/flagsmith-exp-client/dist/index.js');
  const { FlagshipToolbox, ProposalStore } = await import('../packages/flagship-mcp/dist/index.js');
  const { generateStaleFlagCleanupDiff } = await import('../apps/control-plane/dist/cleanup.js');
  const { runSdkTrafficSimulation } = await import('../apps/control-plane/dist/simulator.js');

  const client = new FlagsmithExpClient({ apiUrl, apiKey });
  const experiments = await client.listExperiments(envKey);
  const store = new ProposalStore(path.join(ROOT_DIR, '.flagship-state.json'));
  const toolbox = new FlagshipToolbox({
    client,
    store,
    defaultProjectId: projectId,
    defaultEnvKey: envKey,
  });

  if (experiments.length > 0 && !reseed) {
    const latest = experiments[experiments.length - 1];
    store.setActiveExperimentId(latest.id);
    const hasPending = store.read().proposals.some((p) => p.status === 'pending');
    if (!hasPending) {
      await client.refreshExposures(envKey, latest.id);
      await client.refreshResults(envKey, latest.id);
      const detail = await client.getExperiment(envKey, latest.id);
      const mvOpts = typeof detail.feature === 'object' && detail.feature ? detail.feature.multivariate_options || [] : [];
      const winOpt = mvOpts.find((o) => o.key === 'interactive_estimator') || mvOpts[0];
      if (detail.status === 'running' && winOpt?.id) {
        const cleanup = generateStaleFlagCleanupDiff({
          featureName: typeof detail.feature === 'object' ? detail.feature.name : 'checkout_estimator_flow',
          winningDecision: 'variant',
          winningVariantKey: winOpt.key || 'interactive_estimator',
        });
        toolbox.proposeRolloutDecision({
          envKey,
          experimentId: detail.id,
          experimentName: detail.name,
          decision: { rollout_decision: 'variant', rollout_variant: winOpt.id },
          rationale: 'Demo cohort ready for human Gate #2 inspection (simulated 240-identity cohort + checkout_error check).',
          cleanupDiffPreview: cleanup.diff,
        });
      } else {
        toolbox.proposeExperimentPlan({
          projectId,
          envKey,
          plan: {
            experimentName: 'Interactive Workload Estimator vs Static Tiers',
            hypothesis:
              'Replacing static pricing tier cards with an interactive workload-to-cost estimator increases checkout_completed without raising checkout_error.',
            featureName: 'checkout_estimator_flow',
            featureDescription: 'Multivariate estimator test with checkout_error guardrail',
            controlValue: 'static_tiers',
            rolloutPercentage: 100,
            variants: [{ key: 'interactive_estimator', value: 'interactive_estimator', percentageAllocation: 50 }],
            goalMetric: {
              name: 'Checkout Completed',
              description: 'Occurrence of completed checkout',
              aggregation: 'occurrence',
              direction: 'up',
              event: 'checkout_completed',
              expectedDirection: 'increase',
            },
            secondaryMetrics: [],
            guardrailMetrics: [
              {
                name: 'Checkout Validation Error',
                description: 'Guardrail tracking checkout validation errors',
                aggregation: 'occurrence',
                direction: 'down',
                event: 'checkout_error',
                expectedDirection: 'not_increase',
              },
            ],
          },
        });
      }
    }
    return;
  }

  for (const exp of experiments) {
    const fName = typeof exp.feature === 'object' ? exp.feature?.name : '';
    if (fName === 'checkout_estimator_flow' && exp.status !== 'completed') {
      await client.completeExperiment(envKey, exp.id, { rollout_decision: 'control' });
    }
  }

  console.log('[demo] Clean Flagsmith environment detected — provisioning demo experiment and simulated cohort...');
  const prop = toolbox.proposeExperimentPlan({
    projectId,
    envKey,
    plannerMode: 'demo-seed',
    plan: {
      experimentName: 'Interactive Workload Estimator vs Static Tiers',
      hypothesis:
        'Replacing static pricing tier cards with an interactive workload-to-cost estimator increases checkout_completed without raising checkout_error.',
      featureName: 'checkout_estimator_flow',
      featureDescription: 'Multivariate estimator test with checkout_error guardrail',
      controlValue: 'static_tiers',
      rolloutPercentage: 100,
      variants: [{ key: 'interactive_estimator', value: 'interactive_estimator', percentageAllocation: 50 }],
      goalMetric: {
        name: 'Checkout Completed',
        description: 'Occurrence of completed checkout per unique visitor identity',
        aggregation: 'occurrence',
        direction: 'up',
        event: 'checkout_completed',
        expectedDirection: 'increase',
      },
      secondaryMetrics: [],
      guardrailMetrics: [
        {
          name: 'Checkout Validation Error',
          description: 'Guardrail tracking validation or provisioning errors during checkout',
          aggregation: 'occurrence',
          direction: 'down',
          event: 'checkout_error',
          expectedDirection: 'not_increase',
        },
      ],
    },
  });
  store.approveProposal(prop.id, 'demo-seed-operator');
  const exec = await toolbox.executeApprovedPlan(prop.id);

  await runSdkTrafficSimulation({
    apiUrl,
    eventsUrl,
    environmentKey: envKey,
    featureName: 'checkout_estimator_flow',
    controlValue: 'static_tiers',
    count: 240,
    cohortPrefix: `demo_${Date.now()}`,
  });

  await toolbox.refreshExperiment(exec.experiment.id, envKey);
  await new Promise((r) => setTimeout(r, 3500));

  const winOpt =
    exec.feature.multivariate_options?.find((o) => o.key === 'interactive_estimator') ||
    exec.feature.multivariate_options?.[0];
  const cleanup = generateStaleFlagCleanupDiff({
    featureName: 'checkout_estimator_flow',
    winningDecision: 'variant',
    winningVariantKey: winOpt?.key || 'interactive_estimator',
  });
  toolbox.proposeRolloutDecision({
    envKey,
    experimentId: exec.experiment.id,
    experimentName: exec.experiment.name,
    decision: {
      rollout_decision: 'variant',
      ...(winOpt?.id ? { rollout_variant: winOpt.id } : {}),
    },
    rationale: 'Demo cohort ready for human Gate #2 inspection (simulated 240-identity cohort + checkout_error check).',
    cleanupDiffPreview: cleanup.diff,
  });
}

console.log('[demo] 1/3 Bootstrapping self-hosted Flagsmith Docker, Postgres warehouse, and CLI...');
runNode('scripts/bootstrap.mjs');

const requiredDists = [
  'packages/flagsmith-exp-client/dist/index.js',
  'packages/flagship-mcp/dist/index.js',
  'packages/flagship-inspector/dist/index.js',
  'apps/control-plane/dist/server.js',
  'apps/web/dist/index.html',
];
if (requiredDists.some((rel) => !fs.existsSync(path.join(ROOT_DIR, rel)))) {
  console.log('[demo] 2/3 Building workspace packages...');
  runNpm(['run', 'build']);
} else {
  console.log('[demo] 2/3 Workspace dist artifacts present.');
}

console.log('[demo] 3/3 Checking seeded experiments & HITL approval queue...');
await seedIfNeeded();

console.log('\n=== FLAGSHIP DEMO READY ===');
console.log('  Landing Overview:              http://localhost:5173');
console.log('  Checkout Workbench (Live SDK): http://localhost:5173/workbench');
console.log('  HITL Autopilot & Guardrails:   http://localhost:5173/autopilot');
console.log('  Verified Judge Scorecard:      http://localhost:5173/verified');
console.log('  Control Plane Health API:      http://localhost:4041/health');
console.log('  Self-Hosted Flagsmith UI:      http://localhost:8000');
console.log('  Note: Seeded experiment stats use a deterministic simulated cohort (240 identities) with an injected effect size.');
console.log('===========================\n');

if (!prepareOnly) {
  runNode('scripts/dev.mjs');
}
