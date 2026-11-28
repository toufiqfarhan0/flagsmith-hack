import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { FlagShipInspector, InspectorEventLog } from '@flagship/inspector';
import { AlertTriangle, Clock, Cpu, Gauge, Globe, HardDrive, Layers, Rocket, Server, ShieldCheck, SlidersHorizontal, Users } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { IS_STATIC_REPLAY, REPLAY_SNAPSHOT } from '../replayData';
import {
  AnimatedCheckReceiptIcon,
  AnimatedNumber,
  MOTION_EASE_OUT,
  MOTION_SPRING_SNAPPY,
  ShakeFeedback,
  StagedPanel,
  TactileButton,
} from './MotionPrimitives';

interface CheckoutLabProps {
  apiUrl: string;
  eventsUrl: string;
  environmentKey: string;
}

const STATIC_TIERS = [
  { id: 'starter', name: 'Starter', price: 49, vcpu: '2 vCPU · 4 GB', events: 'Up to 25k MAI · 100 RPS' },
  { id: 'growth', name: 'Growth', price: 99, vcpu: '4 vCPU · 16 GB', events: 'Up to 100k MAI · 500 RPS', recommended: true },
  { id: 'scale', name: 'Scale', price: 249, vcpu: '16 vCPU · 64 GB', events: 'Up to 500k MAI · 1.5k RPS' },
];

const USD_FORMAT = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const NUM_FORMAT = new Intl.NumberFormat('en-US');
const formatUsd = (n: number) => USD_FORMAT.format(n);

function getOrCreateVisitorId(): string {
  const existing = window.localStorage.getItem('flagship_visitor_id');
  if (existing) return existing;
  const fresh = `web_${Math.random().toString(16).slice(2, 10)}`;
  window.localStorage.setItem('flagship_visitor_id', fresh);
  return fresh;
}

