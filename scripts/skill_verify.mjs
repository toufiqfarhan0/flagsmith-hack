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
const PROJECT_ID = process.env.FLAGSMITH_PROJECT_ID || '1';
const ORG_ID = process.env.FLAGSMITH_ORG_ID || '1';

if (!API_KEY) {
  console.error('[skill:verify] Missing Flagsmith Master API key in environment.');
  process.exit(1);
}

function resolveCliBin() {
  const goBinDir = path.join(os.homedir(), 'go', 'bin');
  const testEnv = {
    ...process.env,
    PATH: `${goBinDir}${path.delimiter}${process.env.PATH || ''}`,
  };
  for (const bin of ['flagsmith', 'flagsmith-cli']) {
    if (spawnSync(bin, ['--version'], { env: testEnv, encoding: 'utf8' }).status === 0) {
      return { bin, envPath: testEnv.PATH };
    }
  }
  throw new Error('Flagsmith CLI v2 binary (`flagsmith` / `flagsmith-cli`) not found.');
}

function resolveBashBin(envPath) {
  const candidates = ['bash'];
  if (process.platform === 'win32') {
    candidates.push('C:\\Program Files\\Git\\bin\\bash.exe');
  }
  for (const sh of candidates) {
    if (spawnSync(sh, ['--version'], { env: { ...process.env, PATH: envPath }, encoding: 'utf8' }).status === 0) {
      return sh;
    }
  }
  return null;
}

function redactCommand(cmd, envKey) {
  return envKey ? cmd.split(envKey).join('<ENV_KEY>') : cmd;
}

function printTable(rows) {
  const header = ['step', 'command', 'exit', 'status'];
  const widths = [
    Math.max(header[0].length, ...rows.map((r) => r.step.length)),
    Math.min(72, Math.max(header[1].length, ...rows.map((r) => r.command.length))),
    Math.max(header[2].length, ...rows.map((r) => String(r.exit).length)),
    Math.max(header[3].length, ...rows.map((r) => r.status.length)),
  ];
  const fmt = (cols) =>
    `${cols[0].padEnd(widths[0])} | ${cols[1].slice(0, 72).padEnd(widths[1])} | ${String(cols[2]).padEnd(widths[2])} | ${cols[3].padEnd(widths[3])}`;
  console.log(fmt(header));
  console.log(widths.map((w) => '-'.repeat(w)).join('-+-'));
  for (const r of rows) {
    console.log(fmt([r.step, r.command, r.exit, r.status]));
  }
}

