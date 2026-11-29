import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ShieldCheck, User } from 'lucide-react';
import { LayoutGroup, motion, useReducedMotion } from 'motion/react';
import { CheckoutLab } from './components/CheckoutLab';
import { ExperimentExplainer } from './components/ExperimentExplainer';
import { AutopilotUI } from './components/AutopilotUI';
import { VerifiedView } from './components/VerifiedView';
import { DocsView } from './components/DocsView';
import { NavTab, WelcomeView } from './components/WelcomeView';
import {
  FlagShipMotionProvider,
  MOTION_SPRING_SNAPPY,
  RouteTransition,
} from './components/MotionPrimitives';
import { IS_STATIC_REPLAY } from './replayData';

function stripBase(pathname: string): string {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
  let clean = pathname;
  if (base && clean.startsWith(base)) {
    clean = clean.slice(base.length) || '/';
  }
  return clean;
}

function tabFromLocation(): NavTab {
  const hash = window.location.hash.replace(/^#/, '');
  const candidate = hash.startsWith('/') ? hash : stripBase(window.location.pathname);
  if (candidate.startsWith('/workbench')) return 'workbench';
  if (candidate.startsWith('/experiment')) return 'experiment';
  if (candidate.startsWith('/autopilot')) return 'autopilot';
  if (candidate.startsWith('/verified')) return 'verified';
  if (candidate.startsWith('/docs')) return 'docs';
  if (candidate.startsWith('/welcome')) return 'welcome';
  return 'welcome';
}

const NAV_ITEMS: Array<{ id: NavTab; href: string; label: string; title: string }> = [
  { id: 'welcome', href: '/', label: 'Overview', title: 'FlagShip — Flagsmith Experimentation OS' },
  { id: 'workbench', href: '/workbench', label: 'Checkout Workbench', title: 'Checkout Workbench — FlagShip' },
  { id: 'experiment', href: '/experiment', label: 'Hypothesis & Results', title: 'Hypothesis & Results — FlagShip' },
  { id: 'autopilot', href: '/autopilot', label: 'Autopilot & Guardrails', title: 'Autopilot & Guardrails — FlagShip' },
  { id: 'verified', href: '/verified', label: 'Verified Proof', title: 'Verified Proof — FlagShip' },
  { id: 'docs', href: '/docs', label: 'Docs', title: 'Documentation — FlagShip' },
];

export const App: React.FC = () => {
  const prefersReduced = useReducedMotion();
  const [tab, setTab] = useState<NavTab>(() => tabFromLocation());
  const [operatorOpen, setOperatorOpen] = useState(false);
  const operatorWrapRef = useRef<HTMLDivElement>(null);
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
    if (tab === 'welcome') {
      document.title = 'FlagShip — Flagsmith Experimentation OS';
      return;
    }
    const active = NAV_ITEMS.find((i) => i.id === tab);
    if (active) document.title = active.title;
  }, [tab]);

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
    if (!operatorOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (operatorWrapRef.current && !operatorWrapRef.current.contains(e.target as Node)) {
        setOperatorOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOperatorOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [operatorOpen]);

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

  const navigate = useCallback((next: NavTab, href: string) => {
    if (IS_STATIC_REPLAY) {
      window.location.hash = `#${href}`;
    } else {
      window.history.pushState({}, '', href);
    }
    setTab(next);
    setOperatorOpen(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  function handleNavClick(e: React.MouseEvent<HTMLAnchorElement>, next: NavTab, href: string) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    navigate(next, href);
  }

  return (
    <FlagShipMotionProvider>
      <div className="app-shell">
        <a className="skip-link" href="#main-content">
          Skip to content
        </a>

        <div className="sticky-chrome">
          {IS_STATIC_REPLAY && (
            <div className="replay-banner" role="note">
              Static replay of a recorded run on self-hosted Flagsmith 2.295.2 - not live
            </div>
          )}

          <header>
            <div className="topbar-inner">
              <a
                href={IS_STATIC_REPLAY ? '#/' : '/'}
                className="brand"
                onClick={(e) => handleNavClick(e, 'welcome', '/')}
              >
                <span className="brand-title" translate="no">FlagShip</span>
                <span className="brand-sub">Flagsmith Experimentation OS</span>
              </a>

              <div className="nav-group">
                <LayoutGroup>
                  <nav className="nav-tabs" aria-label="Primary navigation">
                    {NAV_ITEMS.map((item) => {
                      const isActive = tab === item.id;
                      return (
                        <a
                          key={item.id}
                          href={IS_STATIC_REPLAY ? `#${item.href}` : item.href}
                          className="nav-tab"
                          aria-current={isActive ? 'page' : undefined}
                          onClick={(e) => handleNavClick(e, item.id, item.href)}
                        >
                          {isActive &&
                            (prefersReduced ? (
                              <span className="nav-tab-indicator" aria-hidden="true" />
                            ) : (
                              <motion.span
                                layoutId="nav-pill-active"
                                className="nav-tab-indicator"
                                transition={MOTION_SPRING_SNAPPY}
                                aria-hidden="true"
                              />
                            ))}
                          <span>{item.label}</span>
                        </a>
                      );
                    })}
                  </nav>
                </LayoutGroup>

                <div className="operator-badge-wrap" ref={operatorWrapRef}>
                  <button
                    type="button"
                    className="operator-btn"
                    aria-label="Operator Workspace Session"
                    aria-expanded={operatorOpen}
                    onClick={() => setOperatorOpen((v) => !v)}
                  >
                    <User size={16} strokeWidth={2} aria-hidden="true" />
                  </button>

                  {operatorOpen && (
                    <div className="operator-popover" role="dialog" aria-label="Operator session details">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ color: 'var(--lime)', fontWeight: 600 }}>OPERATOR SESSION</span>
                        <span style={{ color: '#a5a9a5' }}>{IS_STATIC_REPLAY ? 'REPLAY' : 'LIVE HITL'}</span>
                      </div>
                      <div style={{ color: '#e0e3df', overflowWrap: 'anywhere' }}>
                        Engine: <span style={{ color: '#fbf9f3' }}>Flagsmith 2.295.2</span>
                      </div>
                      <div style={{ color: '#e0e3df', overflowWrap: 'anywhere' }}>
                        API: <span style={{ color: '#fbf9f3' }}>{runtimeCfg.apiUrl}</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--lime)' }}>
                        <ShieldCheck size={14} aria-hidden="true" />
                        <span>403 Gatekeeper Enforcement Active</span>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginTop: '2px' }}>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ padding: '6px 8px', fontSize: '11px', background: '#181c1a', color: '#fbf9f3' }}
                          onClick={() => navigate('welcome', '/')}
                        >
                          Overview
                        </button>
                        <button
                          type="button"
                          className="btn btn-signal"
                          style={{ padding: '6px 8px', fontSize: '11px' }}
                          onClick={() => navigate('verified', '/verified')}
                        >
                          Verified Proof
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </header>
        </div>

        <main id="main-content" className="app-main">
          <RouteTransition routeKey={tab}>
            {tab === 'workbench' && (
              <CheckoutLab
                apiUrl={runtimeCfg.apiUrl}
                eventsUrl={runtimeCfg.eventsUrl}
                environmentKey={runtimeCfg.environmentKey}
              />
            )}
            {tab === 'experiment' && <ExperimentExplainer onNavigate={navigate} />}
            {tab === 'autopilot' && <AutopilotUI />}
            {tab === 'verified' && <VerifiedView />}
            {tab === 'docs' && <DocsView onNavigate={navigate} />}
            {tab === 'welcome' && <WelcomeView onNavigate={navigate} />}
          </RouteTransition>
        </main>

        <footer className="site-footer">
          <div className="site-footer-inner">
            <span>FlagShip OS · Flagsmith Experimentation Engine 2.295.2</span>
            <span>Precision Instrument Architecture · Monitored Workspace</span>
          </div>
        </footer>
      </div>
    </FlagShipMotionProvider>
  );
};
