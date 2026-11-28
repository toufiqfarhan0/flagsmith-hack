import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FlagsmithExpClient } from '@flagship/exp-client';
import { ApprovalRequiredError, FlagshipToolbox, ProposalStore } from '../src/index.js';

function createTempStore() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flagship-mcp-test-'));
  return new ProposalStore(path.join(dir, 'state.json'));
}

describe('FlagshipToolbox HITL approval gates', () => {
  it('blocks executing an experiment plan until a human explicitly approves it', async () => {
    const store = createTempStore();
    let provisionedCalled = false;
    const mockClient = {
      provisionAndStartExperiment: async () => {
        provisionedCalled = true;
        return { experiment: { id: 9, status: 'running' }, feature: { id: 5 }, metrics: [] };
      },
    } as unknown as FlagsmithExpClient;

    const toolbox = new FlagshipToolbox({
      client: mockClient,
      store,
      defaultProjectId: '1',
      defaultEnvKey: 'env_dev',
    });

    const proposal = toolbox.proposeExperimentPlan({
      plan: {
        experimentName: 'Checkout Estimator A/B',
        hypothesis: 'Interactive estimator lifts checkout completion by 20%',
        featureName: 'checkout_estimator_flow',
        controlValue: 'static_tiers',
        rolloutPercentage: 100,
        variants: [{ key: 'interactive_estimator', value: 'interactive_estimator', percentageAllocation: 50 }],
        goalMetric: {
          name: 'Checkout Completed',
          aggregation: 'occurrence',
          direction: 'up',
          event: 'checkout_completed',
          expectedDirection: 'increase',
        },
        secondaryMetrics: [],
        guardrailMetrics: [
          {
            name: 'Checkout Error',
            aggregation: 'occurrence',
            direction: 'down',
            event: 'checkout_error',
            expectedDirection: 'not_increase',
          },
        ],
      },
    });

    assert.equal(proposal.status, 'pending');
    assert.ok(proposal.summary.length > 0 && proposal.dryRun && proposal.rollback);
    assert.equal(proposal.dryRun.mutatesFlagsmith, false);
    await assert.rejects(
      () => toolbox.executeApprovedPlan(proposal.id),
      (err: unknown) => err instanceof ApprovalRequiredError && err.code === 'APPROVAL_REQUIRED'
    );
    assert.equal(provisionedCalled, false);

    store.approveProposal(proposal.id, 'tester');
    const result = await toolbox.executeApprovedPlan(proposal.id);
    assert.equal(provisionedCalled, true);
    assert.equal(result.experiment.id, 9);
    assert.equal(store.getProposal(proposal.id)?.status, 'executed');
  });

  it('blocks completing an experiment when rejected or still pending', async () => {
    const store = createTempStore();
    let completeCalled = false;
    const mockClient = {
      completeExperiment: async () => {
        completeCalled = true;
        return { id: 7, status: 'completed', rollout_decision: 'variant' };
      },
    } as unknown as FlagsmithExpClient;

    const toolbox = new FlagshipToolbox({
      client: mockClient,
      store,
      defaultProjectId: '1',
      defaultEnvKey: 'env_dev',
    });

    const proposal = toolbox.proposeRolloutDecision({
      experimentId: 7,
      experimentName: 'Checkout Estimator A/B',
      decision: { rollout_decision: 'variant', rollout_variant: 101 },
      rationale: '98% Bayesian chance to win with clean guardrails',
    });
    assert.ok(proposal.summary.length > 0 && proposal.dryRun && proposal.rollback);
    assert.equal(proposal.dryRun.mutatesFlagsmith, false);

    store.rejectProposal(proposal.id, 'Need 24h more data', 'reviewer');
    await assert.rejects(
      () => toolbox.completeApprovedExperiment(proposal.id),
      (err: unknown) => err instanceof ApprovalRequiredError && err.currentStatus === 'rejected'
    );
    assert.equal(completeCalled, false);
  });

  it('enforces HITL gate on pauseExperiment and updateExperimentRollout', async () => {
    const store = createTempStore();
    let pausedCount = 0;
    let rolloutCount = 0;
    const mockClient = {
      pauseExperiment: async (_env: string, id: number) => {
        pausedCount += 1;
        return { id, status: 'paused' };
      },
      updateExperimentRollout: async (_env: string, id: number) => {
        rolloutCount += 1;
        return { id, status: 'running' };
      },
    } as unknown as FlagsmithExpClient;

    const toolbox = new FlagshipToolbox({
      client: mockClient,
      store,
      defaultProjectId: '1',
      defaultEnvKey: 'env_dev',
    });

    const pauseProp = toolbox.proposePauseExperiment({ experimentId: 5, reason: 'Manual inspection' });
    assert.ok(pauseProp.summary.length > 0 && pauseProp.dryRun && pauseProp.rollback);
    await assert.rejects(() => toolbox.pauseApprovedExperiment(pauseProp.id), ApprovalRequiredError);
    assert.equal(pausedCount, 0);
    store.approveProposal(pauseProp.id, 'tester');
    await toolbox.pauseApprovedExperiment(pauseProp.id);
    assert.equal(pausedCount, 1);

    const rolloutProp = toolbox.proposeRolloutUpdate({
      experimentId: 5,
      rolloutPercentage: 50,
      controlValue: 'static_tiers',
      variants: [{ optionId: 101, percentageAllocation: 50 }],
    });
    assert.ok(rolloutProp.summary.length > 0 && rolloutProp.dryRun && rolloutProp.rollback);
    await assert.rejects(() => toolbox.executeApprovedRolloutUpdate(rolloutProp.id), ApprovalRequiredError);
    assert.equal(rolloutCount, 0);
    store.approveProposal(rolloutProp.id, 'tester');
    await toolbox.executeApprovedRolloutUpdate(rolloutProp.id);
    assert.equal(rolloutCount, 1);
  });
});
