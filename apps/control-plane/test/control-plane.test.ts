import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { FlagsmithExpClient } from '@flagship/exp-client';
import { FlagshipToolbox, ProposalStore } from '@flagship/mcp';
import { createControlPlaneApp } from '../src/server.js';
import { generateStaleFlagCleanupDiff } from '../src/cleanup.js';

function startTestServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flagship-cp-test-'));
  const store = new ProposalStore(path.join(tmpDir, 'state.json'));
  let provisioned = 0;

  const mockClient = {
    getHealth: async () => ({ status: 200, data: 'OK' }),
    listWarehouseConnections: async () => [{ id: 1, warehouse_type: 'postgres', status: 'connected' }],
    listExperiments: async () => [],
    provisionAndStartExperiment: async () => {
      provisioned += 1;
      return {
        warehouse: { id: 1, warehouse_type: 'postgres', status: 'connected' },
        feature: { id: 42, name: 'checkout_estimator_flow', type: 'MULTIVARIATE', initial_value: 'static_tiers' },
        metrics: [],
        experiment: { id: 99, name: 'Test Exp', hypothesis: 'Test', status: 'running' },
      };
    },
  } as unknown as FlagsmithExpClient;

  const toolbox = new FlagshipToolbox({
    client: mockClient,
    store,
    defaultProjectId: '1',
    defaultEnvKey: 'env_local',
  });

  const app = createControlPlaneApp({
    rootDir: process.cwd(),
    client: mockClient,
    store,
    toolbox,
    config: {
      apiUrl: 'http://localhost:8000',
      eventsUrl: 'http://localhost:8000/api/',
      projectId: '1',
      envKey: 'env_local',
      envName: 'Development',
    },
  });

  return new Promise<{ server: http.Server; baseUrl: string; getProvisioned: () => number }>((resolve) => {
    const server = app.listen(0, () => {
      const addr = server.address() as { port: number };
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${addr.port}`,
        getProvisioned: () => provisioned,
      });
    });
  });
}

describe('Control Plane HITL & Cleanup API', () => {
  it('enforces HTTP 403 APPROVAL_REQUIRED until human approves plan', async () => {
    const ctx = await startTestServer();
    try {
      const createRes = await fetch(`${ctx.baseUrl}/v1/plans`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hypothesis: 'Interactive workload estimator lifts checkouts by 25% without increasing errors',
        }),
      });
      assert.equal(createRes.status, 201);
      const created = (await createRes.json()) as { proposal: { id: string; status: string } };
      assert.equal(created.proposal.status, 'pending');

      const blockedExec = await fetch(`${ctx.baseUrl}/v1/plans/${created.proposal.id}/execute`, {
        method: 'POST',
      });
      assert.equal(blockedExec.status, 403);
      assert.equal(ctx.getProvisioned(), 0);

      const approveRes = await fetch(`${ctx.baseUrl}/v1/approvals/${created.proposal.id}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reviewer: 'judge-tester' }),
      });
      assert.equal(approveRes.status, 200);

      const execRes = await fetch(`${ctx.baseUrl}/v1/plans/${created.proposal.id}/execute`, {
        method: 'POST',
      });
      assert.equal(execRes.status, 200);
      assert.equal(ctx.getProvisioned(), 1);
    } finally {
      ctx.server.close();
    }
  });

  it('generates clean stale-flag removal diff and CLI archive command', () => {
    const res = generateStaleFlagCleanupDiff({
      featureName: 'checkout_estimator_flow',
      winningDecision: 'variant',
      winningVariantKey: 'interactive_estimator',
    });
    assert.ok(res.diff.includes('interactive_estimator'));
    assert.ok(res.diff.includes('syncFlagAndExposure'));
    assert.equal(res.cliArchiveCommand, 'flagsmith feature update checkout_estimator_flow --archive');
  });
});
