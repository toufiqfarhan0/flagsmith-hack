#!/usr/bin/env node
import { loadProjectEnv } from './env.mjs';
import { runSdkTrafficSimulation } from '../apps/control-plane/dist/simulator.js';

loadProjectEnv();

const apiUrl = process.env.FLAGSMITH_API_URL || 'http://localhost:8000';
const eventsUrl = process.env.FLAGSMITH_EVENTS_URL || `${apiUrl.replace(/\/+$/, '')}/api/`;
const environmentKey = process.env.FLAGSMITH_ENVIRONMENT_KEY;

if (!environmentKey) {
  console.error('[simulate] FLAGSMITH_ENVIRONMENT_KEY missing. Run `npm run bootstrap` first.');
  process.exit(1);
}

const count = Number(process.argv[2] || 240);
const guardrailSpike = process.argv.includes('--guardrail-spike');

console.log(`[simulate] Sending ${count} deterministic identities via @flagsmith/nodejs (eventsUrl=${eventsUrl}, guardrailSpike=${guardrailSpike})...`);
const summary = await runSdkTrafficSimulation({
  apiUrl,
  eventsUrl,
  environmentKey,
  count,
  simulateGuardrailSpike: guardrailSpike,
});

console.log('[simulate] Completed & flushed:');
console.log(JSON.stringify(summary, null, 2));