async function main() {
  const { bin: cliBin, envPath } = resolveCliBin();
  const bashBin = resolveBashBin(envPath);
  if (!bashBin) {
    throw new Error('POSIX bash/sh is required to run exp_compact.sh.');
  }

  const ts = Date.now();
  const throwEnvName = `zz-skillverify-${ts}`;
  const flagName = `zz_skillverify_${ts}`;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flagship-skillverify-'));
  const tmpConfigPath = path.join(tmpDir, 'flagsmith.json');

  const writeTempConfig = (envKey = '') => {
    fs.writeFileSync(
      tmpConfigPath,
      JSON.stringify(
        {
          organisation: Number(ORG_ID) || ORG_ID,
          project: Number(PROJECT_ID) || PROJECT_ID,
          ...(envKey ? { environment: envKey } : {}),
          apiUrl: API_URL,
        },
        null,
        2
      )
    );
  };
  writeTempConfig('');

  let throwEnvKey = '';
  let featureCreated = false;
  let envCreated = false;
  const steps = [];

  const runCli = (step, displayCmd, args, { input, currentEnvKey = '' } = {}) => {
    const childEnv = {
      ...process.env,
      PATH: envPath,
      FLAGSMITH_API_URL: API_URL,
      [SCOPED_KEY]: API_KEY,
      FLAGSMITH_CLI_BIN: cliBin,
      FLAGSMITH_CONFIG_PATH: tmpConfigPath,
      ...(currentEnvKey ? { FLAGSMITH_ENVIRONMENT: currentEnvKey } : {}),
    };
    const res = spawnSync(cliBin, args, {
      cwd: ROOT_DIR,
      env: childEnv,
      input,
      encoding: 'utf8',
      timeout: 20_000,
    });
    const exit = res.status ?? 1;
    const status = exit === 0 ? 'PASS' : 'FAIL';
    const record = {
      step,
      command: redactCommand(displayCmd, throwEnvKey),
      exit,
      status,
      ...(exit !== 0 ? { error: (res.stderr || res.stdout || '').trim().slice(0, 300) } : {}),
    };
    steps.push(record);
    if (exit !== 0) {
      throw new Error(`Step "${step}" failed (exit ${exit}): ${record.error}`);
    }
    return (res.stdout || '').trim();
  };

  const runCompact = (step, displayCmd, shArgs, currentEnvKey) => {
    const childEnv = {
      ...process.env,
      PATH: envPath,
      FLAGSMITH_API_URL: API_URL,
      [SCOPED_KEY]: API_KEY,
      FLAGSMITH_CLI_BIN: cliBin,
      FLAGSMITH_CONFIG_PATH: tmpConfigPath,
      ...(currentEnvKey ? { FLAGSMITH_ENVIRONMENT: currentEnvKey } : {}),
    };
    const res = spawnSync(
      bashBin,
      ['.agents/skills/flagsmith-experiment-shipper/scripts/exp_compact.sh', ...shArgs],
      { cwd: ROOT_DIR, env: childEnv, encoding: 'utf8', timeout: 20_000 }
    );
    const exit = res.status ?? 1;
    const status = exit === 0 ? 'PASS' : 'FAIL';
    const record = {
      step,
      command: redactCommand(displayCmd, throwEnvKey),
      exit,
      status,
      ...(exit !== 0 ? { error: (res.stderr || res.stdout || '').trim().slice(0, 300) } : {}),
    };
    steps.push(record);
    if (exit !== 0) {
      throw new Error(`Step "${step}" failed (exit ${exit}): ${record.error}`);
    }
    return (res.stdout || '').trim();
  };

  let overallFailed = false;
  try {
    // 1. Throwaway environment create
    const envRaw = runCli(
      '1_env_create',
      `flagsmith environment create ${throwEnvName} --json --jq '{id,name,api_key}'`,
      ['environment', 'create', throwEnvName, '--json', '--jq', '{id,name,api_key}']
    );
    const envObj = JSON.parse(envRaw);
    throwEnvKey = envObj.api_key;
    if (!throwEnvKey) throw new Error('Throwaway environment creation did not return api_key');
    envCreated = true;
    writeTempConfig(throwEnvKey);

    // 2. Conditional warehouse check & connect (matching SKILL.md & references/provision.md)
    const whOut = runCompact(
      '2_warehouse_check',
      'sh scripts/exp_compact.sh warehouse <ENV_KEY>',
      ['warehouse', throwEnvKey],
      throwEnvKey
    );
    const whParsed = JSON.parse(whOut || '[]');
    if (!Array.isArray(whParsed) || whParsed.length === 0) {
      const whPayload = '{"warehouse_type":"postgres","config":{"source":"flagsmith_database"}}\n';
      const whConnRaw = runCli(
        '3_warehouse_connect',
        'printf \'{"warehouse_type":"postgres","config":{"source":"flagsmith_database"}}\\n\' | flagsmith api "api/v1/environments/<ENV_KEY>/warehouse-connections/" -X POST --input - --jq \'{id,status,warehouse_type}\'',
        ['api', `api/v1/environments/${throwEnvKey}/warehouse-connections/`, '-X', 'POST', '--input', '-', '--jq', '{id,status,warehouse_type}'],
        { input: whPayload, currentEnvKey: throwEnvKey }
      );
      const whConn = JSON.parse(whConnRaw);
      if (whConn.status !== 'connected') {
        throw new Error(`Warehouse connect returned status=${whConn.status}`);
      }
    }

    // 4-5. Preflight features & metrics check
    runCompact('4_features_check', 'sh scripts/exp_compact.sh features', ['features'], throwEnvKey);
    runCompact('5_metrics_check', 'sh scripts/exp_compact.sh metrics <ENV_KEY>', ['metrics', throwEnvKey], throwEnvKey);

    // 6. Create feature
    const featOut = runCli(
      '6_feature_create',
      `flagsmith feature create ${flagName} --value control --enabled --description "Skill verify lifecycle test" --json --jq '{id,name,type}'`,
      ['feature', 'create', flagName, '--value', 'control', '--enabled', '--description', 'Skill verify lifecycle test', '--json', '--jq', '{id,name,type}'],
      { currentEnvKey: throwEnvKey }
    );
    const featObj = JSON.parse(featOut);
    featureCreated = true;

    // 7. Add keyed variant (weight 0)
    runCli(
      '7_variant_add',
      `flagsmith feature variant add ${flagName} --value treatment --key treatment --weight 0 --json --jq '{id,key,value}'`,
      ['feature', 'variant', 'add', flagName, '--value', 'treatment', '--key', 'treatment', '--weight', '0', '--json', '--jq', '{id,key,value}'],
      { currentEnvKey: throwEnvKey }
    );

    // 8. Get feature ID & variant ID
    const featGetOut = runCli(
      '8_feature_get',
      `flagsmith feature get ${flagName} --json --jq '{id,name,type,variants:(.variants|map({id,key,value}))}'`,
      ['feature', 'get', flagName, '--json', '--jq', '{id,name,type,variants:(.variants|map({id,key,value}))}'],
      { currentEnvKey: throwEnvKey }
    );
    const featDetails = JSON.parse(featGetOut);
    const featureId = featDetails.id || featObj.id;
    const variantOpt = (featDetails.variants || []).find((v) => v.key === 'treatment');
    if (!featureId || !variantOpt?.id) {
      throw new Error('Could not resolve featureId or keyed variant ID from flagsmith feature get');
    }

    // 9-10. Create goal & guardrail metrics
    const goalPayload = `{"name":"SkillVerify Goal ${ts}","description":"Goal","aggregation":"occurrence","direction":"up","definition":{"version":1,"event":"sv_goal_${ts}"}}\n`;
    const goalOut = runCli(
      '9_goal_metric_create',
      'printf \'{"name":"<GOAL_NAME>","description":"Goal","aggregation":"occurrence","direction":"up","definition":{"version":1,"event":"<GOAL_EVENT>"}}\\n\' | flagsmith api "api/v1/environments/<ENV_KEY>/experiment-metrics/" -X POST --input - --jq \'{id,name,event:.definition.event}\'',
      ['api', `api/v1/environments/${throwEnvKey}/experiment-metrics/`, '-X', 'POST', '--input', '-', '--jq', '{id,name,event:.definition.event}'],
      { input: goalPayload, currentEnvKey: throwEnvKey }
    );
    const goalId = JSON.parse(goalOut).id;

    const guardPayload = `{"name":"SkillVerify Guard ${ts}","description":"Guardrail","aggregation":"occurrence","direction":"down","definition":{"version":1,"event":"sv_err_${ts}"}}\n`;
    const guardOut = runCli(
      '10_guardrail_metric_create',
      'printf \'{"name":"<GUARD_NAME>","description":"Guardrail","aggregation":"occurrence","direction":"down","definition":{"version":1,"event":"<GUARD_EVENT>"}}\\n\' | flagsmith api "api/v1/environments/<ENV_KEY>/experiment-metrics/" -X POST --input - --jq \'{id,name,event:.definition.event}\'',
      ['api', `api/v1/environments/${throwEnvKey}/experiment-metrics/`, '-X', 'POST', '--input', '-', '--jq', '{id,name,event:.definition.event}'],
      { input: guardPayload, currentEnvKey: throwEnvKey }
    );
    const guardId = JSON.parse(guardOut).id;

    // 11. Create experiment
    const expPayload = JSON.stringify({
      feature: featureId,
      name: `SkillVerify Exp ${ts}`,
      hypothesis: 'CLI lifecycle verification experiment',
      metrics: [
        { metric: goalId, expected_direction: 'increase' },
        { metric: guardId, expected_direction: 'not_increase' },
      ],
      experiment_rollout: {
        enabled: true,
        rollout_percentage: 100,
        feature_state_value: { type: 'string', value: 'control' },
        multivariate_feature_state_values: [
          { multivariate_feature_option: variantOpt.id, percentage_allocation: 50 },
        ],
      },
    }) + '\n';
    const expOut = runCli(
      '11_experiment_create',
      'printf \'<EXP_PAYLOAD>\' | flagsmith api "api/v1/environments/<ENV_KEY>/experiments/" -X POST --input - --jq \'{id,name,status}\'',
      ['api', `api/v1/environments/${throwEnvKey}/experiments/`, '-X', 'POST', '--input', '-', '--jq', '{id,name,status}'],
      { input: expPayload, currentEnvKey: throwEnvKey }
    );
    const expId = JSON.parse(expOut).id;

    // 12. Start experiment
    const startOut = runCli(
      '12_experiment_start',
      'flagsmith api "api/v1/environments/<ENV_KEY>/experiments/<EXP_ID>/start/" -X POST --jq \'{id,status,started_at}\'',
      ['api', `api/v1/environments/${throwEnvKey}/experiments/${expId}/start/`, '-X', 'POST', '--jq', '{id,status,started_at}'],
      { currentEnvKey: throwEnvKey }
    );
    if (JSON.parse(startOut).status !== 'running') {
      throw new Error(`Expected experiment status running after start, got ${startOut}`);
    }

    // 13. Complete with control (primary rollback)
    const compOut = runCli(
      '13_complete_control',
      'printf \'{"rollout_decision":"control"}\\n\' | flagsmith api "api/v1/environments/<ENV_KEY>/experiments/<EXP_ID>/complete/" -X POST --input - --jq \'{id,status,rollout_decision}\'',
      ['api', `api/v1/environments/${throwEnvKey}/experiments/${expId}/complete/`, '-X', 'POST', '--input', '-', '--jq', '{id,status,rollout_decision}'],
      { input: '{"rollout_decision":"control"}\n', currentEnvKey: throwEnvKey }
    );
    const compObj = JSON.parse(compOut);
    if (compObj.status !== 'completed' || compObj.rollout_decision !== 'control') {
      throw new Error(`Unexpected complete response: ${compOut}`);
    }

    // 14. Evaluate check
    const evalOut = runCompact(
      '14_evaluate_check',
      `sh scripts/exp_compact.sh verify ${flagName} verify_post_rollout`,
      ['verify', flagName, 'verify_post_rollout'],
      throwEnvKey
    );
    const evalObj = JSON.parse(evalOut);
    if (!evalObj.enabled) {
      throw new Error(`Expected feature enabled=true before post-complete disable, got ${evalOut}`);
    }

    // 15. Post-complete kill switch: flag disable
    runCli(
      '15_flag_disable',
      `flagsmith flag disable ${flagName} --environment <ENV_KEY> --yes`,
      ['flag', 'disable', flagName, '--environment', throwEnvKey, '--yes'],
      { currentEnvKey: throwEnvKey }
    );
    const postDisableOut = runCompact(
      '15b_verify_disabled',
      `sh scripts/exp_compact.sh verify ${flagName} verify_post_disable`,
      ['verify', flagName, 'verify_post_disable'],
      throwEnvKey
    );
    if (JSON.parse(postDisableOut).enabled !== false) {
      throw new Error(`Expected feature enabled=false after post-complete flag disable, got ${postDisableOut}`);
    }

    // 16. Feature archive
    runCli(
      '16_feature_archive',
      `flagsmith feature update ${flagName} --archive --json --jq '{id,name}'`,
      ['feature', 'update', flagName, '--archive', '--json', '--jq', '{id,name}'],
      { currentEnvKey: throwEnvKey }
    );
  } catch (err) {
    overallFailed = true;
    console.error('[skill:verify] Error:', err instanceof Error ? err.message : String(err));
  } finally {
    // 17. Cleanup throwaway feature & environment
    if (featureCreated) {
      try {
        runCli(
          '17a_cleanup_feature',
          `flagsmith feature delete ${flagName} --yes`,
          ['feature', 'delete', flagName, '--yes'],
          { currentEnvKey: throwEnvKey }
        );
      } catch (err) {
        overallFailed = true;
        console.error('[skill:verify] Cleanup feature error:', err instanceof Error ? err.message : String(err));
      }
    }
    if (envCreated && throwEnvKey) {
      try {
        runCli(
          '17b_cleanup_env',
          'flagsmith environment delete <ENV_KEY> --yes',
          ['environment', 'delete', throwEnvKey, '--yes']
        );
      } catch (err) {
        overallFailed = true;
        console.error('[skill:verify] Cleanup env error:', err instanceof Error ? err.message : String(err));
      }
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  printTable(steps);

  const outPath = path.join(ROOT_DIR, 'docs', 'e2e-runs', 'skill-verify.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(
    outPath,
    JSON.stringify(
      {
        timestamp: new Date().toISOString(),
        flagsmithApiUrl: API_URL,
        throwawayFeature: flagName,
        throwawayEnvironment: throwEnvName,
        allPassed: !overallFailed && steps.every((s) => s.status === 'PASS'),
        stepCount: steps.length,
        steps,
      },
      null,
      2
    ) + '\n'
  );

  if (overallFailed || steps.some((s) => s.status !== 'PASS')) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('[skill:verify] FATAL:', err);
  process.exit(1);
});
