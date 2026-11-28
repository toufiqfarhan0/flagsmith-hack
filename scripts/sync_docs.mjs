#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { ROOT_DIR } from './env.mjs';

const e2ePath = path.join(ROOT_DIR, 'docs', 'e2e-runs', 'latest-e2e.json');
const benchPath = path.join(ROOT_DIR, 'docs', 'e2e-runs', 'skill-token-benchmark.json');
const measurePath = path.join(ROOT_DIR, 'docs', 'e2e-runs', 'skill-token-measure.json');
const skillPath = path.join(ROOT_DIR, '.agents', 'skills', 'flagsmith-experiment-shipper', 'SKILL.md');

const e2e = JSON.parse(fs.readFileSync(e2ePath, 'utf8'));
const bench = JSON.parse(fs.readFileSync(benchPath, 'utf8'));
const measure = fs.existsSync(measurePath) ? JSON.parse(fs.readFileSync(measurePath, 'utf8')) : null;
const skillLines = fs.readFileSync(skillPath, 'utf8').trimEnd().split(/\r?\n/).length;

const winPct = (e2e.winProbability * 100).toFixed(2);
const liftStr = `${e2e.liftPct >= 0 ? '+' : ''}${e2e.liftPct.toFixed(1)}%`;
const ciLowStr = `${e2e.credibleInterval95[0] >= 0 ? '+' : ''}${e2e.credibleInterval95[0].toFixed(1)}%`;
const ciHighStr = `${e2e.credibleInterval95[1] >= 0 ? '+' : ''}${e2e.credibleInterval95[1].toFixed(1)}%`;
const redPct = `${bench.tokenReductionPct.toFixed(1)}%`;
const measureRedPct = `${measure.cliOutputPayload.o200kReductionPct.toFixed(1)}%`;
const measureRawTokens = `${measure.cliOutputPayload.totalRawO200kTokens.toLocaleString('en-US')}`;
const measureCompactTokens = `${measure.cliOutputPayload.totalCompactO200kTokens.toLocaleString('en-US')}`;
const measureSkillTokens = `${measure.skillFiles.skillMd.o200kTokens.toLocaleString('en-US')}`;
const savedEstTokens = bench.totalRawEstTokens - bench.totalCompactEstTokens;

const expectedFacts = [
  { key: 'experimentId', value: `#${e2e.experimentId}` },
  { key: 'guardrailProbeExperimentId', value: `#${e2e.guardrailProbeExperimentId}` },
  { key: 'liftPct', value: liftStr },
  { key: 'winProbability', value: `${winPct}%` },
  { key: 'credibleInterval95', value: `[${ciLowStr}, ${ciHighStr}]` },
  { key: 'warehouseEventsIngested', value: `${e2e.warehouseEventsIngested}` },
  { key: 'totalIdentitiesSimulated', value: `${e2e.totalIdentitiesSimulated}` },
  { key: 'tokenReductionPct (Methodology)', value: redPct },
  { key: 'totalRawChars (Methodology)', value: bench.totalRawChars.toLocaleString('en-US') },
  { key: 'totalCompactChars (Methodology)', value: bench.totalCompactChars.toLocaleString('en-US') },
  { key: 'totalRawEstTokens (Methodology)', value: bench.totalRawEstTokens.toLocaleString('en-US') },
  { key: 'totalCompactEstTokens (Methodology)', value: bench.totalCompactEstTokens.toLocaleString('en-US') },
  { key: 'savedEstTokens (Methodology)', value: savedEstTokens.toLocaleString('en-US') },
  { key: 'skillLines', value: `${skillLines}` },
];

if (measure?.cliOutputPayload?.totalRawO200kTokens != null) {
  expectedFacts.push(
    { key: 'measure.skillMd.o200kTokens', value: measureSkillTokens },
    { key: 'measure.provisionMd.o200kTokens', value: `${measure.skillFiles.provisionMd.o200kTokens.toLocaleString('en-US')}` },
    { key: 'measure.rawO200kTokens', value: measureRawTokens },
    { key: 'measure.compactO200kTokens', value: measureCompactTokens },
    { key: 'measure.o200kReductionPct', value: measureRedPct }
  );
}

if (e2e.guardrailProbeStats) {
  const gp = e2e.guardrailProbeStats;
  expectedFacts.push(
    { key: 'guardrailProbe.controlErrors', value: `${gp.controlErrors}` },
    { key: 'guardrailProbe.treatmentErrors', value: `${gp.treatmentErrors}` },
    { key: 'guardrailProbe.controlConversions', value: `${gp.controlConversions}` },
    { key: 'guardrailProbe.treatmentConversions', value: `${gp.treatmentConversions}` }
  );
}

console.log('=== Source of Truth (latest-e2e.json + skill-token-benchmark.json + SKILL.md) ===');
for (const item of expectedFacts) {
  console.log(`  ${item.key}: ${item.value}`);
}

const targetDocs = ['README.md', 'docs/SUBMISSION.md', 'docs/DEMO_SCRIPT.md'];
const mismatches = [];

