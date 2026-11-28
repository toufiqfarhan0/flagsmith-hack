# `@flagship/inspector` — Flagsmith Experimentation React DevTools

A drop-in React overlay (`<FlagShipInspector />`) for any web application using `@flagsmith/flagsmith` (`12.4.0+`) Experimentation.

## Features

- Displays active `identity`, resolved `variant` key, `inExperiment` status, and API/Events target URLs (`apiUrl` and `eventsUrl`).
- Streams live `$flag_exposure`, conversion, and guardrail events emitted in the current browser session.
- Lets engineers rotate deterministic visitor IDs on the fly and call `flagsmith.flushEvents()` immediately without waiting for batch intervals.

## Install & Build from a Fresh Clone or Tarball

Inside this monorepo (or from packed tarballs in your own React app):

```bash
# Option A: monorepo build
git clone https://github.com/toufiqfarhan0/flagsmith-hack.git
cd flagsmith-hack
npm install
npm run build -w @flagship/inspector

# Option B: install from npm pack tarball into a standalone React app
npm pack -w @flagship/inspector --pack-destination /tmp/flagship-packs
npm install /tmp/flagship-packs/flagship-inspector-1.0.0.tgz @flagsmith/flagsmith react
```

In a standalone React app, ensure `@flagsmith/flagsmith` (`>=12.4.0`) and `lucide-react` are installed alongside the built `@flagship/inspector` package:

```bash
npm install @flagsmith/flagsmith lucide-react
```

## Usage

```tsx
import flagsmith from '@flagsmith/flagsmith';
import { FlagShipInspector } from '@flagship/inspector';

// Postgres single-stack compose uses http://localhost:8000/api/
// Official Flagsmith ClickHouse stack uses http://localhost:8080/
const apiUrl = import.meta.env.VITE_FLAGSMITH_API_URL || 'http://localhost:8000/api/v1/';
const eventsUrl = import.meta.env.VITE_FLAGSMITH_EVENTS_URL || 'http://localhost:8000/api/';

<FlagShipInspector
  flagName="checkout_estimator_flow"
  identity={visitorId}
  variant={resolvedVariant}
  inExperiment={Boolean(flag?.experiment?.inExperiment)}
  apiUrl={apiUrl}
  eventsUrl={eventsUrl}
  events={sessionEvents}
  onSwitchIdentity={rotateVisitorId}
  onFlushEvents={() => flagsmith.flushEvents()}
/>
```

## Environment Variables (Vite / React)

| Variable | Purpose | Postgres Single-Stack Compose | Official ClickHouse Stack |
| :--- | :--- | :--- | :--- |
| `VITE_FLAGSMITH_API_URL` | Core Flagsmith SDK API URL | `http://localhost:8000/api/v1/` | `http://localhost:8000/api/v1/` |
| `VITE_FLAGSMITH_EVENTS_URL` | SDK event ingestion URL (`eventsApiUrl`) | `http://localhost:8000/api/` | `http://localhost:8080/` |
| `VITE_FLAGSMITH_ENV_KEY` | Client-side Flagsmith environment key | `<env-key>` | `<env-key>` |

> **Stack note:** `eventsUrl="http://localhost:8000/api/"` (trailing `/api/`, **not** `/api/v1/`) applies to this repo's PostgreSQL-backed Docker Compose (`USE_POSTGRES_FOR_ANALYTICS=true`). If you run Flagsmith's official ClickHouse stack, set `VITE_FLAGSMITH_EVENTS_URL` / `eventsUrl` to `http://localhost:8080/`.
