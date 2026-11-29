#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT_DIR } from './env.mjs';
import { buildReplaySnapshot } from './generate_replay_snapshots.mjs';

buildReplaySnapshot();

const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const buildInspector = spawnSync(npmCmd, ['run', 'build', '-w', '@flagship/inspector'], {
  cwd: ROOT_DIR,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
if (buildInspector.status !== 0) process.exit(buildInspector.status || 1);

const isVercel = process.argv.includes('--vercel');
const basePath = isVercel ? '/' : '/flagsmith-hack/';
const buildLabel = isVercel ? 'build:vercel' : 'build:pages';

const webDir = path.join(ROOT_DIR, 'apps', 'web');
const cleanEnv = { ...process.env };
for (const key of Object.keys(cleanEnv)) {
  if (key.startsWith('FLAGSMITH_') || key.startsWith('VITE_FLAGSMITH_') || key.endsWith('_API_KEY')) {
    delete cleanEnv[key];
  }
}
cleanEnv.VITE_STATIC_REPLAY = 'true';
cleanEnv.VITE_BASE_PATH = basePath;

const tscRes = spawnSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['tsc', '-b'], {
  cwd: webDir,
  env: cleanEnv,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
if (tscRes.status !== 0) process.exit(tscRes.status || 1);

const viteRes = spawnSync(
  process.platform === 'win32' ? 'npx.cmd' : 'npx',
  ['vite', 'build', `--base=${basePath}`],
  {
    cwd: webDir,
    env: cleanEnv,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  }
);
if (viteRes.status !== 0) process.exit(viteRes.status || 1);

const distDir = path.join(webDir, 'dist');
const indexHtmlPath = path.join(distDir, 'index.html');
const rawHtml = fs.readFileSync(indexHtmlPath, 'utf8');
const bannerMarker = '<div class="replay-banner" role="note">Static replay of a recorded run on self-hosted Flagsmith 2.295.2 - not live</div>';
const indexHtml = rawHtml.replace('<div id="root"></div>', `<div id="root">${bannerMarker}</div>`);
fs.writeFileSync(indexHtmlPath, indexHtml);

fs.writeFileSync(path.join(distDir, '404.html'), indexHtml);
for (const route of ['workbench', 'experiment', 'autopilot', 'verified', 'docs', 'welcome']) {
  const routeDir = path.join(distDir, route);
  fs.mkdirSync(routeDir, { recursive: true });
  fs.writeFileSync(path.join(routeDir, 'index.html'), indexHtml);
}

console.log(`[${buildLabel}] Static replay build ready in apps/web/dist (base=${basePath}, 404.html & route fallbacks written).`);
