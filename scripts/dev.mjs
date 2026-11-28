import { spawn } from 'node:child_process';
import path from 'node:path';
import { ROOT_DIR, loadProjectEnv } from './env.mjs';

loadProjectEnv();

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

const procs = [
  spawn(npmCmd, ['run', 'dev', '-w', '@flagship/control-plane'], {
    cwd: ROOT_DIR,
    stdio: ['ignore', 'inherit', 'inherit'],
    env: process.env,
    shell: isWin,
  }),
  spawn(npmCmd, ['run', 'dev', '-w', '@flagship/web'], {
    cwd: ROOT_DIR,
    stdio: ['ignore', 'inherit', 'inherit'],
    env: process.env,
    shell: isWin,
  }),
];

function shutdown() {
  for (const p of procs) {
    if (!p.killed) p.kill();
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

for (const p of procs) {
  p.on('exit', (code) => {
    if (code !== 0 && code !== null) {
      console.error(`[dev] Child exited with code ${code}`);
      shutdown();
    }
  });
}
