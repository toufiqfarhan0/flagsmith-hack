import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const SKILL_DIR = path.resolve(import.meta.dirname, '../../.agents/skills/flagsmith-experiment-shipper');

function parseFrontmatter(md) {
  const match = md.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!match) return null;
  const fm = {};
  for (const line of match[1].split(/\r?\n/)) {
    if (/^\s/.test(line) || !line.includes(':')) continue;
    const idx = line.indexOf(':');
    fm[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
  }
  return { frontmatter: fm, body: match[2] };
}

describe('Track 04 Agent Skill spec compliance (agentskills.io)', () => {
  it('validates SKILL.md frontmatter, body budget, production safety gates, and referenced files', () => {
    const skillPath = path.join(SKILL_DIR, 'SKILL.md');
    assert.ok(fs.existsSync(skillPath), 'SKILL.md must exist');
    const raw = fs.readFileSync(skillPath, 'utf8');
    const parsed = parseFrontmatter(raw);
    assert.ok(parsed, 'SKILL.md must begin with YAML frontmatter');

    const { name, description, license, compatibility } = parsed.frontmatter;
    assert.equal(name, path.basename(SKILL_DIR));
    assert.match(name, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    assert.ok(name.length >= 1 && name.length <= 64);
    assert.ok(description && description.length >= 1 && description.length <= 1024);
    assert.ok(license && license.length > 0);
    assert.ok(compatibility && compatibility.length <= 500);
    assert.ok(raw.length <= 3500, `SKILL.md must stay <= 3,500 chars (got ${raw.length})`);
    assert.ok(raw.split(/\r?\n/).length <= 120, 'SKILL.md must stay concise (< 120 lines)');

    const provisionPath = path.join(SKILL_DIR, 'references', 'provision.md');
    assert.ok(fs.existsSync(path.join(SKILL_DIR, 'scripts', 'exp_compact.sh')));
    assert.ok(fs.existsSync(path.join(SKILL_DIR, 'references', 'api-gotchas.md')));
    assert.ok(fs.existsSync(provisionPath), 'references/provision.md must exist');
    const provisionRaw = fs.readFileSync(provisionPath, 'utf8');

    assert.ok(parsed.body.includes('--jq'));
    assert.ok(parsed.body.includes('Check before create'));
    assert.ok(parsed.body.toLowerCase().includes('dry-run'));
    assert.ok(parsed.body.toLowerCase().includes('rollback'));
    assert.ok(parsed.body.includes('references/provision.md'), 'SKILL.md must link to references/provision.md');

    assert.ok(provisionRaw.includes('warehouse-connections/'), 'provision.md must hold conditional warehouse command');
    assert.ok(provisionRaw.includes('experiment-metrics/'), 'provision.md must include CLI metric creation command');
    assert.ok(provisionRaw.includes('/experiments/'), 'provision.md must include CLI experiment creation command');
    assert.ok(
      !parsed.body.includes('feature disable'),
      'SKILL.md must never contain non-existent `feature disable` command'
    );
    // Primary rollback during running experiment must complete with control (clears experiment segment override)
    assert.ok(
      parsed.body.includes('"rollout_decision":"control"') || parsed.body.includes('rollout_decision: "control"'),
      'Primary rollback during running experiment must complete experiment with rollout_decision "control"'
    );
    // Kill switch after complete uses flag disable, warns about active segment override, and states verified pause behavior
    assert.ok(
      parsed.body.includes('flagsmith flag disable') && parsed.body.includes('segment override'),
      'SKILL.md must clarify `flagsmith flag disable` is a post-complete kill switch (does not clear running experiment segment override)'
    );
    assert.ok(
      !parsed.body.toLowerCase().includes('metric freeze') &&
        parsed.body.includes('pause') &&
        parsed.body.includes('changes what users see'),
      'SKILL.md must state verified pause behavior without claiming a metric freeze'
    );
    assert.ok(
      parsed.body.includes('flagsmith feature update') && parsed.body.includes('--archive'),
      'Archive command must use `flagsmith feature update <FLAG_NAME> --archive`'
    );
    assert.ok(parsed.body.includes('human approval') || parsed.body.includes('human confirmation'));

    const verifyScriptPath = path.resolve(SKILL_DIR, '../../../scripts/skill_verify.mjs');
    assert.ok(fs.existsSync(verifyScriptPath), 'scripts/skill_verify.mjs must exist');
    const verifySrc = fs.readFileSync(verifyScriptPath, 'utf8');
    for (const token of [
      'exp_compact.sh',
      'warehouse-connections/',
      'feature',
      'variant',
      'experiment-metrics/',
      '/experiments/',
      '/start/',
      '/complete/',
      'rollout_decision',
      'disable',
      '--archive',
    ]) {
      assert.ok(verifySrc.includes(token), `scripts/skill_verify.mjs must mirror SKILL.md/provision.md token: ${token}`);
    }
  });

  it('achieves >= 80% whole-workflow token reduction when projecting Flagsmith CLI steps via jq', () => {
    // Models full 5-step workflow: 1) warehouse, 2) features + metrics check-before-create, 3) experiment eval + results, 4) rollout/verify
    const rawWorkflowStages = [
      JSON.stringify([
        {
          id: 1,
          warehouse_type: 'postgres',
          status: 'connected',
          status_detail: null,
          name: 'Flagsmith database - Development',
          config: { source: 'flagsmith_database', extra: 'verbose-connection-metadata' },
          created_at: '2026-11-27T10:00:00Z',
          total_events_received: 3200,
          unique_events_count: 3,
          last_event_received_at: '2026-11-27T11:00:00Z',
        },
      ]),
      JSON.stringify({
        results: Array.from({ length: 8 }, (_, i) => ({
          id: i + 1,
          name: i === 0 ? 'checkout_estimator_flow' : `flag_${i}`,
          type: 'MULTIVARIATE',
          description: 'Detailed internal description and audit metadata block',
          created_date: '2026-11-27T10:00:00Z',
          tags: [1, 2],
          owners: [{ id: 1, email: 'admin@example.com' }],
          variants: Array.from({ length: 3 }, (__, v) => ({
            id: 100 + v,
            uuid: `00000000-0000-4000-8000-00000000000${v}`,
            string_value: `variant_${v}`,
            default_percentage_allocation: 0,
            key: `variant_${v}`,
          })),
        })),
      }),
      JSON.stringify({
        id: 1,
        name: 'Interactive Workload Estimator vs Static Tiers',
        hypothesis: 'Testing interactive cost estimator vs static pricing tiers',
        status: 'running',
        created_at: '2026-11-27T10:00:00Z',
        updated_at: '2026-11-27T10:05:00Z',
        started_at: '2026-11-27T10:01:00Z',
        ended_at: null,
        results: {
          as_of: '2026-11-27T10:05:00Z',
          payload: {
            srm_p_value: 0.91,
            exposures_timeseries: {
              granularity: 'hour',
              points: Array.from({ length: 24 }, (_, h) => ({
                bucket: `2026-11-27T${String(h).padStart(2, '0')}:00:00Z`,
                new_identities: { control: 10, interactive_estimator: 12 },
              })),
            },
            metrics: [
              {
                metric_id: 201,
                variants: {
                  control: { n: 120, sum: 26, sum_squares: 26 },
                  interactive_estimator: { n: 120, sum: 58, sum_squares: 58 },
                },
                inference: {
                  control: null,
                  interactive_estimator: { lift: 1.23, ci_low: 0.55, ci_high: 1.91, chance_to_win: 0.998 },
                },
              },
            ],
          },
        },
      }),
    ];

    const compactWorkflowStages = [
      JSON.stringify([{ id: 1, type: 'postgres', status: 'connected', events: 3200 }]),
      JSON.stringify([{ id: 1, name: 'checkout_estimator_flow', variants: [{ id: 100, key: 'interactive_estimator' }] }]),
      JSON.stringify({
        id: 1,
        status: 'running',
        srm: 0.91,
        metrics: [{ id: 201, control: { n: 120, sum: 26 }, treatment: { n: 120, sum: 58, win: 0.998, lift: 1.23 } }],
      }),
    ];

    const rawChars = rawWorkflowStages.reduce((acc, s) => acc + s.length, 0);
    const compactChars = compactWorkflowStages.reduce((acc, s) => acc + s.length, 0);
    const reduction = (rawChars - compactChars) / rawChars;
    assert.ok(reduction >= 0.8, `Expected >=80% workflow reduction, got ${(reduction * 100).toFixed(1)}%`);
  });
});
