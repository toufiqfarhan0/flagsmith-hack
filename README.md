# FlagShip

- **What it is:** A human-gated Flagsmith experimentation control plane, 14-tool MCP server (`@flagship/mcp`), React DevTools inspector (`@flagship/inspector`), and Track 04 CLI workflow built on self-hosted Flagsmith (`2.295.2`).
- **Three differentiators:**
  1. **Guardrail overrides a Bayesian win — including sparse baselines:** When `checkout_error` (`not_increase`) spikes, FlagShip overrides positive conversion lift and routes Gate #2 back to `control`, using a two-proportion z-test fallback when `control` has `< 5` errors and upstream Flagsmith sets `inference` to `null`.
  2. **Verified running-experiment kill-switch finding:** Reproduced on Flagsmith `2.295.2`: while an experiment is running, `flagsmith flag disable` and `pause` keep serving treatment via the experiment segment override; only `complete` with `"control"` stops it.
  3. **Clean-volume evidence on pinned `2.295.2`:** Every metric comes from wiped-volume Docker runs (`postgres:15.5-alpine`, pinned `2.295.2`) checked against committed JSON via `npm run sync-docs`.
- **Main track focus:** Leads with **Track 02 (AI Agents & Feature Flags)** (primary), **Track 04 (`SKILL.md` workflow & rollback safety)**, and **Track 03 (Reusable packages built on self-hosted Flagsmith)**, alongside **Track 01** live storefront UI.
- **Reproducible setup:** [`infra/docker-compose.yml`](infra/docker-compose.yml) and `npm run demo` are included so judges can reproduce the Flagsmith `2.295.2` + Postgres stack locally (`:5173`, `:4041`, `:8000`).
- **Live replay:** `https://toufiqfarhan0.github.io/flagsmith-hack/` (available after push and enabling Pages; static replay of recorded run via `npm run build:pages`, not live).
- **Evidence & simulated-cohort disclosure:** [`docs/e2e-runs/latest-e2e.json`](docs/e2e-runs/latest-e2e.json) and [`docs/e2e-runs/skill-token-benchmark.json`](docs/e2e-runs/skill-token-benchmark.json) run against real Docker Flagsmith containers (`2.295.2`) fed by a **deterministic simulated cohort (injected effect size via `@flagsmith/nodejs`)** plus live `@flagsmith/flagsmith` browser SDK events on `/`.

Workbench: `http://localhost:5173` · Autopilot: `http://localhost:5173/autopilot` · Verified Proof: `http://localhost:5173/verified` · Self-Hosted Flagsmith: `http://localhost:8000`

> **Verified Status:** Tested from wiped Docker volumes (`npm run infra:reset && npm run demo -- --prepare-only --seed`) on pinned Flagsmith `2.295.2`, passing **13/13 unit tests**, **14-tool `@flagship/mcp` stdio checks**, and **all 10 live Docker E2E paths** (Experiment `#2` `+159.2%` simulated lift / `99.86%` win prob; Experiment `#3` live `guardrail_tripped` rollback) plus live Experiment `#5` provisioned via **an MCP agent (Antigravity, model `gemini-4-hydrogen`)**. The injected effect size on `#2` is deliberately large so a 240-identity cohort clears Flagsmith's sample floors (`50` identities / `5` conversions per arm); it demonstrates the pipeline, not a real-world lift. Separate context/payload metrics (never blended; `o200k_base` per-run CLI output excludes reasoning): in Antigravity `transcript.jsonl`, the `7` live `@flagship/mcp` Experiment `#5` turns logged **`26,477` uncached input / `10,268` output tokens** (`279,506–301,129` cached context; Antigravity UI shows rolling quota % only; see [`MCP_AGENT_RUN.md`](docs/MCP_AGENT_RUN.md)); `SKILL.md` load cost is **`29` lines / `3,209` chars (`809` `o200k_base` tokens)** with `references/provision.md` at **`3,007` chars (`758` `o200k_base` tokens, loaded on demand)**; separately, **`77.5%` fewer CLI output tokens (`o200k_base`, `2,037` -> `459`, 5 stages)** via [`skill-token-measure.json`](docs/e2e-runs/skill-token-measure.json).

## Table of contents

