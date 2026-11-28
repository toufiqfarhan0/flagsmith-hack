#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT_DIR, loadProjectEnv, getHostScopedApiKeyEnvName } from './env.mjs';

loadProjectEnv();

const API_URL = (process.env.FLAGSMITH_API_URL || 'http://localhost:8000').replace(/\/+$/, '');
const SCOPED_KEY = getHostScopedApiKeyEnvName(API_URL);
const API_KEY = process.env[SCOPED_KEY] || process.env.FLAGSMITH_API_KEY || '';
const ENV_KEY = process.env.FLAGSMITH_ENVIRONMENT_KEY || '';

if (!API_KEY || !ENV_KEY) {
  console.error('[measure_tokens] Missing Flagsmith credentials in environment.');
  process.exit(1);
}

let encodeFn = null;
let tokenizerKind = 'chars/4';
try {
  const tok = await import('gpt-tokenizer/encoding/o200k_base');
  if (typeof tok.encode === 'function') {
    encodeFn = tok.encode;
    tokenizerKind = 'o200k_base';
  }
} catch (err) {
  console.warn('[measure_tokens] gpt-tokenizer unavailable, falling back to chars/4:', err instanceof Error ? err.message : String(err));
}

function measureText(text) {
  const chars = text.length;
  const estCharsDiv4 = Math.ceil(chars / 4);
  const o200kTokens = encodeFn ? encodeFn(text).length : null;
  return { chars, estCharsDiv4, o200kTokens };
}

function resolveTools() {
  const goBinDir = path.join(os.homedir(), 'go', 'bin');
  const envPath = `${goBinDir}${path.delimiter}${process.env.PATH || ''}`;
  let cliBin = null;
  for (const bin of ['flagsmith', 'flagsmith-cli']) {
    if (spawnSync(bin, ['--version'], { env: { ...process.env, PATH: envPath }, encoding: 'utf8' }).status === 0) {
      cliBin = bin;
      break;
    }
  }
  if (!cliBin) throw new Error('Flagsmith CLI binary not found.');

  let bashBin = null;
  for (const sh of ['bash', 'C:\\Program Files\\Git\\bin\\bash.exe']) {
    if (spawnSync(sh, ['--version'], { env: { ...process.env, PATH: envPath }, encoding: 'utf8' }).status === 0) {
      bashBin = sh;
      break;
    }
  }
  if (!bashBin) throw new Error('POSIX bash not found.');
  return { cliBin, bashBin, envPath };
}

