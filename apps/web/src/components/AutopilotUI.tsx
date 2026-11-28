import React, { useCallback, useEffect, useId, useState } from 'react';
import { ShieldCheck, ShieldAlert, Check, X, Play, RefreshCw, Zap, Terminal } from 'lucide-react';
import { IS_STATIC_REPLAY, REPLAY_SNAPSHOT } from '../replayData';

interface ProposalRecord {
  id: string;
  kind: 'provision_experiment' | 'complete_experiment';
  status: 'pending' | 'approved' | 'rejected' | 'executed';
  summary: string;
  createdAt: string;
  decidedBy?: string;
  payload: {
    kind: string;
    experimentId?: number;
    plannerMode?: string;
    codeDiffPreview?: string;
    cleanupDiffPreview?: string;
    rationale?: string;
    plan?: Record<string, unknown>;
    decision?: { rollout_decision: string; rollout_variant?: number };
  };
}

interface ExperimentSummary {
  id: number;
  name: string;
  status: string;
  hypothesis: string;
  rollout_decision?: string | null;
  feature?: { name?: string; initial_value?: unknown } | number;
}

interface EvaluationPayload {
  experiment: ExperimentSummary;
  report: {
    verdict: string;
    recommendedDecision: string | null;
    recommendedVariantKey: string | null;
    recommendedVariantId: number | null;
    totalExposures: number;
    exposuresByVariant: Record<string, number>;
    quarantinedIdentities: number;
    srmPValue: number | null;
    srmDetected: boolean;
    reasons: string[];
    metrics: Array<{
      metricId: number;
      metricName: string;
      aggregation: string;
      expectedDirection: string;
      isGuardrail: boolean;
      guardrailHarmDetected: boolean;
      variants: Array<{
        variantKey: string;
        identities: number;
        sum: number;
        mean: number;
        lift: number | null;
        ciLow: number | null;
        ciHigh: number | null;
        chanceToWin: number | null;
      }>;
    }>;
  };
  cleanup: { diff: string; cliArchiveCommand: string } | null;
}

interface StateResponse {
  config: {
    flagsmithApiUrl: string;
    flagsmithEventsUrl: string;
    projectId: string;
    environmentKey: string;
    environmentName: string;
  };
  warehouse: { connected: boolean; connections: Array<{ status: string; total_events_received?: number }> } | null;
  experiments: ExperimentSummary[];
  proposals: ProposalRecord[];
  auditLog: Array<{ id: string; timestamp: string; actor: string; action: string; detail: string }>;
  activeExperimentId: number | null;
}

const CredibleIntervalBar: React.FC<{
  ciLow: number | null;
  ciHigh: number | null;
  lift: number | null;
  isGuardrail: boolean;
  harmDetected: boolean;
}> = ({ ciLow, ciHigh, lift, isGuardrail, harmDetected }) => {
  if (ciLow === null || ciHigh === null) {
    return <span style={{ color: 'var(--text-muted)' }}>—</span>;
  }
  // Map range [-1.0, +2.5] -> [0%, 100%]
  const minDomain = -1.0;
  const maxDomain = 2.5;
  const span = maxDomain - minDomain;
  const toPct = (v: number) => Math.max(0, Math.min(100, ((v - minDomain) / span) * 100));

  const zeroPct = toPct(0);
  const leftPct = toPct(Math.min(ciLow, ciHigh));
  const rightPct = toPct(Math.max(ciLow, ciHigh));
  const widthPct = Math.max(2, rightPct - leftPct);

  const color = harmDetected
    ? '#b91c1c'
    : !isGuardrail && ciLow > 0
    ? '#047857'
    : lift !== null && lift < 0 && !isGuardrail
    ? '#b91c1c'
    : '#64748b';

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
      <div className="ci-track" aria-hidden="true">
        <div className="ci-zero-line" style={{ left: `${zeroPct}%` }} />
        <div className="ci-bar" style={{ left: `${leftPct}%`, width: `${widthPct}%`, background: color }} />
      </div>
      <span className="tabular mono" style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
        [{(ciLow * 100).toFixed(1)}%, {(ciHigh * 100).toFixed(1)}%]
      </span>
    </div>
  );
};

