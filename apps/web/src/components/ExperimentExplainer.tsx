import React, { useEffect, useState } from 'react';
import { ShieldAlert, ShieldCheck, FlaskConical } from 'lucide-react';
import { IS_STATIC_REPLAY, REPLAY_SNAPSHOT } from '../replayData';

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

export const ExperimentExplainer: React.FC = () => {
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

  return (
    <div className="container" style={{ display: 'grid', gap: '16px' }}>
      <section className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
              <FlaskConical size={16} strokeWidth={1.75} color="#0f766e" aria-hidden="true" />
              <span className="pill pill-neutral">Track 01 · Experiment Summary</span>
            </div>
            <h1 style={{ margin: 0, fontSize: '24px' }}>Interactive Compute Estimator vs. Static Pricing Tiers</h1>
            <p style={{ margin: '6px 0 0', color: 'var(--text-secondary)', maxWidth: '72ch' }}>
              Plain-English record of Hypothesis, Setup, Result, Decision Rule, and Guardrail Protection on pinned self-hosted Flagsmith{' '}
              <code>{s.flagsmithVersion || '2.295.2'}</code>. All experiment numbers below come from a{' '}
              <strong>simulated cohort with an injected effect size</strong> (<code>{s.totalIdentitiesSimulated}</code> identities,{' '}
              <code>{s.warehouseEventsIngested}</code> warehouse events) rather than production visitor traffic.
            </p>
          </div>
          <span className="pill pill-ok">Verdict: ready_to_ship (Exp #{s.experimentId})</span>
        </div>
      </section>

      <div className="grid-2">
        <section className="card" aria-label="Hypothesis">
          <h2 style={{ margin: '0 0 8px', fontSize: '17px' }}>1. Hypothesis</h2>
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
            Replacing static pricing tier cards (<code>static_tiers</code>) with an interactive workload-to-cost estimator (
            <code>interactive_estimator</code>) on flag <code>{s.featureName}</code> increases completed checkouts (<code>checkout_completed</code>)
            by at least 20% without increasing checkout validation errors (<code>checkout_error</code>).
          </p>
        </section>

        <section className="card" aria-label="Setup">
          <h2 style={{ margin: '0 0 8px', fontSize: '17px' }}>2. Experiment Setup</h2>
          <div style={{ display: 'grid', gap: '6px', fontSize: '13px', color: 'var(--text-secondary)' }}>
            <div><strong>Flag &amp; Split:</strong> Keyed multivariate flag <code>{s.featureName}</code> · 50% <code>control</code> (<code>static_tiers</code>) / 50% <code>interactive_estimator</code> (100% rollout)</div>
            <div><strong>Goal Metric:</strong> <code>checkout_completed</code> (<code>occurrence</code>, expected direction: <code>increase</code>)</div>
            <div><strong>Secondary Metric:</strong> <code>checkout_completed</code> mean USD (<code>mean</code>, <code>increase</code>)</div>
            <div><strong>Guardrail Metric:</strong> <code>checkout_error</code> (<code>occurrence</code>, expected direction: <code>not_increase</code>)</div>
          </div>
        </section>
      </div>

      <section className="card" aria-label="Experiment #2 Result">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
          <h2 style={{ margin: 0, fontSize: '17px' }}>3. Result — Experiment #{s.experimentId} (Simulated Cohort with Injected Effect Size)</h2>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <span className="pill pill-ok tabular">Lift: +{s.liftPct}%</span>
            <span className="pill pill-ok tabular">95% CI: [{s.credibleInterval95?.[0]}%, {s.credibleInterval95?.[1]}%]</span>
            <span className="pill pill-ok tabular">Win Prob: {s.winProbability !== undefined ? `${(s.winProbability * 100).toFixed(2)}%` : '—'}</span>
          </div>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--hairline)', color: 'var(--text-muted)' }}>
                <th style={{ padding: '8px' }}>Arm</th>
                <th style={{ padding: '8px' }}>Identities</th>
                <th style={{ padding: '8px' }}>Conversions (Rate)</th>
                <th style={{ padding: '8px' }}>Errors (Rate)</th>
                <th style={{ padding: '8px' }}>Simulated Revenue</th>
              </tr>
            </thead>
            <tbody>
              <tr style={{ borderBottom: '1px solid var(--surface-raised)' }}>
                <td className="mono" style={{ padding: '8px', fontWeight: 600 }}>control (static_tiers)</td>
                <td className="tabular" style={{ padding: '8px' }}>{exp2.controlIdentities}</td>
                <td className="tabular" style={{ padding: '8px' }}>{exp2.controlConversions} ({pct(exp2.controlConversions, exp2.controlIdentities)})</td>
                <td className="tabular" style={{ padding: '8px' }}>{exp2.controlErrors} ({pct(exp2.controlErrors, exp2.controlIdentities)})</td>
                <td className="tabular" style={{ padding: '8px' }}>${exp2.controlRevenueUsd.toLocaleString('en-US')}</td>
              </tr>
              <tr>
                <td className="mono" style={{ padding: '8px', fontWeight: 600 }}>interactive_estimator</td>
                <td className="tabular" style={{ padding: '8px' }}>{exp2.treatmentIdentities}</td>
                <td className="tabular" style={{ padding: '8px', color: 'var(--ok)', fontWeight: 600 }}>{exp2.treatmentConversions} ({pct(exp2.treatmentConversions, exp2.treatmentIdentities)})</td>
                <td className="tabular" style={{ padding: '8px' }}>{exp2.treatmentErrors} ({pct(exp2.treatmentErrors, exp2.treatmentIdentities)})</td>
                <td className="tabular" style={{ padding: '8px' }}>${exp2.treatmentRevenueUsd.toLocaleString('en-US')}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid-2">
        <section className="card" aria-label="Decision rule">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
            <ShieldCheck size={18} strokeWidth={1.75} color="#0f766e" aria-hidden="true" />
            <h2 style={{ margin: 0, fontSize: '17px' }}>4. Decision Rule</h2>
          </div>
          <ul style={{ margin: 0, paddingLeft: '18px', display: 'grid', gap: '6px', fontSize: '13px', color: 'var(--text-secondary)' }}>
            <li><strong>Minimum sample floor:</strong> <code>&gt;= 50</code> identities and <code>&gt;= 5</code> conversions per arm; <code>&gt;= 100</code> identities before SRM check (<code>srm_p_value &lt; 0.01</code>).</li>
            <li><strong>Ship Winner (<code>variant</code>):</strong> Require <code>chance_to_win &gt;= 95%</code>, positive lift / CI, clean guardrails, and explicit human Gate #2 sign-off (executed on Experiment #{s.experimentId} -&gt; <code>{s.completedRolloutDecision}</code> + stale-flag diff).</li>
            <li><strong>Guardrail Override (<code>control</code>):</strong> If any <code>not_increase</code> guardrail shows <code>&gt;= 85%</code> Bayesian harm—or triggers the sparse-baseline z-test (<code>z &gt;= 1.96</code> when control has <code>&lt; 5</code> events)—verdict flips to <code>guardrail_tripped</code> regardless of conversion lift.</li>
          </ul>
        </section>

        <section className="card" aria-label="Guardrail regression probe">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
            <ShieldAlert size={18} strokeWidth={1.75} color="#b91c1c" aria-hidden="true" />
            <h2 style={{ margin: 0, fontSize: '17px' }}>5. Guardrail Proof — Experiment #{s.guardrailProbeExperimentId}</h2>
          </div>
          <p style={{ margin: '0 0 10px', fontSize: '13px', color: 'var(--text-secondary)' }}>
            When <code>{exp3.treatmentVariantKey}</code> increased conversion rate from <code>{pct(exp3.controlConversions, exp3.controlIdentities)}</code> to{' '}
            <code>{pct(exp3.treatmentConversions, exp3.treatmentIdentities)}</code> (<code>+{exp3.goalLiftPct}%</code>,{' '}
            <code>{exp3.goalWinProbability !== null ? `${(exp3.goalWinProbability * 100).toFixed(2)}%` : '—'}</code> win prob, under the 95% threshold) while{' '}
            <code>checkout_error</code> surged from <code>{pct(exp3.controlErrors, exp3.controlIdentities)}</code> to{' '}
            <code>{pct(exp3.treatmentErrors, exp3.treatmentIdentities)}</code> (<code>+{exp3.guardrailLiftPct}%</code>), FlagShip tripped{' '}
            <code>{s.guardrailProbeVerdict}</code> and routed Gate #2 back to <code>{s.guardrailProbeRollbackDecision}</code>.
          </p>
          <span className="pill pill-danger">Simulated Guardrail Probe -&gt; Rolled Back to control</span>
        </section>
      </div>
    </div>
  );
};