function main() {
  const latestPath = path.join(ROOT_DIR, 'docs', 'e2e-runs', 'latest-e2e.json');
  const latest = JSON.parse(fs.readFileSync(latestPath, 'utf8'));
  const expId = latest.experimentId;
  const featureName = latest.featureName || 'checkout_estimator_flow';

  const { cliBin, bashBin, envPath } = resolveTools();
  const childEnv = {
    ...process.env,
    PATH: envPath,
    FLAGSMITH_API_URL: API_URL,
    [SCOPED_KEY]: API_KEY,
    FLAGSMITH_CLI_BIN: cliBin,
    FLAGSMITH_ENVIRONMENT: ENV_KEY,
  };

  const runCli = (args) => {
    const r = spawnSync(cliBin, args, { cwd: ROOT_DIR, env: childEnv, encoding: 'utf8', timeout: 20_000 });
    if (r.status !== 0) {
      throw new Error(`${cliBin} ${args.join(' ')} failed (${r.status}): ${r.stderr}`);
    }
    return r.stdout.trim();
  };

  const runCompact = (shArgs) => {
    const r = spawnSync(
      bashBin,
      ['.agents/skills/flagsmith-experiment-shipper/scripts/exp_compact.sh', ...shArgs],
      { cwd: ROOT_DIR, env: childEnv, encoding: 'utf8', timeout: 20_000 }
    );
    if (r.status !== 0) {
      throw new Error(`exp_compact.sh ${shArgs.join(' ')} failed (${r.status}): ${r.stderr}`);
    }
    return r.stdout.trim();
  };

  const skillMdPath = path.join(ROOT_DIR, '.agents', 'skills', 'flagsmith-experiment-shipper', 'SKILL.md');
  const provisionMdPath = path.join(ROOT_DIR, '.agents', 'skills', 'flagsmith-experiment-shipper', 'references', 'provision.md');

  const skillText = fs.readFileSync(skillMdPath, 'utf8');
  const provisionText = fs.readFileSync(provisionMdPath, 'utf8');

  const rawStages = [
    {
      stage: '1_warehouse_check',
      raw: runCli(['api', `api/v1/environments/${ENV_KEY}/warehouse-connections/`]),
      compact: runCompact(['warehouse', ENV_KEY]),
    },
    {
      stage: '2_idempotency_features',
      raw: runCli(['feature', 'list', '--json']),
      compact: runCompact(['features']),
    },
    {
      stage: '3_idempotency_metrics',
      raw: runCli(['api', `api/v1/environments/${ENV_KEY}/experiment-metrics/`]),
      compact: runCompact(['metrics', ENV_KEY]),
    },
    {
      stage: '4_experiment_eval_and_results',
      raw:
        runCli(['api', `api/v1/environments/${ENV_KEY}/experiments/${expId}/`]) +
        '\n' +
        runCli(['api', `api/v1/environments/${ENV_KEY}/experiments/${expId}/results/`]),
      compact: runCompact(['eval', ENV_KEY, String(expId)]),
    },
    {
      stage: '5_post_rollout_verify',
      raw: runCli(['evaluate', featureName, '--identity', 'verify_post_rollout', '--json']),
      compact: runCompact(['verify', featureName, 'verify_post_rollout']),
    },
  ];

  const stageResults = rawStages.map((s) => {
    const rawM = measureText(s.raw);
    const compactM = measureText(s.compact);
    const pctChars = Number((((rawM.chars - compactM.chars) / Math.max(1, rawM.chars)) * 100).toFixed(1));
    const pctTok =
      rawM.o200kTokens && compactM.o200kTokens !== null
        ? Number((((rawM.o200kTokens - compactM.o200kTokens) / Math.max(1, rawM.o200kTokens)) * 100).toFixed(1))
        : null;
    return {
      stage: s.stage,
      raw: rawM,
      compact: compactM,
      charReductionPct: pctChars,
      o200kReductionPct: pctTok,
    };
  });

  const totalRawChars = stageResults.reduce((a, b) => a + b.raw.chars, 0);
  const totalCompactChars = stageResults.reduce((a, b) => a + b.compact.chars, 0);
  const totalRawEst = stageResults.reduce((a, b) => a + b.raw.estCharsDiv4, 0);
  const totalCompactEst = stageResults.reduce((a, b) => a + b.compact.estCharsDiv4, 0);
  const totalRawO200k = encodeFn ? stageResults.reduce((a, b) => a + (b.raw.o200kTokens || 0), 0) : null;
  const totalCompactO200k = encodeFn ? stageResults.reduce((a, b) => a + (b.compact.o200kTokens || 0), 0) : null;

  const skillFiles = {
    skillMd: {
      lines: skillText.trimEnd().split(/\r?\n/).length,
      ...measureText(skillText),
    },
    provisionMd: {
      lines: provisionText.trimEnd().split(/\r?\n/).length,
      ...measureText(provisionText),
    },
  };

  const cliOutputPayload = {
    totalRawChars,
    totalCompactChars,
    charReductionPct: Number((((totalRawChars - totalCompactChars) / Math.max(1, totalRawChars)) * 100).toFixed(1)),
    totalRawEstCharsDiv4: totalRawEst,
    totalCompactEstCharsDiv4: totalCompactEst,
    totalRawO200kTokens: totalRawO200k,
    totalCompactO200kTokens: totalCompactO200k,
    o200kReductionPct:
      totalRawO200k && totalCompactO200k !== null
        ? Number((((totalRawO200k - totalCompactO200k) / Math.max(1, totalRawO200k)) * 100).toFixed(1))
        : null,
  };

  const result = {
    timestamp: new Date().toISOString(),
    flagsmithApiUrl: API_URL,
    experimentId: expId,
    tokenizer: tokenizerKind,
    disclaimer: "o200k_base tokenizer, not Claude's tokenizer; per-run CLI output only; excludes agent reasoning",
    skillFiles,
    cliOutputPayload,
    stages: stageResults,
  };

  const outPath = path.join(ROOT_DIR, 'docs', 'e2e-runs', 'skill-token-measure.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result, null, 2));
}

main();
