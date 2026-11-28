import React, { useEffect, useState } from 'react';

export interface InspectorEventLog {
  id: string;
  timestamp: string;
  event: string;
  detail: string;
  kind: 'exposure' | 'conversion' | 'guardrail' | 'flush';
}

export interface FlagShipInspectorProps {
  flagName: string;
  identity: string;
  variant: string;
  inExperiment: boolean;
  apiUrl: string;
  eventsUrl: string;
  events: InspectorEventLog[];
  defaultOpen?: boolean;
  onSwitchIdentity?: () => void;
  onFlushEvents?: () => Promise<void> | void;
}

export const FlagShipInspector: React.FC<FlagShipInspectorProps> = ({
  flagName,
  identity,
  variant,
  inExperiment,
  apiUrl,
  eventsUrl,
  events,
  defaultOpen = false,
  onSwitchIdentity,
  onFlushEvents,
}) => {
  const [open, setOpen] = useState(defaultOpen);
  const [mounted, setMounted] = useState(false);
  const [flushing, setFlushing] = useState(false);

  useEffect(() => {
    if (open) {
      const id = requestAnimationFrame(() => setMounted(true));
      return () => cancelAnimationFrame(id);
    }
    setMounted(false);
    return undefined;
  }, [open]);

  async function handleFlush() {
    if (!onFlushEvents) return;
    setFlushing(true);
    try {
      await onFlushEvents();
    } finally {
      setFlushing(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-expanded={false}
        data-testid="flagship-inspector-toggle"
        style={{
          position: 'fixed',
          bottom: '16px',
          right: '16px',
          zIndex: 50,
          background: '#0f172a',
          color: '#f8fafc',
          border: '1px solid rgba(255, 255, 255, 0.14)',
          borderRadius: '8px',
          padding: '8px 12px',
          fontSize: '12px',
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          boxShadow: '0 8px 24px rgba(15, 23, 42, 0.2)',
          cursor: 'pointer',
          touchAction: 'manipulation',
          transition: 'transform 150ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        <span
          aria-hidden="true"
          style={{
            width: '8px',
            height: '8px',
            borderRadius: '9999px',
            background: inExperiment ? '#10b981' : '#f59e0b',
            display: 'inline-block',
            flexShrink: 0,
          }}
        />
        <span translate="no">Flagsmith: {variant}</span>
      </button>
    );
  }

  return (
    <aside
      data-testid="flagship-inspector-drawer"
      aria-label="FlagShip SDK Inspector"
      style={{
        position: 'fixed',
        bottom: '16px',
        right: '16px',
        width: '360px',
        maxWidth: 'calc(100vw - 32px)',
        maxHeight: '460px',
        zIndex: 50,
        background: '#0b1120',
        color: '#e2e8f0',
        border: '1px solid rgba(255, 255, 255, 0.12)',
        borderRadius: '12px',
        padding: '16px',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        fontSize: '12px',
        boxShadow: '0 16px 40px rgba(2, 6, 23, 0.42)',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
        transformOrigin: 'bottom right',
        transform: mounted ? 'scale(1)' : 'scale(0.96)',
        opacity: mounted ? 1 : 0,
        transition: 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms cubic-bezier(0.22, 1, 0.36, 1)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <strong style={{ color: '#f8fafc', fontSize: '13px', fontWeight: 600 }}>FlagShip Inspector</strong>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Collapse inspector"
          style={{
            background: 'transparent',
            color: '#94a3b8',
            border: '1px solid rgba(255, 255, 255, 0.12)',
            borderRadius: '6px',
            padding: '4px 8px',
            cursor: 'pointer',
            fontSize: '11px',
          }}
        >
          Collapse
        </button>
      </div>

      <div
        style={{
          background: '#111827',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: '8px',
          padding: '8px 12px',
          display: 'grid',
          gap: '4px',
        }}
      >
        <div>
          Flag: <span style={{ color: '#93c5fd' }} translate="no">{flagName}</span>
        </div>
        <div>
          Identity: <span style={{ color: '#fde68a' }} translate="no">{identity}</span>
        </div>
        <div>
          Variant:{' '}
          <span style={{ color: variant === 'control' ? '#cbd5e1' : '#34d399', fontWeight: 600 }} translate="no">
            {variant}
          </span>{' '}
          ({inExperiment ? 'enrolled' : 'fallback/post-experiment'})
        </div>
        <div style={{ fontSize: '11px', color: '#94a3b8', wordBreak: 'break-all' }} translate="no">
          API: {apiUrl}
        </div>
        <div style={{ fontSize: '11px', color: '#94a3b8', wordBreak: 'break-all' }} translate="no">
          Events: {eventsUrl}
        </div>
      </div>

      <div style={{ display: 'flex', gap: '8px' }}>
        {onSwitchIdentity && (
          <button
            type="button"
            onClick={onSwitchIdentity}
            style={{
              flex: 1,
              background: '#1e293b',
              color: '#f8fafc',
              border: '1px solid rgba(255, 255, 255, 0.14)',
              borderRadius: '8px',
              padding: '8px',
              cursor: 'pointer',
              fontSize: '11px',
            }}
          >
            New Visitor ID
          </button>
        )}
        {onFlushEvents && (
          <button
            type="button"
            onClick={handleFlush}
            disabled={flushing}
            style={{
              flex: 1,
              background: '#0f766e',
              color: '#ffffff',
              border: 'none',
              borderRadius: '8px',
              padding: '8px',
              cursor: 'pointer',
              fontSize: '11px',
              fontWeight: 600,
            }}
          >
            {flushing ? 'Flushing…' : 'Flush Events'}
          </button>
        )}
      </div>

      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          overscrollBehavior: 'contain',
          borderTop: '1px solid rgba(255, 255, 255, 0.08)',
          paddingTop: '8px',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
        }}
      >
        <div style={{ color: '#94a3b8', fontSize: '11px', fontVariantNumeric: 'tabular-nums' }}>
          Session Event Stream ({events.length})
        </div>
        {events.length === 0 && <div style={{ color: '#64748b' }}>No SDK events yet.</div>}
        {events.map((item) => (
          <div
            key={item.id}
            style={{
              background: '#0f172a',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              borderRadius: '6px',
              padding: '8px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
              <span
                translate="no"
                style={{
                  color:
                    item.kind === 'guardrail'
                      ? '#f87171'
                      : item.kind === 'conversion'
                      ? '#34d399'
                      : '#60a5fa',
                  fontWeight: 600,
                }}
              >
                {item.event}
              </span>
              <span style={{ color: '#64748b', fontSize: '10px', fontVariantNumeric: 'tabular-nums' }}>
                {item.timestamp}
              </span>
            </div>
            <div style={{ color: '#cbd5e1', fontSize: '11px', marginTop: '4px' }}>{item.detail}</div>
          </div>
        ))}
      </div>
    </aside>
  );
};
