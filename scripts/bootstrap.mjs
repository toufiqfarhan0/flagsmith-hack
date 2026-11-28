#!/usr/bin/env node
import { spawnSync, execSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { ROOT_DIR, loadEnvFile, serializeEnv, getHostScopedApiKeyEnvName } from './env.mjs';

const COMPOSE_FILE = path.join(ROOT_DIR, 'infra', 'docker-compose.yml');
const ENV_LOCAL_PATH = path.join(ROOT_DIR, '.env.local');
const FLAGSMITH_ENV_PATH = path.join(ROOT_DIR, 'infra', 'flagsmith.env');
const BASE_URL = (process.env.FLAGSMITH_API_URL || 'http://localhost:8000').replace(/\/+$/, '');

function log(msg) {
  console.log(`[bootstrap] ${msg}`);
}

function run(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, {
    cwd: ROOT_DIR,
    stdio: opts.capture ? 'pipe' : 'inherit',
    encoding: 'utf8',
    shell: false,
  });
  return res;
}

function isPortListening(port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: '127.0.0.1', port });
    socket.setTimeout(600);
    socket.on('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.on('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.on('error', () => {
      resolve(false);
    });
  });
}

async function fetchJson(url, opts = {}) {
  const res = await fetch(url, opts);
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { ok: res.ok, status: res.status, json, text };
}

async function waitForFlagsmith(timeoutMs = 240_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const health = await fetch(`${BASE_URL}/health/liveness/`);
      if (health.ok) {
        const ver = await fetchJson(`${BASE_URL}/version/`);
        if (ver.ok) {
          return ver.json;
        }
      }
    } catch {
      // wait and retry
    }
    await new Promise((r) => setTimeout(r, 2500));
  }
  throw new Error(`Timed out waiting for Flagsmith at ${BASE_URL}/health/liveness/`);
}

function checkDockerReady() {
  const info = run('docker', ['info', '--format', '{{.ServerVersion}}'], { capture: true });
  if (info.status !== 0) {
    throw new Error(
      `Docker daemon is not running.\n${info.stderr || info.stdout}\nStart Docker Desktop and re-run: npm run bootstrap`
    );
  }
  const compose = run('docker', ['compose', 'version'], { capture: true });
  if (compose.status !== 0) {
    throw new Error(`Docker Compose v2 is required.\n${compose.stderr || compose.stdout}`);
  }
  log(`Docker v${info.stdout.trim()} & ${compose.stdout.trim()} verified.`);
}

