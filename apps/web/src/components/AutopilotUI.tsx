import React, { useCallback, useEffect, useId, useState } from 'react';
import { Check, Cpu, Lock, Play, ShieldAlert, ShieldCheck, Terminal, UserCheck, Users, X, Zap } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { IS_STATIC_REPLAY, REPLAY_SNAPSHOT } from '../replayData';
import {
  AnimatedRefreshIcon,
  AnimatedShieldAlertIcon,
  AnimatedShieldCheckIcon,
  MOTION_EASE_OUT,
  ShakeFeedback,
  StagedPanel,
  TactileButton,
} from './MotionPrimitives';

interface ProposalRecord {
  id: string;
  kind: 'provision_experiment' | 'complete_experiment' | 'pause_experiment' | 'update_rollout';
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
  const prefersReduced = useReducedMotion();
  if (ciLow === null || ciHigh === null) {
    return <span style={{ color: 'var(--ink-secondary)' }}>—</span>;
  }

  const minDomain = -1.0;
  const maxDomain = 2.5;
  const span = maxDomain - minDomain;
  const toPct = (v: number) => Math.max(0, Math.min(100, ((v - minDomain) / span) * 100));

  const zeroPct = toPct(0);
  const leftPct = toPct(Math.min(ciLow, ciHigh));
  const rightPct = toPct(Math.max(ciLow, ciHigh));
  const widthPct = Math.max(3, rightPct - leftPct);
  const midVal = lift ?? (ciLow + ciHigh) / 2;
  const midPct = toPct(midVal);

