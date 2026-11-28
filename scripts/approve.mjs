#!/usr/bin/env node
import path from 'node:path';
import { ROOT_DIR, loadProjectEnv } from './env.mjs';
import { ProposalStore } from '../packages/flagship-mcp/dist/index.js';

loadProjectEnv();

const args = process.argv.slice(2);
const store = new ProposalStore(path.join(ROOT_DIR, '.flagship-state.json'));

function argValue(flag) {
  const idx = args.indexOf(flag);
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : null;
}

if (args.includes('--list') || args.length === 0) {
  const data = store.read();
  console.log(JSON.stringify(data.proposals, null, 2));
  process.exit(0);
}

const id = argValue('--id');
if (!id) {
  console.error('Usage: npm run approve -- --list | --id <proposalId> [--reject --reason "..."]');
  process.exit(2);
}

if (args.includes('--reject')) {
  const reason = argValue('--reason') || 'Rejected via CLI';
  const updated = store.rejectProposal(id, reason, 'human-cli');
  console.log(JSON.stringify(updated, null, 2));
} else {
  const updated = store.approveProposal(id, 'human-cli');
  console.log(JSON.stringify(updated, null, 2));
}
