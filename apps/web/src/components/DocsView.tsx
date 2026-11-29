import React, { useEffect, useState } from 'react';
import { IS_STATIC_REPLAY, REPLAY_SNAPSHOT } from '../replayData';
import { StagedPanel, TactileButton } from './MotionPrimitives';
import type { NavTab } from './WelcomeView';

interface DocsViewProps {
  onNavigate?: (tab: NavTab, href: string) => void;
}

interface SummaryData {
  flagsmithVersion?: string;
  experimentId?: number;
  featureName?: string;
  totalIdentitiesSimulated?: number;
  warehouseEventsIngested?: number;
  liftPct?: number;
  winProbability?: number;
  credibleInterval95?: number[];
  guardrailProbeExperimentId?: number;
  guardrailProbeRollbackDecision?: string;
  guardrailProbeStats?: {
    controlIdentities: number;
    controlConversions: number;
    controlErrors: number;
    treatmentVariantKey: string;
    treatmentIdentities: number;
    treatmentConversions: number;
    treatmentErrors: number;
    goalLiftPct: number | null;
    guardrailLiftPct: number | null;
  };
}

const MCP_TOOLS = [
  { tool: 'flagsmith_check_warehouse', gate: 'Read-only', purpose: 'Verify PostgreSQL / ClickHouse warehouse status and ingested event count' },
  { tool: 'flagsmith_list_experiments', gate: 'Read-only', purpose: 'List experiments and rollout states in the target environment' },
  { tool: 'flagsmith_get_experiment', gate: 'Read-only', purpose: 'Fetch experiment definition, exposures payload, and Bayesian results' },
  { tool: 'flagsmith_diagnose_experiment_health', gate: 'Read-only', purpose: 'Run sample floor (50/5/100), SRM, and sparse-baseline guardrail z-test check' },
  { tool: 'flagsmith_refresh_experiment', gate: 'Safe refresh', purpose: 'Trigger exposures/refresh & results/refresh while handling 5-min 429 cooldowns' },
  { tool: 'flagsmith_get_approval_status', gate: 'Read-only', purpose: 'Check pending/approved/rejected state for a human approval ID' },
  { tool: 'flagsmith_propose_experiment_plan', gate: 'Propose only', purpose: 'Validate keyed variants and queue Gate #1 plan + React SDK diff' },
  { tool: 'flagsmith_execute_approved_plan', gate: 'Human Gate #1', purpose: 'Create warehouse link, keyed MV flag, metrics, experiment, and start/' },
  { tool: 'flagsmith_propose_rollout_decision', gate: 'Propose only', purpose: 'Package complete decision (variant/control/disable) + cleanup diff for Gate #2' },
  { tool: 'flagsmith_complete_experiment', gate: 'Human Gate #2', purpose: 'Execute POST .../complete/ cleanly after human approval' },
  { tool: 'flagsmith_propose_pause_experiment', gate: 'Propose only', purpose: 'Queue a pause request with rollback note explaining SPLIT segment overrides' },
  { tool: 'flagsmith_pause_experiment', gate: 'Human Gate', purpose: 'Call POST .../pause/ after human sign-off' },
  { tool: 'flagsmith_propose_rollout_update', gate: 'Propose only', purpose: 'Queue a traffic rollout percentage or variant split edit for approval' },
  { tool: 'flagsmith_update_experiment_rollout', gate: 'Human Gate', purpose: 'Apply PATCH .../rollout/ once approved' },
];

