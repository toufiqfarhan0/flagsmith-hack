import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { FlagShipInspector, InspectorEventLog } from '@flagship/inspector';
import { CheckCircle2, AlertTriangle, SlidersHorizontal, Layers } from 'lucide-react';
import { IS_STATIC_REPLAY, REPLAY_SNAPSHOT } from '../replayData';

interface CheckoutLabProps {
  apiUrl: string;
  eventsUrl: string;
  environmentKey: string;
}

const STATIC_TIERS = [
  { id: 'starter', name: 'Starter Cluster', price: 49, vcpu: '2 vCPU · 4 GB RAM', events: '250k events / mo' },
  { id: 'growth', name: 'Growth Cluster', price: 99, vcpu: '4 vCPU · 16 GB RAM', events: '2M events / mo', recommended: true },
  { id: 'scale', name: 'Scale Dedicated', price: 249, vcpu: '16 vCPU · 64 GB RAM', events: '20M events / mo' },
];

const USD_FORMAT = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const NUM_FORMAT = new Intl.NumberFormat('en-US');

function getOrCreateVisitorId(): string {
  const existing = window.localStorage.getItem('flagship_visitor_id');
  if (existing) return existing;
  const fresh = `web_${Math.random().toString(16).slice(2, 10)}`;
  window.localStorage.setItem('flagship_visitor_id', fresh);
  return fresh;
}

