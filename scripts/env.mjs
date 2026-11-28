import fs from 'node:fs';
import path from 'node:path';

export const ROOT_DIR = path.resolve(import.meta.dirname, '..');

export function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const parsed = {};
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const cleaned = line.startsWith('export ') ? line.slice(7).trim() : line;
    const eq = cleaned.indexOf('=');
    if (eq === -1) continue;
    const key = cleaned.slice(0, eq).trim();
    let val = cleaned.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    parsed[key] = val;
  }
  return parsed;
}

export function loadProjectEnv() {
  const candidates = [
    path.join(ROOT_DIR, '.env'),
    path.join(ROOT_DIR, '.env.local'),
    path.join(ROOT_DIR, 'infra', 'flagsmith.env'),
  ];
  const merged = {};
  for (const candidate of candidates) {
    Object.assign(merged, loadEnvFile(candidate));
  }
  for (const [k, v] of Object.entries(merged)) {
    if (process.env[k] === undefined || process.env[k] === '') {
      process.env[k] = v;
    }
  }
  return merged;
}

export function serializeEnv(entries) {
  return Object.entries(entries)
    .map(([k, v]) => `${k}=${String(v ?? '')}`)
    .join('\n') + '\n';
}

export function getHostScopedApiKeyEnvName(apiUrl) {
  const u = new URL(apiUrl);
  const hostPart = u.host.replace(/[^a-zA-Z0-9]/g, (ch) => (ch === '-' ? '__' : '_'));
  return `FLAGSMITH_API_KEY_${hostPart}`;
}