const OFFICIAL_RESOURCES = [
  { label: 'Flagsmith Experimentation Docs', url: 'https://docs.flagsmith.com/experimentation', desc: 'End-to-end architecture for warehouses, metrics, multivariate flags, and Bayesian results.' },
  { label: 'Set Up with a Coding Agent', url: 'https://docs.flagsmith.com/experimentation/set-up-with-a-coding-agent', desc: 'Flagsmith canonical agent setup guide for keyed variants and SDK events.' },
  { label: 'Flagsmith CLI v2 Docs', url: 'https://docs.flagsmith.com/integrating-with-flagsmith/CLI', desc: 'CLI commands, flagsmith.json config, --json / --jq projections, and evaluation.' },
  { label: 'Self-Host with Docker Compose', url: 'https://docs.flagsmith.com/deployment-self-hosting/hosting-guides/docker#experimentation', desc: 'Self-hosted Docker stack with Experimentation enabled.' },
  { label: 'Experimentation Statistics Glossary', url: 'https://docs.flagsmith.com/experimentation/statistics', desc: 'Control vs keyed variant definitions, Bayesian lift, credible intervals, and SRM.' },
  { label: 'Agent Skills Specification', url: 'https://agentskills.io/specification', desc: 'Open standard followed by .agents/skills/flagsmith-experiment-shipper/SKILL.md.' },
  { label: 'Flagsmith Open Source Repo', url: 'https://github.com/Flagsmith/flagsmith', desc: 'Pinned base image Docker release v2.295.2 and MCP openapi.json reference.' },
  { label: 'FlagShip GitHub Repository', url: 'https://github.com/toufiqfarhan0/flagsmith-hack', desc: 'Full source, tests, Docker Compose, packages, and e2e-runs evidence.' },
];

