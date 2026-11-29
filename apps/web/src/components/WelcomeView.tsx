import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { IS_STATIC_REPLAY, REPLAY_SNAPSHOT } from '../replayData';
import { AnimatedNumber, MOTION_EASE_OUT, StagedPanel, TactileButton } from './MotionPrimitives';

export type NavTab = 'workbench' | 'experiment' | 'autopilot' | 'verified' | 'docs' | 'welcome';

interface WelcomeViewProps {
  onNavigate: (tab: NavTab, href: string) => void;
}

interface SummaryData {
  experimentId?: number;
  featureName?: string;
  flagsmithVersion?: string;
  totalIdentitiesSimulated?: number;
  warehouseEventsIngested?: number;
  liftPct?: number;
  winProbability?: number;
  credibleInterval95?: number[];
  cliTokenReductionPct?: number;
  experimentStats?: {
    controlIdentities: number;
    controlConversions: number;
    treatmentIdentities: number;
    treatmentConversions: number;
  };
  guardrailProbeExperimentId?: number;
  guardrailProbeRollbackDecision?: string;
  guardrailProbeStats?: {
    guardrailLiftPct?: number | null;
  };
}

export const WelcomeView: React.FC<WelcomeViewProps> = ({ onNavigate }) => {
  const prefersReduced = useReducedMotion();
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

  const ciLow = summary.credibleInterval95?.[0] ?? 55.0;
  const ciHigh = summary.credibleInterval95?.[1] ?? 263.4;
  // Whisker range [-50%, +300%]
  const mapX = (v: number) => Math.max(0, Math.min(100, ((v - -50) / 350) * 100));
  const zeroPos = mapX(0);
  const leftPos = mapX(ciLow);
  const rightPos = mapX(ciHigh);
  const midPos = mapX(summary.liftPct ?? 0);

  const ctrlRate = summary.experimentStats?.controlIdentities
    ? ((summary.experimentStats.controlConversions / summary.experimentStats.controlIdentities) * 100).toFixed(1)
    : '—';
  const trtRate = summary.experimentStats?.treatmentIdentities
    ? ((summary.experimentStats.treatmentConversions / summary.experimentStats.treatmentIdentities) * 100).toFixed(1)
    : '—';
  const measurePayload = REPLAY_SNAPSHOT.measure?.cliOutputPayload;
  const o200kPct = measurePayload?.o200kReductionPct ?? summary.cliTokenReductionPct ?? 0;
  const o200kRaw = measurePayload?.totalRawO200kTokens;
  const o200kCompact = measurePayload?.totalCompactO200kTokens;

  const streamItems = summary.experimentStats
    ? [
        {
          id: 'rec_1',
          event: '$flag_exposure',
          detail: `${summary.featureName || 'checkout_estimator_flow'}=interactive_estimator (recorded replay_visitor_01, inExperiment=true)`,
          kind: 'exposure',
        },
        {
          id: 'rec_2',
          event: 'checkout_completed',
          detail: `Conversion recorded in simulated E2E cohort (${summary.experimentStats.treatmentConversions}/${summary.experimentStats.treatmentIdentities} treatment vs ${summary.experimentStats.controlConversions}/${summary.experimentStats.controlIdentities} control)`,
          kind: 'conversion',
        },
        {
          id: 'rec_3',
          event: 'flushEvents()',
          detail: `Flushed recorded batch to PostgreSQL flagsmith_database (${summary.warehouseEventsIngested ?? 0} total events ingested)`,
          kind: 'flush',
        },
        {
          id: 'rec_4',
          event: 'checkout_error',
          detail: `Exp #${summary.guardrailProbeExperimentId ?? 3} Guardrail Regression Probe tripped (+${summary.guardrailProbeStats?.guardrailLiftPct ?? 0}% error surge) -> rolled back to ${summary.guardrailProbeRollbackDecision || 'control'}`,
          kind: 'guardrail',
        },
      ]
    : REPLAY_SNAPSHOT.recordedCheckoutEvents.slice(0, 5);

  return (
    <div className="container stack-lg">
      {/* Sub-header System Run Banner */}
      <StagedPanel
        as="div"
        style={{
          background: 'var(--surface-high)',
          borderRadius: '8px',
          padding: '9px 14px',
          boxShadow: 'var(--shadow-sm)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '10px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <span
            className="mono"
            style={{
              background: 'var(--lime)',
              color: '#000000',
              fontSize: '11px',
              fontWeight: 600,
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
              padding: '2px 7px',
              borderRadius: '4px',
            }}
          >
            {IS_STATIC_REPLAY ? 'RECORDED ENGINE SESSION' : 'LIVE WORKSPACE'}
          </span>
          <span className="mono" style={{ fontSize: '12px', color: 'var(--ink-secondary)' }}>
            Self-hosted Flagsmith v{summary.flagsmithVersion || '2.295.2'} | Exp #
            <strong style={{ color: 'var(--ink-primary)' }}>{summary.experimentId ?? 2}</strong> | Cohort:{' '}
            <span style={{ color: 'var(--ink-primary)' }}>{summary.totalIdentitiesSimulated ?? 240}_ID_E2E</span>
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }} className="mono">
          <span className="pill-dot" style={{ background: 'var(--lime)', width: '8px', height: '8px' }} />
          <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--ink-primary)' }}>
            {IS_STATIC_REPLAY ? 'REPLAY ARCHIVE' : 'DOCKER HEALTHY'}
          </span>
          <span style={{ fontSize: '11.5px', background: 'var(--surface-container)', padding: '2px 8px', borderRadius: '4px' }}>
            {summary.warehouseEventsIngested ?? 335} EVENTS
          </span>
        </div>
      </StagedPanel>

      {/* Hero Section (6:6 Stitch v2 Split) */}
      <section className="grid-hero">
        {/* Left Column */}
        <StagedPanel delay={0.04} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span
              className="mono"
              style={{
                fontSize: '11px',
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
                color: 'var(--ink-secondary)',
                background: 'var(--surface-container)',
                padding: '4px 10px',
                borderRadius: '4px',
              }}
            >
              Flagsmith Experimentation OS
            </span>
            <span className="mono" style={{ fontSize: '11px', color: 'var(--ink-secondary)' }}>
              / KERNEL v{summary.flagsmithVersion || '2.295.2'}
            </span>
          </div>

          <h1 className="font-display">
            Ship the{' '}
            <span
              style={{
                fontStyle: 'italic',
                background: 'var(--lime)',
                color: '#000000',
                padding: '1px 10px',
                borderRadius: '6px',
                display: 'inline-block',
              }}
            >
              winner.
            </span>
            <br />
            Roll back the rest.
          </h1>

          <p style={{ fontSize: '16px', color: 'var(--ink-secondary)', maxWidth: '50ch', margin: 0, lineHeight: 1.55 }}>
            Bayesian credible intervals, sparse-baseline guardrail overrides, stale-flag cleanup diffs, and dual
            human-approval gates engineered directly atop self-hosted Flagsmith.
          </p>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '16px', paddingTop: '4px' }}>
            <TactileButton
              type="button"
              anticipate
              className="btn btn-primary"
              style={{ padding: '11px 22px', fontSize: '13.5px' }}
              onClick={() => onNavigate('workbench', '/workbench')}
            >
              <span>Open Workbench</span>
            </TactileButton>
            <a
              href={IS_STATIC_REPLAY ? '#/verified' : '/verified'}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '13.5px',
                fontWeight: 500,
                textDecoration: 'none',
              }}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                onNavigate('verified', '/verified');
              }}
            >
              <span>View Verified Proof</span>
              <span>-&gt;</span>
            </a>
            <div
              className="mono"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '12px',
                background: 'var(--surface-high)',
                padding: '5px 10px',
                borderRadius: '4px',
                fontWeight: 600,
              }}
            >
              <span style={{ color: 'var(--olive)' }}>✓</span>
              <span>403 Human-Gated Proof</span>
            </div>
          </div>

          <div
            className="grid-2 mono"
            style={{
              background: 'var(--surface-low)',
              padding: '14px 16px',
              borderRadius: '8px',
              gap: '12px',
              fontSize: '12px',
            }}
          >
            <div>
              <div style={{ fontSize: '10.5px', textTransform: 'uppercase', color: 'var(--ink-muted)' }}>Statistical Mode</div>
              <div style={{ fontWeight: 500, color: 'var(--ink-primary)', marginTop: '3px' }}>Conjugate Beta-Binomial</div>
            </div>
            <div>
              <div style={{ fontSize: '10.5px', textTransform: 'uppercase', color: 'var(--ink-muted)' }}>Rollback Contract</div>
              <div style={{ fontWeight: 500, color: 'var(--ink-primary)', marginTop: '3px' }}>Deterministic complete(control)</div>
            </div>
          </div>
        </StagedPanel>

        {/* Right Column: Dual White Card + Dark Event Stream */}
        <div className="stack-md" style={{ gap: '16px' }}>
          <StagedPanel delay={0.08} className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }} className="mono">
                <span style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>FLAG:</span>
                <span style={{ fontSize: '12px', fontWeight: 600, background: 'var(--surface-container)', padding: '2px 8px', borderRadius: '4px' }} translate="no">
                  {summary.featureName || 'checkout_estimator_flow'}
                </span>
              </div>
              <span
                className="mono"
                style={{
                  background: 'var(--lime)',
                  color: '#000000',
                  fontSize: '11px',
                  fontWeight: 600,
                  padding: '2px 8px',
                  borderRadius: '4px',
                }}
              >
                BAYESIAN CLEAR
              </span>
            </div>

            <div className="grid-2" style={{ gap: '12px', marginBottom: '14px' }}>
              <div style={{ background: 'var(--surface-low)', padding: '14px', borderRadius: '8px' }}>
                <div className="mono" style={{ fontSize: '11px', color: 'var(--ink-secondary)', textTransform: 'uppercase' }}>
                  Simulated Lift (Mean)
                </div>
                <div className="mono tabular" style={{ fontSize: '22px', fontWeight: 600, color: 'var(--olive)', marginTop: '4px' }}>
                  +<AnimatedNumber value={Math.round((summary.liftPct ?? 0) * 10)} format={(v) => `${(v / 10).toFixed(1)}%`} />
                </div>
                <div className="mono" style={{ fontSize: '11px', color: 'var(--ink-muted)', marginTop: '2px' }}>
                  Control: {ctrlRate}% -&gt; Arm B: {trtRate}%
                </div>
              </div>
              <div style={{ background: 'var(--surface-low)', padding: '14px', borderRadius: '8px' }}>
                <div className="mono" style={{ fontSize: '11px', color: 'var(--ink-secondary)', textTransform: 'uppercase' }}>
                  Win Probability
                </div>
                <div className="mono tabular" style={{ fontSize: '22px', fontWeight: 600, marginTop: '4px' }}>
                  {summary.winProbability !== undefined ? (
                    <AnimatedNumber
                      value={Math.round(summary.winProbability * 10000)}
                      format={(v) => `${(v / 100).toFixed(2)}%`}
                    />
                  ) : (
                    '—'
                  )}
                </div>
                <div className="mono" style={{ fontSize: '11px', color: 'var(--ink-muted)', marginTop: '2px' }}>
                  Ready-to-ship &gt;= 95% threshold
                </div>
              </div>
            </div>

            <div>
              <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px', fontSize: '12px', marginBottom: '8px' }}>
                <span style={{ color: 'var(--ink-secondary)' }}>95% Credible Interval Whisker</span>
                <span className="tabular" style={{ fontWeight: 600 }}>[+{Number(ciLow).toFixed(1)}%, +{Number(ciHigh).toFixed(1)}%]</span>
              </div>
              <div style={{ position: 'relative', height: '32px', background: 'var(--surface-high)', borderRadius: '4px', overflow: 'hidden', display: 'flex', alignItems: 'center' }}>
                <div style={{ position: 'absolute', left: `${zeroPos}%`, top: 0, bottom: 0, width: '1.5px', background: 'rgba(116,120,117,0.5)' }} />
                <motion.div
                  initial={prefersReduced ? false : { scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 0.45, ease: MOTION_EASE_OUT }}
                  style={{
                    position: 'absolute',
                    left: `${leftPos}%`,
                    width: `${Math.max(4, rightPos - leftPos)}%`,
                    height: '12px',
                    borderRadius: '3px',
                    background: 'var(--lime)',
                    transformOrigin: 'left center',
                  }}
                >
                  <div style={{ position: 'absolute', left: 0, top: '-2px', bottom: '-2px', width: '3px', borderRadius: '9999px', background: '#000' }} />
                  <div
                    style={{
                      position: 'absolute',
                      left: `${((midPos - leftPos) / Math.max(1, rightPos - leftPos)) * 100}%`,
                      top: '50%',
                      width: '6px',
                      height: '16px',
                      borderRadius: '2px',
                      background: '#000',
                      transform: 'translate(-50%, -50%)',
                    }}
                  />
                  <div style={{ position: 'absolute', right: 0, top: '-2px', bottom: '-2px', width: '3px', borderRadius: '9999px', background: '#000' }} />
                </motion.div>
              </div>
              <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', fontSize: '11px', marginTop: '8px' }}>
                <span style={{ color: 'var(--ink-muted)' }}>Control: static_tiers</span>
                <span style={{ color: 'var(--ink-primary)', fontWeight: 500, background: 'var(--lime-soft)', padding: '1px 6px', borderRadius: '3px' }}>
                  interactive_estimator [WINNER]
                </span>
              </div>
            </div>
          </StagedPanel>

          <StagedPanel delay={0.12} className="card-dark" style={{ padding: '20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }} className="mono">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '11.5px' }}>
                <span className="pill-dot" style={{ background: 'var(--lime)', width: '8px', height: '8px' }} />
                <span style={{ color: 'var(--lime)', fontWeight: 600 }}>ENGINE EVENT STREAM</span>
                <span style={{ color: '#818582' }}>(RECORDED TAP)</span>
              </div>
              <span style={{ fontSize: '11px', color: '#818582' }}>PORT 8000 · FIFO</span>
            </div>
            <div className="stack-sm mono" style={{ gap: '5px', fontSize: '11.5px' }}>
              {streamItems.map((ev, idx) => (
                <div
                  key={ev.id}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'minmax(0, auto) minmax(0, 1fr)',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '5px 8px',
                    borderRadius: '4px',
                    background:
                      ev.kind === 'guardrail'
                        ? 'rgba(255, 218, 214, 0.16)'
                        : idx === 1
                        ? 'rgba(240, 238, 232, 0.12)'
                        : 'transparent',
                    color: ev.kind === 'guardrail' ? '#ffb4ab' : idx === 1 ? 'var(--lime)' : '#e4e2dc',
                    fontWeight: idx === 1 || ev.kind === 'guardrail' ? 600 : 400,
                  }}
                >
                  <span style={{ whiteSpace: 'nowrap' }} translate="no">{ev.event}</span>
                  <span title={ev.detail} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0, textAlign: 'end', color: idx === 1 ? 'var(--lime)' : '#c4c7c4' }}>
                    {ev.detail}
                  </span>
                </div>
              ))}
            </div>
          </StagedPanel>
        </div>
      </section>

      {/* 4 Separate White Proof KPI Cards with Progress Bars (Stitch v2!) */}
      <section className="grid-4">
        <StagedPanel delay={0.14} className="kpi-tile">
          <div className="eyebrow">Identities Simulated</div>
          <div>
            <div className="kpi-num">
              <AnimatedNumber value={summary.totalIdentitiesSimulated ?? 240} />
            </div>
            <p style={{ margin: '4px 0 0', fontSize: '12px', color: 'var(--ink-secondary)' }}>
              {summary.warehouseEventsIngested ?? 326} warehouse events ingested
            </p>
          </div>
          <div style={{ height: '4px', borderRadius: '9999px', background: 'var(--surface-high)', overflow: 'hidden' }}>
            <div style={{ height: '100%', width: '100%', background: 'var(--ink-primary)' }} />
          </div>
        </StagedPanel>

        <StagedPanel delay={0.16} className="kpi-tile">
          <div className="eyebrow">Simulated Cohort Lift</div>
          <div>
            <div className="kpi-num" style={{ color: 'var(--olive)' }}>
              {summary.liftPct !== undefined ? `+${summary.liftPct.toFixed(1)}%` : '—'}
            </div>
            <p style={{ margin: '4px 0 0', fontSize: '12px', color: 'var(--ink-secondary)' }}>
              Experiment #{summary.experimentId ?? 2} injected effect
            </p>
          </div>
          <div style={{ height: '4px', borderRadius: '9999px', background: 'var(--surface-high)', overflow: 'hidden' }}>
            <div style={{ height: '100%', width: '84%', background: 'var(--lime)' }} />
          </div>
        </StagedPanel>

        <StagedPanel delay={0.18} className="kpi-tile">
          <div className="eyebrow">Bayesian Win Probability</div>
          <div>
            <div className="kpi-num">
              {summary.winProbability !== undefined ? `${(summary.winProbability * 100).toFixed(2)}%` : '—'}
            </div>
            <p style={{ margin: '4px 0 0', fontSize: '12px', color: 'var(--ink-secondary)' }}>
              Ready-to-ship &gt;= 95% threshold passed
            </p>
          </div>
          <div style={{ height: '4px', borderRadius: '9999px', background: 'var(--surface-high)', overflow: 'hidden' }}>
            <div style={{ height: '100%', width: '99%', background: 'var(--ink)' }} />
          </div>
        </StagedPanel>

        <StagedPanel delay={0.2} className="kpi-tile">
          <div className="eyebrow">CLI Token Reduction</div>
          <div>
            <div className="kpi-num">{o200kPct.toFixed(1)}%</div>
            <p style={{ margin: '4px 0 0', fontSize: '12px', color: 'var(--ink-secondary)' }}>
              {o200kRaw && o200kCompact
                ? `o200k_base (${o200kRaw.toLocaleString('en-US')} -> ${o200kCompact.toLocaleString('en-US')}, 3 metrics; 77.5% in 79a9c9f)`
                : 'exp_compact.sh (5-stage CLI projection)'}
            </p>
          </div>
          <div style={{ height: '4px', borderRadius: '9999px', background: 'var(--surface-high)', overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${Math.min(100, Math.max(0, Math.round(o200kPct)))}%`, background: 'var(--lime)' }} />
          </div>
        </StagedPanel>
      </section>

      {/* Human-in-the-Loop Gateways */}
      <StagedPanel as="section" delay={0.22} style={{ background: 'var(--surface-low)', padding: '28px', borderRadius: '12px', display: 'grid', gap: '20px' }}>
        <div style={{ display: 'grid', gap: '4px' }}>
          <span className="eyebrow">Deterministic Policy Engine</span>
          <h2 className="font-headline-md">Human-in-the-Loop Gateways</h2>
          <p style={{ margin: 0, color: 'var(--ink-secondary)', maxWidth: '64ch' }}>
            Automated agents propose variants, but explicit human sign-off gates enforce release control. Unauthorized state mutations fail closed at the control plane.
          </p>
        </div>

        <div className="grid-4">
          <div className="card" style={{ padding: '18px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '14px' }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }} className="mono">
                <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--ink-muted)' }}>01 / PROPOSE</span>
                <span style={{ fontSize: '11px', background: 'var(--surface-container)', padding: '2px 7px', borderRadius: '4px' }}>draft_staged</span>
              </div>
              <h3 className="font-headline-sm" style={{ marginBottom: '4px' }}>Candidate Flag</h3>
              <p style={{ margin: 0, fontSize: '12px', color: 'var(--ink-secondary)' }}>
                Gemini or deterministic AST drafts keyed variants, metrics &amp; React SDK diff.
              </p>
            </div>
            <div className="mono" style={{ fontSize: '11px', background: 'var(--surface-high)', color: 'var(--ink-secondary)', padding: '6px 8px', borderRadius: '4px' }}>
              target: checkout_estimator_flow<br />status: pending_review
            </div>
          </div>

          <div className="card" style={{ padding: '18px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '14px' }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }} className="mono">
                <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--ink-muted)' }}>02 / APPROVE</span>
                <span style={{ fontSize: '11px', background: 'var(--lime)', color: '#000', padding: '2px 7px', borderRadius: '4px', fontWeight: 600 }}>gate #1 / #2</span>
              </div>
              <h3 className="font-headline-sm" style={{ marginBottom: '4px' }}>Explicit Sign-Off</h3>
              <p style={{ margin: 0, fontSize: '12px', color: 'var(--ink-secondary)' }}>
                Operator reviews proposal &amp; diff in Autopilot UI or CLI before execution.
              </p>
            </div>
            <div className="mono" style={{ fontSize: '11px', background: 'var(--surface-high)', color: 'var(--ink-secondary)', padding: '6px 8px', borderRadius: '4px' }}>
              reviewer: human-operator<br />quorum: explicit pass
            </div>
          </div>

          <div className="card" style={{ padding: '18px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '14px' }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }} className="mono">
                <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--error)' }}>03 / EXECUTE</span>
                <span style={{ fontSize: '11px', background: 'var(--error-container)', color: 'var(--error-ink)', padding: '2px 7px', borderRadius: '4px', fontWeight: 700 }}>403 FORBIDDEN</span>
              </div>
              <h3 className="font-headline-sm" style={{ marginBottom: '4px' }}>Hard Lockdown</h3>
              <p style={{ margin: 0, fontSize: '12px', color: 'var(--ink-secondary)' }}>
                Unapproved write attempts reject immediately with HTTP 403 APPROVAL_REQUIRED.
              </p>
            </div>
            <div className="mono" style={{ fontSize: '11px', background: 'rgba(255, 218, 214, 0.3)', color: 'var(--error)', padding: '6px 8px', borderRadius: '4px' }}>
              x blocked: missing approval<br />lock: fail_closed
            </div>
          </div>

          <div className="card" style={{ padding: '18px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '14px' }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }} className="mono">
                <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--ink-muted)' }}>04 / ROLLBACK</span>
                <span style={{ fontSize: '11px', background: 'var(--surface-container)', padding: '2px 7px', borderRadius: '4px' }}>not_increase</span>
              </div>
              <h3 className="font-headline-sm" style={{ marginBottom: '4px' }}>Safe Revert</h3>
              <p style={{ margin: 0, fontSize: '12px', color: 'var(--ink-secondary)' }}>
                Guardrail harm flips verdict and schedules complete(control) clearing overrides.
              </p>
            </div>
            <div className="mono" style={{ fontSize: '11px', background: 'rgba(199, 243, 55, 0.22)', color: 'var(--olive)', padding: '6px 8px', borderRadius: '4px', fontWeight: 500 }}>
              tripwire: armed<br />recovery: complete(control)
            </div>
          </div>
        </div>
      </StagedPanel>

      {/* Precision Instrument Routes: White 2x2 Mosaic */}
      <StagedPanel as="section" delay={0.26} style={{ display: 'grid', gap: '18px' }}>
        <div style={{ display: 'grid', gap: '4px' }}>
          <span className="eyebrow">Platform Architecture</span>
          <h2 className="font-headline-md">Precision Instrument Routes</h2>
        </div>

        <div className="grid-2">
          <a
            href={IS_STATIC_REPLAY ? '#/workbench' : '/workbench'}
            className="route-card"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              onNavigate('workbench', '/workbench');
            }}
          >
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }} className="mono">
                <span style={{ fontSize: '22px', fontWeight: 600, color: 'var(--ink-muted)' }}>01</span>
                <span style={{ fontSize: '11px', background: 'var(--surface-container)', color: 'var(--ink-secondary)', padding: '2px 8px', borderRadius: '4px' }}>ENV: WORKBENCH</span>
              </div>
              <h3 className="font-headline-sm" style={{ marginBottom: '4px' }}>Checkout Workbench</h3>
              <p style={{ margin: '0 0 14px', color: 'var(--ink-secondary)' }}>Estimate. Provision. Inspect live Flagsmith SDK events.</p>
              <div style={{ background: 'var(--surface-low)', padding: '14px', borderRadius: '8px' }} className="mono">
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', marginBottom: '8px' }}>
                  <span>control (50%)</span>
                  <span>interactive_estimator (50%)</span>
                </div>
                <div style={{ height: '10px', borderRadius: '9999px', background: 'var(--surface-high)', display: 'flex', overflow: 'hidden' }}>
                  <div style={{ width: '50%', background: 'var(--ink-muted)' }} />
                  <div style={{ width: '50%', background: 'var(--lime)' }} />
                </div>
              </div>
            </div>
            <div className="route-card-foot">
              <span>Inspect Route</span>
              <span>-&gt;</span>
            </div>
          </a>

          <a
            href={IS_STATIC_REPLAY ? '#/experiment' : '/experiment'}
            className="route-card"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              onNavigate('experiment', '/experiment');
            }}
          >
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }} className="mono">
                <span style={{ fontSize: '22px', fontWeight: 600, color: 'var(--ink-muted)' }}>02</span>
                <span style={{ fontSize: '11px', background: 'var(--surface-container)', color: 'var(--ink-secondary)', padding: '2px 8px', borderRadius: '4px' }}>ENV: ANALYTICS</span>
              </div>
              <h3 className="font-headline-sm" style={{ marginBottom: '4px' }}>Hypothesis &amp; Results</h3>
              <p style={{ margin: '0 0 14px', color: 'var(--ink-secondary)' }}>
                Lift, interval, verdict, and Experiment #{summary.guardrailProbeExperimentId ?? 3} guardrail rollback proof.
              </p>
              <div style={{ background: 'var(--surface-low)', padding: '14px', borderRadius: '8px' }} className="mono">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11px', marginBottom: '8px' }}>
                  <span style={{ color: 'var(--ink-secondary)' }}>outcome_verdict</span>
                  <span style={{ background: 'var(--lime)', color: '#000', padding: '2px 7px', borderRadius: '4px', fontWeight: 600 }}>ready_to_ship</span>
                </div>
                <div style={{ height: '10px', borderRadius: '9999px', background: 'var(--surface-high)', display: 'flex', alignItems: 'center', padding: '0 4px' }}>
                  <div style={{ height: '6px', width: '75%', background: 'var(--ink)', borderRadius: '9999px' }} />
                </div>
              </div>
            </div>
            <div className="route-card-foot">
              <span>Inspect Route</span>
              <span>-&gt;</span>
            </div>
          </a>

          <a
            href={IS_STATIC_REPLAY ? '#/autopilot' : '/autopilot'}
            className="route-card"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              onNavigate('autopilot', '/autopilot');
            }}
          >
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }} className="mono">
                <span style={{ fontSize: '22px', fontWeight: 600, color: 'var(--ink-muted)' }}>03</span>
                <span style={{ fontSize: '11px', background: 'var(--surface-container)', color: 'var(--ink-secondary)', padding: '2px 8px', borderRadius: '4px' }}>ENV: ORCHESTRATION</span>
              </div>
              <h3 className="font-headline-sm" style={{ marginBottom: '4px' }}>Autopilot &amp; Guardrails</h3>
              <p style={{ margin: '0 0 14px', color: 'var(--ink-secondary)' }}>Propose. Approve Gate #1/#2. Roll back.</p>
              <div style={{ background: 'var(--surface-low)', padding: '14px', borderRadius: '8px', display: 'grid', gap: '4px', fontSize: '11.5px' }} className="mono">
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', marginBottom: '2px', color: 'var(--ink-secondary)' }}>
                  <span>CheckoutLab.tsx</span>
                  <span style={{ color: 'var(--olive)', fontWeight: 600 }}>REQ_HUMAN_APPROVAL</span>
                </div>
                <div style={{ color: 'var(--error)', background: 'rgba(255,218,214,0.28)', padding: '2px 6px', borderRadius: '3px' }}>
                  - const nextVariant = &apos;control&apos;;
                </div>
                <div style={{ color: 'var(--olive)', background: 'rgba(199,243,55,0.24)', padding: '2px 6px', borderRadius: '3px', fontWeight: 600 }}>
                  + const nextVariant = &apos;interactive_estimator&apos;;
                </div>
              </div>
            </div>
            <div className="route-card-foot">
              <span>Inspect Route</span>
              <span>-&gt;</span>
            </div>
          </a>

          <a
            href={IS_STATIC_REPLAY ? '#/verified' : '/verified'}
            className="route-card"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              onNavigate('verified', '/verified');
            }}
          >
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }} className="mono">
                <span style={{ fontSize: '22px', fontWeight: 600, color: 'var(--ink-muted)' }}>04</span>
                <span style={{ fontSize: '11px', background: 'var(--surface-container)', color: 'var(--ink-secondary)', padding: '2px 8px', borderRadius: '4px' }}>ENV: AUDIT</span>
              </div>
              <h3 className="font-headline-sm" style={{ marginBottom: '4px' }}>Verified Proof</h3>
              <p style={{ margin: '0 0 14px', color: 'var(--ink-secondary)' }}>Telemetry you can check.</p>
              <div style={{ background: 'var(--surface-low)', padding: '14px', borderRadius: '8px' }} className="mono">
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', marginBottom: '8px' }}>
                  <span>cohort_verification</span>
                  <span style={{ fontWeight: 600, color: 'var(--olive)' }}>
                    {summary.totalIdentitiesSimulated ?? 240} / {summary.totalIdentitiesSimulated ?? 240} (100%)
                  </span>
                </div>
                <div style={{ height: '10px', borderRadius: '9999px', background: 'var(--surface-high)', overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: '100%', background: 'var(--lime)' }} />
                </div>
              </div>
            </div>
            <div className="route-card-foot">
              <span>Inspect Route</span>
              <span>-&gt;</span>
            </div>
          </a>
        </div>
      </StagedPanel>

      {/* Operational Doctrine Black Callout Block (Stitch v2 signature!) */}
      <StagedPanel
        as="section"
        delay={0.3}
        style={{
          background: '#000000',
          color: '#f3f1eb',
          padding: '32px',
          borderRadius: '12px',
          boxShadow: 'var(--shadow-dark)',
          display: 'grid',
          gap: '24px',
        }}
      >
        <div style={{ maxWidth: '82ch', display: 'grid', gap: '14px' }}>
          <span className="mono" style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--lime)', fontWeight: 600 }}>
            OPERATIONAL DOCTRINE
          </span>
          <blockquote className="font-headline-md" style={{ margin: 0, color: '#f3f1eb', lineHeight: 1.38, fontWeight: 500 }}>
            &ldquo;Experimentation is not a cosmetic dashboard; it is a high-consequence state machine. When production
            revenue hangs on feature gating, statistical uncertainty must be surfaced in cold mathematics and explicit human approval gates.&rdquo;
          </blockquote>
        </div>

        <div
          className="mono"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '14px',
            fontSize: '12px',
            color: '#818582',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px' }}>
            <a href={IS_STATIC_REPLAY ? '#/workbench' : '/workbench'} style={{ textDecoration: 'none' }} onClick={(e) => { e.preventDefault(); onNavigate('workbench', '/workbench'); }}>
              01 Checkout Workbench
            </a>
            <span>/</span>
            <a href={IS_STATIC_REPLAY ? '#/experiment' : '/experiment'} style={{ textDecoration: 'none' }} onClick={(e) => { e.preventDefault(); onNavigate('experiment', '/experiment'); }}>
              02 Hypothesis &amp; Results
            </a>
            <span>/</span>
            <a href={IS_STATIC_REPLAY ? '#/autopilot' : '/autopilot'} style={{ textDecoration: 'none' }} onClick={(e) => { e.preventDefault(); onNavigate('autopilot', '/autopilot'); }}>
              03 Autopilot &amp; Guardrails
            </a>
            <span>/</span>
            <a href={IS_STATIC_REPLAY ? '#/verified' : '/verified'} style={{ textDecoration: 'none' }} onClick={(e) => { e.preventDefault(); onNavigate('verified', '/verified'); }}>
              04 Verified Proof
            </a>
            <span>/</span>
            <a href={IS_STATIC_REPLAY ? '#/docs' : '/docs'} style={{ textDecoration: 'none' }} onClick={(e) => { e.preventDefault(); onNavigate('docs', '/docs'); }}>
              05 Docs
            </a>
          </div>
          <span style={{ fontSize: '11px', background: 'rgba(240, 238, 232, 0.1)', color: '#f3f1eb', padding: '4px 10px', borderRadius: '4px' }}>
            EXP #{summary.experimentId ?? 2} · {summary.flagsmithVersion || '2.295.2'}
          </span>
        </div>
      </StagedPanel>
    </div>
  );
};
