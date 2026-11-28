# `@flagship/exp-client` — Flagsmith Experimentation Client & Guardrail Evaluator

Typed REST client for Flagsmith Experimentation (`warehouse-connections`, keyed multivariate options, `experiment-metrics`, `start`/`pause`/`complete`/`rollout`, `refresh`) paired with Bayesian threshold checks, SRM detection, and a sparse-baseline two-proportion z-test guardrail evaluator.

## Install from Tarball

```bash
# Build and pack from the repository root
npm run build -w @flagship/exp-client
npm pack -w @flagship/exp-client --pack-destination /tmp/flagship-packs

# Install into your consumer project
npm install /tmp/flagship-packs/flagship-exp-client-1.0.0.tgz
```

## Minimal Usage

```ts
import { FlagsmithExpClient, evaluateExperimentHealth } from '@flagship/exp-client';

const client = new FlagsmithExpClient({
  apiUrl: process.env.FLAGSMITH_API_URL || 'http://localhost:8000',
  apiKey: process.env.FLAGSMITH_API_KEY || '',
});

const envKey = process.env.FLAGSMITH_ENVIRONMENT_KEY || '';
const [experiment, { exposures }, { results }] = await Promise.all([
  client.getExperiment(envKey, 2),
  client.getExposures(envKey, 2),
  client.getResults(envKey, 2),
]);

const report = evaluateExperimentHealth({
  experiment,
  exposuresPayload: exposures?.payload ?? null,
  resultsPayload: results?.payload ?? null,
});

console.log(report.verdict, report.recommendedDecision);
```

## Environment Variables

| Variable | Required | Purpose | Postgres Single-Stack Compose | Official ClickHouse Stack |
| :--- | :--- | :--- | :--- | :--- |
| `FLAGSMITH_API_URL` | Yes | Flagsmith REST Management API base URL | `http://localhost:8000` | `http://localhost:8000` |
| `FLAGSMITH_API_KEY` | Yes* | Flagsmith Master/Admin API key (*or host-scoped `FLAGSMITH_API_KEY_localhost_8000`) | `<master-api-key>` | `<master-api-key>` |
| `FLAGSMITH_ENVIRONMENT_KEY` | Yes | Target environment client SDK key | `<env-key>` | `<env-key>` |
| `FLAGSMITH_PROJECT_ID` | Provisioning | Target Flagsmith project ID for `provisionAndStartExperiment` | `1` | `1` |
| `FLAGSMITH_EVENTS_URL` | SDK/Traffic | Event ingestion endpoint (`eventsApiUrl`) | `http://localhost:8000/api/` | `http://localhost:8080/` |