async function main() {
  log('Checking prerequisites (Docker + Compose v2)...');
  checkDockerReady();

  const existingLocal = loadEnvFile(ENV_LOCAL_PATH);
  const existingFlagsmithEnv = loadEnvFile(FLAGSMITH_ENV_PATH);
  const scopedKeyName = getHostScopedApiKeyEnvName(BASE_URL);

  let alreadyUp = false;
  try {
    const h = await fetch(`${BASE_URL}/health/liveness/`);
    alreadyUp = h.ok;
  } catch {
    alreadyUp = false;
  }

  if (!alreadyUp) {
    for (const port of [8000, 8001]) {
      if (await isPortListening(port)) {
        throw new Error(`Port ${port} is already occupied by a non-Flagsmith process.`);
      }
    }
    log('Starting self-hosted Flagsmith via Docker Compose...');
    const up = run('docker', ['compose', '-f', COMPOSE_FILE, 'up', '-d']);
    if (up.status !== 0) {
      throw new Error('docker compose up failed');
    }
  } else {
    log(`Flagsmith is already responding at ${BASE_URL}; ensuring stack is up...`);
    run('docker', ['compose', '-f', COMPOSE_FILE, 'up', '-d']);
  }

  log('Waiting for Flagsmith migrations and API readiness...');
  const versionInfo = await waitForFlagsmith();
  const expEnabled =
    versionInfo?.experimentation_enabled ?? versionInfo?.self_hosted_data?.experimentation_enabled ?? true;
  if (expEnabled === false) {
    throw new Error('Flagsmith reported experimentation_enabled=false. Check infra/docker-compose.yml.');
  }
  log(`Flagsmith ready (version=${versionInfo?.package_version || 'unknown'}, experimentation_enabled=${expEnabled}).`);

  const hasUsers = Boolean(versionInfo?.self_hosted_data?.has_users);
  const adminEmail = process.env.FLAGSMITH_ADMIN_EMAIL || existingLocal.FLAGSMITH_ADMIN_EMAIL || 'admin@flagship.local';
  const adminPassword =
    process.env.FLAGSMITH_ADMIN_PASSWORD ||
    existingLocal.FLAGSMITH_ADMIN_PASSWORD ||
    `FlagShip_${crypto.randomBytes(8).toString('hex')}!`;

  let userToken = null;
  if (!hasUsers) {
    log(`Creating initial Flagsmith superuser (${adminEmail})...`);
    const createdUser = await fetchJson(`${BASE_URL}/api/v1/auth/users/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: adminEmail,
        password: adminPassword,
        re_password: adminPassword,
        first_name: 'FlagShip',
        last_name: 'Admin',
        superuser: true,
        marketing_consent_given: false,
      }),
    });
    if (!createdUser.ok || !createdUser.json?.key) {
      throw new Error(`Failed creating superuser (${createdUser.status}): ${createdUser.text}`);
    }
    userToken = createdUser.json.key;
  } else {
    log(`Logging in as ${adminEmail}...`);
    const login = await fetchJson(`${BASE_URL}/api/v1/auth/login/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: adminEmail, password: adminPassword }),
    });
    if (!login.ok || !login.json?.key) {
      throw new Error(
        `Flagsmith already has users, and login for ${adminEmail} failed (${login.status}). Set FLAGSMITH_ADMIN_EMAIL and FLAGSMITH_ADMIN_PASSWORD in .env.local or run 'npm run infra:reset' to start fresh.`
      );
    }
    userToken = login.json.key;
  }

  const tokenHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Token ${userToken}`,
  };

  // Organisation
  const orgsRes = await fetchJson(`${BASE_URL}/api/v1/organisations/`, { headers: tokenHeaders });
  if (!orgsRes.ok) throw new Error(`Failed listing organisations: ${orgsRes.text}`);
  let org = (orgsRes.json?.results || orgsRes.json || []).find((o) => o.name === 'FlagShip Org') ||
    (orgsRes.json?.results || orgsRes.json || [])[0];
  if (!org) {
    const createOrg = await fetchJson(`${BASE_URL}/api/v1/organisations/`, {
      method: 'POST',
      headers: tokenHeaders,
      body: JSON.stringify({ name: 'FlagShip Org' }),
    });
    if (!createOrg.ok) throw new Error(`Failed creating organisation: ${createOrg.text}`);
    org = createOrg.json;
  }
  log(`Organisation ready: ${org.name} (id=${org.id})`);

  // Master API key (reuse if saved and still valid)
  let masterKey = existingLocal[scopedKeyName] || existingFlagsmithEnv[scopedKeyName] || '';
  if (masterKey) {
    const probe = await fetchJson(`${BASE_URL}/api/v1/organisations/`, {
      headers: { Authorization: `Api-Key ${masterKey}` },
    });
    if (!probe.ok) {
      masterKey = '';
    }
  }
  if (!masterKey) {
    log('Creating Master API key for FlagShip Control Plane & Flagsmith CLI v2...');
    const keyRes = await fetchJson(`${BASE_URL}/api/v1/organisations/${org.id}/master-api-keys/`, {
      method: 'POST',
      headers: tokenHeaders,
      body: JSON.stringify({ name: 'FlagShip CLI', is_admin: true }),
    });
    if (!keyRes.ok || !keyRes.json?.key) {
      throw new Error(`Failed creating master API key (${keyRes.status}): ${keyRes.text}`);
    }
    masterKey = keyRes.json.key;
  }

  // Project
  const projsRes = await fetchJson(`${BASE_URL}/api/v1/projects/?organisation=${org.id}`, { headers: tokenHeaders });
  if (!projsRes.ok) throw new Error(`Failed listing projects: ${projsRes.text}`);
  const projList = Array.isArray(projsRes.json) ? projsRes.json : projsRes.json?.results || [];
  let project = projList.find((p) => p.name === 'FlagShip Storefront') || projList[0];
  if (!project) {
    const createProj = await fetchJson(`${BASE_URL}/api/v1/projects/`, {
      method: 'POST',
      headers: tokenHeaders,
      body: JSON.stringify({ name: 'FlagShip Storefront', organisation: org.id }),
    });
    if (!createProj.ok) throw new Error(`Failed creating project: ${createProj.text}`);
    project = createProj.json;
  }
  log(`Project ready: ${project.name} (id=${project.id})`);

  // Environments
  const envsRes = await fetchJson(`${BASE_URL}/api/v1/projects/${project.id}/environments/`, { headers: tokenHeaders });
  if (!envsRes.ok) throw new Error(`Failed listing environments: ${envsRes.text}`);
  const envList = Array.isArray(envsRes.json) ? envsRes.json : envsRes.json?.results || [];
  let devEnv = envList.find((e) => e.name === 'Development');
  if (!devEnv) {
    const createEnv = await fetchJson(`${BASE_URL}/api/v1/environments/`, {
      method: 'POST',
      headers: tokenHeaders,
      body: JSON.stringify({ name: 'Development', project: project.id }),
    });
    if (!createEnv.ok) throw new Error(`Failed creating Development env: ${createEnv.text}`);
    devEnv = createEnv.json;
  }
  let prodEnv = envList.find((e) => e.name === 'Production');
  if (!prodEnv) {
    const createProd = await fetchJson(`${BASE_URL}/api/v1/environments/`, {
      method: 'POST',
      headers: tokenHeaders,
      body: JSON.stringify({ name: 'Production', project: project.id }),
    });
    if (createProd.ok) prodEnv = createProd.json;
  }

  // Connect Flagsmith database warehouse on Development & Production
  for (const env of [devEnv, prodEnv].filter(Boolean)) {
    const whList = await fetchJson(`${BASE_URL}/api/v1/environments/${env.api_key}/warehouse-connections/`, {
      headers: tokenHeaders,
    });
    const connections = Array.isArray(whList.json) ? whList.json : whList.json?.results || [];
    if (connections.length === 0) {
      log(`Connecting Flagsmith Postgres warehouse on ${env.name}...`);
      const whCreate = await fetchJson(`${BASE_URL}/api/v1/environments/${env.api_key}/warehouse-connections/`, {
        method: 'POST',
        headers: tokenHeaders,
        body: JSON.stringify({
          warehouse_type: 'postgres',
          config: { source: 'flagsmith_database' },
        }),
      });
      if (!whCreate.ok || whCreate.json?.status !== 'connected') {
        throw new Error(`Failed connecting warehouse on ${env.name} (${whCreate.status}): ${whCreate.text}`);
      }
      log(`Warehouse connected on ${env.name} (status=${whCreate.json.status}).`);
    } else {
      log(`Warehouse already configured on ${env.name} (status=${connections[0].status}).`);
    }
  }

  // Write gitignored .env.local and infra/flagsmith.env
  const envEntries = {
    FLAGSMITH_API_URL: BASE_URL,
    FLAGSMITH_EVENTS_URL: `${BASE_URL}/api/`,
    [scopedKeyName]: masterKey,
    FLAGSMITH_ORG_ID: org.id,
    FLAGSMITH_PROJECT_ID: project.id,
    FLAGSMITH_ENVIRONMENT_KEY: devEnv.api_key,
    FLAGSMITH_ENVIRONMENT_NAME: devEnv.name,
    FLAGSMITH_ADMIN_EMAIL: adminEmail,
    FLAGSMITH_ADMIN_PASSWORD: adminPassword,
    CONTROL_PLANE_PORT: existingLocal.CONTROL_PLANE_PORT || '4041',
    VITE_CONTROL_PLANE_URL: existingLocal.VITE_CONTROL_PLANE_URL || 'http://localhost:4041',
    VITE_FLAGSMITH_API_URL: `${BASE_URL}/api/v1/`,
    VITE_FLAGSMITH_EVENTS_URL: `${BASE_URL}/api/`,
    VITE_FLAGSMITH_ENV_KEY: devEnv.api_key,
    ...(existingLocal.ANTHROPIC_API_KEY ? { ANTHROPIC_API_KEY: existingLocal.ANTHROPIC_API_KEY } : {}),
    ...(existingLocal.OPENAI_API_KEY ? { OPENAI_API_KEY: existingLocal.OPENAI_API_KEY } : {}),
    ...(existingLocal.GEMINI_API_KEY ? { GEMINI_API_KEY: existingLocal.GEMINI_API_KEY } : {}),
  };
  fs.writeFileSync(ENV_LOCAL_PATH, serializeEnv(envEntries), { mode: 0o600 });

  const flagsmithEnvLines = [
    `export FLAGSMITH_API_URL=${BASE_URL}`,
    `export ${scopedKeyName}=${masterKey}`,
  ].join('\n') + '\n';
  fs.writeFileSync(FLAGSMITH_ENV_PATH, flagsmithEnvLines, { mode: 0o600 });

  // Bind flagsmith.json if Flagsmith CLI v2 is installed (`flagsmith` or `flagsmith-cli` via `go install`)
  let cliBin = 'flagsmith';
  let cliCheck = run(cliBin, ['--version'], { capture: true });
  if (cliCheck.status !== 0) {
    cliBin = 'flagsmith-cli';
    cliCheck = run(cliBin, ['--version'], { capture: true });
  }
  if (cliCheck.status === 0) {
    log(`Flagsmith CLI detected (${cliBin}): ${cliCheck.stdout.trim()}`);
    const cliEnv = { ...process.env, FLAGSMITH_API_URL: BASE_URL, [scopedKeyName]: masterKey };
    const listCheck = spawnSync(cliBin, ['project', 'list', '--json'], {
      cwd: ROOT_DIR,
      env: cliEnv,
      encoding: 'utf8',
      shell: false,
    });
    if (listCheck.status === 0) {
      log('Flagsmith CLI authenticated against local Flagsmith successfully.');
    } else {
      log(`Warning: Flagsmith CLI probe returned ${listCheck.status}: ${listCheck.stderr}`);
    }
    const fsJsonPath = path.join(ROOT_DIR, 'flagsmith.json');
    fs.writeFileSync(
      fsJsonPath,
      JSON.stringify(
        {
          $schema: 'https://raw.githubusercontent.com/Flagsmith/flagsmith-cli/main/schema/flagsmith.json',
          organisation: org.id,
          project: project.id,
          environment: devEnv.api_key,
          apiUrl: BASE_URL,
        },
        null,
        2
      ) + '\n'
    );
  } else {
    log('Note: `flagsmith` CLI v2 not found on PATH. Install via `go install github.com/Flagsmith/flagsmith-cli/v2@latest` or `irm https://raw.githubusercontent.com/Flagsmith/flagsmith-cli/main/install.ps1 | iex`.');
  }

  console.log('\n=== FlagShip Self-Hosted Flagsmith Ready ===');
  console.log(`Dashboard & API : ${BASE_URL}`);
  console.log(`Task Processor  : http://localhost:8001`);
  console.log(`SDK Events URL  : ${BASE_URL}/api/`);
  console.log(`Admin Login     : ${adminEmail} (saved in .env.local)`);
  console.log(`Project         : ${project.name} (id=${project.id})`);
  console.log(`Dev Env Key     : ${devEnv.api_key}`);
  console.log(`Env Files       : .env.local & infra/flagsmith.env (gitignored)`);
}

main().catch((err) => {
  console.error('\n[bootstrap] ERROR:', err.message);
  process.exit(1);
});