for (const rel of targetDocs) {
  const text = fs.readFileSync(path.join(ROOT_DIR, rel), 'utf8');
  console.log(`\nChecking ${rel}:`);

  // Required current numbers check
  const requiredForDoc =
    rel === 'README.md'
      ? expectedFacts.map((f) => f.value)
      : rel === 'docs/SUBMISSION.md'
      ? [
          `#${e2e.experimentId}`,
          `#${e2e.guardrailProbeExperimentId}`,
          liftStr,
          `${winPct}%`,
          `[${ciLowStr}, ${ciHighStr}]`,
          `${e2e.warehouseEventsIngested}`,
          measureRedPct,
          measureRawTokens,
          measureCompactTokens,
          measureSkillTokens,
          `${skillLines} lines`,
        ]
      : [
          `#${e2e.experimentId}`,
          `#${e2e.guardrailProbeExperimentId}`,
          liftStr,
          `${winPct}%`,
          measureRedPct,
          measureRawTokens,
          measureCompactTokens,
          measureSkillTokens,
        ];

  for (const val of requiredForDoc) {
    const present = text.includes(val);
    if (!present) {
      mismatches.push(`${rel}: missing expected value "${val}"`);
      console.log(`  [MISMATCH] missing "${val}"`);
    } else {
      console.log(`  [OK] found "${val}"`);
    }
  }

  // Flag stale Experiment IDs (#5, #6 when latest is #7/#8 etc.), stale percentages, or autonomous wording
  const expMatches = [...text.matchAll(/Experiment\s+#(\d+)|Exp\s+#(\d+)/g)].map((m) => Number(m[1] || m[2]));
  for (const id of expMatches) {
    if (id !== e2e.experimentId && id !== e2e.guardrailProbeExperimentId) {
      mismatches.push(`${rel}: stale experiment reference "#${id}" (expected #${e2e.experimentId} or #${e2e.guardrailProbeExperimentId})`);
      console.log(`  [STALE] Experiment #${id}`);
    }
  }
  if (/\bautonomous\b/i.test(text)) {
    mismatches.push(`${rel}: contains "autonomous" (must use "human-gated")`);
    console.log(`  [MISMATCH] contains "autonomous"`);
  }
  if (/IMPLEMENTATION_PLAN/i.test(text)) {
    mismatches.push(`${rel}: still references removed IMPLEMENTATION_PLAN.md`);
    console.log(`  [MISMATCH] still references IMPLEMENTATION_PLAN`);
  }
  if (/CLAUDE_CODE_RUN/.test(text)) {
    mismatches.push(`${rel}: references deprecated CLAUDE_CODE_RUN.md (use MCP_AGENT_RUN.md)`);
    console.log(`  [MISMATCH] references CLAUDE_CODE_RUN.md`);
  }
  if (/\[fill after run\]/i.test(text)) {
    mismatches.push(`${rel}: still contains unresolved [fill after run] placeholder`);
    console.log(`  [MISMATCH] contains [fill after run]`);
  }

  // Enforce single o200k_base headline: chars/4 proxy percentage (redPct) only allowed once in README.md Methodology
  const legacyMatches78 = [...text.matchAll(/78\.7%/g)].length;
  const legacyMatches79 = [...text.matchAll(/79\.5%/g)].length;
  const proxyMatches = [...text.matchAll(new RegExp(redPct.replace('.', '\\.'), 'g'))].length;
  if (rel === 'README.md') {
    if (legacyMatches78 > 1 || legacyMatches79 > 1) {
      mismatches.push(`${rel}: 78.7% (${legacyMatches78}) or 79.5% (${legacyMatches79}) appears more than once (allowed once in Methodology only)`);
    }
    if (proxyMatches !== 1) {
      mismatches.push(`${rel}: chars/4 percentage ${redPct} appears ${proxyMatches} times (must appear once in Methodology table only)`);
    }
  } else if (legacyMatches78 > 0 || legacyMatches79 > 0 || (redPct !== measureRedPct && proxyMatches > 0)) {
    mismatches.push(`${rel}: contains non-headline token figure (${redPct}, 78.7%, or 79.5%)`);
  }
}

if (fs.existsSync(path.join(ROOT_DIR, 'docs', 'CLAUDE_CODE_RUN.md'))) {
  mismatches.push('docs/CLAUDE_CODE_RUN.md still exists (must be renamed to docs/MCP_AGENT_RUN.md)');
}
if (!fs.existsSync(path.join(ROOT_DIR, 'docs', 'MCP_AGENT_RUN.md'))) {
  mismatches.push('docs/MCP_AGENT_RUN.md is missing');
}

for (const extraRel of ['docs/VIDEO_KIT.md', 'docs/video/narration.txt', 'docs/video/captions.srt', 'docs/MCP_AGENT_RUN.md']) {
  const full = path.join(ROOT_DIR, extraRel);
  if (fs.existsSync(full)) {
    const t = fs.readFileSync(full, 'utf8');
    if (/78\.7%|79\.5%/.test(t) || (redPct !== measureRedPct && t.includes(redPct))) {
      mismatches.push(`${extraRel}: contains non-headline token figure (${redPct}, 78.7%, or 79.5%)`);
    }
    if (/\[fill after run\]/i.test(t)) {
      mismatches.push(`${extraRel}: still contains unresolved [fill after run] placeholder`);
    }
  }
}

console.log('\n=== Mismatch Summary ===');
if (mismatches.length === 0) {
  console.log('ALL DOCS MATCH JSON EVIDENCE (0 mismatches).');
  process.exit(0);
} else {
  for (const m of mismatches) console.log(' -', m);
  process.exit(1);
}
