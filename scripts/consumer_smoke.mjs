#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT_DIR } from './env.mjs';

const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function runNpm(args, cwd) {
  const res = spawnSync(npmCmd, args, {
    cwd,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    timeout: 120_000,
  });
  if (res.status !== 0) {
    throw new Error(`npm ${args.join(' ')} failed (${res.status}):\n${res.stdout}\n${res.stderr}`);
  }
  return (res.stdout || '').trim();
}

async function main() {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'flagship-consumer-smoke-'));
  const packDir = path.join(tmpRoot, 'packs');
  const consumerDir = path.join(tmpRoot, 'consumer');
  fs.mkdirSync(packDir, { recursive: true });
  fs.mkdirSync(consumerDir, { recursive: true });

  try {
    console.log('[smoke:consumer] Packing @flagship/exp-client, @flagship/mcp, @flagship/inspector...');
    runNpm(['pack', '-w', '@flagship/exp-client', '-w', '@flagship/mcp', '-w', '@flagship/inspector', '--pack-destination', packDir], ROOT_DIR);

    const tarballs = fs
      .readdirSync(packDir)
      .filter((f) => f.endsWith('.tgz'))
      .sort()
      .map((f) => path.join(packDir, f));
    assert.equal(tarballs.length, 3, `Expected 3 packed tarballs, got ${tarballs.length}`);

    fs.writeFileSync(
      path.join(consumerDir, 'package.json'),
      JSON.stringify({ name: 'flagship-consumer-smoke', version: '0.0.1', private: true, type: 'module' }, null, 2)
    );

    console.log('[smoke:consumer] Installing packed tarballs into isolated consumer dir...');
    runNpm(['install', '--no-audit', '--no-fund', '--prefer-offline', ...tarballs, 'react@^19.0.0'], consumerDir);

    // (a) Verify @flagship/exp-client evaluator on sparse-baseline guardrail and clean-winner fixtures
    const checkScript = `
import assert from 'node:assert/strict';
import { evaluateExperimentHealth } from '@flagship/exp-client';
import { FlagShipInspector } from '@flagship/inspector';

assert.equal(typeof FlagShipInspector, 'function', 'FlagShipInspector export must be a function component');

const baseExperiment = {
  id: 1,
  name: 'Checkout Estimator A/B',
  hypothesis: 'Interactive estimator lifts checkouts',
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
      { id: 101, type: 'unicode', string_value: 'interactive_estimator', integer_value: null, boolean_value: null, default_percentage_allocation: 50, key: 'interactive_estimator' }
    ]
  },
  metrics: [
    { id: 11, metric: 201, metric_name: 'Checkout Completed', aggregation: 'occurrence', direction: 'up', expected_direction: 'increase' },
    { id: 12, metric: 202, metric_name: 'Checkout Validation Error', aggregation: 'occurrence', direction: 'down', expected_direction: 'not_increase' }
  ]
};

const sparseGuardrail = evaluateExperimentHealth({
  experiment: baseExperiment,
  exposuresPayload: { excluded_identities: 0 },
  resultsPayload: {
    srm_p_value: null,
    metrics: [
      { metric_id: 201, variants: { control: { n: 101, sum: 22, sum_squares: 22 }, interactive_estimator: { n: 79, sum: 20, sum_squares: 20 } }, inference: { control: null, interactive_estimator: { lift: 0.16, ci_low: -0.45, ci_high: 0.78, chance_to_win: 0.7 } } },
      { metric_id: 202, variants: { control: { n: 101, sum: 0, sum_squares: 0 }, interactive_estimator: { n: 79, sum: 25, sum_squares: 25 } }, inference: { control: null, interactive_estimator: null } }
    ]
  }
});
assert.equal(sparseGuardrail.verdict, 'guardrail_tripped');
assert.equal(sparseGuardrail.recommendedDecision, 'control');

const cleanWinner = evaluateExperimentHealth({
  experiment: baseExperiment,
  exposuresPayload: { excluded_identities: 0 },
  resultsPayload: {
    srm_p_value: 0.91,
    metrics: [
      { metric_id: 201, variants: { control: { n: 120, sum: 26, sum_squares: 26 }, interactive_estimator: { n: 120, sum: 58, sum_squares: 58 } }, inference: { control: null, interactive_estimator: { lift: 1.23, ci_low: 0.55, ci_high: 1.91, chance_to_win: 0.998 } } },
      { metric_id: 202, variants: { control: { n: 120, sum: 3, sum_squares: 3 }, interactive_estimator: { n: 120, sum: 2, sum_squares: 2 } }, inference: { control: null, interactive_estimator: { lift: -0.33, ci_low: -1.1, ci_high: 0.44, chance_to_win: 0.68 } } }
    ]
  }
});
assert.equal(cleanWinner.verdict, 'ready_to_ship');
assert.equal(cleanWinner.recommendedDecision, 'variant');
console.log(JSON.stringify({ sparseVerdict: sparseGuardrail.verdict, winnerVerdict: cleanWinner.verdict, inspectorType: typeof FlagShipInspector }));
`;
    fs.writeFileSync(path.join(consumerDir, 'verify.mjs'), checkScript);
    const verifyOut = execFileSync('node', ['verify.mjs'], { cwd: consumerDir, encoding: 'utf8' }).trim();
    console.log('[smoke:consumer] Package import & evaluator check:', verifyOut);

    // (b) Spawn installed flagship-mcp bin over stdio and verify 14 tools
    const mcpBin = path.join(consumerDir, 'node_modules', '.bin', process.platform === 'win32' ? 'flagship-mcp.cmd' : 'flagship-mcp');
    assert.ok(fs.existsSync(mcpBin), `Installed MCP bin missing at ${mcpBin}`);
    const reqs = [
      JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'consumer-smoke', version: '1.0' } } }),
      JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
      JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }),
    ].join('\n') + '\n';
    const mcpRes = spawnSync(mcpBin, [], {
      cwd: consumerDir,
      input: reqs,
      encoding: 'utf8',
      shell: process.platform === 'win32',
      timeout: 15_000,
    });
    assert.equal(mcpRes.status, 0, `flagship-mcp exited ${mcpRes.status}: ${mcpRes.stderr}`);
    assert.ok(mcpRes.stdout.trim().length > 0, `flagship-mcp produced empty stdout (stderr: ${mcpRes.stderr})`);
    const listResp = mcpRes.stdout
      .trim()
      .split(/\r?\n/)
      .map((line) => JSON.parse(line))
      .find((m) => m.id === 2);
    const toolCount = listResp?.result?.tools?.length ?? 0;
    assert.equal(toolCount, 14, `Expected 14 MCP tools from installed flagship-mcp bin, got ${toolCount}`);
    console.log(`[smoke:consumer] Installed flagship-mcp bin tools/list count: ${toolCount}`);
    console.log('[smoke:consumer] ALL CONSUMER TARBALL CHECKS PASSED.');
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('[smoke:consumer] FAILED:', err);
  process.exit(1);
});
