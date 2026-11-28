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
  events?: InspectorEventLog[];
  dockMode?: 'floating' | 'dock-below';
  onSwitchIdentity?: () => void;
  onFlushEvents?: () => Promise<void> | void;
}

/**
 * Drop-in live Flagsmith instrumentation bar showing real SDK flag state,
 * identity hashing, and live Flagsmith event emission.
 */
export const FlagShipInspector: React.FC<FlagShipInspectorProps> = ({
  flagName,
  identity,
  variant,
  inExperiment,
  apiUrl,
  eventsUrl,
  events = [],
  dockMode = 'floating',
  onSwitchIdentity,
  onFlushEvents,
}) => {
  const [open, setOpen] = useState(false);
  const [flushing, setFlushing] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (open) {
      const id = requestAnimationFrame(() => setMounted(true));
      return () => cancelAnimationFrame(id);
    }
    setMounted(false);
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

  const isDocked = dockMode === 'dock-below';

  if (!open) {
    if (isDocked) {
      return (
        <div style={{ width: '100%', minWidth: 0, maxWidth: '100%' }}>
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-expanded={false}
            data-testid="flagship-inspector-toggle"
            style={{
              width: '100%',
              minWidth: 0,
              maxWidth: '100%',
              boxSizing: 'border-box',
              background: '#181c1a',
              color: '#f0eee8',
              border: 'none',
              borderRadius: '12px',
              padding: '14px 18px',
              fontSize: '12px',
              fontFamily: "'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '8px 12px',
              boxShadow: '0 10px 28px -8px rgba(0, 0, 0, 0.25)',
              cursor: 'pointer',
              textAlign: 'start',
            }}
          >
            <span
              style={{
                display: 'inline-flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: '8px',
                minWidth: 0,
                maxWidth: '100%',
                overflowWrap: 'anywhere',
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: '9px',
                  height: '9px',
                  borderRadius: '9999px',
                  background: inExperiment ? '#c7f337' : '#fbbf24',
                  display: 'inline-block',
                  flexShrink: 0,
                }}
              />
              <strong style={{ color: '#ffffff', fontSize: '13.5px', fontWeight: 600 }} translate="no">
                &lt;FlagShipInspector /&gt;
              </strong>
              <span
                style={{
                  background: 'rgba(240, 238, 232, 0.1)',
                  color: '#eae8e2',
                  padding: '2px 7px',
                  borderRadius: '4px',
                  fontSize: '11px',
                }}
              >
                {variant}
              </span>
              <span style={{ color: '#c7f337' }} translate="no">· id={identity}</span>
            </span>
            <span style={{ color: '#c7f337', fontWeight: 600 }}>Open SDK Console ({events.length} recorded)</span>
          </button>
        </div>
      );
    }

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
          background: '#181c1a',
          color: '#fbf9f3',
          border: 'none',
          borderRadius: '10px',
          padding: '10px 14px',
          fontSize: '12px',
          fontFamily: "'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          boxShadow: '0 10px 28px -6px rgba(0, 0, 0, 0.34)',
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
            background: inExperiment ? '#c7f337' : '#fbbf24',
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
      style={
        isDocked
          ? {
              width: '100%',
              minWidth: 0,
              maxWidth: '100%',
              boxSizing: 'border-box',
              background: '#181c1a',
              color: '#f0eee8',
              border: 'none',
              borderRadius: '12px',
              padding: '18px',
              fontFamily: "'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
              fontSize: '12px',
              boxShadow: '0 20px 44px -10px rgba(0, 0, 0, 0.32)',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
              opacity: mounted ? 1 : 0,
              transition: 'opacity 180ms cubic-bezier(0.22, 1, 0.36, 1)',
            }
          : {
              position: 'fixed',
              bottom: '16px',
              right: '16px',
              width: '410px',
              maxWidth: 'calc(100vw - 32px)',
              maxHeight: '470px',
              zIndex: 50,
              background: '#181c1a',
              color: '#f0eee8',
              border: 'none',
              borderRadius: '12px',
              padding: '16px',
              fontFamily: "'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
              fontSize: '12px',
              boxShadow: '0 20px 44px rgba(0, 0, 0, 0.42)',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
              transformOrigin: 'bottom right',
              transform: mounted ? 'scale(1)' : 'scale(0.96)',
              opacity: mounted ? 1 : 0,
              transition: 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms cubic-bezier(0.22, 1, 0.36, 1)',
            }
      }
    >
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span
            aria-hidden="true"
            style={{
              width: '9px',
              height: '9px',
              borderRadius: '9999px',
              background: inExperiment ? '#c7f337' : '#fbbf24',
              display: 'inline-block',
              flexShrink: 0,
            }}
          />
          <strong style={{ color: '#ffffff', fontSize: '14px', fontWeight: 600 }} translate="no">
            &lt;FlagShipInspector /&gt;
          </strong>
          <span
            style={{
              background: 'rgba(240, 238, 232, 0.1)',
              color: '#eae8e2',
              padding: '2px 8px',
              borderRadius: '4px',
              fontSize: '11px',
            }}
          >
            v2.295.2 instrumentation tap
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          {onSwitchIdentity && (
            <button
              type="button"
              onClick={onSwitchIdentity}
              style={{
                background: 'rgba(240, 238, 232, 0.1)',
                color: '#f0eee8',
                border: 'none',
                borderRadius: '5px',
                padding: '5px 10px',
                cursor: 'pointer',
                fontSize: '11.5px',
                fontWeight: 500,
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
                background: '#c7f337',
                color: '#000000',
                border: 'none',
                borderRadius: '5px',
                padding: '5px 12px',
                cursor: 'pointer',
                fontSize: '11.5px',
                fontWeight: 600,
              }}
            >
              {flushing ? 'Flushing…' : 'Flush'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Collapse inspector"
            style={{
              background: 'rgba(240, 238, 232, 0.08)',
              color: '#c4c7c4',
              border: 'none',
              borderRadius: '5px',
              padding: '5px 9px',
              cursor: 'pointer',
              fontSize: '11px',
            }}
          >
            Collapse
          </button>
        </div>
      </div>

      {/* 5-Column Readout Meta Strip (Stitch v2 Grid) */}
      <div
        style={{
          background: 'rgba(240, 238, 232, 0.06)',
          borderRadius: '8px',
          padding: '10px 12px',
          display: 'grid',
          gridTemplateColumns: isDocked ? 'repeat(auto-fit, minmax(150px, 1fr))' : '1fr 1fr',
          gap: '8px 12px',
          fontSize: '11px',
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ color: '#818582', fontSize: '9.5px', textTransform: 'uppercase' }}>Flag</div>
          <div style={{ color: '#c7f337', fontWeight: 600, overflowWrap: 'anywhere' }} translate="no">{flagName}</div>
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ color: '#818582', fontSize: '9.5px', textTransform: 'uppercase' }}>Variant</div>
          <div style={{ color: '#ffffff', fontWeight: 500, overflowWrap: 'anywhere' }} translate="no">
            {variant} ({inExperiment ? 'enrolled' : 'fallback'})
          </div>
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ color: '#818582', fontSize: '9.5px', textTransform: 'uppercase' }}>Identity</div>
          <div style={{ color: '#c7f337', fontWeight: 600, overflowWrap: 'anywhere' }} translate="no">{identity}</div>
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ color: '#818582', fontSize: '9.5px', textTransform: 'uppercase' }}>API</div>
          <div style={{ color: '#ffffff', overflowWrap: 'anywhere' }} translate="no">{apiUrl}</div>
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ color: '#818582', fontSize: '9.5px', textTransform: 'uppercase' }}>Events URL</div>
          <div style={{ color: '#ffffff', overflowWrap: 'anywhere' }} translate="no">{eventsUrl}</div>
        </div>
      </div>

      {/* Telemetry Stream Log */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: '11px',
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
            color: '#818582',
          }}
        >
          <span>Recorded Telemetry Stream</span>
          <span style={{ color: '#c7f337', fontVariantNumeric: 'tabular-nums' }}>{events.length} RECORDED</span>
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-label="Recorded SDK event telemetry stream"
          style={{
            maxHeight: '150px',
            overflowY: 'auto',
            overscrollBehavior: 'contain',
            background: 'rgba(0, 0, 0, 0.42)',
            borderRadius: '8px',
            padding: '8px',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
          }}
        >
          {events.length === 0 && <div style={{ color: '#818582' }}>No SDK events yet.</div>}
          {events.map((item) => (
            <div
              key={item.id}
              style={{
                background: 'rgba(240, 238, 232, 0.06)',
                borderRadius: '6px',
                padding: '6px 9px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                gap: '10px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', flexWrap: 'wrap', minWidth: 0 }}>
                <span
                  translate="no"
                  style={{
                    color: item.kind === 'guardrail' ? '#ffb4ab' : '#c7f337',
                    fontWeight: 600,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {item.event}
                </span>
                <span style={{ color: '#ffffff', overflowWrap: 'anywhere' }}>{item.detail}</span>
              </div>
              <span style={{ color: '#818582', fontSize: '10.5px', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
                {item.timestamp}
              </span>
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
};
