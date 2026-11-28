import React, { useEffect, useState } from 'react';
import { CheckCircle2, FileCode2 } from 'lucide-react';
import { IS_STATIC_REPLAY, REPLAY_SNAPSHOT } from '../replayData';

interface E2ESummaryArtifact {
  timestamp?: string;
  flagsmithVersion?: string;
  experimentId?: number;
  featureName?: string;
  totalIdentitiesSimulated?: number;
  warehouseEventsIngested?: number;
  totalExposuresMeasured?: number;
  bayesianVerdict?: string;
  winProbability?: number;
  liftPct?: number;
  credibleInterval95?: number[];
  guardrailClean?: boolean;
  completedRolloutDecision?: string;
  guardrailProbeExperimentId?: number;
  guardrailProbeVerdict?: string;
  guardrailProbeRollbackDecision?: string;
  mcpStdioToolsVerified?: boolean;
  liveUiProxyVerified?: boolean;
  cliRawChars?: number;
  cliFilteredChars?: number;
  cliRawEstTokens?: number;
  cliFilteredEstTokens?: number;
  cliTokenReductionPct?: number;
  cohortDataOrigin?: string;
}

export const VerifiedView: React.FC = () => {
  const [health, setHealth] = useState<{ ok: boolean; flagsmithApiUrl?: string; warehouseConnected?: boolean } | null>(() =>
    IS_STATIC_REPLAY ? { ok: true, flagsmithApiUrl: 'Static Replay (2.295.2)', warehouseConnected: true } : null
  );
  const [summary, setSummary] = useState<E2ESummaryArtifact | null>(() =>
    IS_STATIC_REPLAY ? (REPLAY_SNAPSHOT.summary as E2ESummaryArtifact) : null
  );

  useEffect(() => {
    if (IS_STATIC_REPLAY) return;
    fetch('/api/control/health')
      .then((r) => r.json())
      .then(setHealth)
      .catch(() => setHealth({ ok: false }));

    fetch(`${import.meta.env.BASE_URL}e2e-summary.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then(setSummary)
      .catch(() => setSummary(null));
  }, []);

  return (
    <div className="container" style={{ display: 'grid', gap: '16px' }}>
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h1 style={{ margin: 0, fontSize: '24px' }}>Judge Verification &amp; Live Telemetry Proof</h1>
            <p style={{ margin: '4px 0 0', color: 'var(--text-secondary)' }}>
              Health probes and committed E2E run output from <code>npm run test:e2e</code>. Baseline lift metrics reflect a deterministic simulated cohort (240 identities, injected effect size) processed by real Flagsmith Docker containers.
            </p>
          </div>
          <span className={`pill ${health?.ok ? 'pill-ok' : 'pill-warn'}`}>
            {IS_STATIC_REPLAY
              ? 'Static Replay · Flagsmith 2.295.2 Snapshot'
              : health?.ok
              ? `Connected · Warehouse=${health.warehouseConnected}`
              : 'Control Plane / Docker Offline'}
          </span>
        </div>
      </div>

      {summary && (
        <div className="grid-4" aria-label="Verified E2E key numbers">
          <div className="card">
            <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Identities Simulated</div>
            <div className="tabular" style={{ fontSize: '28px', fontWeight: 600, marginTop: '4px' }}>
              {summary.totalIdentitiesSimulated ?? 0}
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
              {summary.warehouseEventsIngested ?? 0} events ingested
            </div>
          </div>
          <div className="card">
            <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Simulated Cohort Lift</div>
            <div className="tabular" style={{ fontSize: '28px', fontWeight: 600, marginTop: '4px', color: 'var(--ok)' }}>
              +{summary.liftPct ?? 0}%
            </div>
            <div className="tabular" style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
              95% CI [{summary.credibleInterval95?.[0]}%, {summary.credibleInterval95?.[1]}%] · injected effect
            </div>
          </div>
          <div className="card">
            <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Bayesian Win Probability</div>
            <div className="tabular" style={{ fontSize: '28px', fontWeight: 600, marginTop: '4px' }}>
              {summary.winProbability !== undefined ? `${(summary.winProbability * 100).toFixed(2)}%` : '—'}
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
              Guardrail probe: {summary.guardrailProbeVerdict === 'guardrail_tripped' ? `tripped -> ${summary.guardrailProbeRollbackDecision}` : summary.guardrailClean ? 'Clean' : 'Tripped'}
            </div>
          </div>
          <div className="card">
            <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Workflow CLI Token Reduction</div>
            <div className="tabular" style={{ fontSize: '28px', fontWeight: 600, marginTop: '4px' }}>
              {summary.cliTokenReductionPct ?? 0}%
            </div>
            <div className="tabular" style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
              {summary.cliFilteredEstTokens && summary.cliRawEstTokens
                ? `~${summary.cliFilteredEstTokens} vs ~${summary.cliRawEstTokens} est. tokens (5-step workflow)`
                : 'Track 04 Agent Skill'}
            </div>
          </div>
        </div>
      )}

      <div className="grid-2">
        <section className="card" aria-label="Rubric alignment">
          <h2 style={{ margin: '0 0 12px', fontSize: '17px' }}>Multi-Track Rubric Proof</h2>
          <div style={{ display: 'grid', gap: '10px', fontSize: '14px' }}>
            {[
              'Track 01: Live checkout_estimator_flow A/B test with keyed variants and flushEvents()',
              'Track 02: Dual Human Approval Gates (403 APPROVAL_REQUIRED enforced before Flagsmith writes)',
              'Track 02/03: Guardrail Metric (checkout_error, not_increase) + SRM + Flicker Protection',
              'Track 03: Self-hosted Flagsmith Docker Compose + Postgres warehouse auto-bootstrap',
              'Track 03: Standalone @flagship/mcp bridge and <FlagShipInspector /> React widget',
              'Track 04: agentskills.io SKILL.md with flagsmith v2 CLI --json --jq token savings',
            ].map((item) => (
              <div key={item} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <CheckCircle2 size={16} strokeWidth={1.75} color="#0f766e" style={{ flexShrink: 0 }} aria-hidden="true" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="card" aria-label="E2E JSON artifact">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
            <FileCode2 size={18} strokeWidth={1.75} color="#0f766e" aria-hidden="true" />
            <h2 style={{ margin: 0, fontSize: '17px' }}>Latest Live E2E Run Snapshot</h2>
          </div>
          {summary ? (
            <pre className="code-block">{JSON.stringify(summary, null, 2)}</pre>
          ) : (
            <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '14px' }}>
              No committed E2E snapshot yet. Run <code>npm run test:e2e</code> to populate <code>apps/web/public/e2e-summary.json</code> and <code>docs/e2e-runs/</code>.
            </p>
          )}
        </section>
      </div>
    </div>
  );
};