export const DocsView: React.FC<DocsViewProps> = ({ onNavigate }) => {
  const [summary, setSummary] = useState<SummaryData>(() => REPLAY_SNAPSHOT.summary as SummaryData);

  useEffect(() => {
    if (IS_STATIC_REPLAY) return;
    fetch(`${import.meta.env.BASE_URL}e2e-summary.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (json) setSummary(json);
      })
      .catch(() => undefined);
  }, []);

  const measurePayload = REPLAY_SNAPSHOT.measure?.cliOutputPayload;
  const skillFileStats = REPLAY_SNAPSHOT.measure?.skillFiles;
  const o200kPct = measurePayload?.o200kReductionPct ?? 74.6;
  const o200kRaw = measurePayload?.totalRawO200kTokens?.toLocaleString('en-US') ?? '1,658';
  const o200kCompact = measurePayload?.totalCompactO200kTokens?.toLocaleString('en-US') ?? '421';
  const skillTokens = skillFileStats?.skillMd?.o200kTokens?.toLocaleString('en-US') ?? '809';
  const provisionTokens = skillFileStats?.provisionMd?.o200kTokens?.toLocaleString('en-US') ?? '758';
  const liftStr = `+${Number(summary.liftPct ?? 181.0).toFixed(1)}%`;
  const winStr = `${((summary.winProbability ?? 0.9983) * 100).toFixed(2)}%`;

  function scrollToSection(id: string) {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return (
    <div className="container stack-lg">
      {/* Editorial Docs Hero */}
      <StagedPanel as="section" className="card stack-md">
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
            <span className="pill pill-neutral mono" style={{ fontSize: '11px', textTransform: 'uppercase' }}>
              SPEC-101 // DOCUMENTATION
            </span>
            <span className="pill pill-lime mono" style={{ fontSize: '11.5px', fontWeight: 600 }}>
              Flagsmith {summary.flagsmithVersion || '2.295.2'} Verified
            </span>
            <span className="mono" style={{ fontSize: '11.5px', color: 'var(--ink-secondary)' }}>
              Tracks 02 · 04 · 03 · 01
            </span>
          </div>
          <a
            href="https://github.com/toufiqfarhan0/flagsmith-hack"
            target="_blank"
            rel="noreferrer"
            className="btn btn-subtle mono"
            style={{ fontSize: '12px', padding: '6px 12px' }}
          >
            GitHub Repository -&gt;
          </a>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: '18px' }}>
          <div style={{ maxWidth: '74ch', display: 'grid', gap: '8px' }}>
            <h1 className="font-headline-lg">FlagShip Documentation, Setup &amp; API Reference</h1>
            <p style={{ margin: 0, color: 'var(--ink-secondary)', fontSize: '15px', lineHeight: 1.6 }}>
              Complete guide to self-hosting FlagShip on Flagsmith <code>{summary.flagsmithVersion || '2.295.2'}</code>, connecting
              Organisation API keys and Management API staging workflows, deploying the 3 MIT packages, enforcing HITL
              <code>403</code> approval gates, and verifying Track 01–04 hackathon evidence end to end.
            </p>
          </div>
          {onNavigate && (
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <TactileButton type="button" className="btn btn-primary" onClick={() => onNavigate('autopilot', '/autopilot')}>
                Open Autopilot
              </TactileButton>
              <TactileButton type="button" className="btn btn-secondary" onClick={() => onNavigate('verified', '/verified')}>
                Verified Scorecard
              </TactileButton>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', paddingTop: '6px', borderTop: '1px solid var(--surface-container)' }}>
          {[
            { id: 'doc-quickstart', label: '01 Quickstart & Docker' },
            { id: 'doc-safety', label: '02 Guardrails & Kill Switch' },
            { id: 'doc-packages', label: '03 Packages & MCP (14 Tools)' },
            { id: 'doc-skill', label: '04 Track 04 Skill & Tokens' },
            { id: 'doc-resources', label: '05 Toggle Wars & Resources' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              className="btn btn-subtle mono"
              style={{ fontSize: '11.5px', padding: '5px 10px' }}
              onClick={() => scrollToSection(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </StagedPanel>

      {/* SECTION 01: Quickstart, Docker & Self-Hosted API Connection */}
      <StagedPanel as="section" delay={0.04} className="card stack-md" aria-label="Quickstart and self-hosted setup">
        <div id="doc-quickstart" className="section-header" style={{ alignItems: 'center', paddingBottom: '12px', borderBottom: '1px solid var(--surface-container)', scrollMarginTop: '96px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span className="section-index">01</span>
            <h2 className="font-headline-sm">Quickstart, Self-Hosted Docker &amp; Management API</h2>
          </div>
          <span className="mono" style={{ fontSize: '11.5px', color: 'var(--ink-secondary)' }}>
            Reproducible Stack (<code>infra/docker-compose.yml</code>)
          </span>
        </div>

        <div className="grid-2">
          <div className="stack-sm">
            <h3 style={{ margin: 0, fontSize: '14px', fontWeight: 600 }}>Clean-Machine Boot Sequence</h3>
            <p style={{ margin: 0, fontSize: '13px', color: 'var(--ink-secondary)' }}>
              Boots pinned Flagsmith <code>2.295.2</code> + PostgreSQL <code>15.5-alpine</code> (<code>USE_POSTGRES_FOR_ANALYTICS=true</code>),
              auto-links the <code>flagsmith_database</code> warehouse, generates a Master API key into <code>.env.local</code>,
              and runs the seeded Control Plane + Web UI.
            </p>
            <div className="card-dark" style={{ padding: '14px' }}>
              <pre
                tabIndex={0}
                role="region"
                aria-label="Clean-machine quickstart commands"
                className="code-block"
                style={{ padding: 0, background: 'transparent', fontSize: '12px' }}
              >{`git clone https://github.com/toufiqfarhan0/flagsmith-hack.git
cd flagsmith-hack && npm install
npm run build
npm run infra:reset && npm run demo -- --prepare-only --seed
npm run dev
# Test full 10-path Docker E2E & Track 04 CLI lifecycle:
npm run test:e2e -- --no-write && npm run skill:verify`}</pre>
            </div>
          </div>

          <div className="stack-sm">
            <h3 style={{ margin: 0, fontSize: '14px', fontWeight: 600 }}>Local Services &amp; Flagsmith Dashboard Note</h3>
            <p style={{ margin: 0, fontSize: '13px', color: 'var(--ink-secondary)' }}>
              <code>npm run bootstrap</code> creates projects, flags, metrics, and experiments under{' '}
              <strong>Organisation #1 (<code>FlagShip Org</code>)</strong>. If you separately sign up in the UI,
              Flagsmith places you in a blank Organisation #2 unless invited to Org #1 or signed in with the bootstrapped
              <code>FLAGSMITH_ADMIN_EMAIL</code> (<code>admin@flagship.local</code>) from local <code>.env.local</code>.
            </p>
            <div tabIndex={0} role="region" aria-label="Service endpoints and port mapping" className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Surface</th>
                    <th>Endpoint</th>
                    <th>Notes</th>
                  </tr>
                </thead>
                <tbody className="mono" style={{ fontSize: '12px' }}>
                  <tr>
                    <td>FlagShip Web UI</td>
                    <td>http://localhost:5173</td>
                    <td>Landing (/), Workbench (/workbench), Docs (/docs)</td>
                  </tr>
                  <tr>
                    <td>Control Plane</td>
                    <td>http://localhost:4041</td>
                    <td>HITL queue, evaluator, traffic sim</td>
                  </tr>
                  <tr>
                    <td>Flagsmith REST API</td>
                    <td>http://localhost:8000</td>
                    <td>Docker compose: http://flagsmith:8000</td>
                  </tr>
                  <tr>
                    <td>SDK Events Ingestion</td>
                    <td>http://localhost:8000/api/</td>
                    <td>Postgres default (ClickHouse: :8080/)</td>
                  </tr>
                  <tr>
                    <td>Seeded Flagsmith Org</td>
                    <td>/organisation/1/projects</td>
                    <td>FlagShip Org · FlagShip Storefront</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Self-Hosted Flagsmith Management API Reference (Track 03 integration) */}
        <div style={{ background: 'var(--surface-low)', padding: '16px', borderRadius: '8px', display: 'grid', gap: '10px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
            <strong style={{ fontSize: '13.5px' }}>Self-Hosted Flagsmith Management API &amp; Staging Sync Reference (v2.295.2)</strong>
            <span className="mono" style={{ fontSize: '11px', color: 'var(--olive)', fontWeight: 600 }}>Host-Scoped Auth: FLAGSMITH_API_KEY_localhost_8000</span>
          </div>
          <p style={{ margin: 0, fontSize: '13px', color: 'var(--ink-secondary)' }}>
            Create an Organisation API Key under <strong>Organisation Settings -&gt; API Access</strong> in the target organisation
            (Organisation Administrator role required). Authenticate Management API requests with <code>Authorization: Api-Key &lt;KEY&gt;</code>
            (distinct from client <code>X-Environment-Key</code> SDK tokens):
          </p>
          <pre
            tabIndex={0}
            role="region"
            aria-label="Self-hosted Flagsmith Management API endpoints"
            className="code-block"
            style={{ fontSize: '12px' }}
          >{`# Docker host -> http://localhost:8000 | Compose service-to-service -> http://flagsmith:8000
GET   /api/v1/organisations/
GET   /api/v1/projects/?organisation=<org_id>
GET   /api/v1/environments/?project=<project_id>
GET   /api/v1/environments/<env_key>/featurestates/?feature=<feature_id>
PATCH /api/v1/environments/<env_key>/featurestates/<featurestate_id>/   # promote flags to Staging / Production`}</pre>
        </div>
      </StagedPanel>

      {/* SECTION 02: Safety Architecture, Guardrails & Kill-Switch Finding */}
      <StagedPanel as="section" delay={0.08} className="card stack-md" aria-label="Safety architecture and guardrail mechanics">
        <div id="doc-safety" className="section-header" style={{ alignItems: 'center', paddingBottom: '12px', borderBottom: '1px solid var(--surface-container)', scrollMarginTop: '96px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span className="section-index">02</span>
            <h2 className="font-headline-sm">Safety Architecture, Sparse Guardrails &amp; Kill-Switch Semantics</h2>
          </div>
          <span className="pill pill-lime mono" style={{ fontSize: '11px', fontWeight: 700 }}>Fail-Closed 403 Gates</span>
        </div>

        <div className="grid-3">
          <div style={{ background: 'var(--surface-low)', padding: '16px', borderRadius: '8px', display: 'grid', gap: '8px', alignContent: 'start' }}>
            <span className="mono" style={{ fontSize: '11px', fontWeight: 700, color: 'var(--olive)' }}>01 // DUAL APPROVAL GATES</span>
            <h3 style={{ margin: 0, fontSize: '15px' }}>Zero Unapproved Mutations</h3>
            <p style={{ margin: 0, fontSize: '13px', color: 'var(--ink-secondary)' }}>
              Every mutating endpoint and MCP tool checks <code>ProposalStore.assertApproved</code> before touching Flagsmith.
              Pending, rejected, missing, or mismatched proposals throw <code>ApprovalRequiredError</code> (HTTP <code>403</code> / MCP <code>isError: true</code>).
              Agents cannot self-approve.
            </p>
          </div>

          <div style={{ background: 'var(--surface-low)', padding: '16px', borderRadius: '8px', display: 'grid', gap: '8px', alignContent: 'start' }}>
            <span className="mono" style={{ fontSize: '11px', fontWeight: 700, color: 'var(--error)' }}>02 // SPARSE-BASELINE GUARDRAIL</span>
            <h3 style={{ margin: 0, fontSize: '15px' }}>Overrides Bayesian Wins</h3>
            <p style={{ margin: 0, fontSize: '13px', color: 'var(--ink-secondary)' }}>
              When <code>control</code> has <code>&lt; 5</code> error events, Flagsmith leaves <code>inference[variant] = null</code>.{' '}
              <code>evaluateExperimentHealth</code> runs a two-proportion z-test fallback (<code>z &gt;= 1.96</code>, <code>&gt;= 50</code> IDs/arm,
              <code>&gt;= 5</code> harmed events), tripping <code>guardrail_tripped</code> -&gt; <code>control</code>.
            </p>
          </div>

          <div style={{ background: 'var(--surface-low)', padding: '16px', borderRadius: '8px', display: 'grid', gap: '8px', alignContent: 'start' }}>
            <span className="mono" style={{ fontSize: '11px', fontWeight: 700, color: 'var(--ink-primary)' }}>03 // VERIFIED ROLLBACK TRAP</span>
            <h3 style={{ margin: 0, fontSize: '15px' }}>complete(&quot;control&quot;) vs flag disable</h3>
            <p style={{ margin: 0, fontSize: '13px', color: 'var(--ink-secondary)' }}>
              Verified live on <code>2.295.2</code>: while an experiment runs, <code>flagsmith flag disable</code> and <code>pause</code> leave
              the environment segment override active (<code>SPLIT</code> continues serving treatment). Only{' '}
              <code>POST .../complete/</code> with <code>rollout_decision: &quot;control&quot;</code> restores control immediately.
            </p>
          </div>
        </div>
      </StagedPanel>

      {/* SECTION 03: Reusable Open-Source Packages & 14-Tool MCP Reference */}
      <StagedPanel as="section" delay={0.12} className="card stack-md" aria-label="Reusable packages and 14-tool MCP specification">
        <div id="doc-packages" className="section-header" style={{ alignItems: 'center', paddingBottom: '12px', borderBottom: '1px solid var(--surface-container)', scrollMarginTop: '96px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span className="section-index">03</span>
            <h2 className="font-headline-sm">Reusable Packages (Track 03) &amp; 14-Tool <code translate="no">@flagship/mcp</code> Spec</h2>
          </div>
          <span className="mono" style={{ fontSize: '11.5px', color: 'var(--olive)', fontWeight: 600 }}>
            Verified via npm run smoke:consumer (.tgz tarballs)
          </span>
        </div>

        <div className="grid-2">
          <div className="stack-sm">
            <h3 style={{ margin: 0, fontSize: '14px', fontWeight: 600 }}>Install Packed Tarballs in Any Project</h3>
            <pre
              tabIndex={0}
              role="region"
              aria-label="Install FlagShip npm pack tarballs"
              className="code-block"
              style={{ fontSize: '12px' }}
            >{`npm pack -w @flagship/exp-client -w @flagship/mcp -w @flagship/inspector --pack-destination /tmp/flagship-packs
npm install /tmp/flagship-packs/flagship-*.tgz @flagsmith/flagsmith react
npx flagship-mcp`}</pre>
          </div>

          <div className="stack-sm">
            <h3 style={{ margin: 0, fontSize: '14px', fontWeight: 600 }}>Zero-Secret MCP Client Config</h3>
            <pre
              tabIndex={0}
              role="region"
              aria-label="Root .mcp.json stdio MCP configuration"
              className="code-block"
              style={{ fontSize: '12px' }}
            >{`// .mcp.json (Claude Code / Cursor / VS Code — auto-loads .env.local):
{
  "mcpServers": {
    "flagship": { "command": "node", "args": ["./packages/flagship-mcp/dist/index.js"] }
  }
}
// Antigravity mcp_config.json uses cmd /c launcher (see docs/MCP_AGENT_RUN.md)`}</pre>
          </div>
        </div>

        <div tabIndex={0} role="region" aria-label="14-tool MCP security and approval audit table" className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Tool Name</th>
                <th>Gate Policy</th>
                <th>Responsibility</th>
              </tr>
            </thead>
            <tbody style={{ fontSize: '12.5px' }}>
              {MCP_TOOLS.map((item) => (
                <tr key={item.tool}>
                  <td className="mono" style={{ fontWeight: 600 }} translate="no">{item.tool}</td>
                  <td className="mono">
                    <span
                      style={{
                        padding: '2px 7px',
                        borderRadius: '4px',
                        fontSize: '11px',
                        fontWeight: 600,
                        background: item.gate.startsWith('Human') ? 'var(--lime)' : 'var(--surface-container)',
                        color: '#000',
                      }}
                    >
                      {item.gate}
                    </span>
                  </td>
                  <td style={{ color: 'var(--ink-secondary)' }}>{item.purpose}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </StagedPanel>

      {/* SECTION 04: Track 04 Agent Skill & Token Measurements */}
      <StagedPanel as="section" delay={0.16} className="card stack-md" aria-label="Track 04 Agent Skill documentation and token benchmarks">
        <div id="doc-skill" className="section-header" style={{ alignItems: 'center', paddingBottom: '12px', borderBottom: '1px solid var(--surface-container)', scrollMarginTop: '96px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span className="section-index">04</span>
            <h2 className="font-headline-sm">Track 04 Agent Skill (<code translate="no">flagsmith-experiment-shipper</code>)</h2>
          </div>
          <span className="pill pill-lime mono" style={{ fontSize: '11px', fontWeight: 700 }}>
            {o200kPct}% o200k_base Saved ({o200kRaw} -&gt; {o200kCompact}, 3 metrics)
          </span>
        </div>

        <div className="grid-2">
          <div className="stack-sm">
            <h3 style={{ margin: 0, fontSize: '14px', fontWeight: 600 }}><code>agentskills.io</code> Progressive Disclosure Layout</h3>
            <p style={{ margin: 0, fontSize: '13px', color: 'var(--ink-secondary)' }}>
              Uses official Flagsmith CLI v2 wherever it has the verb (<code>feature create</code>, <code>variant add</code>,{' '}
              <code>evaluate</code>, <code>--archive</code>) and REST via <code>flagsmith api</code> for experiment lifecycle
              endpoints. Validated via <code>skills-ref validate</code> (<code>npm test</code>) and 19-step{' '}
              <code>npm run skill:verify</code> against throwaway Docker environments.
            </p>
            <pre
              tabIndex={0}
              role="region"
              aria-label="Track 04 skill directory tree and token sizes"
              className="code-block"
              style={{ fontSize: '12px' }}
            >{`.agents/skills/flagsmith-experiment-shipper/
├── SKILL.md                  # 29 lines · 3,209 chars · ${skillTokens} o200k_base tokens
├── references/
│   ├── provision.md          # Loaded at Gate #1 · 3,007 chars · ${provisionTokens} o200k_base
│   └── api-gotchas.md        # Loaded on errors (5-min 429, keyed variants, rollback)
└── scripts/
    └── exp_compact.sh        # 5-stage --json --jq projections (${o200kRaw} -> ${o200kCompact} o200k_base)`}</pre>
          </div>

          <div className="stack-sm">
            <h3 style={{ margin: 0, fontSize: '14px', fontWeight: 600 }}>Separate Telemetry Disclosure (Never Blended)</h3>
            <div tabIndex={0} role="region" aria-label="Separated token telemetry breakdown" className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Measurement Scope</th>
                    <th>Measured Output</th>
                  </tr>
                </thead>
                <tbody style={{ fontSize: '12.5px' }}>
                  <tr>
                    <td><strong>CLI output payload (<code>o200k_base</code>)</strong></td>
                    <td className="mono">{o200kRaw} -&gt; {o200kCompact} tokens (<strong>{o200kPct}% saved</strong> across 5 stages, measured with 3 metrics; commit 79a9c9f: 77.5%)</td>
                  </tr>
                  <tr>
                    <td><strong>Skill prompt footprint</strong></td>
                    <td className="mono">SKILL.md {skillTokens} tokens (provision.md {provisionTokens} on demand)</td>
                  </tr>
                  <tr>
                    <td><strong>MCP agent: Antigravity, model gemini-4-hydrogen</strong></td>
                    <td className="mono">26,477 uncached input / 10,268 output across 7 live MCP turns (2026-11-28 Exp #5 run, removed on volume reset)</td>
                  </tr>
                  <tr>
                    <td><strong>Control Plane hypothesis planner</strong></td>
                    <td className="mono">gemini-3-flash-preview via Gemini API (live-tested); deterministic-ast offline fallback</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </StagedPanel>

      {/* SECTION 05: Toggle Wars Alignment & Official Resources */}
      <StagedPanel as="section" delay={0.2} className="card stack-md" aria-label="Toggle Wars track mapping and official resources">
        <div id="doc-resources" className="section-header" style={{ alignItems: 'center', paddingBottom: '12px', borderBottom: '1px solid var(--surface-container)', scrollMarginTop: '96px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span className="section-index">05</span>
            <h2 className="font-headline-sm">Toggle Wars Track Alignment &amp; Official Flagsmith Resources</h2>
          </div>
          <span className="mono" style={{ fontSize: '11.5px', color: 'var(--ink-secondary)' }}>
            Exp #{summary.experimentId ?? 2} ({liftStr}, {winStr}) · Exp #{summary.guardrailProbeExperimentId ?? 3} (guardrail_tripped)
          </span>
        </div>

        <div tabIndex={0} role="region" aria-label="Toggle Wars track alignment matrix" className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Toggle Wars Track</th>
                <th>How FlagShip Satisfies Every Criterion</th>
                <th>Verification Command</th>
              </tr>
            </thead>
            <tbody style={{ fontSize: '12.5px' }}>
              <tr>
                <td><strong>Track 02 · AI Agents &amp; Feature Flags</strong></td>
                <td>Hypothesis planner + 14-tool <code>@flagship/mcp</code> + <code>403 APPROVAL_REQUIRED</code> dual gates + sparse guardrail rollback + cleanup PR patch</td>
                <td className="mono">npm run test:e2e -- --no-write</td>
              </tr>
              <tr>
                <td><strong>Track 04 · Flagsmith Agent Skills</strong></td>
                <td>Full lifecycle CLI v2 skill (<code>skills-ref</code> valid), <code>complete(&quot;control&quot;)</code> kill-switch proof, {o200kPct}% <code>o200k_base</code> CLI reduction</td>
                <td className="mono">npm run skill:verify</td>
              </tr>
              <tr>
                <td><strong>Track 03 · Build on Open Source Flagsmith</strong></td>
                <td>Reproducible self-hosted Flagsmith <code>2.295.2</code> Docker Compose + 3 tarball-tested MIT packages (<code>@flagship/mcp</code>, <code>@flagship/exp-client</code>, <code>@flagship/inspector</code>)</td>
                <td className="mono">npm run smoke:consumer</td>
              </tr>
              <tr>
                <td><strong>Track 01 · Test Something Real</strong></td>
                <td>DevFlow Cloud Compute live SDK checkout on keyed <code>checkout_estimator_flow</code> + simulated 240-ID cohort (<code>{liftStr}</code>, <code>{winStr}</code>)</td>
                <td className="mono">npm run demo</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="grid-2">
          {OFFICIAL_RESOURCES.map((res) => (
            <a
              key={res.url}
              href={res.url}
              target="_blank"
              rel="noreferrer"
              className="spec-row"
              style={{ textDecoration: 'none', padding: '12px 14px' }}
            >
              <div style={{ display: 'grid', gap: '3px', minWidth: 0 }}>
                <strong style={{ fontSize: '13px', color: 'var(--ink-primary)' }}>{res.label} -&gt;</strong>
                <span style={{ fontSize: '12px', color: 'var(--ink-secondary)' }}>{res.desc}</span>
              </div>
            </a>
          ))}
        </div>
      </StagedPanel>
    </div>
  );
};
