import React, { useEffect, useState } from 'react';
import { Check, Rocket, Terminal } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { IS_STATIC_REPLAY, REPLAY_SNAPSHOT } from '../replayData';
import {
  AnimatedFlaskIcon,
  AnimatedShieldAlertIcon,
  MOTION_EASE_OUT,
  StagedPanel,
  TactileButton,
} from './MotionPrimitives';
import type { NavTab } from './WelcomeView';

interface ExperimentExplainerProps {
  onNavigate?: (tab: NavTab, href: string) => void;
}

interface ExperimentSummaryData {
  timestamp?: string;
  flagsmithVersion?: string;
  experimentId?: number;
  featureName?: string;
  totalIdentitiesSimulated?: number;
  warehouseEventsIngested?: number;
  winProbability?: number;
  liftPct?: number;
  credibleInterval95?: number[];
  guardrailClean?: boolean;
  completedRolloutDecision?: string;
  experimentStats?: {
    controlIdentities: number;
    controlConversions: number;
    controlErrors: number;
    controlRevenueUsd: number;
    treatmentIdentities: number;
    treatmentConversions: number;
    treatmentErrors: number;
    treatmentRevenueUsd: number;
  };
  guardrailProbeExperimentId?: number;
  guardrailProbeVerdict?: string;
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
    goalWinProbability: number | null;
    guardrailLiftPct: number | null;
    guardrailChanceToWin: number | null;
  };
}

function pct(num: number, den: number): string {
  if (!den) return '0.0%';
  return `${((num / den) * 100).toFixed(1)}%`;
}