- [What it is](#what-it-is)
- [Who it is for](#who-it-is-for)
- [Track alignment](#track-alignment)
- [Architecture choices and Flagsmith internals](#architecture-choices-and-flagsmith-internals)
- [Important links and artifacts](#important-links-and-artifacts)
- [Built with and AI disclosure](#built-with-and-ai-disclosure)
- [Prerequisites](#prerequisites)
- [Quick start](#quick-start)
- [FlagShip verification](#flagship-verification)
  - [Judge the gate in 90 seconds](#judge-the-gate-in-90-seconds)
  - [The failure and guardrail FlagShip catches](#the-failure-and-guardrail-flagship-catches)
  - [How the live experiment and guardrail regression were produced](#how-the-live-experiment-and-guardrail-regression-were-produced)
  - [Honesty and limitations](#honesty-and-limitations)
- [How it works](#how-it-works)
  - [What the operator does](#what-the-operator-does)
  - [Experiment and HITL lifecycle](#experiment-and-hitl-lifecycle)
  - [Goal and Guardrail Bayesian decision engine](#goal-and-guardrail-bayesian-decision-engine)
  - [Stale-flag cleanup PR diff](#stale-flag-cleanup-pr-diff)
- [Flagsmith in this application](#flagsmith-in-this-application)
  - [Surface and command map](#surface-and-command-map)
  - [Extended MCP server (`@flagship/mcp`)](#extended-mcp-server-flagshipmcp)
  - [Drop-in Inspector (`@flagship/inspector`)](#drop-in-inspector-flagshipinspector)
  - [Track 04 Agent Skill and workflow token table](#track-04-agent-skill-and-workflow-token-table)
  - [Result codes, guards, and verdicts](#result-codes-guards-and-verdicts)
  - [HITL approval state machine](#hitl-approval-state-machine)
- [Workbench and Autopilot UI](#workbench-and-autopilot-ui)
- [HTTP API](#http-api)
- [Workers, state, and data](#workers-state-and-data)
- [Configuration](#configuration)
- [Example run](#example-run)
- [Testing and live E2E verification](#testing-and-live-e2e-verification)
- [Self-hosted Docker setup](#self-hosted-docker-setup)
- [Demo video storyboard](#demo-video-storyboard)
- [Repository layout](#repository-layout)

## What it is

FlagShip builds reusable experimentation packages, human-in-the-loop safety gates, and sparse-baseline guardrail checks on top of **open-source, self-hosted Flagsmith (`2.295.2`)**:

- **Human-in-the-Loop Control Plane & Guardrail Evaluator ([`apps/control-plane`](apps/control-plane), [`@flagship/exp-client`](packages/flagsmith-exp-client)):** Human-gated experiment planner (tested live with Gemini `gemini-3-flash-preview`; Claude/OpenAI adapters present in [`planner.ts`](apps/control-plane/src/planner.ts#L113-L157), not live-tested; `deterministic-ast` offline fallback) proposing Flagsmith entities + SDK diffs, blocking unapproved execution with `HTTP 403 APPROVAL_REQUIRED`, overriding Bayesian wins on guardrail harm (including sparse `< 5`-error baselines), and emitting stale-flag removal diffs.
- **Open-Source Experimentation MCP Bridge ([`packages/flagship-mcp`](packages/flagship-mcp)):** Adds approval-gated Flagsmith experiment lifecycle tools (`warehouse-connections`, `start`, `pause`, `complete`, `rollout`, `exposures/refresh`, `results/refresh`) with mandatory two-step human approval IDs, auto-loading `.env.local` via [`.mcp.json`](.mcp.json).
- **Drop-in React DevTools Overlay ([`packages/flagship-inspector`](packages/flagship-inspector)):** Reusable `<FlagShipInspector />` widget showing active identity bucketing, variant keys, `$flag_exposure` firing, conversion/guardrail events, and manual `flushEvents()`.
- **Live Experiment Workbench ([`apps/web`](apps/web)):** **DevFlow Cloud Compute** checkout running `@flagsmith/flagsmith` (`^12.4.0`, installed `12.6.0`) and `@flagsmith/nodejs` (`^9.1.0`) against `checkout_estimator_flow`.
- **Reproducible Demo Setup ([`infra/docker-compose.yml`](infra/docker-compose.yml), [`scripts/demo.mjs`](scripts/demo.mjs)):** Included so judges can reproduce pinned Flagsmith `2.295.2` (`EXPERIMENTATION_ENABLED=true`, Postgres 15.5, Task Processor), connect `flagsmith_database`, bind CLI v2, and run the seeded environment locally.

## Who it is for

- **AI platform and agent engineering teams** using Flagsmith MCP / coding agents who require strict `403` human approval checkpoints and automated error rollbacks before any rollout reaches users.
- **Product and SRE teams** self-hosting Flagsmith with PostgreSQL who want reusable `@flagship/exp-client`, `@flagship/mcp`, `<FlagShipInspector />`, and stale-flag cleanup tooling.
- **Hackathon evaluators** who want reproducible clean-volume evidence on pinned `2.295.2` via `infra/docker-compose.yml`.

## Track alignment

FlagShip leads with **Track 02** (primary), **Track 04**, and **Track 03** cleanly within one cohesive experimentation loop, alongside **Track 01**:

| Track | Alignment | How FlagShip Delivers | Primary Source |
| :--- | :--- | :--- | :--- |
| **Track 02: AI Agents & Feature Flags** (Primary) | **Guardrails override Bayesian wins, and unapproved writes fail closed.** Proposes keyed flags, metrics & SDK diffs, enforces `HTTP 403 APPROVAL_REQUIRED`, evaluates sparse `< 5`-error baselines via z-test fallback, and ships `#2` / rolls `#3` back to `control` | `@flagship/control-plane` + 14-tool `@flagship/mcp` (`propose_*` -> human `approval_id` -> `execute_*`) + clean-volume JSON evidence | [`apps/control-plane`](apps/control-plane), [`packages/flagship-mcp`](packages/flagship-mcp) |
| **Track 04: Flagsmith Agent Skills** | `skills-ref`-validated `SKILL.md` (`29` lines, `3,209` chars / `809` `o200k_base` tokens; `provision.md` `3,007` chars / `758` `o200k_base` on demand), `npm run skill:verify` full CLI lifecycle check, and verified `complete(control)` vs `flag disable`/`pause` kill-switch rule. Separate figures (`o200k_base` CLI output vs Antigravity `transcript.jsonl`): `26,477` uncached input / `10,268` output tokens across `7` MCP turns + **77.5% fewer CLI output tokens (`o200k_base`, `2,037` -> `459`, 5 stages)** | `flagsmith-experiment-shipper` + `exp_compact.sh` + `skill:verify` | [`.agents/skills/flagsmith-experiment-shipper`](.agents/skills/flagsmith-experiment-shipper), [`docs/e2e-runs/skill-token-measure.json`](docs/e2e-runs/skill-token-measure.json) |
| **Track 03: Build on Open Source Flagsmith** | **Uses the official Flagsmith CLI v2 wherever it has the verb, and REST where it doesn't (the experiment lifecycle).** Reusable `@flagship/mcp`, `<FlagShipInspector />`, `@flagship/exp-client`, and guardrail evaluator built on self-hosted Flagsmith `2.295.2`; `infra/docker-compose.yml` is included so judges can reproduce the demo | `@flagship/mcp`, `<FlagShipInspector />`, `@flagship/exp-client`, [`infra/`](infra/) | [`packages/flagship-mcp`](packages/flagship-mcp), [`packages/flagship-inspector`](packages/flagship-inspector) |
| **Track 01: Test Something Real** (Workbench) | Keyed multivariate flag (`checkout_estimator_flow`), real SDK `$flag_exposure` + `checkout_completed` + `checkout_error` | **DevFlow Checkout** live React SDK + deterministic 240-identity simulated cohorts | [`apps/web`](apps/web), [`scripts/simulate_traffic.mjs`](scripts/simulate_traffic.mjs) |

### Track 01 hypothesis card

| Field | Value |
| :--- | :--- |
| **Flag name** | `checkout_estimator_flow` |
| **Hypothesis** | Replacing static pricing tier cards with an interactive workload-to-cost estimator increases `checkout_completed` by at least 20% without increasing `checkout_error`. |
| **Variants** | `control` (`static_tiers`, default) · `interactive_estimator` (dynamic workload estimator, keyed MV option) |
| **Traffic split** | 50 / 50 (experiment rollout `rollout_percentage: 100`, `percentage_allocation: 50` on `interactive_estimator`, remainder `50` on `control`) |
| **Goal metric** | `Checkout Completed` — `event: checkout_completed`, `aggregation: occurrence`, `direction: up`, `expected_direction: increase` |
| **Secondary metric** | `Checkout Revenue (Mean USD)` — `event: checkout_completed`, `aggregation: mean`, `direction: up`, `expected_direction: increase` |
| **Guardrail metric** | `Checkout Validation Error` — `event: checkout_error`, `aggregation: occurrence`, `direction: down`, `expected_direction: not_increase` |
| **Decision rule** | Ship `interactive_estimator` if `chance_to_win >= 0.95`, `ci_low > 0` (or positive lift), and guardrails clean; roll back to `control` if `guardrail_tripped` (harm `>= 85%` Bayesian probability or sparse-baseline z-test `z >= 1.96`). |
| **Minimum sample floor** | 50 identities / 5 conversions per arm; 100 total identities before SRM check (`srm_p_value < 0.01`). |

### Track 02 — time saved vs manual setup (counted from code)

Counting method: one manual step per distinct Flagsmith UI screen/REST mutation or developer edit in [`FlagsmithExpClient.provisionAndStartExperiment`](packages/flagsmith-exp-client/src/client.ts#L362-L471), [`completeExperiment`](packages/flagsmith-exp-client/src/client.ts#L274-L287), [`refreshExposures`/`refreshResults`](packages/flagsmith-exp-client/src/client.ts#L312-L340), [`planner.ts`](apps/control-plane/src/planner.ts), and [`cleanup.ts`](apps/control-plane/src/cleanup.ts):

| Stage | Counted Manual Actions (Dashboard / REST / Editor) | FlagShip Agent / Human Count |
| :--- | :--- | :--- |
| **Provision & Start** | 1 warehouse (`POST .../warehouse-connections/`) + 1 MV feature (`POST .../features/`) + 1 keyed variant (`POST .../mv-options/` — avoiding empty-key zero-exposure bug) + 3 metrics (`POST .../experiment-metrics/` for Goal, Revenue, Guardrail) + 1 experiment (`POST .../experiments/`) + 1 start (`POST .../start/`) = **8 manual actions** | **1 human sign-off (Gate #1)** -> `flagsmith_execute_approved_plan` executes all 8 calls |
| **Code Instrumentation** | 1 React SDK wiring edit (`useExperiment`, `eventsApiUrl`, `trackEvent`, `flushEvents`) = **1 edit** | Included in **Gate #1** preview (`codeDiffPreview`) |
| **Refresh & Health Triage** | 2 refresh POSTs (`exposures/refresh`, `results/refresh`) + 1 manual stats read across Goal + Guardrail metrics & sample floors = **3 manual actions** | 1 read call (`flagsmith_refresh_experiment` + `flagsmith_diagnose_experiment_health`) |
| **Complete & Cleanup** | 1 completion (`POST .../complete/`) + 1 CLI verify (`flagsmith evaluate`) + 1 stale-flag removal edit + 1 CLI archive (`flagsmith feature update ... --archive`) = **4 manual actions** | **1 human sign-off (Gate #2)** -> `flagsmith_complete_experiment` + generated `cleanup-pr.diff` |
| **Total Counted** | **16 discrete manual actions** (8 setup + 1 SDK edit + 3 triage + 4 complete/cleanup) | **2 explicit human approval gates** (zero unapproved writes possible) |

## Architecture choices and Flagsmith internals

Building directly against `Flagsmith/flagsmith` (`api/experimentation/`, tag `v2.295.2`) and `Flagsmith/flagsmith-cli` (`v2.0.0`) shaped five concrete engineering choices in FlagShip:

1. **Two-step human approval wrapper around experiment lifecycle actions:** In Flagsmith's `v2.295.2` MCP spec ([`v2.295.2/mcp/src/flagsmith_mcp/openapi.json`](https://github.com/Flagsmith/flagsmith/blob/v2.295.2/mcp/src/flagsmith_mcp/openapi.json), verified identical on `main` as of Nov 27, 2026), exposed experiment operations are `list/create/get/update` metrics and experiments plus `get` exposures and results; lifecycle transitions (`warehouse-connections`, `start`, `pause`, `complete`, `rollout`, `exposures/refresh`, `results/refresh`) are not exposed through Flagsmith's MCP server today. `@flagship/mcp` adds these approval-gated lifecycle tools behind `propose_*` -> human `approval_id` -> `execute_*`, failing closed with `APPROVAL_REQUIRED` when unapproved.
2. **Rollback semantics verified live (`complete` `"control"` vs `flag disable` and `pause`):** Flagsmith implements active experiment rollouts via an environment segment override (`Segment overrides: 1`). While an experiment is `running` or `paused`, neither `flagsmith flag disable` (returns exit `0`, sets base `State: off`) nor `POST .../pause/` changes what users see (`SPLIT` continues serving the treatment variant). Primary rollback during a running experiment MUST call `POST .../complete/` with `{"rollout_decision":"control"}` (which removes the segment override immediately); `flagsmith flag disable` is the post-experiment kill switch after `complete`.
3. **Postgres-backed Docker configuration (`USE_POSTGRES_FOR_ANALYTICS=true`):** While Flagsmith's official ClickHouse setup routes event ingestion to port `8080`, FlagShip runs a zero-dependency single-stack Docker Compose using PostgreSQL 15.5 on port `8000`. Accordingly, both browser and Node SDKs set `eventsApiUrl: "http://localhost:8000/api/"` (configurable to `http://localhost:8080/` for ClickHouse) and call `flushEvents()` / `close()` before evaluation.
4. **Strict schema and API guardrails baked into [`@flagship/exp-client`](packages/flagsmith-exp-client):** Validates non-empty variant keys (`!= "control"`), enforces Flagsmith's `expected_direction` enum (`increase`, `decrease`, `not_increase`, `not_decrease`), respects sample floors (`50` identities / `5` conversions / `100` SRM total), and handles the 5-minute refresh throttle (`429`) non-destructively.
5. **Sparse-baseline guardrail fallback:** When a `control` arm has `< 5` error events (e.g., `0` errors in `control` vs `25` in treatment), Flagsmith sets `inference[variant] = null`. [`evaluateExperimentHealth`](packages/flagsmith-exp-client/src/evaluator.ts#L73-L153) pairs Bayesian CI checks with a two-proportion z-test fallback (`z >= 1.96`, `>= 50` identities/variant, `>= 5` harmed events) so sudden zero-baseline regressions still trip `guardrail_tripped`.

## Important links and artifacts

| Artifact | Purpose | Location |
| :--- | :--- | :--- |
| **Root MCP Config** | Zero-secret stdio MCP config (auto-loads `.env.local`) for Claude Code / Cursor (see `MCP_AGENT_RUN.md` for Antigravity `cmd /c` launcher) | [`.mcp.json`](.mcp.json) |
| **MCP Agent Demo Run Kit** | Pre-run checklist, NEW-flag MCP prompt, Antigravity `cmd /c` snippet, `npm run approve`, and measured telemetry (`gemini-4-hydrogen`) | [`docs/MCP_AGENT_RUN.md`](docs/MCP_AGENT_RUN.md) |
| **Submission, Script & Sync** | Track 01–04 blurbs, reconciled 2:30 script, video kit (`narration.txt` / `captions.srt`) & sync checker | [`docs/SUBMISSION.md`](docs/SUBMISSION.md) · [`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md) · [`docs/VIDEO_KIT.md`](docs/VIDEO_KIT.md) · [`scripts/sync_docs.mjs`](scripts/sync_docs.mjs) |
| **Self-Hosted Docker Stack** | Pinned Flagsmith `2.295.2` (`8000` / `8001`) + Postgres `15.5-alpine` | [`infra/docker-compose.yml`](infra/docker-compose.yml) |
| **Extended MCP Server** | Standalone 14-tool MCP package + ClickHouse/Postgres install docs | [`packages/flagship-mcp/README.md`](packages/flagship-mcp/README.md) |
| **Agent Autonomy Policy** | 14-tool read/mutating audit, `APPROVAL_REQUIRED` boundaries & throttle rules | [`docs/AGENT_AUTONOMY.md`](docs/AGENT_AUTONOMY.md) |
| **React Inspector Plugin** | Standalone `<FlagShipInspector />` DevTools package + install docs | [`packages/flagship-inspector/README.md`](packages/flagship-inspector/README.md) |
| **Track 04 Agent Skill** | Spec-compliant `SKILL.md` (`29` lines, `3,209` chars) + `provision.md` (`3,007` chars) + `exp_compact.sh` | [`.agents/skills/flagsmith-experiment-shipper/SKILL.md`](.agents/skills/flagsmith-experiment-shipper/SKILL.md) |
| **Live E2E & Token Proof** | 10-path live E2E JSON, 5-stage CLI proxy JSON & cleanup diff | [`docs/e2e-runs/latest-e2e.json`](docs/e2e-runs/latest-e2e.json) · [`skill-token-benchmark.json`](docs/e2e-runs/skill-token-benchmark.json) · [`cleanup-pr.diff`](docs/e2e-runs/cleanup-pr.diff) |

## Built with and AI disclosure

In accordance with **Toggle Wars Rule 07**, AI coding assistance (**Antigravity**) was used to accelerate scaffolding, UI polish, and test authoring. All Flagsmith API integrations, clean-volume bootstraps, HITL gates, guardrail checks, CLI rollback checks, and E2E runs were executed and verified directly against local Docker Flagsmith containers.

| Service / Tool | Purpose in FlagShip |
| :--- | :--- |
| **Flagsmith (Self-Hosted)** | Core feature flag & Experimentation server (`docker.flagsmith.com/flagsmith/flagsmith:2.295.2` with `EXPERIMENTATION_ENABLED=true`) |
| **Flagsmith SDKs** | `@flagsmith/flagsmith` (`^12.4.0`, `12.6.0` installed) in browser UI; `@flagsmith/nodejs` (`^9.1.0`) in traffic simulator & E2E verification |
| **Flagsmith CLI v2 (`flagsmith`)** | Official CLI `v2.0.0` (`go install` names the compiled binary `flagsmith-cli`; commands in this repo use `flagsmith`, while FlagShip wrapper scripts auto-detect `flagsmith` or `flagsmith-cli`) |
| **PostgreSQL 15.5** | Flagsmith backing store (`postgres:15.5-alpine`) + Flagsmith Database Experimentation warehouse (`flagsmith_database`) |
| **Model Context Protocol SDK** | `@modelcontextprotocol/sdk` powering the 14-tool `@flagship/mcp` server over stdio |
| **Express + TypeScript + Zod** | `@flagship/control-plane` API, approval ledger, Bayesian + guardrail evaluator (port **4041**) |
| **Vite + React + Lucide** | `@flagship/web` Checkout Workbench (`/`), Autopilot (`/autopilot`), and Verified Proof (`/verified`) UI (port **5173**), proxying `/api/control` -> `:4041` |
| **Gemini / Anthropic / OpenAI** | Hypothesis planner: tested live with Gemini (`gemini-3-flash-preview` in E2E); Claude/OpenAI adapters present in [`planner.ts`](apps/control-plane/src/planner.ts#L113-L157) (not live-tested); `deterministic-ast` offline fallback |

## Prerequisites

- **Node.js 22+** (or 20.19+) and **npm 10+**
- **Docker** with **Docker Compose v2** (ports `8000` and `8001` free)
- **Ports free:** `8000` (Flagsmith UI & API), `8001` (Flagsmith Task Processor), `4041` (FlagShip Control Plane), `5173` (FlagShip Web UI)
- **Flagsmith CLI v2** (`npm run bootstrap` locates or installs v2 and configures `flagsmith.json`)
- **Optional:** `GEMINI_API_KEY` (live-tested), `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` (adapters present, not live-tested), or unset for `deterministic-ast` fallback

Copy [`env.example`](env.example) to `.env.local` or let `npm run demo` generate `.env.local` and `infra/flagsmith.env` automatically. **Never commit `.env.local`, `infra/flagsmith.env`, `.flagship-state.json`, or `flagsmith.json`.**

## Quick start

```bash
# 1. Install workspace dependencies
npm install

# 2. Reproducible demo stack (included so judges can reproduce locally): Flagsmith Docker (2.295.2), Postgres, Control Plane (:4041) & UI (:5173)
npm run demo
```

Once running:

- Checkout Workbench (Live Browser SDK): `http://localhost:5173`
- HITL Autopilot & Guardrails (Track 02): `http://localhost:5173/autopilot`
- Judge Scorecard & E2E Evidence (Verified): `http://localhost:5173/verified`
- Control Plane Health API: `http://localhost:4041/health`
- Self-Hosted Flagsmith Dashboard & API: `http://localhost:8000`

### Simulate cohorts, approve via CLI, sync docs, and run verification

```bash
# Inspect or sign off pending human approval gates from CLI
npm run approve -- --list
# npm run approve -- --id <proposalId>

# Send a 240-identity deterministic simulated cohort (injected effect size)
npm run simulate

# Run fast unit & contract tests (no Docker required)
npm test

# Verify README, SUBMISSION.md & DEMO_SCRIPT.md match frozen JSON artifacts
npm run sync-docs

# Run full 10-path live E2E + 5-stage Track 04 CLI proxy benchmark against Docker Flagsmith (:8000)
# (Caution: creates new experiment IDs and overwrites docs/e2e-runs/*.json)
npm run test:e2e
```

## FlagShip verification

FlagShip verifies the safety and experimentation pipeline across three real layers:

| Layer | Role | Where |
| :--- | :--- | :--- |
| **Product & Live SDK UI** | DevFlow React storefront + `<FlagShipInspector />` firing `$flag_exposure`, `checkout_completed`, `checkout_error` | [`apps/web`](apps/web), [`apps/control-plane/src/simulator.ts`](apps/control-plane/src/simulator.ts) |
| **HITL Autopilot & MCP Bridge** | Blocks unapproved Flagsmith writes (`HTTP 403`) and trips `guardrail_tripped` rollback on error spikes | [`packages/flagship-mcp/src/approvals.ts`](packages/flagship-mcp/src/approvals.ts), [`packages/flagsmith-exp-client/src/evaluator.ts`](packages/flagsmith-exp-client/src/evaluator.ts) |
| **10-Path Live E2E & Track 04 Skill** | Live Docker Flagsmith test (`2.295.2`), Winner Rollout (`#2`), Guardrail Rollback (`#3`), MCP stdio, 5-stage CLI proxy benchmark | [`scripts/verify_e2e.mjs`](scripts/verify_e2e.mjs), [`.agents/skills/flagsmith-experiment-shipper`](.agents/skills/flagsmith-experiment-shipper) |

### Judge the gate in 90 seconds

**Live local scorecard:** `http://localhost:5173/verified` — renders Control Plane + Postgres warehouse status and [`apps/web/public/e2e-summary.json`](apps/web/public/e2e-summary.json).

Five metrics, all verified directly from this repository (`docs/e2e-runs/latest-e2e.json`):

| Metric | Verified Value | What It Proves |
| :--- | :--- | :--- |
| **13 / 13** | Unit & contract tests passing | Keyed variants, 4 HITL approval gates, Bayesian + sparse-baseline guardrail logic, Track 04 skill safety |
| **10 / 10** | Live Docker Flagsmith E2E paths | Clean-volume warehouse (`2.295.2`), `gemini` plan + 403 block, Winner Rollout (`#2`), Guardrail Rollback (`#3`), MCP stdio, Vite proxy |
| **+159.2% / 99.86%** | Simulated cohort Bayesian result (Exp `#2`) | `20.4% -> 52.8%` conversion rate across 240 simulated identities (`335` events, `0` quarantined). The injected effect size is deliberately large so a 240-identity cohort clears Flagsmith's sample floors (`50` identities / `5` conversions per arm); it demonstrates the pipeline, not a real-world lift. |
| **403 -> Rollback** | Unapproved write block + live guardrail trip (`#3`) | Agents cannot write without human `approval_id`; `aggressive_prefetch` (`19.4% -> 31.0%` conv, `+60.3%`) spiked errors (`4.0% -> 23.3%`, `+477.2%`) -> `guardrail_tripped` -> `control` |
| **MCP session (`gemini-4-hydrogen`): `26,477` in / `10,268` out** · **77.5% fewer CLI output tokens (`o200k_base`, `2,037 -> 459`, 5 stages)** | Live MCP run + CLI output payload + skill size | Separate figures (never blended): `7` live `@flagship/mcp` turns in [`MCP_AGENT_RUN.md`](docs/MCP_AGENT_RUN.md) logged `26,477` uncached input / `10,268` output tokens (`279,506–301,129` cached context); `SKILL.md` load cost `3,209` chars (`809` `o200k_base`), `provision.md` `3,007` chars (`758` on demand); 5-step `exp_compact.sh`: `2,037 -> 459` `o200k_base` tokens ([methodology](#methodology)) |

Reproduce from a clean machine or clean Docker volume:

```bash
npm run infra:reset && npm run demo -- --prepare-only --seed   # Clean volume -> bootstrap -> seed Gate #2 proposal
npm test                                                        # 13/13 unit & Track 04 spec checks
npm run dev                                                     # Start Control Plane (:4041) & Vite UI (:5173)
npm run test:e2e                                                # Run all 10 live paths & write docs/e2e-runs/*.json
npm run sync-docs                                               # Check docs match frozen JSON artifacts
```

### The failure and guardrail FlagShip catches

Everything below comes directly from live runs against pinned local Docker Flagsmith (`2.295.2` on `http://localhost:8000`) documented in [`docs/e2e-runs/latest-e2e.json`](docs/e2e-runs/latest-e2e.json):

```text
BLOCKED — HITL Guard & Guardrail Harm Override

  Gate #1 (Unapproved Plan Execute)      HTTP 403 APPROVAL_REQUIRED  (Flagsmith untouched, plannerMode=gemini)
  Experiment #3 (Guardrail Probe)        feature = checkout_guardrail_probe
  Conversion Rate (checkout_completed)   control=19.4% (24/124) | aggressive_prefetch=31.0% (36/116) (+60.3%, 94.9% win prob)
  Error Rate (checkout_error guardrail)  control=4.0% (5/124)   | aggressive_prefetch=23.3% (27/116) (+477.2% spike, not_increase)
  Bayesian Verdict                       guardrail_tripped -> recommend "control"
  Post-Rollback Fresh SDK Check          safe_baseline (100% rollback verified)
```

```text
VERIFIED — Experiment #2 Winner Shipped After Human Approval

  Experiment #2                          feature = checkout_estimator_flow (simulated 240-identity cohort)
  Cohorts Simulated (@flagsmith/node)    control=20.4% (23/113, 1 err, $2277) | interactive_estimator=52.8% (67/127, 4 err, $9983)
  Bayesian Inference (Flagsmith)         lift = +159.2% | 95% CI = [+55.0%, +263.4%] | win_prob = 99.86%
  Guardrail Metric                       guardrailClean = true | quarantinedIdentities = 0
  Gate #2 Completion Decision            rollout_decision = variant (100% winner verified across 5 fresh IDs)
  Stale-Flag Cleanup Diff                generated against apps/web/src/components/CheckoutLab.tsx
```

**Read those two blocks in order:**

**Blocked is two hard safety stops.** Executing a proposed plan without human sign-off raises `ApprovalRequiredError` (`HTTP 403`) before touching Flagsmith. And on Experiment `#3`, `aggressive_prefetch` showed a higher conversion rate (`31.0%` vs `19.4%`, `+60.3%` lift), while the error rate jumped from `4.0%` to `23.3%` (`+477.2%`). FlagShip's guardrail tripped `guardrail_tripped`, routing the recommendation to `rollout_decision: "control"` and verifying `safe_baseline` afterward.

**Verified is the guarded rollout on Experiment `#2`.** Using a simulated 240-identity cohort (`enableEvents: true`, `335` ingested events), `checkout_estimator_flow` cleared sample floors (`>= 50` identities, `>= 5` conversions per arm), kept `guardrailClean: true`, hit `99.86%` win probability (`95% CI [+55.0%, +263.4%]`), required Gate #2 approval, and generated [`docs/e2e-runs/cleanup-pr.diff`](docs/e2e-runs/cleanup-pr.diff).

### How the live experiment and guardrail regression were produced

- **Clean-volume Docker verification:** Verified from wiped Docker volumes (`npm run infra:reset && npm run demo -- --prepare-only --seed`) against pinned `docker.flagsmith.com/flagsmith/flagsmith:2.295.2` + `postgres:15.5-alpine` and across all 10 live paths of `npm run test:e2e` (`Experiment #2` + `Experiment #3`).
- **Deterministic simulated cohorts (explicitly labeled):** [`runSdkTrafficSimulation`](apps/control-plane/src/simulator.ts#L39) hashes identity IDs deterministically via SHA-256 with a deliberately large injected effect size to exercise real `@flagsmith/nodejs` flag evaluation and Postgres ingestion cleanly. All Bayesian numbers above come from those deterministic simulated cohorts; real interactive visitor events also fire on `/` via `@flagsmith/flagsmith@12.6.0`.

### Honesty and limitations

- **What we learned (running-experiment rollback):** Reproduced on a throwaway flag on Flagsmith `2.295.2`: during a running experiment, `flagsmith flag disable` (exits `0`, sets base `State: off`) and `pause` both do **not** stop serving the variant (`SPLIT` continues serving it via the experiment segment override); only `POST .../complete/` with `{"rollout_decision":"control"}` stops serving it. No claims beyond that test.
- **Simulated cohort lift:** Reported conversion lift (`+159.2%`, `99.86%` win prob) reflects a deterministic simulated cohort with a deliberately large injected effect size so a 240-identity cohort clears Flagsmith's sample floors (`50` identities / `5` conversions per arm); it demonstrates the pipeline, not a real-world lift.
- **Planner adapters & Chrome UI:** Tested live with Gemini (`gemini-3-flash-preview`) during E2E Gate #1 (`plannerMode: "gemini"`); Claude and OpenAI adapters exist in [`planner.ts`](apps/control-plane/src/planner.ts#L113-L157) (not live-tested); `deterministic-ast` acts as offline fallback when unkeyed. Live Vite routes & proxy endpoints were verified via HTTP in Path 10 (`liveUiProxyVerified: true`).
- **Live `@flagship/mcp` run (`an MCP agent (Antigravity, model gemini-4-hydrogen)`):** Documented in [`docs/MCP_AGENT_RUN.md`](docs/MCP_AGENT_RUN.md) and [`docs/claude-code-transcript-2026-11-28-redacted.md`](docs/claude-code-transcript-2026-11-28-redacted.md) (provisioned `claude_mcp_checkout_cta` -> `APPROVAL_REQUIRED` -> Human Approve -> Experiment `#5` `running`). Antigravity UI exposes rolling quota % rather than dollar `/cost`; per-turn telemetry comes from `transcript.jsonl` (`26,477` uncached input, `10,268` output, `279,506–301,129` cache reads across the `7` live turns in an ongoing session).
- **Upstream Flagsmith `srm_p_value` is `null` with rollout overrides:** On fresh experiments, Flagsmith returns `"srmPValue": null` in [`latest-e2e.json`](docs/e2e-runs/latest-e2e.json) (`TODO` in upstream `Flagsmith/flagsmith` `services.py`). FlagShip renders `N/A` transparently while flagging `srm_warning` whenever upstream supplies `srm_p_value < 0.01`.
- **5-minute Flagsmith refresh throttle (`HTTP 429`):** [`FlagsmithExpClient`](packages/flagsmith-exp-client/src/client.ts#L312-L340) handles Flagsmith's `300s` refresh rate limit cleanly (`{ accepted: false, throttled: true }`).

## How it works

```mermaid
flowchart LR
    H["1. Product Hypothesis / Diff"] --> P["2. Human-Gated Planner (Propose Only)"]
    P --> G1{"3. Human Approval Gate #1"}
    G1 -- Rejected --> X["403 / No Flagsmith Writes"]
    G1 -- Approved --> F["4. Provision Keyed Flag + Metrics + Start Experiment"]
    F --> W["5. Live Workbench + 240-User SDK Cohort (eventsApiUrl=/api/)"]
    W --> B["6. Flagsmith Bayesian Engine + Sparse Guardrail Fallback"]
    B --> G2{"7. Human Approval Gate #2"}
    G2 -- Guardrail Tripped --> R["Complete -> Rollback to Control"]
    G2 -- Win >= 95% & Clean --> S["Complete -> Rollout Winner + Cleanup PR Diff"]
```

### What the operator does

1. **Checkout Workbench (`/` — [`CheckoutLab.tsx`](apps/web/src/components/CheckoutLab.tsx)):** Renders **DevFlow Cloud Compute** checkout (`static_tiers` control vs `interactive_estimator`), fires `$flag_exposure` via `getExperimentFlag('checkout_estimator_flow')`, logs `checkout_completed` / `checkout_error`, and mounts `<FlagShipInspector />`.
2. **Autopilot and Guardrails (`/autopilot` — [`AutopilotUI.tsx`](apps/web/src/components/AutopilotUI.tsx)):** Proposes experiments (displaying `planner: gemini` / `deterministic-ast` / `mcp-agent` badge next to plan output), lets operators run **Test HITL Block (403)**, Human Approve/Reject, inspect 95% credible intervals, trigger deterministic simulations, and sign off rollouts or control rollbacks.
3. **Verified Proof (`/verified` — [`VerifiedView.tsx`](apps/web/src/components/VerifiedView.tsx)):** Displays live warehouse/Control Plane health plus the committed E2E artifact.

### Experiment and HITL lifecycle

1. **Bootstrap ([`scripts/bootstrap.mjs`](scripts/bootstrap.mjs)):** Starts Docker Flagsmith (`2.295.2` on `:8000` / `:8001`), sets up admin user, project, environments, and `flagsmith_database` Postgres warehouse (`status: "connected"`).
2. **Propose (`POST /v1/plans`):** Generates a plan for `checkout_estimator_flow` (`control`: `static_tiers`, variant key `interactive_estimator`), Goal `checkout_completed` (`increase`), Revenue `checkout_completed` (`mean`), and Guardrail `checkout_error` (`not_increase`).
3. **Human Gate #1 (`POST /v1/approvals/:id/approve`):** Any unapproved `POST /v1/plans/:id/execute` or MCP `flagsmith_execute_approved_plan` fails closed (`403 APPROVAL_REQUIRED`).
4. **Live Instrumentation & Cohorts:** `identify(id)` -> `getExperimentFlag()` -> `trackEvent('checkout_completed' | 'checkout_error')` -> `flushEvents()` / `close()`.
5. **Evaluate (`GET /v1/experiments/:id/evaluate`):** Checks sample floors (`50` / `5` / `100`), SRM, Bayesian thresholds, and sparse-baseline z-test guardrails.
6. **Human Gate #2 (`POST /v1/experiments/:id/complete`):** Human approves `variant`, `control`, or `disable` and gets the stale-flag cleanup patch.

### Goal and Guardrail Bayesian decision engine

Constants mirror upstream `Flagsmith/flagsmith/api/experimentation/constants.py` in [`FLAGSMITH_EXP_CONSTANTS`](packages/flagsmith-exp-client/src/types.ts#L4-L13):

| Condition | Flagsmith / Evaluator Check | Verdict | Allowed Action |
| :--- | :--- | :--- | :--- |
| `< 50` identities or `< 5` primary conversions in any arm | `RESULTS_MIN_IDENTITIES_PER_VARIANT` / `CONVERSIONS` | `collecting_data` | Collect more traffic |
| `>= 100` identities and `srm_p_value < 0.01` | `srmDetected === true` | `srm_warning` | Halt rollout; audit bucketing |
| Guardrail `not_increase` has `>= 85%` harm OR sparse z-check `z >= 1.96` (`sum >= 5`) | `guardrailHarmDetected === true` | `guardrail_tripped` | Propose **Rollback to Control** (`control`) |
| `chance_to_win >= 0.95` & `ciLow > 0` / positive lift & clean guardrails | `WIN_PROBABILITY_THRESHOLD = 0.95` | `ready_to_ship` | Propose **Ship Winner** (`variant`) + cleanup diff |
| Otherwise (floors met, no win/harm significance yet) | `chance_to_win < 0.95` | `inconclusive` | Keep collecting or stop on control (`<= 0.05`) |

### Stale-flag cleanup PR diff

Once completed on `variant` ([`docs/e2e-runs/cleanup-pr.diff`](docs/e2e-runs/cleanup-pr.diff)), [`generateStaleFlagCleanupDiff`](apps/control-plane/src/cleanup.ts) outputs the unified patch for [`CheckoutLab.tsx`](apps/web/src/components/CheckoutLab.tsx#L72-L96) plus archival CLI command (`flagsmith feature update checkout_estimator_flow --archive`).

## Flagsmith in this application

### Surface and command map

| Surface | Role in FlagShip | Key Endpoints / Commands | Source |
| :--- | :--- | :--- | :--- |
| **Management & Experiment REST API** | Warehouse, keyed MV options, metrics, `start`/`pause`/`complete`/`rollout`, `refresh` | `POST .../warehouse-connections/`, `.../mv-options/`, `.../experiment-metrics/`, `.../experiments/{id}/start/`, `.../complete/` | [`client.ts`](packages/flagsmith-exp-client/src/client.ts) |
| **SDK Event Ingestion** | Records `$flag_exposure`, `checkout_completed`, `checkout_error` | `@flagsmith/flagsmith` & `@flagsmith/nodejs` (`enableEvents: true`, `eventsApiUrl: ".../api/"`, `flushEvents()` / `close()`) | [`CheckoutLab.tsx`](apps/web/src/components/CheckoutLab.tsx), [`simulator.ts`](apps/control-plane/src/simulator.ts) |
| **Flagsmith CLI v2** | Compact preflight/idempotency/create/eval/verify/rollback/archive commands | `flagsmith feature list --json --jq`, `flagsmith evaluate`, `flagsmith api .../complete/`, `flagsmith flag disable`, `flagsmith feature update --archive` | [`exp_compact.sh`](.agents/skills/flagsmith-experiment-shipper/scripts/exp_compact.sh), [`verify_e2e.mjs`](scripts/verify_e2e.mjs) |
| **Extended MCP (`@flagship/mcp`)** | 14-tool stdio server gated by human approval IDs (auto-configured in `.mcp.json`) | `flagsmith_propose_*`, `flagsmith_execute_approved_plan`, `flagsmith_complete_experiment`, `flagsmith_pause_experiment`, `flagsmith_update_experiment_rollout` | [`packages/flagship-mcp/src/tools.ts`](packages/flagship-mcp/src/tools.ts) |

### Extended MCP server (`@flagship/mcp`)

Use `@flagship/mcp` standalone or via the root Claude Code / Cursor config [`.mcp.json`](.mcp.json) (automatically reads `.env.local` on boot so zero secrets live in `.mcp.json`); for Antigravity (`mcp_config.json`), use the `cmd /c` launcher in [`docs/MCP_AGENT_RUN.md`](docs/MCP_AGENT_RUN.md):

```bash
npm run build -w @flagship/exp-client && npm run build -w @flagship/mcp
node packages/flagship-mcp/dist/index.js
```

See [`packages/flagship-mcp/README.md`](packages/flagship-mcp/README.md) for all **14 registered tools**, env var table (`http://localhost:8000/api/` Postgres vs `http://localhost:8080/` ClickHouse), and standalone `.mcp.json` examples.

### Drop-in Inspector (`@flagship/inspector`)

Drop `<FlagShipInspector />` into any React app using `@flagsmith/flagsmith`:

```tsx
import { FlagShipInspector } from '@flagship/inspector';

<FlagShipInspector
  flagName="checkout_estimator_flow"
  identity={visitorId}
  variant={variant}
  inExperiment={inExperiment}
  apiUrl={import.meta.env.VITE_FLAGSMITH_API_URL}
  eventsUrl={import.meta.env.VITE_FLAGSMITH_EVENTS_URL}
  events={eventsLog}
/>
```

See [`packages/flagship-inspector/README.md`](packages/flagship-inspector/README.md) for fresh-clone install steps and full prop/env definitions.

### Track 04 Agent Skill and workflow token table

Located at [`.agents/skills/flagsmith-experiment-shipper/`](.agents/skills/flagsmith-experiment-shipper/) (`SKILL.md` load cost: **`29` lines**, **`3,209` chars**, **`809` `o200k_base` tokens**; [`references/provision.md`](.agents/skills/flagsmith-experiment-shipper/references/provision.md): **`3,007` chars**, **`758` `o200k_base` tokens** loaded on demand; passing `npx skills-ref validate`, `npm test`, and `npm run skill:verify`):

- Covers the entire lifecycle via CLI only: `exp_compact.sh` preflight & conditional warehouse check (`features`, `metrics`) -> `flagsmith feature create` + `feature variant add` + `feature get` -> `flagsmith api .../experiment-metrics/ -X POST --input -` -> `flagsmith api .../experiments/ -X POST --input -` -> fill `<EXP_ID>` in rollback before `start/` -> `exp_compact.sh eval` -> `complete/` -> `exp_compact.sh verify` -> `flagsmith feature update --archive`.
- Enforces verified **primary rollback** (`complete` with `{"rollout_decision":"control"}` because neither `flag disable` nor `pause` changes what users see while running), keeps `flagsmith flag disable` as post-complete kill switch, and requires explicit human sign-off before every mutation.
- **MCP session telemetry (`gemini-4-hydrogen`, `transcript.jsonl`):** `26,477` uncached input / `10,268` output tokens across `7` live `@flagship/mcp` Experiment `#5` turns (`279,506–301,129` cached context; Antigravity UI tracks rolling quota % rather than `/cost`) — recorded in [`docs/MCP_AGENT_RUN.md`](docs/MCP_AGENT_RUN.md), separate from skill size and CLI payload metrics.
- **Headline CLI output payload metric:** **`77.5%` fewer CLI output tokens (`o200k_base`, `2,037 -> 459`, 5 stages)** — `o200k_base` tokenizer, not Claude's tokenizer; per-run CLI output only; excludes agent reasoning.

#### Methodology

Two measurement files record the 5-stage `exp_compact.sh` CLI payload benchmark against Experiment `#2`, kept separate from the `SKILL.md` load cost (`809` `o200k_base` tokens):

1. **Primary real-tokenizer measurement ([`docs/e2e-runs/skill-token-measure.json`](docs/e2e-runs/skill-token-measure.json)):** Read-only `exp_compact.sh` vs raw Flagsmith API GETs on live Experiment `#2` counted with `gpt-tokenizer` (`o200k_base`): **`2,037 -> 459` `o200k_base` tokens (`77.5%`)** across the 5 stages (`96 -> 20`, `310 -> 88`, `746 -> 112`, `834 -> 228`, `51 -> 11`), or `7,242 -> 1,483` characters (`79.5%` char reduction).
2. **Archived clean-volume `chars ÷ 4` proxy ([`docs/e2e-runs/skill-token-benchmark.json`](docs/e2e-runs/skill-token-benchmark.json)):** Initial `npm run test:e2e` payload snapshot on Experiment `#2` using `ceil(chars / 4)` (`5,867 -> 1,250` chars, `~1,469 -> ~313` est. tokens, `1,156` saved):

| Workflow Stage | Without Skill (Raw CLI) | With `exp_compact.sh` (`--jq`) | `chars ÷ 4` Proxy (Raw -> Compact) | Chars Reduction |
| :--- | :--- | :--- | :--- | :--- |
| `1_warehouse_check` | 318 chars | 62 chars | 80 -> 16 | 80.5% |
| `2_idempotency_features` | 753 chars | 224 chars | 189 -> 56 | 70.3% |
| `3_idempotency_metrics` | 1,874 chars | 252 chars | 469 -> 63 | 86.6% |
| `4_experiment_eval_and_results` | 2,755 chars | 664 chars | 689 -> 166 | 75.9% |
| `5_post_rollout_verify` | 167 chars | 48 chars | 42 -> 12 | 71.3% |
| **5-Step Archived E2E Total** | **5,867 chars** | **1,250 chars** | **~1,469 -> ~313 est. tokens** (`1,156` saved) | **78.7%** |

### Result codes, guards, and verdicts

| Code / Verdict | Source | Behavior |
| :--- | :--- | :--- |
| `403 APPROVAL_REQUIRED` | [`ApprovalRequiredError`](packages/flagship-mcp/src/approvals.ts#L83-L97) | Blocks execution if `proposalId` is `missing`, `pending`, or `rejected`; Flagsmith remains untouched |
| `429 Throttled` | [`refreshExposures` / `refreshResults`](packages/flagsmith-exp-client/src/client.ts#L312-L340) | Handled non-destructively within Flagsmith’s 5-minute cooldown; returns `{ accepted: false, throttled: true }` |
| `400 / ValidationError` | [`ExperimentPlanInputSchema`](packages/flagsmith-exp-client/src/types.ts#L29-L76) | Rejects missing keys, reserved key `"control"`, non-snake_case flags, or weights summing outside `1..100` |
| `guardrail_tripped` | [`evaluateExperimentHealth`](packages/flagsmith-exp-client/src/evaluator.ts#L73-L153) | Overrides positive primary lift and forces `recommendedDecision: "control"` |
| `srm_warning` | [`evaluateExperimentHealth`](packages/flagsmith-exp-client/src/evaluator.ts#L174-L178) | Halts rollout if `totalExposures >= 100` and `srmPValue < 0.01` |
| `ready_to_ship` | [`evaluateExperimentHealth`](packages/flagsmith-exp-client/src/evaluator.ts#L195-L218) | Unlocks winner rollout proposal (`recommendedVariantId`) + cleanup diff |

### HITL approval state machine

Managed atomically on disk by [`ProposalStore`](packages/flagship-mcp/src/approvals.ts#L99-L260):

| Proposal State | Allowed Transition | Mutates Flagsmith? | Result on Execute |
| :--- | :--- | :--- | :--- |
| `pending` | Human `approve` -> `approved`; Human `reject` -> `rejected` | No | Blocked (`403 APPROVAL_REQUIRED`) |
| `approved` | Execute approved operation -> `executed` | Yes (single approved action only) | Executes provisioned experiment, pause, rollout patch, or completion |
| `rejected` | Terminal | No | Blocked (`403 APPROVAL_REQUIRED`) |
| `executed` | Terminal | Already applied | Audit trail preserved with timestamp, reviewer & `executionResult` |

## Workbench and Autopilot UI

Implemented in [`apps/web`](apps/web) and proxied in [`apps/web/vite.config.ts`](apps/web/vite.config.ts):

| Surface / Route | Component | Responsibility |
| :--- | :--- | :--- |
| `/` | [`CheckoutLab.tsx`](apps/web/src/components/CheckoutLab.tsx) | Live **DevFlow Cloud Compute** checkout (`static_tiers` vs `interactive_estimator`), validation error triggers, and `<FlagShipInspector />` |
| `/experiment` | [`ExperimentExplainer.tsx`](apps/web/src/components/ExperimentExplainer.tsx) | Plain-English Track 01 summary (Hypothesis, Setup, Result, Decision rule, Guardrail proof — labeled simulated cohort) |
| `/autopilot` | [`AutopilotUI.tsx`](apps/web/src/components/AutopilotUI.tsx) | Hypothesis planning with `plannerMode` badge (live-tested Gemini; Claude/OpenAI adapters present; AST fallback), HITL queue (`Test HITL Block (403)`, Approve/Reject, primary rollback + kill-switch notes), experiment selector, 95% CI table, simulation controls, audit log |
| `/verified` | [`VerifiedView.tsx`](apps/web/src/components/VerifiedView.tsx) | Judge scorecard displaying Control Plane + Postgres health and committed [`e2e-summary.json`](apps/web/public/e2e-summary.json) |
| `/api/control/*` Proxy | [`vite.config.ts`](apps/web/vite.config.ts#L9-L15) | Forwards frontend API calls from `:5173/api/control` to `:4041` |

## HTTP API

Implemented in [`apps/control-plane/src/server.ts`](apps/control-plane/src/server.ts) on port **4041**:

| Method | Path | Role |
| :--- | :--- | :--- |
| `GET` | `/health` | Control Plane + Flagsmith liveness + Postgres warehouse status |
| `GET` | `/v1/state` | Flagsmith runtime config (client key only, never Master key), experiments, proposals, and audit log |
| `POST` | `/v1/plans` | Synthesizes a Flagsmith Experiment Plan + React SDK diff preview (`status: "pending"`) + `plannerMode` |
| `POST` | `/v1/approvals/:id/approve` | Records human sign-off on a pending proposal |
| `POST` | `/v1/approvals/:id/reject` | Rejects a pending proposal with reviewer audit reason |
| `POST` | `/v1/plans/:id/execute` | Executes an approved experiment plan (`403` otherwise) |
| `POST` | `/v1/experiments/:id/refresh` | Triggers Flagsmith `exposures/refresh` and `results/refresh` (5-minute throttle aware) |
| `GET` | `/v1/experiments/:id/evaluate` | Returns Bayesian scorecard, SRM status, guardrail verdict, and cleanup diff |
| `POST` | `/v1/experiments/:id/propose-complete` | Queues a human-approval completion proposal (`variant`, `control`, or `disable`) |
| `POST` | `/v1/experiments/:id/complete` | Completes experiment after Gate #2 approval (`403` without `proposalId` or sign-off) |
| `POST` | `/v1/simulate` | Streams a deterministic simulated cohort (`count`, `featureName`, `controlValue`, `simulateGuardrailSpike`) |

## Workers, state, and data

- **Flagsmith Task Processor (`:8001`):** Asynchronous worker container computing `$flag_exposure`, conversion sums, Bayesian inference, and SRM stats inside PostgreSQL (`infra-flagsmith-task-processor-1`).
- **Flagsmith Database Warehouse:** `flagsmith_database` (`postgres:15.5-alpine`), automatically connected on Development & Production during bootstrap.
- **HITL Approval & Audit Ledger (`.flagship-state.json`):** Gitignored local JSON store persisted by `ProposalStore` tracking proposals, `activeExperimentId`, and the rolling audit log.
- **Committed Evidence Artifacts:** [`docs/e2e-runs/latest-e2e.json`](docs/e2e-runs/latest-e2e.json), [`docs/e2e-runs/skill-token-benchmark.json`](docs/e2e-runs/skill-token-benchmark.json), [`docs/e2e-runs/cleanup-pr.diff`](docs/e2e-runs/cleanup-pr.diff), and [`apps/web/public/e2e-summary.json`](apps/web/public/e2e-summary.json).

## Configuration

See [`env.example`](env.example) and [`infra/flagsmith.env.example`](infra/flagsmith.env.example).

| Variable | Purpose | Default / Example |
| :--- | :--- | :--- |
| `FLAGSMITH_API_URL` | Base URL for self-hosted or Cloud Flagsmith | `http://localhost:8000` |
| `FLAGSMITH_EVENTS_URL` | SDK event ingestion endpoint (`http://localhost:8000/api/` Postgres compose; `http://localhost:8080/` ClickHouse) | `http://localhost:8000/api/` |
| `FLAGSMITH_API_KEY_localhost_8000` | Host-scoped Master API key for Flagsmith CLI v2 (created by `bootstrap`) | *(gitignored in `.env.local`)* |
| `FLAGSMITH_ENVIRONMENT_KEY` | Environment SDK key for `@flagsmith/nodejs` and `@flagsmith/flagsmith` | *(gitignored in `.env.local`)* |
| `FLAGSMITH_PROJECT_ID` | Flagsmith project ID | *(created by `bootstrap`)* |
| `CONTROL_PLANE_PORT` | `@flagship/control-plane` HTTP port | `4041` |
| `GEMINI_API_KEY` | Live-tested Autopilot LLM planner key (`gemini-3-flash-preview`) | *(optional; `deterministic-ast` fallback if empty)* |
| `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` | Additional planner adapters present in [`planner.ts`](apps/control-plane/src/planner.ts#L113-L157) (not live-tested) | *(optional; not live-tested)* |

## Example run

Committed machine-verified artifacts from clean-volume pinned Docker execution (`2.295.2`):

- **Full 10-Path E2E & Bayesian Report:** [`docs/e2e-runs/latest-e2e.json`](docs/e2e-runs/latest-e2e.json)
- **Full 5-Step Track 04 CLI Proxy Benchmark:** [`docs/e2e-runs/skill-token-benchmark.json`](docs/e2e-runs/skill-token-benchmark.json)
- **Stale-Flag Cleanup Patch:** [`docs/e2e-runs/cleanup-pr.diff`](docs/e2e-runs/cleanup-pr.diff)

Excerpt of [`docs/e2e-runs/cleanup-pr.diff`](docs/e2e-runs/cleanup-pr.diff) emitted after Experiment `#2` completed on `interactive_estimator`:

```diff
--- a/apps/web/src/components/CheckoutLab.tsx
+++ b/apps/web/src/components/CheckoutLab.tsx
@@ -71,19 +71,9 @@
   const syncFlagAndExposure = useCallback(
     (activeId: string) => {
-      const expFlag = flagsmith.getExperimentFlag('checkout_estimator_flow') as ...
-      const resolvedTreatment = ...
-      const nextVariant = resolvedTreatment ? 'interactive_estimator' : 'control';
+      // Experiment concluded (variant) -> graduate permanent winner: interactive_estimator
+      const nextVariant = 'interactive_estimator';
       setVariant(nextVariant);
     },
     [appendEvent]
   );
```

## Testing and live E2E verification

```bash
# Tier A: Fast unit & contract tests (no Docker required; runs in GitHub Actions CI)
npm test

# Consumer tarball smoke test (npm pack + isolated install; runs in GitHub Actions CI without Docker)
npm run smoke:consumer

# Tier B: Full 10-path live E2E + Track 04 CLI verification (requires local Docker Flagsmith :8000)
npm run test:e2e
npm run skill:verify

# Verify docs match frozen E2E & token JSON artifacts
npm run sync-docs

# Workspace TypeScript & Vite production build check across all 5 packages
npm run build
```

## Self-hosted Docker setup

FlagShip runs a pinned self-hosted Flagsmith stack (`docker.flagsmith.com/flagsmith/flagsmith:2.295.2` + `postgres:15.5-alpine`) via [`infra/docker-compose.yml`](infra/docker-compose.yml):

```bash
npm run infra:up     # Start Flagsmith containers (Postgres + API/Dashboard :8000 + Task Processor :8001)
npm run infra:down   # Stop containers (preserves data volume)
npm run infra:reset  # Reset containers and wipe local database volume (clean-machine test)
```

## Demo video storyboard

Full word-for-word 2:30 script (`<= 75` spoken words/segment, rate-reconciled, with freeze procedure) is in [`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md) — **do not re-run `npm run test:e2e` or `npm run infra:reset` after final numbers are synced**:

1. **0:00 – 0:25 (Guardrail Moment):** Show Experiment `#3` (`19.4% -> 31.0%` conversion rate, `+60.3%`; `4.0% -> 23.3%` error rate, `+477.2%` spike) tripping `guardrail_tripped` -> `control`.
2. **0:25 – 0:55 (Live `@flagship/mcp` Run — PRE-RECORD):** Drive `@flagship/mcp` from an MCP agent (Antigravity, model `gemini-4-hydrogen`) on NEW flag `claude_mcp_checkout_cta`: `propose` -> `APPROVAL_REQUIRED` -> Human Approve -> Experiment `#5` `running`.
3. **0:55 – 1:25 (Bayesian Proof & Cleanup — pre-computed results):** Show Experiment `#2` (`20.4% -> 52.8%`, `+159.2%`, `99.86%` win prob, `guardrailClean=true`) and [`cleanup-pr.diff`](docs/e2e-runs/cleanup-pr.diff).
4. **1:25 – 1:50 (Built on self-hosted Flagsmith: reusable packages):** Show `@flagship/mcp`, `@flagship/exp-client` + sparse-baseline guardrail evaluator, and `<FlagShipInspector />` on `/`; note `infra/docker-compose.yml` is included to reproduce the demo.
5. **1:50 – 2:30 (Track 04 Skill + Close):** Show `SKILL.md` (`29` lines, `3,209` chars / `809` `o200k_base`; `provision.md` `3,007` chars / `758` `o200k_base` on demand), `npm run skill:verify`, running-experiment rollback finding, Antigravity `transcript.jsonl` (`26,477` input / `10,268` output across `7` MCP turns), and **`77.5%` fewer CLI output tokens (`o200k_base`, `2,037 -> 459`, 5 stages)** (`github.com/toufiqfarhan0/flagsmith-hack`).

## Repository layout

```text
.mcp.json                      Root zero-secret Claude Code / Cursor MCP config for @flagship/mcp
apps/control-plane             Express HITL Autopilot, approval ledger, Bayesian & guardrail evaluator (:4041)
apps/web                       Vite + React Checkout Workbench (/), Explainer (/experiment), Autopilot (/autopilot), Verified (/verified) (:5173)
packages/flagsmith-exp-client  Shared typed Flagsmith Experimentation & Management API client
packages/flagship-mcp          Standalone 14-tool open-source MCP server bridging Flagsmith lifecycle endpoints
packages/flagship-inspector    Standalone drop-in <FlagShipInspector /> React DevTools overlay
infra/                         Pinned self-hosted Flagsmith 2.295.2 docker-compose.yml & env example
scripts/                       demo.mjs, bootstrap.mjs, simulate_traffic.mjs, approve.mjs, sync_docs.mjs, dev.mjs, verify_e2e.mjs
.agents/skills/                Track 04 Agent Skill (flagsmith-experiment-shipper/SKILL.md + exp_compact.sh)
docs/                          SUBMISSION.md, DEMO_SCRIPT.md, MCP_AGENT_RUN.md, AGENT_AUTONOMY.md, VIDEO_KIT.md & e2e-runs/ artifacts
tests/                         Shared Track 04 skill spec & workflow tests
LICENSE                        MIT License
env.example                    Environment variable template (copy to .env.local)
```