  const color = harmDetected
    ? 'var(--error)'
    : !isGuardrail && ciLow > 0
    ? 'var(--olive)'
    : lift !== null && lift < 0 && !isGuardrail
    ? 'var(--error)'
    : '#9aa09a';

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
      <div className="ci-track" aria-hidden="true">
        <div className="ci-zero-line" style={{ left: `${zeroPct}%` }} />
        <motion.div
          className="ci-bar"
          initial={prefersReduced ? false : { scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={{ duration: 0.42, ease: MOTION_EASE_OUT }}
          style={{ position: 'absolute', left: `${leftPct}%`, width: `${widthPct}%`, background: color }}
        />
        <div
          style={{
            position: 'absolute',
            left: `${midPct}%`,
            top: '50%',
            width: '8px',
            height: '8px',
            borderRadius: '9999px',
            background: '#000',
            transform: 'translate(-50%, -50%)',
            zIndex: 2,
          }}
        />
      </div>
      <span className="tabular mono" style={{ fontSize: '12px', color: 'var(--ink-secondary)' }}>
        [{(ciLow * 100).toFixed(1)}%, {(ciHigh * 100).toFixed(1)}%]
      </span>
    </div>
  );
};

export const AutopilotUI: React.FC = () => {
  const prefersReduced = useReducedMotion();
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
  const [banner, setBanner] = useState<{ kind: 'ok' | 'err'; text: string; seq: number } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [lastPlannerMode, setLastPlannerMode] = useState<string | null>(null);

  const replayLockMsg = 'Disabled in static replay mode — run `npm run demo` locally for live mutations.';
  const showBanner = (kind: 'ok' | 'err', text: string) => setBanner({ kind, text, seq: Date.now() });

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
      showBanner('err', (err as Error).message);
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
      showBanner('ok', `Queued proposal ${json.proposal.id} (${json.plannerMode}). Human approval required.`);
    });
  }

  async function testBlockedExecution(proposalId: string) {
    await runAction(`guard-${proposalId}`, async () => {
      const res = await fetch(`/api/control/v1/plans/${proposalId}/execute`, { method: 'POST' });
      const json = await res.json();
      if (res.status === 403) {
        showBanner('ok', `HITL Guard Verified (HTTP 403): ${json.message}`);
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
      showBanner('ok', `Human approved ${id}. Ready to execute.`);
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
      showBanner('ok', `Rejected ${id}. Flagsmith untouched.`);
    });
  }

  async function executeApprovedPlan(id: string) {
    await runAction(`exec-${id}`, async () => {
      const res = await fetch(`/api/control/v1/plans/${id}/execute`, { method: 'POST' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || json.error);
      setSelectedExpId(json.experiment.id);
      showBanner('ok', `Provisioned flag and metrics; started Experiment #${json.experiment.id}.`);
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
      showBanner('ok', `Experiment #${expId} completed (${json.experiment.rollout_decision}).`);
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
      showBanner('ok', `Sent 240 identities via @flagsmith/nodejs (${JSON.stringify(json.summary.byVariant)}).`);
    });
  }

  async function refreshFlagsmith() {
    if (!selectedExpId) return;
    await runAction('refresh', async () => {
      const res = await fetch(`/api/control/v1/experiments/${selectedExpId}/refresh`, { method: 'POST' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      showBanner(
        'ok',
        `Refresh triggered (exposures=${json.exposuresRefresh.accepted ? 'accepted' : 'throttled'}, results=${json.resultsRefresh.accepted ? 'accepted' : 'throttled'}).`
      );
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
      showBanner('ok', `Queued rollout decision proposal ${json.proposal.id} for human sign-off.`);
    });
  }

  return (
    <div className="container stack-lg">
      {/* Operational Header (Stitch v2) */}
      <StagedPanel
        className="section-header"
        style={{ alignItems: 'flex-end', paddingBottom: '20px', borderBottom: '1px solid rgba(116,120,117,0.2)' }}
      >
        <div>
          <div className="eyebrow" style={{ marginBottom: '6px' }}>
            <span className="pill-dot" style={{ width: '8px', height: '8px', background: 'var(--lime)' }} />
            <span>FLAGSHIP AUTOPILOT SUBSYSTEM · V2.295 · HITL ENGINE ACTIVE</span>
          </div>
          <h1 className="font-headline-lg">Human-in-the-Loop Experiment Autopilot</h1>
          <p style={{ margin: '4px 0 0', color: 'var(--ink-secondary)' }}>
            High-consequence variant orchestration, explicit approval gates, and Bayesian guardrail monitors.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <span className="mono" style={{ background: 'var(--surface-container)', color: 'var(--ink-secondary)', padding: '5px 10px', borderRadius: '6px', fontSize: '11.5px', display: 'inline-flex', alignItems: 'center', gap: '6px' }} translate="no">
            <Terminal size={13} aria-hidden="true" />
            {state?.config.flagsmithApiUrl || 'http://localhost:8000'}
          </span>
          <span className="mono" style={{ background: 'var(--surface-high)', color: state?.warehouse?.connected ? 'var(--olive)' : 'var(--warn)', padding: '5px 10px', borderRadius: '6px', fontSize: '11.5px', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <span className="pill-dot" style={{ background: state?.warehouse?.connected ? 'var(--olive)' : 'var(--warn)' }} />
            Warehouse: {state?.warehouse?.connected ? 'Connected' : 'Pending / Offline'}
          </span>
        </div>
      </StagedPanel>

      {/* Action Status Banner */}
      <div aria-live="polite">
        <AnimatePresence initial={false}>
          {banner && (
            <ShakeFeedback trigger={banner.kind === 'err' ? banner.seq : null}>
              <motion.div
                key={banner.seq}
                role="status"
                className={`callout ${banner.kind === 'ok' ? 'callout-ok' : 'callout-danger'}`}
                style={{ fontWeight: 500 }}
                initial={prefersReduced ? false : { opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReduced ? undefined : { opacity: 0, y: -3, transition: { duration: 0.14 } }}
                transition={{ duration: 0.2, ease: MOTION_EASE_OUT }}
              >
                {banner.kind === 'ok' ? (
                  <AnimatedShieldCheckIcon size={16} color="var(--olive)" />
                ) : (
                  <AnimatedShieldAlertIcon size={16} color="var(--error-ink)" />
                )}
                <span>{banner.text}</span>
              </motion.div>
            </ShakeFeedback>
          )}
        </AnimatePresence>
      </div>

      {/* SECTION 01: Propose Experiment Plan (White card in Stitch v2!) */}
      <StagedPanel as="section" delay={0.04} className="card stack-md" aria-label="Propose experiment plan">
        <div className="section-header" style={{ alignItems: 'center', paddingBottom: '12px', borderBottom: '1px solid var(--surface-container)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span className="mono" style={{ fontSize: '11px', color: 'var(--ink-secondary)', letterSpacing: '0.04em' }}>01 // RESEARCH VECTORS</span>
            <h2 className="font-headline-sm">Propose Experiment from Hypothesis</h2>
            <span className="mono" style={{ fontSize: '10.5px', background: 'var(--surface-high)', color: 'var(--ink-secondary)', padding: '2px 8px', borderRadius: '4px' }}>
              READ-ONLY TELEMETRY
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }} className="mono">
            {lastPlannerMode && (
              <span style={{ background: 'var(--lime)', color: '#000', padding: '3px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                <Cpu size={12} aria-hidden="true" />
                planner: {lastPlannerMode}
              </span>
            )}
            <span style={{ background: 'var(--surface-container)', color: 'var(--ink-secondary)', padding: '3px 8px', borderRadius: '4px', fontSize: '11px' }}>
              Gemini 3 Flash · AST fallback
            </span>
          </div>
        </div>

        <div style={{ background: 'var(--surface-low)', padding: '14px', borderRadius: '8px', display: 'grid', gap: '8px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px', paddingBottom: '6px', borderBottom: '1px solid var(--surface-container)' }} className="mono">
            <label htmlFor={hypothesisId} style={{ fontSize: '11px', color: 'var(--ink-secondary)', textTransform: 'uppercase' }}>
              Experiment Hypothesis Buffer
            </label>
            <span style={{ fontSize: '11px', color: 'var(--ink-primary)' }}>Gate #1 Pending Plan Only</span>
          </div>
          <textarea
            id={hypothesisId}
            name="hypothesis"
            className="textarea mono"
            style={{ background: 'var(--surface-lowest)', lineHeight: 1.55 }}
            rows={2}
            value={hypothesis}
            onChange={(e) => setHypothesis(e.target.value)}
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div className="mono" style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '11.5px', color: 'var(--ink-secondary)', flexWrap: 'wrap' }}>
            <ShieldCheck size={15} color="var(--olive)" aria-hidden="true" />
            <span>Environment: <strong>{state?.config.environmentName || 'production'}</strong> | Zero direct writes until Gate #1 passes</span>
          </div>
          <TactileButton
            type="button"
            anticipate
            className="btn btn-primary"
            disabled={IS_STATIC_REPLAY || busy !== null}
            title={IS_STATIC_REPLAY ? replayLockMsg : undefined}
            onClick={proposePlan}
          >
            <Zap size={15} strokeWidth={1.85} aria-hidden="true" />
            <span>{busy === 'propose' ? 'Planning…' : 'Propose Experiment Plan'}</span>
          </TactileButton>
        </div>
      </StagedPanel>

      {/* SECTION 02: Human Approval Queue */}
      <StagedPanel as="section" delay={0.08} className="stack-md" aria-label="Human approval queue">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span className="mono" style={{ fontSize: '11px', color: 'var(--ink-secondary)', letterSpacing: '0.04em' }}>02 // STAGED PROPOSALS</span>
            <h2 className="font-headline-sm">Human Approval Queue</h2>
            <span className="pill pill-lime mono tabular" style={{ fontSize: '11px' }}>
              {state?.proposals.length || 0} queued
            </span>
          </div>
          <span className="mono" style={{ fontSize: '11.5px', color: 'var(--ink-secondary)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <Lock size={13} color="var(--error)" aria-hidden="true" />
            Gatekeeper Policy: Explicit human sign-off REQUIRED before execution
          </span>
        </div>

        {!state?.proposals.length && (
          <div className="card" style={{ color: 'var(--ink-secondary)' }}>
            No proposals queued yet. Create one above or propose completion on an active experiment below.
          </div>
        )}

        <div className="stack-md" style={{ gap: '16px' }}>
          {state?.proposals.slice(0, 6).map((prop) => (
            <article key={prop.id} className="card stack-md" style={{ gap: '14px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', paddingBottom: '10px', borderBottom: '1px solid var(--surface-container)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <span className="mono" style={{ fontWeight: 600, fontSize: '18px' }}>{prop.id}</span>
                  <span
                    className={`mono`}
                    style={{
                      padding: '2px 8px',
                      borderRadius: '4px',
                      fontSize: '11px',
                      fontWeight: 600,
                      textTransform: 'uppercase',
                      background:
                        prop.status === 'executed' || prop.status === 'approved'
                          ? 'var(--lime)'
                          : prop.status === 'rejected'
                          ? 'var(--error-container)'
                          : 'var(--surface-high)',
                      color: prop.status === 'rejected' ? 'var(--error-ink)' : 'var(--ink)',
                    }}
                  >
                    {prop.status}
                  </span>
                </div>
                <div className="mono" style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '11.5px', color: 'var(--ink-secondary)', flexWrap: 'wrap' }}>
                  <span>kind: <strong style={{ color: 'var(--ink-primary)' }}>{prop.kind}</strong></span>
                  {prop.payload.plannerMode && (
                    <span style={{ background: 'var(--surface-container)', padding: '2px 8px', borderRadius: '4px', color: 'var(--ink-primary)' }}>
                      planner: {prop.payload.plannerMode}
                    </span>
                  )}
                </div>
              </div>

              <div style={{ fontWeight: 500, fontSize: '14px' }}>{prop.summary}</div>

              {/* Stitch v2 Dark Code Diff Viewer (#181c1a bg with green/red line tints!) */}
              {(prop.payload.codeDiffPreview || prop.payload.cleanupDiffPreview) && (
                <div style={{ borderRadius: '8px', background: 'var(--ink-container)', padding: '14px', minWidth: 0, maxWidth: '100%' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px', paddingBottom: '8px', marginBottom: '8px', fontSize: '11px', color: '#818582', borderBottom: '1px solid rgba(129, 133, 130, 0.22)' }} className="mono">
                    <span>apps/web/src/components/CheckoutLab.tsx [FlagSmith Gate Delta]</span>
                    <span>PATCH PREVIEW</span>
                  </div>
                  <pre
                    tabIndex={0}
                    role="region"
                    aria-label={`SDK delta preview for ${prop.id}`}
                    className="code-block"
                    style={{ padding: 0, background: 'transparent' }}
                  >
                    {(prop.payload.codeDiffPreview || prop.payload.cleanupDiffPreview || '')
                      .split('\n')
                      .map((line, i) => {
                        const isRem = line.startsWith('-') && !line.startsWith('---');
                        const isAdd = line.startsWith('+') && !line.startsWith('+++');
                        const isHunk = line.startsWith('@@');
                        return (
                          <div
                            key={i}
                            style={{
                              background: isRem
                                ? 'rgba(186, 26, 26, 0.24)'
                                : isAdd
                                ? 'rgba(81, 102, 0, 0.34)'
                                : 'transparent',
                              color: isRem ? '#ffdad6' : isAdd ? '#c7f337' : isHunk ? '#818582' : '#d2d4ce',
                              fontWeight: isAdd ? 500 : 400,
                              paddingInline: '6px',
                              borderRadius: '2px',
                            }}
                          >
                            {line || ' '}
                          </div>
                        );
                      })}
                  </pre>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', paddingTop: '10px', borderTop: '1px solid var(--surface-container)' }}>
                <div className="mono" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '11.5px', color: 'var(--ink-secondary)' }}>
                  <ShieldCheck size={14} color="var(--olive)" aria-hidden="true" />
                  <span>Decision Actor: <strong style={{ color: 'var(--ink-primary)' }}>{prop.decidedBy || 'PENDING_OPERATOR'}</strong></span>
                </div>

                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {prop.status === 'pending' && (
                    <>
                      {prop.kind === 'provision_experiment' && (
                        <TactileButton
                          type="button"
                          className="btn"
                          style={{ background: 'var(--surface-container)', color: 'var(--error)' }}
                          disabled={IS_STATIC_REPLAY || busy !== null}
                          title={IS_STATIC_REPLAY ? replayLockMsg : undefined}
                          onClick={() => testBlockedExecution(prop.id)}
                        >
                          <Lock size={14} aria-hidden="true" /> Test HITL Block (403)
                        </TactileButton>
                      )}
                      <TactileButton
                        type="button"
                        className="btn btn-subtle"
                        disabled={IS_STATIC_REPLAY || busy !== null}
                        title={IS_STATIC_REPLAY ? replayLockMsg : undefined}
                        onClick={() => rejectProposal(prop.id)}
                      >
                        <X size={14} aria-hidden="true" /> Reject
                      </TactileButton>
                      <TactileButton
                        type="button"
                        anticipate
                        className="btn btn-subtle"
                        style={{ background: 'var(--surface-high)', color: 'var(--ink-primary)', fontWeight: 600 }}
                        disabled={IS_STATIC_REPLAY || busy !== null}
                        title={IS_STATIC_REPLAY ? replayLockMsg : undefined}
                        onClick={() => approveProposal(prop.id)}
                      >
                        <UserCheck size={14} aria-hidden="true" /> Human Approve
                      </TactileButton>
                    </>
                  )}
                  {prop.status === 'approved' && prop.kind === 'provision_experiment' && (
                    <TactileButton
                      type="button"
                      anticipate
                      className="btn btn-signal"
                      disabled={IS_STATIC_REPLAY || busy !== null}
                      title={IS_STATIC_REPLAY ? replayLockMsg : undefined}
                      onClick={() => executeApprovedPlan(prop.id)}
                    >
                      <Zap size={14} aria-hidden="true" /> Execute Approved Plan
                    </TactileButton>
                  )}
                  {prop.status === 'approved' && prop.kind === 'complete_experiment' && (prop.payload.experimentId ?? selectedExpId) && (
                    <TactileButton
                      type="button"
                      anticipate
                      className={prop.payload.decision?.rollout_decision === 'control' ? 'btn btn-danger-solid' : 'btn btn-signal'}
                      disabled={IS_STATIC_REPLAY || busy !== null}
                      title={IS_STATIC_REPLAY ? replayLockMsg : undefined}
                      onClick={() => completeApprovedExperiment((prop.payload.experimentId ?? selectedExpId)!, prop.id)}
                    >
                      <Play size={14} aria-hidden="true" />
                      {prop.payload.decision?.rollout_decision === 'control'
                        ? 'Complete & Rollback to Control'
                        : 'Complete & Ship Winner'}
                    </TactileButton>
                  )}
                  {prop.status === 'approved' && (prop.kind === 'pause_experiment' || prop.kind === 'update_rollout') && (
                    <span className="mono" style={{ fontSize: '11.5px', color: 'var(--olive)', fontWeight: 600 }}>
                      Approved for @flagship/mcp execution ({prop.kind === 'pause_experiment' ? 'flagsmith_pause_experiment' : 'flagsmith_update_experiment_rollout'})
                    </span>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      </StagedPanel>

      {/* SECTION 03: Live Bayesian & Guardrail Scorecard (White card in Stitch v2!) */}
      <StagedPanel as="section" delay={0.12} className="card stack-md" aria-label="Bayesian and guardrail scorecard">
        <div className="section-header" style={{ alignItems: 'center', paddingBottom: '12px', borderBottom: '1px solid var(--surface-container)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', minWidth: 0, maxWidth: '100%' }}>
            <span className="mono" style={{ fontSize: '11px', color: 'var(--ink-secondary)', letterSpacing: '0.04em' }}>03 // ANALYTICS &amp; SLO</span>
            <h2 className="font-headline-sm">Flagsmith Bayesian &amp; Guardrail Scorecard</h2>
            {state?.experiments && state.experiments.length > 0 && (
              <select
                aria-label="Select Flagsmith experiment"
                className="select-input mono"
                style={{
                  width: 'auto',
                  maxWidth: '100%',
                  minWidth: 0,
                  padding: '5px 10px',
                  fontSize: '12px',
                  background: 'var(--surface-container)',
                }}
                value={selectedExpId ?? ''}
                onChange={(e) => setSelectedExpId(Number(e.target.value))}
              >
                {state.experiments.map((exp) => (
                  <option key={exp.id} value={exp.id}>
                    #{exp.id} · {exp.name} ({exp.status})
                  </option>
                ))}
              </select>
            )}
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', minWidth: 0, maxWidth: '100%' }}>
            <TactileButton
              type="button"
              className="btn btn-secondary"
              disabled={IS_STATIC_REPLAY || busy !== null}
              title={IS_STATIC_REPLAY ? replayLockMsg : undefined}
              onClick={() => simulateTraffic(false)}
            >
              <Users size={14} aria-hidden="true" /> Simulate +240 Users
            </TactileButton>
            <TactileButton
              type="button"
              className="btn"
              style={{ background: 'var(--surface-container)', color: 'var(--error)' }}
              disabled={IS_STATIC_REPLAY || busy !== null}
              title={IS_STATIC_REPLAY ? replayLockMsg : undefined}
              onClick={() => simulateTraffic(true)}
            >
              <ShieldAlert size={14} aria-hidden="true" /> Simulate Guardrail Spike
            </TactileButton>
            <TactileButton
              type="button"
              className="btn btn-subtle"
              style={{ padding: '8px 10px' }}
              disabled={IS_STATIC_REPLAY || busy !== null || !selectedExpId}
              title={IS_STATIC_REPLAY ? replayLockMsg : 'Refresh Stats'}
              aria-label="Refresh Stats"
              onClick={refreshFlagsmith}
            >
              <AnimatedRefreshIcon size={15} spinning={busy === 'refresh'} />
            </TactileButton>
            <TactileButton
              type="button"
              anticipate
              className="btn btn-primary"
              disabled={IS_STATIC_REPLAY || busy !== null || !selectedExpId}
              title={IS_STATIC_REPLAY ? replayLockMsg : undefined}
              onClick={proposeCompletion}
            >
              Propose Completion
            </TactileButton>
          </div>
        </div>

        {evalData ? (
          <div className="stack-md">
            {/* 4 Status Tiles */}
            <div className="grid-4">
              <div style={{ background: 'var(--surface-low)', padding: '14px', borderRadius: '8px', boxShadow: 'var(--shadow-sm)' }}>
                <div className="eyebrow">Bayesian Verdict</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '6px' }}>
                  <span
                    className="pill-dot"
                    style={{
                      width: '9px',
                      height: '9px',
                      background:
                        evalData.report.verdict === 'ready_to_ship'
                          ? 'var(--olive)'
                          : evalData.report.verdict === 'guardrail_tripped'
                          ? 'var(--error)'
                          : 'var(--warn)',
                    }}
                  />
                  <span
                    className="mono"
                    style={{
                      fontSize: '17px',
                      fontWeight: 600,
                      color:
                        evalData.report.verdict === 'ready_to_ship'
                          ? 'var(--olive)'
                          : evalData.report.verdict === 'guardrail_tripped'
                          ? 'var(--error)'
                          : 'var(--ink-primary)',
                    }}
                  >
                    {evalData.report.verdict}
                  </span>
                </div>
                <div className="mono" style={{ fontSize: '11px', color: 'var(--ink-secondary)', marginTop: '4px' }}>
                  Exp #{evalData.experiment.id} · {evalData.experiment.status}
                </div>
              </div>

              <div style={{ background: 'var(--surface-low)', padding: '14px', borderRadius: '8px', boxShadow: 'var(--shadow-sm)' }}>
                <div className="eyebrow">Live Exposures</div>
                <div className="mono tabular" style={{ fontSize: '20px', fontWeight: 600, marginTop: '6px' }}>
                  {evalData.report.totalExposures}
                </div>
                <div className="mono" style={{ fontSize: '11px', color: 'var(--ink-secondary)', marginTop: '4px' }}>
                  Unique identities measured
                </div>
              </div>

              <div style={{ background: 'var(--surface-low)', padding: '14px', borderRadius: '8px', boxShadow: 'var(--shadow-sm)' }}>
                <div className="eyebrow">SRM p-value</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '6px' }}>
                  <span className="mono tabular" style={{ fontSize: '20px', fontWeight: 600 }}>
                    {evalData.report.srmPValue !== null ? evalData.report.srmPValue.toFixed(3) : 'N/A'}
                  </span>
                  <span className="mono" style={{ padding: '2px 6px', borderRadius: '4px', fontSize: '11px', fontWeight: 600, background: 'var(--surface-highest)', color: evalData.report.srmDetected ? 'var(--error)' : 'var(--olive)' }}>
                    {evalData.report.srmDetected ? 'ALERT' : 'PASS'}
                  </span>
                </div>
                <div className="mono" style={{ fontSize: '11px', color: 'var(--ink-secondary)', marginTop: '4px' }}>
                  Sample Ratio Mismatch Guard
                </div>
              </div>

              <div style={{ background: 'var(--surface-low)', padding: '14px', borderRadius: '8px', boxShadow: 'var(--shadow-sm)' }}>
                <div className="eyebrow">Quarantined IDs</div>
                <div className="mono tabular" style={{ fontSize: '20px', fontWeight: 600, marginTop: '6px' }}>
                  {evalData.report.quarantinedIdentities}
                </div>
                <div className="mono" style={{ fontSize: '11px', color: 'var(--ink-secondary)', marginTop: '4px' }}>
                  Zero-flicker exposure lock
                </div>
              </div>
            </div>

            {evalData.report.reasons.map((r, i) => (
              <div key={i} className="spec-row" style={{ justifyContent: 'flex-start' }}>
                {evalData.report.verdict === 'guardrail_tripped' ? (
                  <AnimatedShieldAlertIcon size={16} color="var(--error)" />
                ) : (
                  <AnimatedShieldCheckIcon size={16} color="var(--olive)" />
                )}
                <span>{r}</span>
              </div>
            ))}

            {evalData.report.metrics.map((metric) => (
              <div key={metric.metricId} style={{ background: 'var(--surface-low)', padding: '14px', borderRadius: '8px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <strong className="mono" style={{ fontSize: '13.5px' }}>{metric.metricName}</strong>
                    <span
                      className="mono"
                      style={{
                        background: metric.isGuardrail ? 'var(--surface-high)' : '#000',
                        color: metric.isGuardrail ? 'var(--ink)' : '#fff',
                        padding: '2px 7px',
                        borderRadius: '4px',
                        fontSize: '10.5px',
                        fontWeight: 600,
                      }}
                    >
                      {metric.isGuardrail ? 'GUARDRAIL' : 'PRIMARY'}
                    </span>
                    <span className="mono" style={{ color: 'var(--ink-secondary)', fontSize: '11.5px' }}>
                      ({metric.aggregation}, {metric.expectedDirection})
                    </span>
                  </div>
                  {metric.isGuardrail && (
                    <span className={`pill mono ${metric.guardrailHarmDetected ? 'pill-danger' : 'pill-lime'}`} style={{ borderRadius: '4px', fontSize: '11px' }}>
                      {metric.guardrailHarmDetected ? 'Guardrail Tripped' : 'Guardrail Clean'}
                    </span>
                  )}
                </div>

                <div
                  tabIndex={0}
                  role="region"
                  aria-label={`${metric.metricName} statistical breakdown`}
                  className="table-wrap"
                  style={{ background: 'var(--surface-lowest)' }}
                >
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Variant</th>
                        <th>Identities</th>
                        <th>Sum / Mean</th>
                        <th>Lift vs Control</th>
                        <th>95% Credible Interval</th>
                        <th>Win Prob</th>
                      </tr>
                    </thead>
                    <tbody>
                      {metric.variants.map((v) => (
                        <tr key={v.variantKey}>
                          <td className="mono" style={{ fontWeight: 600 }} translate="no">
                            {v.variantKey}
                          </td>
                          <td className="tabular mono">{v.identities}</td>
                          <td className="tabular mono">
                            {v.sum} ({(v.mean * 100).toFixed(1)}%)
                          </td>
                          <td className="tabular mono">
                            {v.lift !== null ? `${v.lift >= 0 ? '+' : ''}${(v.lift * 100).toFixed(1)}%` : '—'}
                          </td>
                          <td>
                            <CredibleIntervalBar
                              ciLow={v.ciLow}
                              ciHigh={v.ciHigh}
                              lift={v.lift}
                              isGuardrail={metric.isGuardrail}
                              harmDetected={metric.guardrailHarmDetected}
                            />
                          </td>
                          <td className="tabular mono" style={{ fontWeight: 700 }}>
                            {v.chanceToWin !== null ? `${(v.chanceToWin * 100).toFixed(1)}%` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}

            {/* Dark GitOps Archival & Codebase Cleanup PR Panel (Stitch v2!) */}
            {evalData.cleanup && (
              <div className="card-dark stack-md" style={{ gap: '14px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', paddingBottom: '10px', borderBottom: '1px solid rgba(129, 133, 130, 0.22)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Check size={16} color="var(--lime)" aria-hidden="true" />
                    <strong style={{ color: '#ffffff', fontSize: '15px' }}>
                      Automated Archival &amp; Codebase Cleanup PR
                    </strong>
                  </div>
                  <span className="mono" style={{ padding: '2px 8px', borderRadius: '4px', background: 'rgba(129, 133, 130, 0.2)', color: 'var(--lime)', fontSize: '11px', fontWeight: 600 }}>
                    GitOps Hook: ready
                  </span>
                </div>

                {/* CLI Command Box with left lime border */}
                <div
                  className="mono"
                  style={{
                    background: 'rgba(0, 0, 0, 0.6)',
                    borderLeft: '2px solid var(--lime)',
                    borderRadius: '6px',
                    padding: '10px 12px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '8px',
                    fontSize: '12px',
                  }}
                >
                  <span style={{ color: '#eae8e2', overflowWrap: 'anywhere' }}>$ {evalData.cleanup.cliArchiveCommand}</span>
                  <span style={{ color: '#818582', fontSize: '11px' }}>CLI v2</span>
                </div>

                {/* Diff Preview Box */}
                <div style={{ background: 'rgba(228, 226, 220, 0.08)', borderRadius: '8px', padding: '14px' }}>
                  <div className="mono" style={{ color: 'var(--lime)', fontSize: '11.5px', fontWeight: 600, marginBottom: '8px' }}>
                    PR Cleanup Diff · Rollback Contract: complete(control)
                  </div>
                  <pre
                    tabIndex={0}
                    role="region"
                    aria-label="Automated cleanup PR diff"
                    className="code-block"
                    style={{ padding: 0, background: 'transparent' }}
                  >{`${evalData.cleanup.diff}\n\n# Post-complete kill switch:\n# flagsmith flag disable ${typeof evalData.experiment.feature === 'object' ? evalData.experiment.feature.name : 'checkout_estimator_flow'} --yes`}</pre>
                </div>
              </div>
            )}
          </div>
        ) : (
          <p style={{ margin: 0, color: 'var(--ink-secondary)' }}>
            Approve and execute a plan above (or run <code>npm run test:e2e</code>) to attach an active Flagsmith experiment.
          </p>
        )}
      </StagedPanel>

      {/* SECTION 04: Immutable Cryptographic Audit Ledger (White card with soft dividers in Stitch v2!) */}
      <StagedPanel as="section" delay={0.16} className="stack-sm" aria-label="Audit trail">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span className="mono" style={{ fontSize: '11px', color: 'var(--ink-secondary)', letterSpacing: '0.04em' }}>04 // AUDIT VERIFICATION CHAIN</span>
            <h2 className="font-headline-sm">Immutable Cryptographic Audit Ledger</h2>
          </div>
          <div className="mono" style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11.5px', color: 'var(--olive)' }}>
            <Lock size={14} aria-hidden="true" />
            <span>Append-only local ledger</span>
          </div>
        </div>
        <div className="card" style={{ padding: '6px 20px' }}>
          {!state?.auditLog?.length && (
            <div style={{ color: 'var(--ink-secondary)', padding: '12px 0' }}>No audit entries recorded yet.</div>
          )}
          {(state?.auditLog || []).slice(0, 12).map((entry, idx, arr) => (
            <div
              key={entry.id}
              className="mono"
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '12px',
                flexWrap: 'wrap',
                fontSize: '11.5px',
                padding: '10px 0',
                borderBottom: idx < arr.length - 1 ? '1px solid var(--surface-container)' : 'none',
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', minWidth: 0 }}>
                <span className="tabular" style={{ color: 'var(--ink-secondary)', whiteSpace: 'nowrap' }}>
                  {new Date(entry.timestamp).toLocaleTimeString()}
                </span>
                <span
                  style={{
                    background: 'var(--surface-container)',
                    color: 'var(--ink-primary)',
                    borderRadius: '4px',
                    padding: '2px 7px',
                    fontWeight: 600,
                    fontSize: '11px',
                  }}
                >
                  {entry.action}
                </span>
                <span style={{ overflowWrap: 'anywhere' }}>{entry.detail}</span>
              </span>
              <span style={{ color: 'var(--ink-secondary)', fontSize: '11px' }}>
                actor: {entry.actor}
              </span>
            </div>
          ))}
        </div>
      </StagedPanel>
    </div>
  );
};