export const CheckoutLab: React.FC<CheckoutLabProps> = ({ apiUrl, eventsUrl, environmentKey }) => {
  const mauId = useId();
  const rpsId = useId();
  const retentionId = useId();
  const slugId = useId();
  const slugErrId = useId();

  const [visitorId, setVisitorId] = useState<string>(() =>
    IS_STATIC_REPLAY ? 'replay_visitor_01' : getOrCreateVisitorId()
  );
  const [variant, setVariant] = useState<'control' | 'interactive_estimator'>(() =>
    IS_STATIC_REPLAY ? 'interactive_estimator' : 'control'
  );
  const [inExperiment, setInExperiment] = useState(() => IS_STATIC_REPLAY);
  const [sdkReady, setSdkReady] = useState(false);
  const [sdkError, setSdkError] = useState<string | null>(null);
  const [eventsLog, setEventsLog] = useState<InspectorEventLog[]>(() =>
    IS_STATIC_REPLAY ? (REPLAY_SNAPSHOT.recordedCheckoutEvents as InspectorEventLog[]) : []
  );

  // Control state
  const [selectedTier, setSelectedTier] = useState('growth');
  // Treatment state
  const [monthlyUsers, setMonthlyUsers] = useState(120_000);
  const [rps, setRps] = useState(450);
  const [retentionDays, setRetentionDays] = useState(30);

  const [workspaceSlug, setWorkspaceSlug] = useState('acme-prod');
  const [submitting, setSubmitting] = useState(false);
  const [checkoutReceipt, setCheckoutReceipt] = useState<{ plan: string; price: number; id: string } | null>(null);
  const [checkoutErr, setCheckoutErr] = useState<string | null>(null);

  const initializedEnvRef = useRef<string | null>(null);
  const initPromiseRef = useRef<Promise<void> | null>(null);
  const slugInputRef = useRef<HTMLInputElement>(null);
  const sdkRef = useRef<typeof import('@flagsmith/flagsmith').default | null>(null);

  const appendEvent = useCallback((event: string, detail: string, kind: InspectorEventLog['kind']) => {
    setEventsLog((prev) => [
      {
        id: `${Date.now()}_${Math.random().toString(16).slice(2, 6)}`,
        timestamp: new Date().toLocaleTimeString(),
        event,
        detail,
        kind,
      },
      ...prev.slice(0, 29),
    ]);
  }, []);

  const syncFlagAndExposure = useCallback(
    (activeId: string) => {
      try {
        const sdk = sdkRef.current;
        if (!sdk) return;
        const expFlag = sdk.getExperimentFlag('checkout_estimator_flow') as
          | { enabled?: boolean; value?: unknown; variant?: string | null; experiment?: { inExperiment?: boolean } }
          | undefined;
        const resolvedTreatment =
          expFlag?.enabled &&
          (expFlag?.variant === 'interactive_estimator' || String(expFlag?.value) === 'interactive_estimator');
        const nextVariant = resolvedTreatment ? 'interactive_estimator' : 'control';
        const enrolled = Boolean(expFlag?.experiment?.inExperiment);

        setVariant(nextVariant);
        setInExperiment(enrolled);
        appendEvent(
          '$flag_exposure',
          `checkout_estimator_flow=${nextVariant} (id=${activeId}, inExperiment=${enrolled})`,
          'exposure'
        );
      } catch (err) {
        setSdkError((err as Error).message);
      }
    },
    [appendEvent]
  );

  useEffect(() => {
    if (IS_STATIC_REPLAY || !environmentKey) return;
    let cancelled = false;

    async function bootSdk() {
      try {
        setSdkError(null);
        const mod = await import('@flagsmith/flagsmith');
        const sdk = mod.default;
        sdkRef.current = sdk;
        const cleanApi = apiUrl.replace(/\/+$/, '');
        const fullApi = cleanApi.endsWith('/api/v1') ? `${cleanApi}/` : `${cleanApi}/api/v1/`;
        const cleanEvents = eventsUrl.replace(/\/+$/, '');
        const fullEvents = cleanEvents.endsWith('/api') ? `${cleanEvents}/` : `${cleanEvents}/api/`;

        if (initializedEnvRef.current !== environmentKey) {
          if (!initPromiseRef.current) {
            initializedEnvRef.current = environmentKey;
            initPromiseRef.current = sdk
              .init({
                environmentID: environmentKey,
                identity: visitorId,
                enableEvents: true,
                api: fullApi,
                eventProcessorConfig: { eventsApiUrl: fullEvents },
              })
              .finally(() => {
                initPromiseRef.current = null;
              });
          }
          await initPromiseRef.current;
        } else {
          if (initPromiseRef.current) await initPromiseRef.current;
          await sdk.identify(visitorId);
        }

        if (!cancelled) {
          setSdkReady(true);
          syncFlagAndExposure(visitorId);
        }
      } catch (err) {
        if (!cancelled) {
          setSdkError((err as Error).message);
          setSdkReady(false);
        }
      }
    }

    bootSdk();
    return () => {
      cancelled = true;
    };
  }, [apiUrl, eventsUrl, environmentKey, visitorId, syncFlagAndExposure]);

  const baseCost = 35;
  const identityCost = Math.round((monthlyUsers / 1000) * 0.45);
  const throughputCost = Math.round(rps * 0.11);
  const retentionCost = Math.round(retentionDays * 0.4);
  const estimatedPrice = Math.max(49, baseCost + identityCost + throughputCost + retentionCost);

  const chosenTier = STATIC_TIERS.find((t) => t.id === selectedTier) || STATIC_TIERS[1];
  const activePrice = variant === 'interactive_estimator' ? estimatedPrice : chosenTier.price;
  const activePlanLabel =
    variant === 'interactive_estimator'
      ? `Custom Compute (${Math.round(monthlyUsers / 1000)}k MAU · ${rps} RPS)`
      : chosenTier.name;

  async function handleSwitchIdentity() {
    if (IS_STATIC_REPLAY) {
      const next = variant === 'control' ? 'interactive_estimator' : 'control';
      const freshId = next === 'control' ? 'replay_visitor_control' : 'replay_visitor_01';
      setVariant(next);
      setVisitorId(freshId);
      setCheckoutReceipt(null);
      setCheckoutErr(null);
      appendEvent('$flag_exposure', `checkout_estimator_flow=${next} (recorded preview toggle, id=${freshId})`, 'exposure');
      return;
    }
    const fresh = `web_${Math.random().toString(16).slice(2, 10)}`;
    window.localStorage.setItem('flagship_visitor_id', fresh);
    setCheckoutReceipt(null);
    setCheckoutErr(null);
    setVisitorId(fresh);
  }

  async function handleFlush() {
    if (IS_STATIC_REPLAY) {
      appendEvent('flushEvents()', 'Static replay — recorded events only (no network call)', 'flush');
      return;
    }
    if (!sdkReady || !sdkRef.current) return;
    await sdkRef.current.flushEvents();
    appendEvent('flushEvents()', 'Sent buffered SDK events to Flagsmith warehouse', 'flush');
  }

  async function handleCheckout(simulateInvalid = false) {
    setSubmitting(true);
    setCheckoutErr(null);
    setCheckoutReceipt(null);

    try {
      if (simulateInvalid || !/^[a-z0-9-]{3,}$/.test(workspaceSlug.trim())) {
        const msg = 'Enter a cluster slug of 3+ lowercase letters, numbers, or hyphens (for example, acme-prod).';
        setCheckoutErr(msg);
        slugInputRef.current?.focus();
        if (!IS_STATIC_REPLAY && sdkReady && sdkRef.current) {
          sdkRef.current.trackEvent('checkout_error', { value: 1 });
          await sdkRef.current.flushEvents();
          appendEvent('checkout_error', `Guardrail event emitted (variant=${variant})`, 'guardrail');
        }
        return;
      }

      if (!IS_STATIC_REPLAY && sdkReady && sdkRef.current) {
        sdkRef.current.trackEvent('checkout_completed', { value: activePrice });
        await sdkRef.current.flushEvents();
        appendEvent('checkout_completed', `Conversion ${USD_FORMAT.format(activePrice)}/mo recorded and flushed`, 'conversion');
      }

      setCheckoutReceipt({
        plan: activePlanLabel,
        price: activePrice,
        id: `ord_${Math.random().toString(16).slice(2, 8)}`,
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="container">
      <div style={{ marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px', flexWrap: 'wrap' }}>
            <span className="pill pill-neutral">DevFlow Cloud Compute</span>
            <span className={`pill ${IS_STATIC_REPLAY ? 'pill-neutral' : sdkReady ? 'pill-ok' : 'pill-warn'}`}>
              {IS_STATIC_REPLAY
                ? `Static Replay Preview · ${variant}`
                : sdkReady
                ? `Flagsmith SDK Live · ${variant}`
                : environmentKey
                ? 'Connecting Flagsmith…'
                : 'Run npm run bootstrap'}
            </span>
          </div>
          <h1 style={{ margin: 0, fontSize: '28px', lineHeight: 1.2 }}>
            Provision Dedicated Compute Cluster
          </h1>
          <p style={{ margin: '8px 0 0', color: 'var(--text-secondary)', maxWidth: '64ch' }}>
            Configure compute capacity for <strong translate="no">{workspaceSlug || 'your team'}</strong>. Visitor bucketing runs deterministically through <code translate="no">checkout_estimator_flow</code>.
          </p>
        </div>
      </div>

      {sdkError && (
        <div role="status" className="card" style={{ borderColor: 'var(--danger-border)', background: 'var(--danger-soft)', marginBottom: '16px', color: 'var(--danger)' }}>
          Flagsmith SDK notice: {sdkError}. Verify Docker Flagsmith is listening on {apiUrl}.
        </div>
      )}

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <section className="card" aria-label="Cluster sizing options">
          {variant === 'control' ? (
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
                <Layers size={18} strokeWidth={1.75} color="#0f766e" aria-hidden="true" />
                <h2 style={{ margin: 0, fontSize: '18px' }}>Select Compute Tier</h2>
              </div>
              <div style={{ display: 'grid', gap: '12px' }}>
                {STATIC_TIERS.map((tier) => {
                  const active = selectedTier === tier.id;
                  return (
                    <button
                      key={tier.id}
                      type="button"
                      className="tier-card"
                      data-selected={active}
                      aria-pressed={active}
                      onClick={() => setSelectedTier(tier.id)}
                    >
                      <div>
                        <div style={{ fontWeight: 600, fontSize: '15px', color: 'var(--text)' }}>
                          {tier.name}
                          {tier.recommended && (
                            <span style={{ fontSize: '11px', background: 'var(--accent)', color: '#ffffff', padding: '2px 8px', borderRadius: '6px', marginLeft: '8px', fontWeight: 500 }}>
                              Popular
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: '4px' }}>
                          {tier.vcpu} · {tier.events}
                        </div>
                      </div>
                      <div className="tabular" style={{ fontWeight: 600, fontSize: '18px', color: 'var(--text)' }}>
                        {USD_FORMAT.format(tier.price)}
                        <span style={{ fontSize: '12px', fontWeight: 400, color: 'var(--text-muted)' }}>/mo</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <SlidersHorizontal size={18} strokeWidth={1.75} color="#0f766e" aria-hidden="true" />
                  <h2 style={{ margin: 0, fontSize: '18px' }}>Interactive Workload Cost Estimator</h2>
                </div>
                <span className="pill pill-ok">Usage-based sizing</span>
              </div>

              <div style={{ display: 'grid', gap: '16px' }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', fontWeight: 500, marginBottom: '4px' }}>
                    <label htmlFor={mauId}>Monthly Active Identities</label>
                    <span className="tabular mono">{NUM_FORMAT.format(monthlyUsers)}</span>
                  </div>
                  <input
                    id={mauId}
                    type="range"
                    min={10000}
                    max={500000}
                    step={10000}
                    value={monthlyUsers}
                    onChange={(e) => setMonthlyUsers(Number(e.target.value))}
                    style={{ width: '100%', accentColor: '#0f766e' }}
                  />
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', fontWeight: 500, marginBottom: '4px' }}>
                    <label htmlFor={rpsId}>Peak Requests / Second</label>
                    <span className="tabular mono">{NUM_FORMAT.format(rps)} RPS</span>
                  </div>
                  <input
                    id={rpsId}
                    type="range"
                    min={50}
                    max={2000}
                    step={50}
                    value={rps}
                    onChange={(e) => setRps(Number(e.target.value))}
                    style={{ width: '100%', accentColor: '#0f766e' }}
                  />
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', fontWeight: 500, marginBottom: '4px' }}>
                    <label htmlFor={retentionId}>Warehouse Event Retention</label>
                    <span className="tabular mono">{retentionDays} days</span>
                  </div>
                  <input
                    id={retentionId}
                    type="range"
                    min={7}
                    max={90}
                    step={7}
                    value={retentionDays}
                    onChange={(e) => setRetentionDays(Number(e.target.value))}
                    style={{ width: '100%', accentColor: '#0f766e' }}
                  />
                </div>

                <div style={{ background: 'var(--accent-soft)', border: '1px solid var(--accent-border)', borderRadius: '8px', padding: '16px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '8px' }}>
                    <div style={{ fontSize: '12px', color: 'var(--accent)', fontWeight: 600 }}>Estimated Monthly Total</div>
                    <div className="tabular" style={{ fontSize: '24px', fontWeight: 600, color: 'var(--text)' }}>
                      {USD_FORMAT.format(estimatedPrice)}
                      <span style={{ fontSize: '13px', fontWeight: 400, color: 'var(--text-muted)' }}>/month</span>
                    </div>
                  </div>
                  <div className="tabular" style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '8px', display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--accent-border)', paddingTop: '8px' }}>
                    <span>Base {USD_FORMAT.format(baseCost)}</span>
                    <span>Identities {USD_FORMAT.format(identityCost)}</span>
                    <span>Burst {USD_FORMAT.format(throughputCost)}</span>
                    <span>Retention {USD_FORMAT.format(retentionCost)}</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>

        <section className="card" aria-label="Provisioning checkout">
          <h2 style={{ margin: '0 0 12px', fontSize: '18px' }}>Workspace Provisioning Summary</h2>
          <div style={{ display: 'grid', gap: '12px' }}>
            <div>
              <label htmlFor={slugId} className="field-label">
                Cluster Slug
              </label>
              <input
                ref={slugInputRef}
                id={slugId}
                name="workspaceSlug"
                type="text"
                autoComplete="off"
                spellCheck={false}
                className="input"
                value={workspaceSlug}
                onChange={(e) => setWorkspaceSlug(e.target.value)}
                placeholder="acme-prod…"
                aria-invalid={Boolean(checkoutErr)}
                aria-describedby={checkoutErr ? slugErrId : undefined}
              />
              {checkoutErr && (
                <div
                  id={slugErrId}
                  role="alert"
                  aria-live="polite"
                  style={{ background: 'var(--danger-soft)', border: '1px solid var(--danger-border)', color: 'var(--danger)', padding: '8px 12px', borderRadius: '8px', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '8px', marginTop: '8px' }}
                >
                  <AlertTriangle size={16} strokeWidth={1.75} aria-hidden="true" />
                  <span>{checkoutErr}</span>
                </div>
              )}
            </div>

            <div style={{ background: 'var(--surface-raised)', padding: '12px 16px', borderRadius: '8px', border: '1px solid var(--hairline)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
              <div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Selected Configuration</div>
                <div style={{ fontWeight: 600 }}>{activePlanLabel}</div>
              </div>
              <div className="tabular" style={{ fontSize: '20px', fontWeight: 600 }}>
                {USD_FORMAT.format(activePrice)}/mo
              </div>
            </div>

            <div aria-live="polite">
              {checkoutReceipt && (
                <div
                  data-testid="checkout-receipt"
                  style={{ background: 'var(--ok-soft)', border: '1px solid var(--ok-border)', color: 'var(--ok)', padding: '12px', borderRadius: '8px', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '8px' }}
                >
                  <CheckCircle2 size={18} strokeWidth={1.75} aria-hidden="true" />
                  <div>
                    <strong>Provisioned ({checkoutReceipt.id})</strong> — {checkoutReceipt.plan} at{' '}
                    <span className="tabular">{USD_FORMAT.format(checkoutReceipt.price)}/mo</span>. Conversion event flushed to Flagsmith.
                  </div>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                data-testid="complete-checkout-btn"
                className="btn btn-primary"
                style={{ flex: 1 }}
                disabled={submitting}
                onClick={() => handleCheckout(false)}
              >
                {submitting ? 'Provisioning…' : `Complete Provisioning (${USD_FORMAT.format(activePrice)}/mo)`}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={submitting}
                onClick={() => handleCheckout(true)}
                title="Emits checkout_error guardrail event to Flagsmith"
              >
                Simulate Validation Error
              </button>
            </div>
          </div>
        </section>
      </div>

      <FlagShipInspector
        flagName="checkout_estimator_flow"
        identity={visitorId}
        variant={variant}
        inExperiment={inExperiment}
        apiUrl={apiUrl}
        eventsUrl={eventsUrl}
        events={eventsLog}
        onSwitchIdentity={handleSwitchIdentity}
        onFlushEvents={handleFlush}
      />
    </div>
  );
};