export const CheckoutLab: React.FC<CheckoutLabProps> = ({ apiUrl, eventsUrl, environmentKey }) => {
  const prefersReduced = useReducedMotion();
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
  const [errCount, setErrCount] = useState(0);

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
      : `${chosenTier.name} Cluster`;

  const specCompute =
    rps > 1200 || monthlyUsers > 350_000
      ? '16 vCPU / c6g.4xlarge'
      : rps > 600 || monthlyUsers > 200_000
      ? '8 vCPU / c6g.2xlarge'
      : '4 vCPU / c6g.xlarge';
  const specMemory =
    rps > 1200 || monthlyUsers > 350_000
      ? '64 GiB ECC RAM'
      : rps > 600 || monthlyUsers > 200_000
      ? '32 GiB ECC RAM'
      : '16 GiB ECC RAM';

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
        setErrCount((c) => c + 1);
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
    <div className="container stack-md">
      {/* Precision Operational Header Card (Stitch v2 White Top Card) */}
      <StagedPanel as="section" className="card" style={{ display: 'grid', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span className="pill pill-neutral mono" style={{ fontSize: '11.5px', textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--ink-primary)' }}>
              DEVFLOW CLOUD COMPUTE
            </span>
            <span className={`pill mono ${IS_STATIC_REPLAY || sdkReady ? 'pill-lime' : 'pill-warn'}`}>
              <span
                className="pill-dot"
                style={{
                  background: IS_STATIC_REPLAY || sdkReady ? 'var(--olive)' : 'var(--warn)',
                }}
              />
              {IS_STATIC_REPLAY ? (
                <>Static Replay · <strong translate="no">{variant}</strong></>
              ) : sdkReady ? (
                <>Flagsmith SDK Live · <strong translate="no">{variant}</strong></>
              ) : environmentKey ? (
                'Connecting Flagsmith…'
              ) : (
                'Run npm run bootstrap'
              )}
            </span>
          </div>
          <div
            className="mono"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              background: 'var(--surface-low)',
              color: 'var(--ink-secondary)',
              padding: '4px 10px',
              borderRadius: '6px',
              fontSize: '12px',
            }}
            translate="no"
          >
            <Server size={13} aria-hidden="true" />
            <span>{IS_STATIC_REPLAY ? 'ENV: self-hosted-2.295.2' : `ENV: ${apiUrl}`}</span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', paddingTop: '4px' }}>
          <div>
            <h1 className="font-headline-lg">Provision Dedicated Compute Cluster</h1>
            <p style={{ margin: '6px 0 0', color: 'var(--ink-secondary)', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <span>Configured for <strong translate="no">{workspaceSlug || 'your team'}</strong> via feature flag</span>
              <code translate="no">checkout_estimator_flow</code>
              <span>on self-hosted Flagsmith instance.</span>
            </p>
          </div>
          <div className="mono" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: 'var(--ink-secondary)', flexShrink: 0 }}>
            <span className="pill-dot" style={{ width: '8px', height: '8px', background: sdkReady ? 'var(--olive)' : 'var(--ink-muted)' }} />
            <span>{IS_STATIC_REPLAY ? `REPLAY SYNCED: Exp #${REPLAY_SNAPSHOT.summary?.experimentId ?? 2}` : sdkReady ? 'LIVE SDK SYNCED' : 'SDK STANDBY'}</span>
          </div>
        </div>
      </StagedPanel>

      {sdkError && (
        <div role="status" className="callout callout-danger">
          <AlertTriangle size={16} strokeWidth={1.85} style={{ flexShrink: 0 }} aria-hidden="true" />
          <span>
            Flagsmith SDK notice: {sdkError}. Verify Flagsmith is listening on <code>{apiUrl}</code>.
          </span>
        </div>
      )}

      {/* Two Column Layout */}
      <div className="grid-split">
        {/* LEFT CARD: Estimator & Sizing */}
        <StagedPanel as="section" delay={0.04} className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '18px' }} aria-label="Cluster sizing options">
          <AnimatePresence mode="wait" initial={false}>
            {variant === 'control' ? (
              <motion.div
                key="control"
                initial={prefersReduced ? false : { opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReduced ? undefined : { opacity: 0, y: -4, transition: { duration: 0.12 } }}
                transition={{ duration: 0.18, ease: MOTION_EASE_OUT }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '18px', gap: '8px', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Layers size={18} aria-hidden="true" />
                    <h2 className="font-headline-sm">Select Compute Tier</h2>
                  </div>
                  <span className="pill pill-neutral mono" style={{ fontSize: '11px' }}>variant: static_tiers</span>
                </div>

                <div className="stack-sm">
                  {STATIC_TIERS.map((tier) => {
                    const active = selectedTier === tier.id;
                    return (
                      <motion.button
                        key={tier.id}
                        type="button"
                        className="tier-card"
                        data-selected={active}
                        aria-pressed={active}
                        onClick={() => setSelectedTier(tier.id)}
                        whileTap={prefersReduced ? undefined : { scaleX: 1.01, scaleY: 0.975 }}
                        transition={MOTION_SPRING_SNAPPY}
                      >
                        <div>
                          <div style={{ fontWeight: 600, fontSize: '15px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span>{tier.name} Cluster</span>
                            {tier.recommended && (
                              <span className="pill pill-lime" style={{ padding: '1px 7px', fontSize: '10px', textTransform: 'uppercase' }}>
                                Popular
                              </span>
                            )}
                          </div>
                          <div className="mono" style={{ fontSize: '12px', color: 'var(--ink-secondary)', marginTop: '4px' }}>
                            {tier.vcpu} · {tier.events}
                          </div>
                        </div>
                        <div className="mono tabular" style={{ fontWeight: 700, fontSize: '19px' }}>
                          {USD_FORMAT.format(tier.price)}
                          <span style={{ fontSize: '12px', fontWeight: 400, color: 'var(--ink-muted)' }}>/mo</span>
                        </div>
                      </motion.button>
                    );
                  })}
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="estimator"
                className="stack-md"
                style={{ gap: '16px' }}
                initial={prefersReduced ? false : { opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReduced ? undefined : { opacity: 0, y: -4, transition: { duration: 0.12 } }}
                transition={{ duration: 0.18, ease: MOTION_EASE_OUT }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <SlidersHorizontal size={18} aria-hidden="true" />
                    <h2 className="font-headline-sm">Interactive Workload Cost Estimator</h2>
                  </div>
                  <span className="pill pill-neutral" style={{ fontSize: '11px' }}>Usage-based sizing</span>
                </div>

                {/* 3 Recessed Slider Cards (Stitch v2!) */}
                <div className="stack-sm" style={{ gap: '12px' }}>
                  <div style={{ background: 'var(--surface-low)', padding: '14px 16px', borderRadius: '8px', display: 'grid', gap: '8px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                      <label htmlFor={mauId} style={{ fontSize: '13px', fontWeight: 500, display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                        <Users size={15} color="var(--ink-secondary)" aria-hidden="true" />
                        <span>Monthly Active Identities</span>
                      </label>
                      <span className="mono tabular" style={{ fontSize: '18px', fontWeight: 600 }}>
                        {NUM_FORMAT.format(monthlyUsers)}
                      </span>
                    </div>
                    <input
                      id={mauId}
                      type="range"
                      className="range-slider"
                      min={10000}
                      max={500000}
                      step={10000}
                      value={monthlyUsers}
                      onChange={(e) => setMonthlyUsers(Number(e.target.value))}
                    />
                    <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--ink-secondary)' }}>
                      <span>10k floor</span>
                      <span>500k ceiling</span>
                    </div>
                  </div>

                  <div style={{ background: 'var(--surface-low)', padding: '14px 16px', borderRadius: '8px', display: 'grid', gap: '8px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                      <label htmlFor={rpsId} style={{ fontSize: '13px', fontWeight: 500, display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                        <Gauge size={15} color="var(--ink-secondary)" aria-hidden="true" />
                        <span>Peak Requests / Second</span>
                      </label>
                      <span className="mono tabular" style={{ fontSize: '18px', fontWeight: 600 }}>
                        {NUM_FORMAT.format(rps)} RPS
                      </span>
                    </div>
                    <input
                      id={rpsId}
                      type="range"
                      className="range-slider"
                      min={50}
                      max={2000}
                      step={50}
                      value={rps}
                      onChange={(e) => setRps(Number(e.target.value))}
                    />
                    <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--ink-secondary)' }}>
                      <span>50 RPS min</span>
                      <span>2,000 RPS peak burst</span>
                    </div>
                  </div>

                  <div style={{ background: 'var(--surface-low)', padding: '14px 16px', borderRadius: '8px', display: 'grid', gap: '8px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                      <label htmlFor={retentionId} style={{ fontSize: '13px', fontWeight: 500, display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                        <Clock size={15} color="var(--ink-secondary)" aria-hidden="true" />
                        <span>Warehouse Event Retention</span>
                      </label>
                      <span className="mono tabular" style={{ fontSize: '18px', fontWeight: 600 }}>
                        {retentionDays} days
                      </span>
                    </div>
                    <input
                      id={retentionId}
                      type="range"
                      className="range-slider"
                      min={7}
                      max={90}
                      step={7}
                      value={retentionDays}
                      onChange={(e) => setRetentionDays(Number(e.target.value))}
                    />
                    <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--ink-secondary)' }}>
                      <span>7 days hot telemetry</span>
                      <span>90 days cold telemetry</span>
                    </div>
                  </div>
                </div>

                {/* Inset Total Output Area */}
                <div className="card-recessed" style={{ display: 'grid', gap: '14px' }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', gap: '8px' }}>
                    <div>
                      <div className="eyebrow">Estimated Monthly Total</div>
                      <div style={{ marginTop: '4px', display: 'inline-flex', alignItems: 'baseline', gap: '6px' }}>
                        <span className="lime-marker">
                          <span className="lime-marker-bg" aria-hidden="true" />
                          <span className="lime-marker-text font-headline-lg tabular" style={{ fontSize: '42px', fontWeight: 600 }}>
                            <AnimatedNumber value={estimatedPrice} format={formatUsd} />
                          </span>
                        </span>
                        <span style={{ color: 'var(--ink-secondary)' }}>/ month</span>
                      </div>
                    </div>
                    <span className="mono" style={{ fontSize: '11.5px', background: 'var(--surface-highest)', color: 'var(--ink-secondary)', padding: '4px 10px', borderRadius: '6px' }}>
                      Billed on the 1st
                    </span>
                  </div>

                  <div className="grid-4" style={{ gap: '8px' }}>
                    <div style={{ background: 'var(--surface-lowest)', padding: '9px 10px', borderRadius: '8px' }}>
                      <div style={{ fontSize: '10.5px', color: 'var(--ink-secondary)' }}>Base Node</div>
                      <div className="mono tabular" style={{ fontWeight: 600, fontSize: '13px', marginTop: '3px' }}>
                        {USD_FORMAT.format(baseCost)}
                      </div>
                    </div>
                    <div style={{ background: 'var(--surface-lowest)', padding: '9px 10px', borderRadius: '8px' }}>
                      <div style={{ fontSize: '10.5px', color: 'var(--ink-secondary)' }}>Identities</div>
                      <div className="mono tabular" style={{ fontWeight: 600, fontSize: '13px', marginTop: '3px' }}>
                        {USD_FORMAT.format(identityCost)}
                      </div>
                    </div>
                    <div style={{ background: 'var(--surface-lowest)', padding: '9px 10px', borderRadius: '8px' }}>
                      <div style={{ fontSize: '10.5px', color: 'var(--ink-secondary)' }}>Burst RPS</div>
                      <div className="mono tabular" style={{ fontWeight: 600, fontSize: '13px', marginTop: '3px' }}>
                        {USD_FORMAT.format(throughputCost)}
                      </div>
                    </div>
                    <div style={{ background: 'var(--surface-lowest)', padding: '9px 10px', borderRadius: '8px' }}>
                      <div style={{ fontSize: '10.5px', color: 'var(--ink-secondary)' }}>Retention</div>
                      <div className="mono tabular" style={{ fontWeight: 600, fontSize: '13px', marginTop: '3px' }}>
                        {USD_FORMAT.format(retentionCost)}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Control Variant Fallback Comparison */}
                <div style={{ display: 'grid', gap: '8px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                    <span className="eyebrow">Control Variant Fallback: Static Tiers</span>
                    <code className="mono" style={{ fontSize: '11.5px', background: 'var(--surface-high)' }}>variant: static_tiers</code>
                  </div>
                  <div className="grid-3">
                    {STATIC_TIERS.map((tier) => (
                      <div
                        key={tier.id}
                        style={{
                          padding: '12px',
                          borderRadius: '8px',
                          background: tier.recommended ? 'var(--surface-high)' : 'var(--surface-low)',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                          minHeight: '88px',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '6px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: '13.5px' }}>{tier.name}</strong>
                            {tier.recommended && (
                              <span
                                style={{
                                  background: 'var(--lime)',
                                  color: '#000',
                                  fontSize: '9px',
                                  fontWeight: 700,
                                  padding: '1px 5px',
                                  borderRadius: '3px',
                                }}
                              >
                                POPULAR
                              </span>
                            )}
                          </div>
                          <span className="mono tabular" style={{ fontSize: '12px', fontWeight: 600 }}>
                            ${tier.price}/mo
                          </span>
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--ink-secondary)' }}>{tier.events}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', fontSize: '11.5px', color: 'var(--ink-secondary)', paddingTop: '6px' }}>
            <span>Model calculation: dynamic compute telemetry unit cost</span>
            <span style={{ color: 'var(--olive)', fontWeight: 500 }}>Flagsmith SDK keyed exposure</span>
          </div>
        </StagedPanel>

        {/* RIGHT CARD: Workspace Provisioning Summary */}
        <StagedPanel as="section" delay={0.08} className="card" aria-label="Provisioning checkout" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '20px' }}>
          <div className="stack-md" style={{ gap: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '8px',
                    background: 'var(--ink-container)',
                    color: '#f3f1eb',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <Server size={18} aria-hidden="true" />
                </div>
                <div>
                  <h2 className="font-headline-sm">Workspace Provisioning Summary</h2>
                  <span style={{ fontSize: '11.5px', color: 'var(--ink-secondary)' }}>Self-hosted control plane</span>
                </div>
              </div>
              <span className="pill-dot" style={{ width: '9px', height: '9px', background: 'var(--lime)' }} />
            </div>

            {/* Cluster Slug Group */}
            <div style={{ background: 'var(--surface-low)', padding: '14px', borderRadius: '8px', display: 'grid', gap: '8px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <label htmlFor={slugId} style={{ fontSize: '13px', fontWeight: 500 }}>
                  Cluster Identifier Slug
                </label>
                <span
                  className="mono"
                  style={{
                    background: 'var(--ink-container)',
                    color: '#f3f1eb',
                    fontSize: '10px',
                    fontWeight: 600,
                    padding: '2px 7px',
                    borderRadius: '4px',
                    letterSpacing: '0.05em',
                  }}
                >
                  DEDICATED
                </span>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  background: 'var(--surface-lowest)',
                  borderRadius: '6px',
                  padding: '4px 10px',
                  gap: '6px',
                  border: checkoutErr ? '1px solid var(--error)' : '1px solid transparent',
                }}
              >
                <Server size={14} color="var(--ink-secondary)" style={{ flexShrink: 0 }} aria-hidden="true" />
                <input
                  ref={slugInputRef}
                  id={slugId}
                  name="workspaceSlug"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  className="input mono"
                  style={{ padding: '4px 0', background: 'transparent', border: 'none', flex: 1, minWidth: 0, fontWeight: 500 }}
                  value={workspaceSlug}
                  onChange={(e) => setWorkspaceSlug(e.target.value)}
                  placeholder="acme-prod"
                  aria-invalid={Boolean(checkoutErr)}
                  aria-describedby={checkoutErr ? slugErrId : undefined}
                />
                <span className="mono" style={{ fontSize: '11.5px', color: 'var(--ink-secondary)', whiteSpace: 'nowrap' }}>
                  .us-east-1.flagsmith
                </span>
              </div>
              <span className="mono" style={{ fontSize: '11px', color: 'var(--ink-secondary)' }}>
                Lowercase alphanumeric identifier (active plan: {activePlanLabel})
              </span>

              {checkoutErr && (
                <ShakeFeedback trigger={errCount}>
                  <div
                    id={slugErrId}
                    role="alert"
                    aria-live="polite"
                    className="callout callout-danger"
                    style={{ marginTop: '4px' }}
                  >
                    <AlertTriangle size={16} strokeWidth={1.85} style={{ flexShrink: 0, marginTop: '1px' }} aria-hidden="true" />
                    <div>
                      <div className="mono" style={{ fontWeight: 700, fontSize: '12px' }}>checkout_error</div>
                      <div style={{ fontSize: '12px', marginTop: '2px' }}>{checkoutErr}</div>
                    </div>
                  </div>
                </ShakeFeedback>
              )}
            </div>

            {/* Allocated Node Topology */}
            <div style={{ background: 'var(--surface-low)', padding: '14px', borderRadius: '8px', display: 'grid', gap: '8px' }}>
              <span className="eyebrow">Allocated Node Topology</span>
              <div style={{ display: 'grid', gap: '7px', fontSize: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--surface-lowest)', padding: '7px 10px', borderRadius: '5px', gap: '8px' }}>
                  <span style={{ color: 'var(--ink-secondary)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <Cpu size={13} aria-hidden="true" /> Compute Units
                  </span>
                  <span className="mono" style={{ fontWeight: 600 }}>{specCompute}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--surface-lowest)', padding: '7px 10px', borderRadius: '5px', gap: '8px' }}>
                  <span style={{ color: 'var(--ink-secondary)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <HardDrive size={13} aria-hidden="true" /> Memory Allocation
                  </span>
                  <span className="mono" style={{ fontWeight: 600 }}>{specMemory}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--surface-lowest)', padding: '7px 10px', borderRadius: '5px', gap: '8px' }}>
                  <span style={{ color: 'var(--ink-secondary)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <Globe size={13} aria-hidden="true" /> Active Variant
                  </span>
                  <span className="mono" style={{ fontWeight: 600, color: 'var(--olive)' }} translate="no">{variant}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--surface-lowest)', padding: '7px 10px', borderRadius: '5px', gap: '8px' }}>
                  <span style={{ color: 'var(--ink-secondary)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <ShieldCheck size={13} aria-hidden="true" /> Flagsmith Engine SLA
                  </span>
                  <span className="mono" style={{ fontWeight: 600 }}>99.95% Availability</span>
                </div>
              </div>
            </div>

            <div aria-live="polite">
              <AnimatePresence initial={false}>
                {checkoutReceipt && (
                  <motion.div
                    key={checkoutReceipt.id}
                    data-testid="checkout-receipt"
                    className="callout callout-ok"
                    initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReduced ? undefined : { opacity: 0, y: -4, transition: { duration: 0.14 } }}
                    transition={{ duration: 0.22, ease: MOTION_EASE_OUT }}
                  >
                    <AnimatedCheckReceiptIcon size={18} color="var(--olive)" />
                    <div>
                      <strong className="mono">Provisioned ({checkoutReceipt.id})</strong>
                      <div style={{ fontSize: '12.5px', color: 'var(--ink-secondary)', marginTop: '2px' }}>
                        {checkoutReceipt.plan} at <span className="tabular">{USD_FORMAT.format(checkoutReceipt.price)}/mo</span>.
                        Conversion event flushed to Flagsmith.
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          <div className="stack-sm">
            <TactileButton
              type="button"
              anticipate
              data-testid="complete-checkout-btn"
              className="btn btn-primary"
              style={{ width: '100%', padding: '11px 16px', fontSize: '14px', fontWeight: 600 }}
              disabled={submitting}
              onClick={() => handleCheckout(false)}
            >
              <Rocket size={16} strokeWidth={1.85} aria-hidden="true" />
              <span>{submitting ? 'Provisioning…' : `Complete Provisioning (${USD_FORMAT.format(activePrice)}/mo)`}</span>
            </TactileButton>
            <TactileButton
              type="button"
              className="btn btn-subtle"
              style={{ width: '100%' }}
              disabled={submitting}
              onClick={() => handleCheckout(true)}
              title="Emits checkout_error guardrail event to Flagsmith"
            >
              Simulate Validation Error
            </TactileButton>
          </div>
        </StagedPanel>
      </div>

      {/* Full-width Docked Dark FlagShipInspector */}
      <FlagShipInspector
        flagName="checkout_estimator_flow"
        identity={visitorId}
        variant={variant}
        inExperiment={inExperiment}
        apiUrl={apiUrl}
        eventsUrl={eventsUrl}
        events={eventsLog}
        dockMode="dock-below"
        onSwitchIdentity={handleSwitchIdentity}
        onFlushEvents={handleFlush}
      />
    </div>
  );
};
