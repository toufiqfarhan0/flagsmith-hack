import React, { useEffect, useState } from 'react';
import { Flag } from 'lucide-react';
import { CheckoutLab } from './components/CheckoutLab';
import { ExperimentExplainer } from './components/ExperimentExplainer';
import { AutopilotUI } from './components/AutopilotUI';
import { VerifiedView } from './components/VerifiedView';
import { IS_STATIC_REPLAY } from './replayData';

type Tab = 'workbench' | 'experiment' | 'autopilot' | 'verified';

function stripBase(pathname: string): string {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
  let clean = pathname;
  if (base && clean.startsWith(base)) {
    clean = clean.slice(base.length) || '/';
  }
  return clean;
}

function tabFromLocation(): Tab {
  const hash = window.location.hash.replace(/^#/, '');
  const candidate = hash.startsWith('/') ? hash : stripBase(window.location.pathname);
  if (candidate.startsWith('/experiment')) return 'experiment';
  if (candidate.startsWith('/autopilot')) return 'autopilot';
  if (candidate.startsWith('/verified')) return 'verified';
  return 'workbench';
}

const NAV_ITEMS: Array<{ id: Tab; href: string; label: string }> = [
  { id: 'workbench', href: '/', label: 'Checkout Workbench' },
  { id: 'experiment', href: '/experiment', label: 'Hypothesis & Results' },
  { id: 'autopilot', href: '/autopilot', label: 'Autopilot & Guardrails' },
  { id: 'verified', href: '/verified', label: 'Verified Proof' },
];

export const App: React.FC = () => {
  const [tab, setTab] = useState<Tab>(() => tabFromLocation());
  const [runtimeCfg, setRuntimeCfg] = useState(() =>
    IS_STATIC_REPLAY
      ? {
          apiUrl: 'https://github.com/toufiqfarhan0/flagsmith-hack',
          eventsUrl: 'Static Replay (no live SDK events)',
          environmentKey: '',
        }
      : {
          apiUrl: import.meta.env.VITE_FLAGSMITH_API_URL || 'http://localhost:8000/api/v1/',
          eventsUrl: import.meta.env.VITE_FLAGSMITH_EVENTS_URL || 'http://localhost:8000/api/',
          environmentKey: import.meta.env.VITE_FLAGSMITH_ENV_KEY || '',
        }
  );

  useEffect(() => {
    const onChange = () => setTab(tabFromLocation());
    window.addEventListener('popstate', onChange);
    window.addEventListener('hashchange', onChange);
    return () => {
      window.removeEventListener('popstate', onChange);
      window.removeEventListener('hashchange', onChange);
    };
  }, []);

  useEffect(() => {
    if (IS_STATIC_REPLAY) return;
    fetch('/api/control/v1/state')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.config?.environmentKey) {
          setRuntimeCfg((prev) => ({
            apiUrl: data.config.flagsmithApiUrl || prev.apiUrl,
            eventsUrl: data.config.flagsmithEventsUrl || prev.eventsUrl,
            environmentKey: data.config.environmentKey,
          }));
        }
      })
      .catch(() => {
        // Control plane offline
      });
  }, []);

  function handleNavClick(e: React.MouseEvent<HTMLAnchorElement>, next: Tab, href: string) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    if (IS_STATIC_REPLAY) {
      window.location.hash = `#${href}`;
    } else {
      window.history.pushState({}, '', href);
    }
    setTab(next);
  }

  return (
    <div>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>

      {IS_STATIC_REPLAY && (
        <div className="replay-banner" role="note">
          Static replay of a recorded run on self-hosted Flagsmith 2.295.2 - not live
        </div>
      )}

      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <span
              aria-hidden="true"
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '8px',
                background: 'var(--accent)',
                color: '#ffffff',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Flag size={15} strokeWidth={1.75} />
            </span>
            <span translate="no">FlagShip</span>
            <span style={{ fontSize: '12px', fontWeight: 400, color: 'var(--text-muted)' }}>
              Flagsmith Experimentation OS
            </span>
          </div>

          <nav className="nav-tabs" aria-label="Primary navigation">
            {NAV_ITEMS.map((item) => (
              <a
                key={item.id}
                href={IS_STATIC_REPLAY ? `#${item.href}` : item.href}
                className="nav-tab"
                aria-current={tab === item.id ? 'page' : undefined}
                onClick={(e) => handleNavClick(e, item.id, item.href)}
              >
                {item.label}
              </a>
            ))}
          </nav>
        </div>
      </header>

      <main id="main-content">
        {tab === 'workbench' && (
          <CheckoutLab
            apiUrl={runtimeCfg.apiUrl}
            eventsUrl={runtimeCfg.eventsUrl}
            environmentKey={runtimeCfg.environmentKey}
          />
        )}
        {tab === 'experiment' && <ExperimentExplainer />}
        {tab === 'autopilot' && <AutopilotUI />}
        {tab === 'verified' && <VerifiedView />}
      </main>
    </div>
  );
};