export const AutopilotUI: React.FC = () => {
  const hypothesisId = useId();
  const [state, setState] = useState<StateResponse | null>(() =>
    IS_STATIC_REPLAY ? (REPLAY_SNAPSHOT.autopilotState as unknown as StateResponse) : null
  );
  const [hypothesis, setHypothesis] = useState(
    'Replacing static pricing tier cards with an interactive workload-to-cost estimator increases checkout_completed by at least 20% without increasing checkout_error.'
  );
  const [selectedExpId, setSelectedExpId] = useState<number | null>(() =>
    IS_STATIC_REPLAY ? (REPLAY_SNAPSHOT.autopilotState.activeExperimentId as number) : null
  );
  const [evalData, setEvalData] = useState<EvaluationPayload | null>(() =>
    IS_STATIC_REPLAY
      ? ((REPLAY_SNAPSHOT.evaluations as Record<string, EvaluationPayload>)[
          String(REPLAY_SNAPSHOT.autopilotState.activeExperimentId)
        ] ?? null)
      : null
  );
  const [banner, setBanner] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [lastPlannerMode, setLastPlannerMode] = useState<string | null>(null);

  const replayLockMsg = 'Disabled in static replay mode — run `npm run demo` locally for live mutations.';

  const loadState = useCallback(async () => {
    if (IS_STATIC_REPLAY) return;
    const res = await fetch('/api/control/v1/state');
    if (res.ok) {
      const data = (await res.json()) as StateResponse;
      setState(data);
      setSelectedExpId((prev) => prev || data.activeExperimentId || data.experiments[0]?.id || null);
    }
  }, []);

  const loadEval = useCallback(async (expId: number) => {
    if (IS_STATIC_REPLAY) {
      const map = REPLAY_SNAPSHOT.evaluations as Record<string, EvaluationPayload>;
      setEvalData(map[String(expId)] ?? null);
      return;
    }
    const res = await fetch(`/api/control/v1/experiments/${expId}/evaluate`);
    if (res.ok) {
      setEvalData((await res.json()) as EvaluationPayload);
    }
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  useEffect(() => {
    if (selectedExpId) loadEval(selectedExpId);
  }, [selectedExpId, loadEval]);

  async function runAction(label: string, fn: () => Promise<void>) {
    setBusy(label);
    setBanner(null);
    try {
      await fn();
      await loadState();
      if (selectedExpId) await loadEval(selectedExpId);
    } catch (err) {
      setBanner({ kind: 'err', text: (err as Error).message });
    } finally {
      setBusy(null);
    }
  }

  async function proposePlan() {
    await runAction('propose', async () => {
      const res = await fetch('/api/control/v1/plans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hypothesis }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to create plan');
      setLastPlannerMode(json.plannerMode || 'deterministic-ast');
      setBanner({ kind: 'ok', text: `Queued proposal ${json.proposal.id} (${json.plannerMode}). Human approval required.` });
    });
  }

  async function testBlockedExecution(proposalId: string) {
    await runAction(`guard-${proposalId}`, async () => {
      const res = await fetch(`/api/control/v1/plans/${proposalId}/execute`, { method: 'POST' });
      const json = await res.json();
      if (res.status === 403) {
        setBanner({ kind: 'ok', text: `HITL Guard Verified (HTTP 403): ${json.message}` });
        return;
      }
      throw new Error(`Expected 403 block, got HTTP ${res.status}`);
    });
  }

  async function approveProposal(id: string) {
    await runAction(`approve-${id}`, async () => {
      const res = await fetch(`/api/control/v1/approvals/${id}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reviewer: 'human-operator' }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setBanner({ kind: 'ok', text: `Human approved ${id}. Ready to execute.` });
    });
  }

  async function rejectProposal(id: string) {
    await runAction(`reject-${id}`, async () => {
      const res = await fetch(`/api/control/v1/approvals/${id}/reject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Rejected in Autopilot UI' }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setBanner({ kind: 'ok', text: `Rejected ${id}. Flagsmith untouched.` });
    });
  }

  async function executeApprovedPlan(id: string) {
    await runAction(`exec-${id}`, async () => {
      const res = await fetch(`/api/control/v1/plans/${id}/execute`, { method: 'POST' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || json.error);
      setSelectedExpId(json.experiment.id);
      setBanner({ kind: 'ok', text: `Provisioned flag and metrics; started Experiment #${json.experiment.id}.` });
    });
  }

  async function completeApprovedExperiment(expId: number, proposalId: string) {
    await runAction(`complete-${proposalId}`, async () => {
      const res = await fetch(`/api/control/v1/experiments/${expId}/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ proposalId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || json.error);
      setBanner({ kind: 'ok', text: `Experiment #${expId} completed (${json.experiment.rollout_decision}).` });
    });
  }

  async function simulateTraffic(guardrailSpike: boolean) {
    await runAction('simulate', async () => {
      const selectedExp = state?.experiments.find((e) => e.id === selectedExpId);
      const featureObj = typeof selectedExp?.feature === 'object' ? selectedExp.feature : null;
      const res = await fetch('/api/control/v1/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          count: 240,
          ...(featureObj?.name ? { featureName: featureObj.name } : {}),
          ...(featureObj?.initial_value !== undefined ? { controlValue: String(featureObj.initial_value) } : {}),
          simulateGuardrailSpike: guardrailSpike,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setBanner({
        kind: 'ok',
        text: `Sent 240 identities via @flagsmith/nodejs (${JSON.stringify(json.summary.byVariant)}).`,
      });
    });
  }

  async function refreshFlagsmith() {
    if (!selectedExpId) return;
    await runAction('refresh', async () => {
      const res = await fetch(`/api/control/v1/experiments/${selectedExpId}/refresh`, { method: 'POST' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setBanner({
        kind: 'ok',
        text: `Refresh triggered (exposures=${json.exposuresRefresh.accepted ? 'accepted' : 'throttled'}, results=${json.resultsRefresh.accepted ? 'accepted' : 'throttled'}).`,
      });
    });
  }

  async function proposeCompletion() {
    if (!selectedExpId) return;
    await runAction('propose-complete', async () => {
      const res = await fetch(`/api/control/v1/experiments/${selectedExpId}/propose-complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setBanner({ kind: 'ok', text: `Queued rollout decision proposal ${json.proposal.id} for human sign-off.` });
    });
  }

  return (
    <div className="container" style={{ display: 'grid', gap: '16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '26px', lineHeight: 1.2 }}>
            Human-in-the-Loop Experiment Autopilot
          </h1>
          <p style={{ margin: '4px 0 0', color: 'var(--text-secondary)', maxWidth: '65ch' }}>
            Plans Flagsmith experiments and rollout diffs, blocks live mutations until human sign-off, and forces rollback to control when error guardrails spike. Simulation buttons send deterministic cohorts with an injected effect size.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <span className="pill pill-neutral mono" translate="no">
            {state?.config.flagsmithApiUrl || 'http://localhost:8000'}
          </span>
          <span className={`pill ${state?.warehouse?.connected ? 'pill-ok' : 'pill-warn'}`}>
            Warehouse: {state?.warehouse?.connected ? 'Connected' : 'Pending / Offline'}
          </span>
        </div>
      </div>

      <div aria-live="polite">
        {banner && (
          <div
            role="status"
            className="card"
            style={{
              background: banner.kind === 'ok' ? 'var(--ok-soft)' : 'var(--danger-soft)',
              borderColor: banner.kind === 'ok' ? 'var(--ok-border)' : 'var(--danger-border)',
              color: banner.kind === 'ok' ? 'var(--ok)' : 'var(--danger)',
              padding: '12px 16px',
              fontWeight: 500,
            }}
          >
            {banner.text}
          </div>
        )}
      </div>

      {/* Step 1: Hypothesis Planner */}
      <section className="card" aria-label="Propose experiment plan">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '17px' }}>1. Propose Experiment from Hypothesis (Read-Only)</h2>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
              Planner tested live with Gemini (<code>gemini-3-flash-preview</code>); Claude/OpenAI adapters present in code (not live-tested); <code>deterministic-ast</code> offline fallback.
            </div>
          </div>
          {lastPlannerMode && (
            <span
              className={`pill ${lastPlannerMode === 'deterministic-ast' ? 'pill-warn' : 'pill-ok'}`}
              title="Planner backend used for the last proposal"
              style={{ fontSize: '11px' }}
            >
              planner: {lastPlannerMode}
            </span>
          )}
        </div>
        <div style={{ display: 'grid', gap: '12px' }}>
          <div>
            <label htmlFor={hypothesisId} className="field-label">
              Experiment Hypothesis
            </label>
            <textarea
              id={hypothesisId}
              name="hypothesis"
              className="textarea"
              rows={2}
              value={hypothesis}
              onChange={(e) => setHypothesis(e.target.value)}
            />
          </div>
          <div>
            <button
              type="button"
              className="btn btn-primary"
              disabled={IS_STATIC_REPLAY || busy !== null}
              title={IS_STATIC_REPLAY ? replayLockMsg : undefined}
              onClick={proposePlan}
            >
              <Zap size={15} strokeWidth={1.75} aria-hidden="true" />
              {busy === 'propose' ? 'Planning…' : 'Propose Experiment Plan'}
            </button>
          </div>
        </div>
      </section>

      {/* Step 2: Pending & Recent Proposals (HITL Gates) */}
      <section className="card" aria-label="Human approval queue">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
          <h2 style={{ margin: 0, fontSize: '17px' }}>2. Human Approval Queue</h2>
          <span className="mono tabular" style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
            {state?.proposals.length || 0} proposals
          </span>
        </div>
        {!state?.proposals.length && (
          <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '14px' }}>
            No proposals queued yet. Create one above or propose completion on an active experiment below.
          </p>
        )}
        <div style={{ display: 'grid', gap: '12px' }}>
          {state?.proposals.slice(0, 6).map((prop) => (
            <div key={prop.id} style={{ border: '1px solid var(--hairline)', borderRadius: '8px', padding: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: '14px' }}>{prop.summary}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                    ID: <code translate="no">{prop.id}</code> · Kind: <code translate="no">{prop.kind}</code>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  {prop.payload.plannerMode && (
                    <span
                      className={`pill ${prop.payload.plannerMode === 'deterministic-ast' ? 'pill-warn' : 'pill-ok'}`}
                      title="Planner backend that synthesized this plan"
                      style={{ fontSize: '11px' }}
                    >
                      planner: {prop.payload.plannerMode}
                    </span>
                  )}
                  <span
                    className={`pill ${
                      prop.status === 'executed' || prop.status === 'approved'
                        ? 'pill-ok'
                        : prop.status === 'rejected'
                        ? 'pill-danger'
                        : 'pill-warn'
                    }`}
                  >
                    {prop.status}
                  </span>
                </div>
              </div>

              {(prop.payload.codeDiffPreview || prop.payload.cleanupDiffPreview) && (
                <pre className="code-block" style={{ marginTop: '12px' }}>
                  {prop.payload.codeDiffPreview || prop.payload.cleanupDiffPreview}
                </pre>
              )}

              <div style={{ display: 'flex', gap: '8px', marginTop: '12px', flexWrap: 'wrap' }}>
                {prop.status === 'pending' && (
                  <>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={IS_STATIC_REPLAY || busy !== null}
                      title={IS_STATIC_REPLAY ? replayLockMsg : undefined}
                      onClick={() => approveProposal(prop.id)}
                    >
                      <Check size={14} strokeWidth={1.75} aria-hidden="true" /> Human Approve
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger"
                      disabled={IS_STATIC_REPLAY || busy !== null}
                      title={IS_STATIC_REPLAY ? replayLockMsg : undefined}
                      onClick={() => rejectProposal(prop.id)}
                    >
                      <X size={14} strokeWidth={1.75} aria-hidden="true" /> Reject
                    </button>
                    {prop.kind === 'provision_experiment' && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={IS_STATIC_REPLAY || busy !== null}
                        title={IS_STATIC_REPLAY ? replayLockMsg : undefined}
                        onClick={() => testBlockedExecution(prop.id)}
                      >
                        Test HITL Block (403)
                      </button>
                    )}
                  </>
                )}
                {prop.status === 'approved' && prop.kind === 'provision_experiment' && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={IS_STATIC_REPLAY || busy !== null}
                    title={IS_STATIC_REPLAY ? replayLockMsg : undefined}
                    onClick={() => executeApprovedPlan(prop.id)}
                  >
                    <Play size={14} strokeWidth={1.75} aria-hidden="true" /> Execute Approved Plan
                  </button>
                )}
                {prop.status === 'approved' && prop.kind === 'complete_experiment' && (prop.payload.experimentId ?? selectedExpId) && (
                  <button
                    type="button"
                    className={prop.payload.decision?.rollout_decision === 'control' ? 'btn btn-danger' : 'btn btn-primary'}
                    disabled={IS_STATIC_REPLAY || busy !== null}
                    title={IS_STATIC_REPLAY ? replayLockMsg : undefined}
                    onClick={() => completeApprovedExperiment((prop.payload.experimentId ?? selectedExpId)!, prop.id)}
                  >
                    <ShieldCheck size={14} strokeWidth={1.75} aria-hidden="true" />{' '}
                    {prop.payload.decision?.rollout_decision === 'control'
                      ? 'Complete & Rollback to Control'
                      : 'Complete & Ship Winner'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Step 3: Live Bayesian + Guardrail Scorecard */}
      <section className="card" aria-label="Bayesian and guardrail scorecard">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <h2 style={{ margin: 0, fontSize: '17px' }}>3. Live Flagsmith Bayesian &amp; Guardrail Scorecard</h2>
            {state?.experiments && state.experiments.length > 0 && (
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: 'var(--text-secondary)' }}>
                <span>Experiment:</span>
                <select
                  aria-label="Select Flagsmith experiment"
                  className="input"
                  style={{ width: 'auto', padding: '4px 8px', fontSize: '12px' }}
                  value={selectedExpId ?? ''}
                  onChange={(e) => setSelectedExpId(Number(e.target.value))}
                >
                  {state.experiments.map((exp) => (
                    <option key={exp.id} value={exp.id}>
                      #{exp.id} · {exp.name} ({exp.status})
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={IS_STATIC_REPLAY || busy !== null}
              title={IS_STATIC_REPLAY ? replayLockMsg : undefined}
              onClick={() => simulateTraffic(false)}
            >
              {busy === 'simulate' ? 'Simulating…' : 'Simulate 240 Users'}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={IS_STATIC_REPLAY || busy !== null}
              title={IS_STATIC_REPLAY ? replayLockMsg : undefined}
              onClick={() => simulateTraffic(true)}
            >
              Simulate Guardrail Spike
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={IS_STATIC_REPLAY || busy !== null || !selectedExpId}
              title={IS_STATIC_REPLAY ? replayLockMsg : undefined}
              onClick={refreshFlagsmith}
            >
              <RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" /> Refresh Stats
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={IS_STATIC_REPLAY || busy !== null || !selectedExpId}
              title={IS_STATIC_REPLAY ? replayLockMsg : undefined}
              onClick={proposeCompletion}
            >
              Propose Completion
            </button>
          </div>
        </div>

        {evalData ? (
          <div style={{ display: 'grid', gap: '16px' }}>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
              <span className="pill pill-neutral tabular">
                Experiment #{evalData.experiment.id} ({evalData.experiment.status})
              </span>
              <span
                className={`pill ${
                  evalData.report.verdict === 'ready_to_ship'
                    ? 'pill-ok'
                    : evalData.report.verdict === 'guardrail_tripped' || evalData.report.verdict === 'srm_warning'
                    ? 'pill-danger'
                    : 'pill-warn'
                }`}
              >
                Verdict: {evalData.report.verdict}
              </span>
              <span className="pill pill-neutral tabular">Exposures: {evalData.report.totalExposures}</span>
              <span className={`pill tabular ${evalData.report.srmDetected ? 'pill-danger' : 'pill-ok'}`}>
                SRM p-value: {evalData.report.srmPValue !== null ? evalData.report.srmPValue.toFixed(3) : 'N/A'}
              </span>
              <span className="pill pill-neutral tabular">Quarantined: {evalData.report.quarantinedIdentities}</span>
            </div>

            {evalData.report.reasons.map((r, i) => (
              <div key={i} style={{ fontSize: '13px', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                {evalData.report.verdict === 'guardrail_tripped' ? (
                  <ShieldAlert size={16} strokeWidth={1.75} color="#b91c1c" aria-hidden="true" />
                ) : (
                  <ShieldCheck size={16} strokeWidth={1.75} color="#0f766e" aria-hidden="true" />
                )}
                <span>{r}</span>
              </div>
            ))}

            {evalData.report.metrics.map((metric) => (
              <div key={metric.metricId} style={{ border: '1px solid var(--hairline)', borderRadius: '8px', padding: '12px 16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <strong>
                    {metric.metricName}{' '}
                    <span style={{ fontWeight: 400, color: 'var(--text-muted)', fontSize: '12px' }}>
                      ({metric.aggregation}, {metric.expectedDirection})
                    </span>
                  </strong>
                  {metric.isGuardrail && (
                    <span className={`pill ${metric.guardrailHarmDetected ? 'pill-danger' : 'pill-ok'}`}>
                      {metric.guardrailHarmDetected ? 'Guardrail Tripped' : 'Guardrail Clean'}
                    </span>
                  )}
                </div>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                    <thead>
                      <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--hairline)', color: 'var(--text-muted)' }}>
                        <th style={{ padding: '8px' }}>Variant</th>
                        <th style={{ padding: '8px' }}>Identities</th>
                        <th style={{ padding: '8px' }}>Sum / Mean</th>
                        <th style={{ padding: '8px' }}>Lift vs Control</th>
                        <th style={{ padding: '8px' }}>95% Credible Interval (vs 0%)</th>
                        <th style={{ padding: '8px' }}>Win Prob</th>
                      </tr>
                    </thead>
                    <tbody>
                      {metric.variants.map((v) => (
                        <tr key={v.variantKey} style={{ borderBottom: '1px solid var(--surface-raised)' }}>
                          <td className="mono" style={{ padding: '8px', fontWeight: 600 }} translate="no">
                            {v.variantKey}
                          </td>
                          <td className="tabular" style={{ padding: '8px' }}>{v.identities}</td>
                          <td className="tabular" style={{ padding: '8px' }}>
                            {v.sum} ({(v.mean * 100).toFixed(1)}%)
                          </td>
                          <td className="tabular" style={{ padding: '8px' }}>
                            {v.lift !== null ? `${v.lift >= 0 ? '+' : ''}${(v.lift * 100).toFixed(1)}%` : '—'}
                          </td>
                          <td style={{ padding: '8px' }}>
                            <CredibleIntervalBar
                              ciLow={v.ciLow}
                              ciHigh={v.ciHigh}
                              lift={v.lift}
                              isGuardrail={metric.isGuardrail}
                              harmDetected={metric.guardrailHarmDetected}
                            />
                          </td>
                          <td className="tabular" style={{ padding: '8px', fontWeight: 600 }}>
                            {v.chanceToWin !== null ? `${(v.chanceToWin * 100).toFixed(1)}%` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}

            {evalData.cleanup && (
              <div>
                <div style={{ fontSize: '13px', fontWeight: 600, marginBottom: '8px' }}>
                  Stale-Flag Cleanup PR Diff &amp; Flagsmith CLI Archival
                </div>
                <pre className="code-block">{`${evalData.cleanup.diff}\n\n# Primary rollback while running/paused: Complete experiment with rollout_decision="control" (flag disable alone leaves segment override active)\n# Post-complete kill switch: flagsmith flag disable ${typeof evalData.experiment.feature === 'object' ? evalData.experiment.feature.name : 'checkout_estimator_flow'} --yes\n# Flagsmith CLI v2 archival:\n${evalData.cleanup.cliArchiveCommand}`}</pre>
              </div>
            )}
          </div>
        ) : (
          <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '14px' }}>
            Approve and execute a plan above (or run <code>npm run test:e2e</code>) to attach an active Flagsmith experiment.
          </p>
        )}
      </section>

      {/* Audit Log */}
      <section className="card" aria-label="Audit trail">
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
          <Terminal size={16} strokeWidth={1.75} aria-hidden="true" />
          <h2 style={{ margin: 0, fontSize: '17px' }}>Immutable Audit Log</h2>
        </div>
        <div style={{ display: 'grid', gap: '8px', fontSize: '12px' }}>
          {!state?.auditLog?.length && (
            <div style={{ color: 'var(--text-muted)' }}>No audit entries recorded in this session yet.</div>
          )}
          {(state?.auditLog || []).slice(0, 12).map((entry) => (
            <div
              key={entry.id}
              style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 12px', background: 'var(--surface-raised)', borderRadius: '8px', gap: '12px' }}
            >
              <span>
                <strong className="mono">[{entry.action}]</strong> {entry.detail} <span style={{ color: 'var(--text-muted)' }}>({entry.actor})</span>
              </span>
              <span className="tabular mono" style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                {new Date(entry.timestamp).toLocaleTimeString()}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