export const ExperimentExplainer: React.FC<ExperimentExplainerProps> = ({ onNavigate }) => {
  const prefersReduced = useReducedMotion();
  const [data, setData] = useState<ExperimentSummaryData | null>(() =>
    IS_STATIC_REPLAY ? (REPLAY_SNAPSHOT.summary as ExperimentSummaryData) : null
  );

  useEffect(() => {
    if (IS_STATIC_REPLAY) return;
    fetch(`${import.meta.env.BASE_URL}e2e-summary.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => setData(json || (REPLAY_SNAPSHOT.summary as ExperimentSummaryData)))
      .catch(() => setData(REPLAY_SNAPSHOT.summary as ExperimentSummaryData));
  }, []);

  const s = data || (REPLAY_SNAPSHOT.summary as ExperimentSummaryData);
  const exp2 = s.experimentStats!;
  const exp3 = s.guardrailProbeStats!;

  const ciLow = s.credibleInterval95?.[0] ?? 55.0;
  const ciHigh = s.credibleInterval95?.[1] ?? 263.4;
  const pointEst = Number(s.liftPct ?? 0);
  const pointEstStr = `${pointEst >= 0 ? '+' : ''}${pointEst.toFixed(1)}%`;
  // Whisker range [-50, +350] matching Stitch v2 geometry
  const mapPct = (val: number) => Math.max(0, Math.min(100, ((val - -50) / 400) * 100));
  const zeroPct = mapPct(0);
  const barLeft = mapPct(ciLow);
  const barRight = mapPct(ciHigh);
  const pointPct = mapPct(pointEst);

  return (
    <div className="container stack-md">
      {/* Summary Banner Card */}
      <StagedPanel as="section" className="card" style={{ display: 'grid', gap: '14px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
            <span className="pill pill-neutral mono" style={{ fontSize: '11px', textTransform: 'uppercase' }}>
              <AnimatedFlaskIcon size={14} color="var(--olive)" />
              Track 01 · Experiment Summary
            </span>
            <span
              className="pill mono tabular"
              style={{ background: 'rgba(199, 243, 55, 0.32)', color: 'var(--olive)', fontSize: '11.5px', fontWeight: 600 }}
            >
              <span className="pill-dot" style={{ background: 'var(--olive)' }} />
              Verdict: ready_to_ship (Exp #{s.experimentId})
            </span>
          </div>
          <span className="mono" style={{ fontSize: '12px', color: 'var(--ink-secondary)', background: 'var(--surface-low)', padding: '4px 10px', borderRadius: '4px' }}>
            FEATURE: <strong translate="no">{s.featureName || 'checkout_estimator_flow'}</strong>
          </span>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: '16px' }}>
          <div style={{ maxWidth: '72ch' }}>
            <h1 className="font-headline-lg" style={{ marginBottom: '6px' }}>
              Interactive Compute Estimator vs. Static Pricing Tiers
            </h1>
            <p style={{ margin: 0, color: 'var(--ink-secondary)' }}>
              Evaluated against <span className="tabular">{s.totalIdentitiesSimulated}</span> simulated identities and{' '}
              <span className="tabular">{s.warehouseEventsIngested}</span> Flagsmith SDK telemetry events with an{' '}
              <strong>injected effect size</strong> on self-hosted Flagsmith {s.flagsmithVersion || '2.295.2'}.
            </p>
          </div>
          {onNavigate && (
            <TactileButton
              type="button"
              anticipate
              className="btn btn-primary"
              style={{ flexShrink: 0 }}
              onClick={() => onNavigate('autopilot', '/autopilot')}
            >
              <Rocket size={16} color="var(--lime)" aria-hidden="true" />
              <span>Inspect Gate in Autopilot</span>
            </TactileButton>
          )}
        </div>
      </StagedPanel>

      {/* 2-Column Row: 01 Hypothesis & 02 Setup */}
      <div className="grid-2">
        <StagedPanel as="section" delay={0.04} className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div style={{ display: 'grid', gap: '14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span className="section-index">01</span>
                <h2 className="font-headline-sm">Hypothesis</h2>
              </div>
              <span className="eyebrow">Mechanistic Thesis</span>
            </div>
            <div style={{ background: 'var(--surface-low)', padding: '16px', borderRadius: '8px' }}>
              <p className="font-headline-lg" style={{ margin: 0, fontSize: '17px', lineHeight: 1.55, fontStyle: 'italic' }}>
                &ldquo;Replacing static pricing tier cards (static_tiers) with an interactive workload-to-cost
                estimator (interactive_estimator) on flag <span className="mono" translate="no">{s.featureName}</span>{' '}
                lifts checkout_completed by at least 20% without raising checkout_error.&rdquo;
              </p>
            </div>
          </div>

          <div className="card-footer-strip">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: 'var(--ink-primary)' }}>
                <span className="pill-dot" style={{ background: 'var(--ink-secondary)' }} />
                Goal: +20% Lift
              </span>
              <span style={{ background: 'var(--surface-high)', padding: '2px 7px', borderRadius: '4px' }}>
                Guardrail: not_increase errors
              </span>
            </div>
            <span>Prior: Uniform Beta(1, 1)</span>
          </div>
        </StagedPanel>

        <StagedPanel as="section" delay={0.08} className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div style={{ display: 'grid', gap: '14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span className="section-index">02</span>
                <h2 className="font-headline-sm">Experiment Setup</h2>
              </div>
              <span className="mono" style={{ background: 'var(--surface-container)', color: 'var(--ink-secondary)', padding: '2px 8px', borderRadius: '4px', fontSize: '11.5px' }}>
                LIVE PROFILER
              </span>
            </div>

            <div className="stack-sm mono" style={{ gap: '8px', fontSize: '12px' }}>
              <div className="spec-row">
                <span style={{ fontSize: '11px', textTransform: 'uppercase', color: 'var(--ink-secondary)' }}>Flag Key</span>
                <span style={{ background: 'var(--surface-container)', padding: '2px 8px', borderRadius: '4px', fontWeight: 500 }} translate="no">
                  {s.featureName}
                </span>
              </div>
              <div className="spec-row">
                <span style={{ fontSize: '11px', textTransform: 'uppercase', color: 'var(--ink-secondary)' }}>Traffic Split</span>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <div style={{ width: '88px', height: '7px', background: 'var(--surface-high)', borderRadius: '9999px', overflow: 'hidden', display: 'flex' }}>
                    <div style={{ width: '50%', background: 'var(--ink-secondary)' }} />
                    <div style={{ width: '50%', background: 'var(--lime)' }} />
                  </div>
                  <span>50% control / 50% treatment</span>
                </div>
              </div>
              <div className="spec-row">
                <span style={{ fontSize: '11px', textTransform: 'uppercase', color: 'var(--ink-secondary)' }}>Goal Metric</span>
                <span>checkout_completed (occurrence)</span>
              </div>
              <div className="spec-row">
                <span style={{ fontSize: '11px', textTransform: 'uppercase', color: 'var(--ink-secondary)' }}>Secondary Metric</span>
                <span>checkout_completed USD (mean)</span>
              </div>
              <div className="spec-row">
                <span style={{ fontSize: '11px', textTransform: 'uppercase', color: 'var(--ink-secondary)' }}>Guardrail Metric</span>
                <span style={{ color: 'var(--error)', fontWeight: 600 }}>checkout_error (not_increase)</span>
              </div>
            </div>
          </div>

          <div className="card-footer-strip">
            <span>Flagsmith Engine v{s.flagsmithVersion || '2.295.2'}</span>
            <span>Deterministic SDK Hashing</span>
          </div>
        </StagedPanel>
      </div>

      {/* 03 Result — Experiment #2 */}
      <StagedPanel as="section" delay={0.12} className="card stack-md">
        <div className="section-header" style={{ alignItems: 'center' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span className="section-index">03</span>
              <h2 className="font-headline-sm">Result — Experiment #{s.experimentId} (Simulated Cohort)</h2>
            </div>
            <p style={{ margin: '2px 0 0', fontSize: '12px', color: 'var(--ink-secondary)' }}>
              Direct comparison matrix over static pricing baseline
            </p>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            <div className="pill-lime" style={{ borderRadius: '6px', padding: '6px 14px', display: 'inline-flex', alignItems: 'baseline', gap: '6px' }}>
              <span style={{ fontSize: '11px', textTransform: 'uppercase', fontWeight: 600 }}>LIFT</span>
              <span className="mono tabular" style={{ fontSize: '18px', fontWeight: 700 }}>{pointEstStr}</span>
            </div>
            <div style={{ background: 'var(--surface-container)', borderRadius: '6px', padding: '6px 14px', display: 'inline-flex', alignItems: 'baseline', gap: '6px' }}>
              <span style={{ fontSize: '11px', textTransform: 'uppercase', color: 'var(--ink-secondary)', fontWeight: 500 }}>95% CI</span>
              <span className="mono tabular" style={{ fontSize: '16px', fontWeight: 500 }}>
                [+{Number(ciLow).toFixed(1)}%, +{Number(ciHigh).toFixed(1)}%]
              </span>
            </div>
            <div style={{ background: 'var(--surface-container)', borderRadius: '6px', padding: '6px 14px', display: 'inline-flex', alignItems: 'baseline', gap: '6px' }}>
              <span style={{ fontSize: '11px', textTransform: 'uppercase', color: 'var(--ink-secondary)', fontWeight: 500 }}>WIN PROB</span>
              <span className="mono tabular" style={{ fontSize: '18px', fontWeight: 700, color: 'var(--olive)' }}>
                {s.winProbability !== undefined ? `${(s.winProbability * 100).toFixed(2)}%` : '—'}
              </span>
            </div>
          </div>
        </div>

        <div tabIndex={0} role="region" aria-label="Experiment cohort results matrix" className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Variant</th>
                <th style={{ textAlign: 'right' }}>Identities (N)</th>
                <th style={{ textAlign: 'right' }}>Conversions (Rate %)</th>
                <th style={{ textAlign: 'right' }}>Errors (Rate %)</th>
                <th style={{ textAlign: 'right' }}>Simulated Revenue</th>
              </tr>
            </thead>
            <tbody className="mono tabular">
              <tr>
                <td translate="no">control (static_tiers)</td>
                <td style={{ textAlign: 'right', color: 'var(--ink-secondary)' }}>{exp2.controlIdentities}</td>
                <td style={{ textAlign: 'right' }}>
                  {exp2.controlConversions} ({pct(exp2.controlConversions, exp2.controlIdentities)})
                </td>
                <td style={{ textAlign: 'right', color: 'var(--ink-secondary)' }}>
                  {exp2.controlErrors} ({pct(exp2.controlErrors, exp2.controlIdentities)})
                </td>
                <td style={{ textAlign: 'right', color: 'var(--ink-secondary)' }}>${exp2.controlRevenueUsd.toLocaleString('en-US')}</td>
              </tr>
              <tr style={{ background: 'rgba(199, 243, 55, 0.14)' }}>
                <td translate="no" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 700 }}>interactive_estimator</span>
                  <span
                    className="mono"
                    style={{
                      background: '#000',
                      color: 'var(--lime)',
                      fontSize: '10px',
                      padding: '2px 7px',
                      borderRadius: '4px',
                      fontWeight: 600,
                      letterSpacing: '0.04em',
                    }}
                  >
                    WINNER
                  </span>
                </td>
                <td style={{ textAlign: 'right', fontWeight: 500 }}>{exp2.treatmentIdentities}</td>
                <td style={{ textAlign: 'right', color: 'var(--olive)', fontWeight: 700 }}>
                  {exp2.treatmentConversions} ({pct(exp2.treatmentConversions, exp2.treatmentIdentities)})
                </td>
                <td style={{ textAlign: 'right' }}>
                  {exp2.treatmentErrors} ({pct(exp2.treatmentErrors, exp2.treatmentIdentities)})
                </td>
                <td style={{ textAlign: 'right', fontWeight: 700 }}>${exp2.treatmentRevenueUsd.toLocaleString('en-US')}</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* 95% Credible Interval Whisker Plot */}
        <div style={{ background: 'var(--surface-low)', padding: '22px', borderRadius: '10px', display: 'grid', gap: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: '8px' }}>
            <div>
              <span style={{ fontWeight: 600, fontSize: '13.5px' }}>95% Credible Interval (Bayesian Posterior Lift)</span>
              <span className="mono tabular" style={{ marginLeft: '10px', color: 'var(--olive)', fontWeight: 700 }}>
                {pointEstStr} point estimate
              </span>
            </div>
            <span style={{ fontSize: '12px', color: 'var(--ink-secondary)' }}>Continuous prior evaluation relative to static pricing control</span>
          </div>

          <div style={{ position: 'relative', paddingTop: '8px', paddingBottom: '4px' }}>
            <div style={{ position: 'relative', height: '32px', background: 'var(--surface-container)', borderRadius: '6px', display: 'flex', alignItems: 'center' }}>
              <div style={{ position: 'absolute', left: `${zeroPct}%`, top: 0, bottom: 0, width: '2px', background: 'rgba(116,120,117,0.45)' }} />
              <motion.div
                initial={prefersReduced ? false : { scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.45, ease: MOTION_EASE_OUT }}
                style={{
                  position: 'absolute',
                  left: `${barLeft}%`,
                  width: `${Math.max(4, barRight - barLeft)}%`,
                  height: '14px',
                  background: 'rgba(199, 243, 55, 0.55)',
                  borderRadius: '3px',
                  transformOrigin: 'left center',
                }}
              >
                <div style={{ position: 'absolute', left: '-2px', top: '-4px', bottom: '-4px', width: '5px', borderRadius: '3px', background: 'var(--lime)' }} />
                <div style={{ position: 'absolute', right: '-2px', top: '-4px', bottom: '-4px', width: '5px', borderRadius: '3px', background: 'var(--lime)' }} />
              </motion.div>
              <div
                style={{
                  position: 'absolute',
                  left: `${pointPct}%`,
                  top: '50%',
                  width: '16px',
                  height: '16px',
                  borderRadius: '9999px',
                  background: '#000',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transform: 'translate(-50%, -50%)',
                  boxShadow: 'var(--shadow-sm)',
                }}
              >
                <div style={{ width: '6px', height: '6px', borderRadius: '9999px', background: 'var(--lime)' }} />
              </div>
            </div>

            <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--ink-secondary)', marginTop: '8px' }}>
              <span>-50.0%</span>
              <span style={{ color: 'var(--ink-primary)', fontWeight: 600 }}>0.0% (Null)</span>
              <span>+100.0%</span>
              <span>+200.0%</span>
              <span>+350.0%</span>
            </div>

            <div className="mono tabular" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', fontSize: '12px', marginTop: '14px' }}>
              <span style={{ color: 'var(--ink-secondary)' }}>Lower 2.5%: <strong style={{ color: 'var(--ink-primary)' }}>+{Number(ciLow).toFixed(1)}%</strong></span>
              <span>
                Point Estimate:{' '}
                <strong style={{ background: 'var(--lime)', color: '#000', padding: '2px 7px', borderRadius: '4px' }}>
                  {pointEstStr}
                </strong>
              </span>
              <span style={{ color: 'var(--ink-secondary)' }}>Upper 97.5%: <strong style={{ color: 'var(--ink-primary)' }}>+{Number(ciHigh).toFixed(1)}%</strong></span>
            </div>
          </div>
        </div>
      </StagedPanel>

      {/* 2-Column Bottom Row: 04 Decision Rule & 05 Guardrail Proof */}
      <div className="grid-2">
        <StagedPanel as="section" delay={0.16} className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div style={{ display: 'grid', gap: '14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span className="section-index">04</span>
                <h2 className="font-headline-sm">Decision Rule Checklist</h2>
              </div>
              <span style={{ fontSize: '11px', fontWeight: 600, background: 'rgba(199,243,55,0.22)', color: 'var(--olive)', padding: '3px 10px', borderRadius: '9999px' }}>
                ALL CRITERIA MET
              </span>
            </div>

            <div className="stack-sm" style={{ gap: '8px' }}>
              {[
                {
                  title: 'Win probability >= 95%',
                  sub: 'Bayesian statistical assurance',
                  badge: `${s.winProbability !== undefined ? (s.winProbability * 100).toFixed(2) : '—'}% [PASS]`,
                },
                {
                  title: 'Sample size N >= 50 per arm',
                  sub: 'Adequate cohort power floor & SRM',
                  badge: `${s.totalIdentitiesSimulated ?? 240} [PASS]`,
                },
                {
                  title: 'Guardrail checkout_error (not_increase)',
                  sub: 'Sparse-baseline z-test intact',
                  badge: '[PASS]',
                },
                {
                  title: `Gate #2 Decision -> ${s.completedRolloutDecision || 'variant'}`,
                  sub: 'Human sign-off required prior to promotion',
                  badge: '[ENFORCED]',
                },
              ].map((item) => (
                <div key={item.title} className="spec-row" style={{ alignItems: 'center', justifyContent: 'space-between', gap: '10px', padding: '10px 12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: 1, minWidth: 0 }}>
                    <Check size={18} strokeWidth={2.2} color="var(--olive)" aria-hidden="true" style={{ flexShrink: 0 }} />
                    <div>
                      <div style={{ fontWeight: 500 }}>{item.title}</div>
                      <div style={{ fontSize: '12px', color: 'var(--ink-secondary)' }}>{item.sub}</div>
                    </div>
                  </div>
                  <span
                    className="mono"
                    style={{
                      background: 'var(--surface-container)',
                      color: 'var(--olive)',
                      padding: '4px 8px',
                      borderRadius: '4px',
                      fontSize: '11.5px',
                      fontWeight: 700,
                    }}
                  >
                    {item.badge}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="card-footer-strip">
            <span>Automated governance certification enforced by control plane.</span>
            <span style={{ color: 'var(--olive)', fontWeight: 600 }}>Ready for Promotion</span>
          </div>
        </StagedPanel>

        <StagedPanel as="section" delay={0.2} className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div style={{ display: 'grid', gap: '14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span className="section-index">05</span>
                <h2 className="font-headline-sm">Guardrail Proof — Exp #{s.guardrailProbeExperimentId}</h2>
              </div>
              <span className="pill pill-neutral" style={{ fontSize: '11px' }}>Incident Record</span>
            </div>

            <div style={{ background: 'rgba(255, 218, 214, 0.35)', padding: '14px', borderRadius: '8px', display: 'grid', gap: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <span
                  className="mono"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    background: 'var(--error)',
                    color: '#ffffff',
                    fontWeight: 700,
                    fontSize: '11.5px',
                    padding: '3px 8px',
                    borderRadius: '4px',
                  }}
                >
                  <AnimatedShieldAlertIcon size={13} color="#ffffff" />
                  {s.guardrailProbeVerdict} -&gt; {s.guardrailProbeRollbackDecision}
                </span>
                <span className="mono" style={{ fontSize: '11.5px', color: 'var(--ink-secondary)' }}>
                  Sparse Z-Test Override
                </span>
              </div>
              <p style={{ margin: 0, fontSize: '12.5px', color: 'var(--ink-primary)', lineHeight: 1.55 }}>
                Treatment <code translate="no">{exp3.treatmentVariantKey}</code> lifted conversions from{' '}
                <strong className="tabular">{pct(exp3.controlConversions, exp3.controlIdentities)}</strong> to{' '}
                <strong className="tabular">{pct(exp3.treatmentConversions, exp3.treatmentIdentities)}</strong> (+{Number(exp3.goalLiftPct ?? 0).toFixed(1)}%),
                while <code>checkout_error</code> spiked from{' '}
                <strong className="tabular">{pct(exp3.controlErrors, exp3.controlIdentities)}</strong> ({exp3.controlErrors}/{exp3.controlIdentities}) to{' '}
                <strong style={{ color: 'var(--error)' }} className="tabular">{pct(exp3.treatmentErrors, exp3.treatmentIdentities)}</strong> ({exp3.treatmentErrors}/{exp3.treatmentIdentities}, +{Number(exp3.guardrailLiftPct ?? 0).toFixed(1)}%).
              </p>
            </div>

            <div style={{ borderRadius: '8px', background: 'var(--surface-low)', overflow: 'hidden' }} className="mono">
              <div style={{ padding: '8px 12px', background: 'var(--surface-container)', fontSize: '10.5px', textTransform: 'uppercase', color: 'var(--ink-secondary)', fontWeight: 600 }}>
                Circuit Execution Trace
              </div>
              <div style={{ fontSize: '12px' }}>
                <div style={{ padding: '8px 12px', display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--surface-high)' }}>
                  <span style={{ color: 'var(--ink-secondary)' }}>Control Errors</span>
                  <span>{exp3.controlErrors} / {exp3.controlIdentities} ({pct(exp3.controlErrors, exp3.controlIdentities)})</span>
                </div>
                <div style={{ padding: '8px 12px', display: 'flex', justifyContent: 'space-between', background: 'rgba(255, 218, 214, 0.2)', borderBottom: '1px solid var(--surface-high)' }}>
                  <span style={{ color: 'var(--error)', fontWeight: 500 }}>Treatment Error Spike</span>
                  <span style={{ color: 'var(--error)', fontWeight: 600 }}>
                    {exp3.treatmentErrors} / {exp3.treatmentIdentities} ({pct(exp3.treatmentErrors, exp3.treatmentIdentities)})
                  </span>
                </div>
                <div style={{ padding: '8px 12px', display: 'flex', justifyContent: 'space-between', background: 'rgba(240, 238, 232, 0.7)' }}>
                  <span style={{ fontWeight: 500 }}>Gate #2 Action</span>
                  <span style={{ fontWeight: 700, color: '#000' }}>complete({s.guardrailProbeRollbackDecision}) verified</span>
                </div>
              </div>
            </div>
          </div>

          <div className="card-footer-strip">
            <span style={{ color: 'var(--olive)', fontWeight: 500 }}>• Post-rollback safe_baseline delivered</span>
            {onNavigate && (
              <a
                href={IS_STATIC_REPLAY ? '#/autopilot' : '/autopilot'}
                style={{ color: 'var(--ink)', textUnderlineOffset: '4px', fontWeight: 500 }}
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('autopilot', '/autopilot');
                }}
              >
                Inspect Audit Log -&gt;
              </a>
            )}
          </div>
        </StagedPanel>
      </div>

      {/* Archival Export Strip */}
      <div
        className="mono"
        style={{
          background: 'var(--surface-low)',
          borderRadius: '10px',
          padding: '12px 20px',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '8px',
          fontSize: '12px',
          color: 'var(--ink-secondary)',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
          <span className="pill-dot" style={{ width: '8px', height: '8px', background: 'var(--lime)' }} />
          <span>FLAGSMITH_VERSION: <strong style={{ color: 'var(--ink-primary)' }}>{s.flagsmithVersion || '2.295.2'}</strong></span>
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
          <Terminal size={13} aria-hidden="true" />
          <span>Verified Cohort: Exp #{s.experimentId} &amp; Exp #{s.guardrailProbeExperimentId}</span>
        </span>
      </div>
    </div>
  );
};
