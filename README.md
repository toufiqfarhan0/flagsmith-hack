# FlagShip

**Human-Gated Flagsmith Experimentation Control Plane, 14-Tool MCP Server, Drop-In Inspector & Track 04 CLI Skill**

[![Watch Demo on YouTube](https://img.shields.io/badge/YouTube-Watch_Full_Demo_(2%3A43)-FF0000?style=for-the-badge&logo=youtube&logoColor=white)](https://youtu.be/sTQ1p61NqiQ)
[![Static Replay](https://img.shields.io/badge/Live_Static_Replay-GitHub_Pages-111310?style=for-the-badge&logo=github&logoColor=white)](https://toufiqfarhan0.github.io/flagsmith-hack/)
[![Flagsmith Self-Hosted](https://img.shields.io/badge/Flagsmith-v2.295.2_Self--Hosted-6B5BD6?style=for-the-badge)](infra/docker-compose.yml)
[![MIT License](https://img.shields.io/badge/License-MIT-A3FF47?style=for-the-badge)](LICENSE)

Feature flags ship code safely — until an AI agent pushes an unreviewed rollout, misses a sparse error spike, or runs `flag disable` on an active experiment while the segment override keeps serving treatment. Teams get stuck juggling 16 manual Flagsmith steps or risking production incidents.

That's why we built **FlagShip**: a human-gated control plane, 14-tool MCP server (`@flagship/mcp`), React DevTools inspector (`@flagship/inspector`), and token-lean Track 04 CLI workflow engineered natively on self-hosted Flagsmith (`2.295.2`).

<p align="center">
  <a href="https://youtu.be/sTQ1p61NqiQ">
    <img src="docs/media/flagship-demo-preview.gif" alt="FlagShip End-to-End 2:43 Demo Video Preview — Click to Watch on YouTube" width="900" />
  </a>
  <br/>
  <strong>Watch the full 2:43 end-to-end walkthrough on YouTube: <a href="https://youtu.be/sTQ1p61NqiQ">https://youtu.be/sTQ1p61NqiQ</a></strong>
</p>

## Quick Setup & How We Used Flagsmith

### 1. Setup Steps (Reproduce Locally in 1 Command)
Prerequisites: **Node.js 20.19+/22+**, **Docker + Docker Compose v2** (`8000`, `8001`, `4041`, `5173` free), and **Flagsmith CLI v2** + `bash`/`jq` for CLI lifecycle verification (see [Prerequisites](#prerequisites)).

```bash
git clone https://github.com/toufiqfarhan0/flagsmith-hack.git
cd flagsmith-hack
npm install
npm run demo     # Boots self-hosted Flagsmith 2.295.2 + Postgres (:8000/:8001), bootstraps warehouse & seeded flags, starts Gatekeeper API (:4041) & React UI (:5173)
```

> **No Docker?** Run `npm test && npm run smoke:consumer && npm run sync-docs` (`13/13` offline tests + `14`-tool MCP tarball check) or browse the hosted static replay at **[toufiqfarhan0.github.io/flagsmith-hack](https://toufiqfarhan0.github.io/flagsmith-hack/)**.

### 2. How We Used Flagsmith
**Flagsmith (`v2.295.2`) sits at the center of every layer in FlagShip:**
- **Self-Hosted Core & Postgres Warehouse ([`infra/docker-compose.yml`](infra/docker-compose.yml)):** Runs pinned `flagsmith/flagsmith:2.295.2` + Task Processor + `postgres:15.5-alpine` (`EXPERIMENTATION_ENABLED=true`, `USE_POSTGRES_FOR_ANALYTICS=true`).
- **Keyed Multivariate Flags & SDK Telemetry (`@flagship/inspector`, `apps/web`):** `@flagsmith/flagsmith` (`12.6.0`) and `@flagsmith/nodejs` evaluate `checkout_estimator_flow` (`static_tiers` vs keyed `interactive_estimator`) and `checkout_guardrail_probe`, emit `$flag_exposure`, `checkout_completed`, and `checkout_error` via `eventsApiUrl: "http://localhost:8000/api/"`, and call `flushEvents()`.
- **Bayesian Engine + Guardrail Override (`@flagship/exp-client`):** Consumes Flagsmith's Bayesian inference (`chance_to_win`, `ci_low`, `ci_high`) and adds sample floors, SRM checks, and a two-proportion z-test fallback (`z >= 1.96`) when `control < 5` errors sets upstream `inference` to `null`.
- **14-Tool Approval-Gated MCP & Track 04 CLI Skill (`@flagship/mcp`, `flagsmith-experiment-shipper`):** Extends Flagsmith's `v2.295.2` MCP spec with human-gated `start`/`pause`/`complete`/`rollout`/`refresh` tools (`HTTP 403 APPROVAL_REQUIRED` without Gate #1/`#2`), enforces `complete` `"control"` vs the `flag disable` trap during active splits, and compresses CLI v2 `--json --jq` output via `exp_compact.sh` (**`1,658 -> 421`** `o200k_base` tokens, **`74.6%`** savings).

---

Demo Video: [youtu.be/sTQ1p61NqiQ](https://youtu.be/sTQ1p61NqiQ) · Static replay: [toufiqfarhan0.github.io/flagsmith-hack](https://toufiqfarhan0.github.io/flagsmith-hack/) · Overview: `/` · Workbench: `/workbench` · Results: `/experiment` · Autopilot: `/autopilot` · Verified: `/verified` · Docs: `/docs`. Clone this repo and follow [For judges](#for-judges) or [Quick start](#quick-start) to start all Docker containers and local servers end to end.

- **What it is:** A human-gated Flagsmith experimentation control plane, 14-tool MCP server (`@flagship/mcp`), React DevTools inspector (`@flagship/inspector`), and Track 04 CLI workflow built on self-hosted Flagsmith (`2.295.2`).
- **Three differentiators:**
  1. **Guardrail overrides a Bayesian win — including sparse baselines:** When `checkout_error` (`not_increase`) spikes, FlagShip overrides positive conversion lift and routes Gate #2 back to `control`, using a two-proportion z-test fallback when `control` has `< 5` errors and upstream Flagsmith sets `inference` to `null`.
  2. **Verified running-experiment kill-switch finding:** Reproduced on Flagsmith `2.295.2`: while an experiment is running, `flagsmith flag disable` and `pause` keep serving treatment via the experiment segment override; only `complete` with `"control"` stops it.
  3. **Wiped-volume evidence on pinned `2.295.2`:** `10/10` E2E paths passed on `2026-11-28` from a wiped volume against pinned Flagsmith `2.295.2` ([`latest-e2e.json`](docs/e2e-runs/latest-e2e.json), `postgres:15.5-alpine`), checked against committed JSON via `npm run sync-docs`.
- **Main track focus:** Leads with **Track 02 (AI Agents & Feature Flags)** (primary), **Track 04 (`SKILL.md` workflow & rollback safety)**, and **Track 03 (Reusable packages built on self-hosted Flagsmith)**, alongside **Track 01** live storefront UI.
- **Reproducible setup:** [`infra/docker-compose.yml`](infra/docker-compose.yml) and `npm run demo` are included so judges can reproduce the Flagsmith `2.295.2` + Postgres stack locally (`:5173`, `:4041`, `:8000`).
- **Live replay:** `https://toufiqfarhan0.github.io/flagsmith-hack/` (available after push and enabling Pages; static replay of recorded run via `npm run build:pages`, not live).
- **Evidence & simulated-cohort disclosure:** [`docs/e2e-runs/latest-e2e.json`](docs/e2e-runs/latest-e2e.json) and [`docs/e2e-runs/skill-token-measure.json`](docs/e2e-runs/skill-token-measure.json) run against real Docker Flagsmith containers (`2.295.2`) fed by a **deterministic simulated cohort (injected effect size via `@flagsmith/nodejs`)** plus live `@flagsmith/flagsmith` browser SDK events on `/workbench`.

Overview: `http://localhost:5173` · Workbench: `http://localhost:5173/workbench` · Hypothesis & Results: `http://localhost:5173/experiment` · Autopilot: `http://localhost:5173/autopilot` · Verified Proof: `http://localhost:5173/verified` · Docs: `http://localhost:5173/docs` · Self-Hosted Flagsmith: `http://localhost:8000`

> **Verified Status:** Verified end-to-end (`10/10` E2E paths passed on `2026-11-28` from a wiped volume against pinned Flagsmith `2.295.2`; latest run `Experiment #2` `+181.0%` simulated lift / `99.83%` win prob; `Experiment #3` live `guardrail_tripped` rollback), passing **13/13 unit tests**, **19/19 `npm run skill:verify` CLI lifecycle steps**, **14-tool `@flagship/mcp` `npm run smoke:consumer` checks**, Control Plane planner `gemini-3-flash-preview via the Gemini API (live-tested)`, and the dated `2026-11-28` MCP run via **MCP agent: Antigravity, model gemini-4-hydrogen** (experiment `#5` removed when the volume was reset for the final clean run). The injected effect size on `#2` is deliberately large so a 240-identity cohort clears Flagsmith's sample floors (`50` identities / `5` conversions per arm); it demonstrates the pipeline, not a real-world lift. Separate context/payload metrics (never blended; `o200k_base` per-run CLI output excludes reasoning): in Antigravity `transcript.jsonl`, the `7` live `@flagship/mcp` turns logged **`26,477` uncached input / `10,268` output tokens** (`279,506–301,129` cached context; Antigravity UI shows rolling quota % only; see [`MCP_AGENT_RUN.md`](docs/MCP_AGENT_RUN.md)); `SKILL.md` load cost is **`29` lines / `3,209` chars (`809` `o200k_base` tokens)** with `references/provision.md` at **`3,007` chars (`758` `o200k_base` tokens, loaded on demand)**; separately, **`74.6%` fewer CLI output tokens (`o200k_base`, `1,658` -> `421`, 5 stages, measured with `3` metrics)** via [`skill-token-measure.json`](docs/e2e-runs/skill-token-measure.json) (second data point: **`77.5%`**, `2,037` -> `459` `o200k_base` tokens in commit `79a9c9f`).

## Table of contents

- [Live Demo Video & Visual Walkthrough](#live-demo-video--visual-walkthrough)
- [What it is](#what-it-is)
- [Real-world problem and how FlagShip solves it](#real-world-problem-and-how-flagship-solves-it)
- [Who it is for](#who-it-is-for)
- [Real-world use cases](#real-world-use-cases)
- [For judges](#for-judges)
- [Track alignment](#track-alignment)
- [End-to-End Track-by-Track Proof Matrix](#end-to-end-track-by-track-proof-matrix)
- [Architecture choices and Flagsmith internals](#architecture-choices-and-flagsmith-internals)
- [Important links and artifacts](#important-links-and-artifacts)
- [All Live Terminal & CLI Verification Proofs](#all-live-terminal--cli-verification-proofs)
- [Built with and AI disclosure](#built-with-and-ai-disclosure)
- [Prerequisites](#prerequisites)
- [Quick start](#quick-start)
- [FlagShip verification](#flagship-verification)
  - [Judge the gate in 90 seconds](#judge-the-gate-in-90-seconds)
  - [The failure and guardrail FlagShip catches](#the-failure-and-guardrail-flagship-catches)
  - [How this meets the brief](#how-this-meets-the-brief)
  - [How the live experiment and guardrail regression were produced](#how-the-live-experiment-and-guardrail-regression-were-produced)
  - [Honesty and limitations](#honesty-and-limitations)
- [How it works](#how-it-works)
  - [What the operator does](#what-the-operator-does)
  - [Experiment and HITL lifecycle](#experiment-and-hitl-lifecycle)
  - [Goal and Guardrail Bayesian decision engine](#goal-and-guardrail-bayesian-decision-engine)
  - [Stale-flag cleanup PR diff](#stale-flag-cleanup-pr-diff)
  - [What happens when guardrails trip or Flagsmith rate-limits](#what-happens-when-guardrails-trip-or-flagsmith-rate-limits)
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
- [Flagsmith Feedback & Upstream Lessons Learned](#flagsmith-feedback--upstream-lessons-learned)
- [Demo video storyboard](#demo-video-storyboard)
- [Repository layout](#repository-layout)

## Live Demo Video & Visual Walkthrough

- **Full Walkthrough Video (`2:43`):** [`https://youtu.be/sTQ1p61NqiQ`](https://youtu.be/sTQ1p61NqiQ) — walks live through self-hosted Docker Compose (`:8000` / `:8001` / Postgres), Control Plane (`:4041`), React UI (`:5173`), Experiment `#2` (`+181.0%` lift, `99.83%` win prob), Experiment `#3` (`guardrail_tripped` rollback), `HTTP 403` approval gates, all CLI verification commands, Track 04 `exp_compact.sh` (`1,658 -> 421` tokens), and all 4 Toggle Wars tracks.
- **Static Replay Site:** [`https://toufiqfarhan0.github.io/flagsmith-hack/`](https://toufiqfarhan0.github.io/flagsmith-hack/)

### Animated Flows (Real Localhost Recordings)

| Live UI & CLI Flow | Interactive Animation (GIF) | What You Are Seeing |
| :--- | :---: | :--- |
| **Checkout Workbench & `<FlagShipInspector />`** | ![Checkout Workbench & FlagShipInspector GIF](docs/media/workbench-sdk-flow.gif) | `@flagsmith/flagsmith@12.6.0` evaluating `checkout_estimator_flow`, logging `$flag_exposure` + `checkout_completed`, and streaming events via `flushEvents()` to Flagsmith Postgres `:8000/api/`. |
| **Bayesian Results & Guardrail Trip (`#2` & `#3`)** | ![Experiment Bayesian & Guardrail GIF](docs/media/experiment-guardrail-flow.gif) | Experiment `#2` (`+181.0%`, `99.83%` win prob, `95% CI [+59.9%, +302.0%]`) vs Experiment `#3` (`+250.2%` error spike tripping `guardrail_tripped` -> `control`). |
| **HITL `HTTP 403` Gate & Cleanup PR Diff** | ![Autopilot Human Approval Gate GIF](docs/media/autopilot-hitl-flow.gif) | Unapproved execution fails closed (`HTTP 403 APPROVAL_REQUIRED`); Gate #1/`#2` human sign-off unlocks execution and emits `docs/e2e-runs/cleanup-pr.diff`. |
| **Track 04 CLI Compaction & `skill:verify`** | ![Track 04 CLI Verification GIF](docs/media/cli-verification-flow.gif) | `exp_compact.sh` cutting raw Flagsmith CLI JSON from `1,658` -> `421` `o200k_base` tokens (`-74.6%`) alongside all `19/19` `npm run skill:verify` assertions passing. |

### Full UI & Scorecard Screenshots

<table>
  <tr>
    <td width="50%"><strong>Overview (<code>/</code>)</strong><br/><img src="docs/media/overview-dashboard.png" alt="FlagShip Landing Overview" /></td>
    <td width="50%"><strong>Workbench + <code>&lt;FlagShipInspector /&gt;</code> (<code>/workbench</code>)</strong><br/><img src="docs/media/workbench-inspector.png" alt="FlagShip Workbench & Inspector" /></td>
  </tr>
  <tr>
    <td width="50%"><strong>Bayesian Results & Guardrail Proof (<code>/experiment</code>)</strong><br/><img src="docs/media/experiment-results.png" alt="FlagShip Experiment #2 Results" /></td>
    <td width="50%"><strong>Autopilot Gate & Diff (<code>/autopilot</code>)</strong><br/><img src="docs/media/autopilot-hitl-gate.png" alt="FlagShip Autopilot HITL Queue" /></td>
  </tr>
  <tr>
    <td width="50%"><strong>Guardrail Rollback State (<code>/autopilot</code> #3)</strong><br/><img src="docs/media/autopilot-guardrail-rollback.png" alt="FlagShip Experiment #3 Guardrail Tripped" /></td>
    <td width="50%"><strong>Judge Scorecard (<code>/verified</code>) & Docs (<code>/docs</code>)</strong><br/><img src="docs/media/verified-scorecard.png" alt="FlagShip Verified Scorecard" /></td>
  </tr>
</table>

## What it is

FlagShip builds reusable experimentation packages, human-in-the-loop safety gates, and sparse-baseline guardrail checks on top of **open-source, self-hosted Flagsmith (`2.295.2`)**:

- **Human-in-the-Loop Control Plane & Guardrail Evaluator ([`apps/control-plane`](apps/control-plane), [`@flagship/exp-client`](packages/flagsmith-exp-client)):** Human-gated experiment planner (tested live with Gemini `gemini-3-flash-preview`; Claude/OpenAI adapters present in [`planner.ts`](apps/control-plane/src/planner.ts#L113-L157), not live-tested; `deterministic-ast` offline fallback) proposing Flagsmith entities + SDK diffs, blocking unapproved execution with `HTTP 403 APPROVAL_REQUIRED`, overriding Bayesian wins on guardrail harm (including sparse `< 5`-error baselines), and emitting stale-flag removal diffs.
- **Open-Source Experimentation MCP Bridge ([`packages/flagship-mcp`](packages/flagship-mcp)):** Adds approval-gated Flagsmith experiment lifecycle tools (`warehouse-connections`, `start`, `pause`, `complete`, `rollout`, `exposures/refresh`, `results/refresh`) with mandatory two-step human approval IDs, auto-loading `.env.local` via [`.mcp.json`](.mcp.json).
- **Drop-in React DevTools Overlay ([`packages/flagship-inspector`](packages/flagship-inspector)):** Reusable `<FlagShipInspector />` widget showing active identity bucketing, variant keys, `$flag_exposure` firing, conversion/guardrail events, and manual `flushEvents()`.
- **Live Experiment Workbench ([`apps/web`](apps/web)):** **DevFlow Cloud Compute** checkout running `@flagsmith/flagsmith` (`^12.4.0`, installed `12.6.0`) and `@flagsmith/nodejs` (`^9.1.0`) against `checkout_estimator_flow`.
- **Reproducible Demo Setup ([`infra/docker-compose.yml`](infra/docker-compose.yml), [`scripts/demo.mjs`](scripts/demo.mjs)):** Included so judges can reproduce pinned Flagsmith `2.295.2` (`EXPERIMENTATION_ENABLED=true`, Postgres 15.5, Task Processor), connect `flagsmith_database`, bind CLI v2, and run the seeded environment locally.

## Real-world problem and how FlagShip solves it

Feature flags decouple deploy from release, yet teams and AI coding agents routinely hit four real failure modes when running experiments in production:

| Real-World Problem | What Goes Wrong in Practice | How FlagShip Solves It |
| :--- | :--- | :--- |
| **Unapproved AI / script mutations** | An agent or CI script edits feature percentages or completes an experiment directly, exposing unreviewed variants to users. | Every lifecycle action queues a preview plan + SDK diff (`pending`) and fails closed with `HTTP 403 APPROVAL_REQUIRED` in [`ApprovalRequiredError`](packages/flagship-mcp/src/approvals.ts#L83-L97) until Gate #1 or Gate #2 human sign-off. |
| **Conversion lift hiding error spikes (including sparse `< 5` baselines)** | A checkout variant boosts conversions while spiking validation/payment errors; when `control` has `< 5` error events, upstream Flagsmith returns `inference: null`. | [`evaluateExperimentHealth`](packages/flagsmith-exp-client/src/evaluator.ts#L73-L153) combines Flagsmith Bayesian CIs with a two-proportion z-test fallback (`z >= 1.96`), flipping verdicts to `guardrail_tripped` -> `control`. |
| **Kill-switch trap on running experiments** | Calling `flagsmith flag disable` or `POST .../pause/` on a running experiment leaves the active environment segment override serving treatment variants. | Enforces `POST .../complete/` with `{"rollout_decision":"control"}` as primary emergency rollback across [`@flagship/mcp`](packages/flagship-mcp) and [`SKILL.md`](.agents/skills/flagsmith-experiment-shipper/SKILL.md); reserves `flag disable` for post-complete kill switch. |
| **Empty-key 0-exposure bug & CLI context bloat** | Multivariate options missing `key` log `0` exposures in Flagsmith, and raw REST/CLI JSON floods agent context (`1,658` `o200k_base` tokens across 5 steps, measured with `3` metrics). | Validates non-empty keyed variants (`ExperimentPlanInputSchema`) and compresses CLI JSON payloads via [`exp_compact.sh`](.agents/skills/flagsmith-experiment-shipper/scripts/exp_compact.sh) (`74.6%` fewer `o200k_base` CLI output tokens: `1,658 -> 421`, measured with `3` metrics; second data point `77.5%`, `2,037 -> 459`, commit `79a9c9f`). |

## Who it is for

- **AI platform and agent engineering teams** using Flagsmith MCP / coding agents who require strict `403` human approval checkpoints and automated error rollbacks before any rollout reaches users.
- **Product and SRE teams** self-hosting Flagsmith with PostgreSQL who want reusable `@flagship/exp-client`, `@flagship/mcp`, `<FlagShipInspector />`, and stale-flag cleanup tooling.
- **Hackathon evaluators** who want reproducible clean-volume evidence on pinned `2.295.2` via `infra/docker-compose.yml`.

## Real-world use cases

1. **Self-serve SaaS pricing & checkout optimization (Track 01):** Test an interactive workload-to-cost calculator (`interactive_estimator`) against fixed pricing cards (`static_tiers`) on **DevFlow Cloud Compute**, tracking `$flag_exposure` + `checkout_completed` revenue while guarding `checkout_error`.
2. **Human-gated MCP release copilot (Track 02):** Connect Claude Code, Cursor, or Antigravity to `@flagship/mcp` (`.mcp.json`) so agents draft Flagsmith features, metrics, and React SDK diffs, pause at `403 APPROVAL_REQUIRED` for engineering approval, and output stale-flag removal patches ([`cleanup-pr.diff`](docs/e2e-runs/cleanup-pr.diff)) when winners graduate.
3. **Low-volume checkout / infrastructure guardrail protection (Track 02/03):** Catch early error spikes when control baseline errors are sparse (`0–4` events) before high conversion variance ships an unstable variant.
4. **Token-efficient Flagsmith DevOps automation (Track 04):** Run environment bootstrap, idempotent preflight checks, Bayesian evaluation, safe `complete("control")` rollback, and archival from the CLI via [`flagsmith-experiment-shipper`](.agents/skills/flagsmith-experiment-shipper/SKILL.md) with `npm run skill:verify`.

## Track alignment

FlagShip leads with **Track 02** (primary), **Track 04**, and **Track 03** cleanly within one cohesive experimentation loop, alongside **Track 01**:

| Track | Alignment | How FlagShip Delivers | Primary Source |
| :--- | :--- | :--- | :--- |
| **Track 02: AI Agents & Feature Flags** (Primary) | **Guardrails override Bayesian wins, and unapproved writes fail closed.** Proposes keyed flags, metrics & SDK diffs, enforces `HTTP 403 APPROVAL_REQUIRED`, evaluates sparse `< 5`-error baselines via z-test fallback, and ships `#2` / rolls `#3` back to `control` | `@flagship/control-plane` + 14-tool `@flagship/mcp` (`propose_*` -> human `approval_id` -> `execute_*`) + wiped-volume JSON evidence | [`apps/control-plane`](apps/control-plane), [`packages/flagship-mcp`](packages/flagship-mcp) |
| **Track 04: Flagsmith Agent Skills** | `skills-ref`-validated `SKILL.md` (`29` lines, `3,209` chars / `809` `o200k_base` tokens; `provision.md` `3,007` chars / `758` `o200k_base` on demand), `npm run skill:verify` full CLI lifecycle check (`19/19`), and verified `complete(control)` vs `flag disable`/`pause` kill-switch rule. Separate figures (`o200k_base` CLI output vs Antigravity `transcript.jsonl`): `26,477` uncached input / `10,268` output tokens across `7` MCP turns (recorded on `2026-11-28`, removed on volume reset) + **74.6% fewer CLI output tokens (`o200k_base`, `1,658 -> 421`, 5 stages, measured with `3` metrics; earlier `77.5%`, `2,037 -> 459` in commit `79a9c9f`)** | `flagsmith-experiment-shipper` + `exp_compact.sh` + `skill:verify` | [`.agents/skills/flagsmith-experiment-shipper`](.agents/skills/flagsmith-experiment-shipper), [`docs/e2e-runs/skill-token-measure.json`](docs/e2e-runs/skill-token-measure.json) |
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

## End-to-End Track-by-Track Proof Matrix

Every question required by the Toggle Wars submission rubric is mapped below directly to live artifacts in this repository:

### Track 1 — Test Something Real (`Experiment #2` Winner & `Experiment #3` Guardrail)
- **Hypothesis:** Replacing static pricing tier cards (`static_tiers`) with an interactive workload-to-cost estimator (`interactive_estimator`) increases `checkout_completed` by at least 20% without increasing `checkout_error`.
- **Flag, Variants & Split:** Multivariate feature `checkout_estimator_flow` (`control`: `static_tiers` · treatment: keyed `interactive_estimator`), 50 / 50 deterministic identity bucketing across `240` simulated identities (`326` events ingested into Flagsmith Postgres `flagsmith_database`).
- **Metrics Tracked:** Goal `Checkout Completed` (`checkout_completed`, `occurrence`, `increase`), Secondary Revenue (`checkout_completed`, `mean`, `increase`), Guardrail `Checkout Validation Error` (`checkout_error`, `occurrence`, `not_increase`).
- **Observed Results:**
  - **Experiment `#2`:** `17.5%` (`21/120`, `5` errors, `$2,079`) -> `49.2%` (`59/120`, `1` error, `$8,791`), **`+181.0%` lift**, **`99.83%` win probability**, **`95% CI [+59.9%, +302.0%]`**, `guardrailClean: true`, rolled out to `interactive_estimator` after Gate #2 approval.
  - **Experiment `#3` (`checkout_guardrail_probe`):** `19.8%` (`24/121`) -> `29.4%` (`35/119`, `+48.3%` lift), while `checkout_error` spiked from `7.4%` (`9/121`) to `26.1%` (`31/119`, `+250.2%`) -> tripped `guardrail_tripped` -> forced `rollout_decision: "control"` and verified `safe_baseline`.
- **Visual & CLI Proof:** [`docs/media/experiment-results.png`](docs/media/experiment-results.png) · [`docs/media/autopilot-guardrail-rollback.png`](docs/media/autopilot-guardrail-rollback.png) · [`docs/media/full-terminal-proof.png`](docs/media/full-terminal-proof.png)

### Track 2 — AI Agents and Feature Flags (`@flagship/mcp` + Control Plane)
- **How the Agent Integrates:** Combines **14-tool stdio MCP server** (`@flagship/mcp`), Flagsmith Management REST API, and Flagsmith CLI v2.
- **Human-in-the-Loop Gate:** Any mutating tool call (`flagsmith_execute_approved_plan`, `flagsmith_complete_experiment`, `flagsmith_pause_experiment`, `flagsmith_update_experiment_rollout`) fails closed with `HTTP 403 APPROVAL_REQUIRED` unless a human signs off in `/autopilot` or `npm run approve -- --id <proposalId>` (Gate #1 before provisioning, Gate #2 before completion/rollout).
- **Time Saved & Tested Agents:** Compresses `16` manual UI/REST/editor actions down to **`2` human approval sign-offs**; live-tested with Control Plane planner **`gemini-3-flash-preview`** and **`MCP agent: Antigravity, model gemini-4-hydrogen`** (`docs/MCP_AGENT_RUN.md`).
- **Visual Proof:** [`docs/media/autopilot-hitl-flow.gif`](docs/media/autopilot-hitl-flow.gif) · [`docs/media/autopilot-hitl-gate.png`](docs/media/autopilot-hitl-gate.png)

### Track 3 — Build on Open Source Flagsmith (`2.295.2` Docker + 3 MIT Packages)
- **Self-Hosted Infrastructure:** Runs pinned `docker.flagsmith.com/flagsmith/flagsmith:2.295.2` (API + Task Processor) backed by `postgres:15.5-alpine` (`EXPERIMENTATION_ENABLED=true`, `USE_POSTGRES_FOR_ANALYTICS=true`) via [`infra/docker-compose.yml`](infra/docker-compose.yml).
- **Three Reusable MIT Packages:**
  1. **`@flagship/mcp`** ([`packages/flagship-mcp`](packages/flagship-mcp)) — 14 approval-gated experiment lifecycle MCP tools (`.mcp.json`), Postgres `:8000/api/` & ClickHouse `:8080/` compatible.
  2. **`@flagship/exp-client`** ([`packages/flagsmith-exp-client`](packages/flagsmith-exp-client)) — Zod-validated Flagsmith API wrapper + Bayesian/SRM/sparse-baseline (`z >= 1.96`) guardrail evaluator.
  3. **`@flagship/inspector`** ([`packages/flagship-inspector`](packages/flagship-inspector)) — Drop-in `<FlagShipInspector />` React DevTools drawer showing bucketing, `$flag_exposure`, conversion/error events, and `flushEvents()`.
- **Developer Reuse:** `npm install && npm run demo` reproduces the full stack locally; `npm run smoke:consumer` packs all 3 `.tgz` tarballs and verifies clean external installation (`14` MCP tools).
- **Visual Proof:** [`docs/media/cli-docker-health.png`](docs/media/cli-docker-health.png) · [`docs/media/workbench-inspector.png`](docs/media/workbench-inspector.png)

### Track 4 — Flagsmith Agent Skills (`flagsmith-experiment-shipper`)
- **End-to-End CLI Workflow (`SKILL.md` `29` lines / `809` `o200k_base` tokens):** Automates `exp_compact.sh warehouse` -> `features` -> `metrics` -> `flagsmith feature create` / `variant add` -> `experiment-metrics/` -> `/experiments/` -> `start/` -> `exp_compact.sh eval` -> human dry-run gate -> `complete` -> `exp_compact.sh verify` -> `flagsmith feature update --archive`.
- **Production Safety:** Pre-populates rollback commands before starting, requires explicit human confirmation, and enforces `complete` with `{"rollout_decision":"control"}` instead of `flag disable` during active splits (preserving safe emergency revert).
- **Token Count for Demo Run (`o200k_base`):** **`421` compact tokens** across the 5-stage CLI workflow (down from `1,658` raw tokens = **`74.6%` reduction**, [`docs/e2e-runs/skill-token-measure.json`](docs/e2e-runs/skill-token-measure.json)), passing all **`19/19`** assertions in `npm run skill:verify`.
- **Visual Proof:** [`docs/media/cli-compact-verify.png`](docs/media/cli-compact-verify.png) · [`docs/media/cli-rollback-proof.png`](docs/media/cli-rollback-proof.png) · [`docs/media/cli-verification-flow.gif`](docs/media/cli-verification-flow.gif)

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
| **Submission, Script & Sync** | Track 01–04 blurbs, copy-paste form fields, reconciled 2:30 script, video kit (`narration.txt` / `captions.srt`) & sync checker | [`docs/SUBMISSION.md`](docs/SUBMISSION.md) · [`docs/SUBMISSION_FORM.md`](docs/SUBMISSION_FORM.md) · [`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md) · [`docs/VIDEO_KIT.md`](docs/VIDEO_KIT.md) · [`scripts/sync_docs.mjs`](scripts/sync_docs.mjs) |
| **Self-Hosted Docker Stack** | Pinned Flagsmith `2.295.2` (`8000` / `8001`) + Postgres `15.5-alpine` | [`infra/docker-compose.yml`](infra/docker-compose.yml) |
| **Extended MCP Server** | Standalone 14-tool MCP package + ClickHouse/Postgres install docs | [`packages/flagship-mcp/README.md`](packages/flagship-mcp/README.md) |
| **Agent Autonomy Policy** | 14-tool read/mutating audit, `APPROVAL_REQUIRED` boundaries & throttle rules | [`docs/AGENT_AUTONOMY.md`](docs/AGENT_AUTONOMY.md) |
| **React Inspector Plugin** | Standalone `<FlagShipInspector />` DevTools package + install docs | [`packages/flagship-inspector/README.md`](packages/flagship-inspector/README.md) |
| **Track 04 Agent Skill** | Spec-compliant `SKILL.md` (`29` lines, `3,209` chars) + `provision.md` (`3,007` chars) + `exp_compact.sh` | [`.agents/skills/flagsmith-experiment-shipper/SKILL.md`](.agents/skills/flagsmith-experiment-shipper/SKILL.md) |
| **Live E2E & Token Proof** | 10-path live E2E JSON, 5-stage CLI proxy & `o200k_base` JSONs & cleanup diff | [`docs/e2e-runs/latest-e2e.json`](docs/e2e-runs/latest-e2e.json) · [`skill-token-measure.json`](docs/e2e-runs/skill-token-measure.json) · [`skill-token-benchmark.json`](docs/e2e-runs/skill-token-benchmark.json) · [`cleanup-pr.diff`](docs/e2e-runs/cleanup-pr.diff) |

## All Live Terminal & CLI Verification Proofs

Every command shown in the demo video and submission scorecard was executed directly against our running local Docker Flagsmith `2.295.2` + Control Plane (`:4041`) + Web (`:5173`) stack:

<p align="center">
  <img src="docs/media/full-terminal-proof.png" alt="FlagShip Complete Live Terminal Verification Output (Docker, Flagsmith CLI v2 Eval #2 & #3, Token Measure 421, 19/19 Skill Verify, 13/13 Tests, 14 MCP Tools, 0 Sync Mismatches)" width="940" />
</p>

<table>
  <tr>
    <td width="33%"><strong>Docker & Endpoint Health</strong><br/><img src="docs/media/cli-docker-health.png" alt="Docker Compose PS and Curl Health" /></td>
    <td width="33%"><strong>Track 04 <code>exp_compact.sh</code> & <code>19/19</code> Verify</strong><br/><img src="docs/media/cli-compact-verify.png" alt="CLI Token Reduction 1658 to 421 and 19/19 Verify" /></td>
    <td width="33%"><strong><code>flag disable</code> vs <code>complete("control")</code> Proof</strong><br/><img src="docs/media/cli-rollback-proof.png" alt="Running Experiment Rollback Proof" /></td>
  </tr>
</table>

| Command Executed | Verified Live Result | Purpose |
| :--- | :--- | :--- |
| `docker compose -f infra/docker-compose.yml ps` | 3/3 containers `Up (healthy)` (`flagsmith_flagsmith_postgres`, `infra-flagsmith-1`, `infra-flagsmith-task-processor-1`) | Pinned `2.295.2` + Postgres `15.5` self-hosted stack |
| `curl -s :8000/health/liveness/ && :4041/health && :5173/` | `:8000` `{"status":"ok"}` · `:4041` `warehouseConnected:true` (`991` events) · `:5173` HTTP `200` | All services live and wired to `flagsmith_database` |
| `sh .agents/skills/flagsmith-experiment-shipper/scripts/exp_compact.sh eval <ENV_KEY> 2` | `verdict=ready_to_ship` · `240` identities (`120`/`120`) · `99.83%` win prob · `+181.0%` lift | Track 1 Bayesian winner verification via Flagsmith CLI v2 |
| `sh .agents/skills/flagsmith-experiment-shipper/scripts/exp_compact.sh eval <ENV_KEY> 3` | `verdict=guardrail_tripped` · `checkout_error` `+250.2%` · `rollout_decision="control"` | Track 1/2 automatic guardrail override verification |
| `node scripts/measure_tokens.mjs` | `1,658 -> 421` `o200k_base` CLI tokens (**`74.6%` reduction**) | Track 4 CLI context compaction proof |
| `npm run skill:verify` | **`19/19` `PASS`** (`1_env_create` .. `17b_cleanup_env`, exit `0`) | Full sandboxed Flagsmith CLI v2 lifecycle test |
| `npm run build && npm test` | All 5 workspaces compiled · **`13/13` tests PASS** (`6` + `3` + `2` + `2`, `0` failed) | Offline schema, HITL gate, evaluator & skill contract suite |
| `npm run smoke:consumer` | 3 MIT `.tgz` packages installed cleanly · **`14` MCP stdio tools verified** | Track 3 external consumer installation smoke test |
| `npm run sync-docs` | **`ALL DOCS MATCH JSON EVIDENCE (0 mismatches)`** | Guarantees zero numeric/doc drift |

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
| **Vite + React + Motion** | `@flagship/web` (`Newsreader`, `Geist`, `JetBrains Mono`) serving Overview (`/`), Checkout Workbench (`/workbench`), Results (`/experiment`), Autopilot (`/autopilot`), Verified (`/verified`), and Docs (`/docs`) on port **5173**, proxying `/api/control` -> `:4041` |
| **Gemini / Anthropic / OpenAI** | Hypothesis planner: tested live with Gemini (`gemini-3-flash-preview` in E2E); Claude/OpenAI adapters present in [`planner.ts`](apps/control-plane/src/planner.ts#L113-L157) (not live-tested); `deterministic-ast` offline fallback |

## Prerequisites

- **Node.js 22+** (or 20.19+) and **npm 10+**
- **Docker** with **Docker Compose v2** (ports `8000` and `8001` free; only needed for local live runs, not Tier A `npm test`)
- **Ports free:** `8000` (Flagsmith UI & API), `8001` (Flagsmith Task Processor), `4041` (FlagShip Control Plane), `5173` (FlagShip Web UI)
- **Flagsmith CLI v2 (`flagsmith` or `flagsmith-cli`)** — required for `npm run test:e2e` Step 9 and `npm run skill:verify` (`bootstrap` detects an installed binary on `PATH`/`~/go/bin` and writes `flagsmith.json`, it does not install it):
  - macOS / Homebrew: `brew install Flagsmith/tap/flagsmith`
  - Go: `go install github.com/Flagsmith/flagsmith-cli/v2@latest`
  - Windows PowerShell: `irm https://raw.githubusercontent.com/Flagsmith/flagsmith-cli/main/install.ps1 | iex`
- **`bash` and `jq`** — required for `exp_compact.sh` (`npm run skill:verify`; built into macOS/Linux, Git Bash + `jq` on Windows)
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

- System Overview & Landing Page: `http://localhost:5173/` (alias `/welcome`)
- Checkout Workbench (Live Browser SDK): `http://localhost:5173/workbench`
- Hypothesis & Results (Bayesian Proof): `http://localhost:5173/experiment`
- HITL Autopilot & Guardrails (Track 02): `http://localhost:5173/autopilot`
- Judge Scorecard & E2E Evidence (Verified): `http://localhost:5173/verified`
- Documentation & API Guide: `http://localhost:5173/docs`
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

## For judges

You can evaluate FlagShip at three depths depending on how much time and local tooling you want to run:

### 1. Instant inspection (0 setup — browser only)
- **Live static replay:** Open [`https://toufiqfarhan0.github.io/flagsmith-hack/`](https://toufiqfarhan0.github.io/flagsmith-hack/) and inspect all five views: `/` (**Checkout Workbench**), `/experiment` (**Hypothesis & Results**), `/autopilot` (**Autopilot & Guardrails**), `/verified` (**Verified Proof**), and `/welcome` (**Overview**). A top banner explicitly labels the replay state (`Static replay of a recorded run on self-hosted Flagsmith 2.295.2 - not live`), and zero secrets exist in the static bundle.

### 2. Fast offline & package verification (`~30 seconds`, Node 20+ only, no Docker)
```bash
npm install
npm run build                  # Compiles all 5 workspace packages & apps
npm test                       # 13/13 unit & Track 04 skill contract tests
npm run smoke:consumer         # Packs npm tarballs, installs into isolated temp dir & verifies 14 MCP tools
npm run sync-docs              # Proves README.md, SUBMISSION.md & DEMO_SCRIPT.md match committed JSON (0 mismatches)
```

### 3. Full live Docker + all servers + 10-path E2E (`~2 minutes`)
Verify the full stack running locally across **all 5 services**:

| Service | Command / Container | Port | Health Check |
| :--- | :--- | :--- | :--- |
| **PostgreSQL 15.5** | `flagship_flagsmith_postgres` (`infra/docker-compose.yml`) | `5432` (internal) | `pg_isready` (`docker ps`) |
| **Flagsmith Engine (`2.295.2`)** | `infra-flagsmith-1` | `8000` | `http://localhost:8000/health/liveness/` (`200`) |
| **Flagsmith Task Processor** | `infra-flagsmith-task-processor-1` | `8001` | Evaluates exposures & Bayesian stats |
| **FlagShip Control Plane** | `@flagship/control-plane` (`npm run dev`) | `4041` | `http://localhost:4041/health` (`200`) |
| **FlagShip Web UI** | `@flagship/web` (`npm run dev`) | `5173` | `http://localhost:5173/` (`200`) |

```bash
# Terminal 1 — Build packages, start all Docker containers (:8000/:8001/Postgres), bootstrap keys/warehouse, seed, and launch :4041 + :5173
npm install
npm run build
npm run demo -- --seed

# Terminal 2 — Confirm every server responds, then run the 10-path live E2E & 19-step Track 04 CLI lifecycle check
curl -s http://localhost:8000/health/liveness/
curl -s http://localhost:4041/health
npm run test:e2e -- --no-write     # Runs all 10 live paths (keep --no-write to preserve synced #2/#3 docs)
npm run skill:verify               # 19-step throwaway CLI lifecycle verification (requires flagsmith CLI v2, bash, jq)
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
| **10 / 10** | Live Docker Flagsmith E2E paths | `10/10` E2E paths passed on `2026-11-28` from a wiped volume against pinned Flagsmith `2.295.2`, `deterministic-ast` / `gemini` plan + 403 block, Winner Rollout (`#2`), Guardrail Rollback (`#3`), MCP stdio, Vite proxy |
| **+181.0% / 99.83%** | Simulated cohort Bayesian result (Exp `#2`) | `17.5% -> 49.2%` conversion rate across 240 simulated identities (`326` events, `0` quarantined). The injected effect size is deliberately large so a 240-identity cohort clears Flagsmith's sample floors (`50` identities / `5` conversions per arm); it demonstrates the pipeline, not a real-world lift. |
| **403 -> Rollback** | Unapproved write block + live guardrail trip (`#3`) | Agents cannot write without human `approval_id`; `aggressive_prefetch` (`19.8% -> 29.4%` conv, `+48.3%`) spiked errors (`7.4% -> 26.1%`, `+250.2%`) -> `guardrail_tripped` -> `control` |
| **`MCP agent: Antigravity, model gemini-4-hydrogen`: `26,477` in / `10,268` out** · **74.6% fewer CLI output tokens (`o200k_base`, `1,658 -> 421`, 3 metrics)** | Dated MCP run (`2026-11-28`) + CLI output payload + skill size | Separate figures (never blended): `7` live `@flagship/mcp` turns in [`MCP_AGENT_RUN.md`](docs/MCP_AGENT_RUN.md) logged `26,477` uncached input / `10,268` output tokens (`279,506–301,129` cached context; removed when volume reset); `SKILL.md` load cost `3,209` chars (`809` `o200k_base`), `provision.md` `3,007` chars (`758` on demand); 5-step `exp_compact.sh`: `1,658 -> 421` `o200k_base` tokens (`74.6%`, measured with `3` metrics; earlier `77.5%`, `2,037 -> 459` in commit `79a9c9f`; [methodology](#methodology)) |

Reproduce from a clean machine or clean Docker volume:

```bash
npm run build                                                   # Compile all workspace packages
npm run infra:reset && npm run demo -- --prepare-only --seed   # Clean volume -> bootstrap -> seed Gate #2 proposal
npm test                                                        # 13/13 unit & Track 04 spec checks
npm run dev                                                     # In terminal 1: Control Plane (:4041) & Vite UI (:5173)
npm run test:e2e -- --no-write                                  # In terminal 2: all 10 live paths without overwriting frozen JSON
npm run skill:verify                                            # 19-step throwaway CLI lifecycle verification
npm run sync-docs                                               # Verify docs match committed JSON artifacts (0 mismatches)
```

### The failure and guardrail FlagShip catches

Everything below comes directly from live runs against pinned local Docker Flagsmith (`2.295.2` on `http://localhost:8000`) documented in [`docs/e2e-runs/latest-e2e.json`](docs/e2e-runs/latest-e2e.json):

```text
BLOCKED — HITL Guard & Guardrail Harm Override

  Gate #1 (Unapproved Plan Execute)      HTTP 403 APPROVAL_REQUIRED  (Flagsmith untouched)
  Experiment #3 (Guardrail Probe)        feature = checkout_guardrail_probe
  Conversion Rate (checkout_completed)   control=19.8% (24/121) | aggressive_prefetch=29.4% (35/119) (+48.3%, 91.9% win prob)
  Error Rate (checkout_error guardrail)  control=7.4% (9/121)   | aggressive_prefetch=26.1% (31/119) (+250.2% spike, not_increase)
  Bayesian Verdict                       guardrail_tripped -> recommend "control"
  Post-Rollback Fresh SDK Check          safe_baseline (100% rollback verified)
```

```text
VERIFIED — Experiment #2 Winner Shipped After Human Approval

  Experiment #2                          feature = checkout_estimator_flow (simulated 240-identity cohort)
  Cohorts Simulated (@flagsmith/node)    control=17.5% (21/120, 5 err, $2079) | interactive_estimator=49.2% (59/120, 1 err, $8791)
  Bayesian Inference (Flagsmith)         lift = +181.0% | 95% CI = [+59.9%, +302.0%] | win_prob = 99.83%
  Guardrail Metric                       guardrailClean = true | quarantinedIdentities = 0
  Gate #2 Completion Decision            rollout_decision = variant (100% winner verified across 5 fresh IDs)
  Stale-Flag Cleanup Diff                generated against apps/web/src/components/CheckoutLab.tsx
```

**Read those two blocks in order:**

**Blocked is two hard safety stops.** Executing a proposed plan without human sign-off raises `ApprovalRequiredError` (`HTTP 403`) before touching Flagsmith. And on Experiment `#3`, `aggressive_prefetch` showed a higher conversion rate (`29.4%` vs `19.8%`, `+48.3%` lift), while the error rate jumped from `7.4%` to `26.1%` (`+250.2%`). FlagShip's guardrail tripped `guardrail_tripped`, routing the recommendation to `rollout_decision: "control"` and verifying `safe_baseline` afterward.

**Verified is the guarded rollout on Experiment `#2`.** Using a simulated 240-identity cohort (`enableEvents: true`, `326` ingested events), `checkout_estimator_flow` cleared sample floors (`>= 50` identities, `>= 5` conversions per arm), kept `guardrailClean: true`, hit `99.83%` win probability (`95% CI [+59.9%, +302.0%]`), required Gate #2 approval, and generated [`docs/e2e-runs/cleanup-pr.diff`](docs/e2e-runs/cleanup-pr.diff).

### How this meets the brief

Toggle Wars evaluates **Use of Flagsmith**, **Impact**, **Creativity**, and **Demo quality** alongside Tracks `02`, `04`, `03`, and `01`:

- **Use of Flagsmith (Track 01 + engine depth):** Self-hosted Flagsmith `2.295.2` (`EXPERIMENTATION_ENABLED=true`, Postgres `flagsmith_database`) evaluates keyed multivariate flags (`checkout_estimator_flow`, `checkout_guardrail_probe`), ingests real `@flagsmith/flagsmith` and `@flagsmith/nodejs` `$flag_exposure` + conversion/error events via `/api/`, computes Bayesian credible intervals, and ships winners on the same flag.
- **Safety & Guardrails (Track 02):** Dual human gates enforce `HTTP 403 APPROVAL_REQUIRED` before any Flagsmith mutation across both HTTP Control Plane and 14-tool `@flagship/mcp` stdio server, while `evaluateExperimentHealth` pairs Bayesian harm checks with a sparse `< 5`-error two-proportion z-test fallback (`z >= 1.96`).
- **Reusable Open Source & Reproducibility (Track 03):** Ships MIT packages (`@flagship/mcp`, `@flagship/exp-client`, `@flagship/inspector`) tested from packed `.tgz` tarballs (`npm run smoke:consumer`), plus `infra/docker-compose.yml` (`npm run demo`) and live [`/verified`](apps/web/src/components/VerifiedView.tsx) scorecard.
- **Agent CLI Efficiency & Rollback Finding (Track 04):** [`flagsmith-experiment-shipper`](.agents/skills/flagsmith-experiment-shipper/SKILL.md) encodes the verified Flagsmith `2.295.2` segment-override rollback rule (`complete` `"control"` vs `flag disable`/`pause`) and compresses CLI JSON (`74.6%` fewer `o200k_base` output tokens, measured with `3` metrics).

### How the live experiment and guardrail regression were produced

- **Live Docker verification:** Verified against pinned `docker.flagsmith.com/flagsmith/flagsmith:2.295.2` + `postgres:15.5-alpine` containers (`10/10` E2E paths passed on `2026-11-28` from a wiped volume via `npm run infra:reset && npm run demo -- --prepare-only --seed`, `Experiment #2` + `Experiment #3`) plus `19/19` CLI steps in `npm run skill:verify`.
- **Deterministic simulated cohorts (explicitly labeled):** [`runSdkTrafficSimulation`](apps/control-plane/src/simulator.ts#L39) hashes identity IDs deterministically via SHA-256 with a deliberately large injected effect size to exercise real `@flagsmith/nodejs` flag evaluation and Postgres ingestion cleanly. All Bayesian numbers above come from those deterministic simulated cohorts; real interactive visitor events also fire on `/` via `@flagsmith/flagsmith@12.6.0`.

### Honesty and limitations

- **What we learned (running-experiment rollback):** Reproduced on a throwaway flag on Flagsmith `2.295.2`: during a running experiment, `flagsmith flag disable` (exits `0`, sets base `State: off`) and `pause` both do **not** stop serving the variant (`SPLIT` continues serving it via the experiment segment override); only `POST .../complete/` with `{"rollout_decision":"control"}` stops serving it. No claims beyond that test.
- **Simulated cohort lift:** Reported conversion lift (`+181.0%`, `99.83%` win prob) reflects a deterministic simulated cohort with a deliberately large injected effect size so a 240-identity cohort clears Flagsmith's sample floors (`50` identities / `5` conversions per arm); it demonstrates the pipeline, not a real-world lift.
- **Planner adapters & Chrome UI:** Control Plane planner: `gemini-3-flash-preview via the Gemini API (live-tested)` (Anthropic and OpenAI adapters exist in [`planner.ts`](apps/control-plane/src/planner.ts#L113-L157), not live-tested; `deterministic-ast` acts as offline fallback when unkeyed). Live Vite routes & proxy endpoints were verified via HTTP in Path 10 (`liveUiProxyVerified: true`) and headless Chromium UI checks across all 5 routes (`/welcome`, `/`, `/experiment`, `/autopilot`, `/verified`).
- **Dated `@flagship/mcp` run (`MCP agent: Antigravity, model gemini-4-hydrogen`):** Recorded on `2026-11-28` in [`docs/MCP_AGENT_RUN.md`](docs/MCP_AGENT_RUN.md) and [`docs/claude-code-transcript-2026-11-28-redacted.md`](docs/claude-code-transcript-2026-11-28-redacted.md) (provisioned `claude_mcp_checkout_cta` -> `APPROVAL_REQUIRED` -> Human Approve -> Experiment `#5` `running`; that experiment was removed when the volume was reset for the final clean run). Antigravity UI exposes rolling quota % rather than dollar `/cost`; per-turn telemetry comes from `transcript.jsonl` (`26,477` uncached input, `10,268` output, `279,506–301,129` cache reads across the `7` live turns).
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

1. **Checkout Workbench (`/workbench` — [`CheckoutLab.tsx`](apps/web/src/components/CheckoutLab.tsx)):** Renders **DevFlow Cloud Compute** checkout (`static_tiers` control vs `interactive_estimator`), fires `$flag_exposure` via `getExperimentFlag('checkout_estimator_flow')`, logs `checkout_completed` / `checkout_error`, and mounts `<FlagShipInspector />`.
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

### What happens when guardrails trip or Flagsmith rate-limits

- **Unapproved write attempts (`403 APPROVAL_REQUIRED`):** Both Control Plane endpoints and `@flagship/mcp` mutating tools fail closed via [`ApprovalRequiredError`](packages/flagship-mcp/src/approvals.ts#L83-L97) before any Flagsmith REST call runs.
- **Guardrail spike on winning conversion (`guardrail_tripped`):** When `checkout_error` rises materially (`>= 85%` Bayesian harm probability or sparse `< 5`-error z-test `z >= 1.96`), FlagShip blocks winner promotion and proposes `complete` with `rollout_decision: "control"` — removing the Flagsmith segment override rather than calling `flag disable` or `pause`.
- **Sample floors & SRM mismatch:** Under `50` identities or `5` conversions per arm -> `collecting_data` (`recommendedDecision: null`). When `totalExposures >= 100` and `srm_p_value < 0.01` -> `srm_warning` halts rollout proposals.
- **Flagsmith 5-minute refresh cooldown (`HTTP 429`):** [`refreshExposures` / `refreshResults`](packages/flagsmith-exp-client/src/client.ts#L312-L340) catch `429` cleanly and return `{ accepted: false, throttled: true }`, letting `/autopilot` and MCP diagnose tools inspect computed results without failing.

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
- **MCP session telemetry (`MCP agent: Antigravity, model gemini-4-hydrogen`, `transcript.jsonl`):** `26,477` uncached input / `10,268` output tokens across `7` live `@flagship/mcp` turns (`279,506–301,129` cached context; recorded on `2026-11-28`, removed when the volume was reset for the final clean run; Antigravity UI tracks rolling quota % rather than `/cost`) — recorded in [`docs/MCP_AGENT_RUN.md`](docs/MCP_AGENT_RUN.md), separate from skill size and CLI payload metrics.
- **Headline CLI output payload metric:** **`74.6%` fewer CLI output tokens (`o200k_base`, `1,658 -> 421`, 5 stages, measured with `3` metrics)** — second data point from git history: **`77.5%`** (`2,037 -> 459` `o200k_base` tokens in commit `79a9c9f`); `o200k_base` tokenizer, per-run CLI output only; excludes agent reasoning.

#### Methodology

Two measurement files record the 5-stage `exp_compact.sh` CLI payload benchmark against Experiment `#2` (`3` metrics in the environment), kept separate from the `SKILL.md` load cost (`809` `o200k_base` tokens) and from earlier commit `79a9c9f` (`77.5%`, `2,037 -> 459` `o200k_base` tokens):

1. **Primary real-tokenizer measurement ([`docs/e2e-runs/skill-token-measure.json`](docs/e2e-runs/skill-token-measure.json)):** Read-only `exp_compact.sh` vs raw Flagsmith API GETs on live Experiment `#2` (measured with `3` metrics) counted with `gpt-tokenizer` (`o200k_base`): **`1,658 -> 421` `o200k_base` tokens (`74.6%`)** across the 5 stages (`95 -> 19`, `207 -> 58`, `408 -> 55`, `897 -> 278`, `51 -> 11`), or `5,715 -> 1,308` characters.
2. **Live E2E `chars ÷ 4` proxy ([`docs/e2e-runs/skill-token-benchmark.json`](docs/e2e-runs/skill-token-benchmark.json)):** `npm run test:e2e` payload snapshot on Experiment `#2` using `ceil(chars / 4)` (`5,715 -> 1,308` chars, `~1,431 -> ~328` est. tokens, `1,103` saved):

| Workflow Stage | Without Skill (Raw CLI) | With `exp_compact.sh` (`--jq`) | `chars ÷ 4` Proxy (Raw -> Compact) | Chars Reduction |
| :--- | :--- | :--- | :--- | :--- |
| `1_warehouse_check` | 318 chars | 62 chars | 80 -> 16 | 80.5% |
| `2_idempotency_features` | 753 chars | 224 chars | 189 -> 56 | 70.3% |
| `3_idempotency_metrics` | 1,576 chars | 188 chars | 394 -> 47 | 88.1% |
| `4_experiment_eval_and_results` | 2,901 chars | 786 chars | 726 -> 197 | 72.9% |
| `5_post_rollout_verify` | 167 chars | 48 chars | 42 -> 12 | 71.3% |
| **5-Step Live E2E Total** | **5,715 chars** | **1,308 chars** | **~1,431 -> ~328 est. tokens** (`1,103` saved) | **77.1%** |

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

Implemented in [`apps/web`](apps/web) and proxied in [`apps/web/vite.config.ts`](apps/web/vite.config.ts) with an editorial borderless tonal system (`#fbf9f3` warm canvas, `#000000` dark telemetry surfaces, `#c7f337` lime accent) across a unified header, clickable `FlagShip — Flagsmith Experimentation OS` brand link to `/`, and `32×32` dark Operator Session popover:

| Surface / Route | Component | Responsibility |
| :--- | :--- | :--- |
| `/` (alias `/welcome`) | [`WelcomeView.tsx`](apps/web/src/components/WelcomeView.tsx) | Default landing overview showcase with live-synced Bayesian lift card, recorded SDK tap, 4-step HITL gateway map, 2×2 Precision Instrument Route cards, and `OPERATIONAL DOCTRINE` footer |
| `/workbench` | [`CheckoutLab.tsx`](apps/web/src/components/CheckoutLab.tsx) | Live **DevFlow Cloud Compute** checkout (`static_tiers` vs `interactive_estimator` individual estimators + control fallback strip), validation error triggers, and full-width docked `<FlagShipInspector />` |
| `/experiment` | [`ExperimentExplainer.tsx`](apps/web/src/components/ExperimentExplainer.tsx) | Plain-English Track 01 summary (Hypothesis, Setup, Result, CI whisker plot, Decision rule, Guardrail proof — labeled simulated cohort) |
| `/autopilot` | [`AutopilotUI.tsx`](apps/web/src/components/AutopilotUI.tsx) | Hypothesis planning (`planner: gemini` / `deterministic-ast`), HITL queue (`Test HITL Block (403)`, Approve/Reject, dark `PATCH PREVIEW` diffs, primary rollback + GitOps cleanup panel), experiment selector, 95% CI table, simulation controls, audit log |
| `/verified` | [`VerifiedView.tsx`](apps/web/src/components/VerifiedView.tsx) | Judge scorecard displaying Control Plane + Postgres health, live-synced multi-track rubric proof, `Continuous Telemetry Verification Wave`, and copy/downloadable [`e2e-summary.json`](apps/web/public/e2e-summary.json) |
| `/docs` | [`DocsView.tsx`](apps/web/src/components/DocsView.tsx) | Architecture quickstart, Org `1` & Management API guide, Track 03 packages & 14-tool MCP spec, Track 04 Skill telemetry, and official resources |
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

Committed machine-verified artifacts (`10/10` E2E paths passed on `2026-11-28` from a wiped volume against pinned Flagsmith `2.295.2`):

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
# Tier A: Fast unit, contract, and tarball smoke tests (no Docker or CLI v2 required; runs in GitHub Actions CI)
npm test
npm run smoke:consumer

# Tier B: Full 10-path live E2E + Track 04 CLI lifecycle (requires Docker, Flagsmith CLI v2, bash, jq)
npm install
npm run build
npm run demo -- --prepare-only   # Starts Docker (:8000/:8001), creates project/warehouse/.env.local & flagsmith.json
# Optional (in another terminal) if verifying Path 10 live Vite/Control Plane proxy checks: npm run dev
npm run test:e2e                 # Runs all 10 live paths & writes docs/e2e-runs/*.json (add -- --no-write to keep frozen JSON intact)
npm run skill:verify             # Runs 19-step throwaway CLI lifecycle verification and cleans up after itself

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

## Flagsmith Feedback & Upstream Lessons Learned

**What worked smoothly:**
- Flagsmith's Bayesian inference engine (`chance_to_win`, `ci_low`, `ci_high`) and `flagsmith_database` Postgres warehouse worked reliably across 10 full wipe-and-restore E2E runs (`docker.flagsmith.com/flagsmith/flagsmith:2.295.2`).
- `@flagsmith/flagsmith` and `@flagsmith/nodejs` identity hashing and `$flag_exposure` deduplication worked cleanly once `eventsApiUrl` pointed at `http://localhost:8000/api/` and `flushEvents()` / `close()` completed before querying results.
- Flagsmith CLI v2 (`--json --jq`) made zero-dependency shell projection (`exp_compact.sh`) clean and deterministic (`-74.6%` `o200k_base` tokens).

**Three concrete upstream improvements we surfaced while building FlagShip:**
1. **Expose experiment lifecycle mutations in the official Flagsmith MCP server:** In `v2.295.2/mcp/src/flagsmith_mcp/openapi.json`, `start`, `pause`, `complete`, `rollout`, `exposures/refresh`, `results/refresh`, and `warehouse-connections` are omitted; agents must currently drop back to custom wrappers (`@flagship/mcp`) or raw REST calls.
2. **Surface minimum-sample metadata alongside sparse-baseline `inference: null`:** When control errors are `< 5`, upstream returns `inference[variant] = null` without an explicit reason or z-score warning, forcing downstream tools to run their own two-proportion z-test fallback (`z >= 1.96`) so regressions are not silently ignored.
3. **Highlight `flag disable` vs `complete("control")` segment-override precedence prominently in v2.295.2 docs:** Because active experiment splits live in environment segment overrides, running `flag disable` or `pause` during a live test leaves treatment serving unless `complete` with `{"rollout_decision":"control"}` is called.

## Demo video storyboard

Watch the full `2:43` walkthrough on YouTube: **[`https://youtu.be/sTQ1p61NqiQ`](https://youtu.be/sTQ1p61NqiQ)** (word-for-word reference script in [`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md) and [`docs/VIDEO_KIT.md`](docs/VIDEO_KIT.md)):

1. **0:00 – 0:25 (Guardrail Moment):** Show Experiment `#3` (`19.8% -> 29.4%` conversion rate, `+48.3%`; `7.4% -> 26.1%` error rate, `+250.2%` spike) tripping `guardrail_tripped` -> `control`.
2. **0:25 – 0:55 (Live `@flagship/mcp` Run — PRE-RECORD):** Recorded on `2026-11-28` (removed when volume reset for the final clean run): drive `@flagship/mcp` from `MCP agent: Antigravity, model gemini-4-hydrogen` on `claude_mcp_checkout_cta`: `propose` -> `APPROVAL_REQUIRED` -> Human Approve -> start experiment.
3. **0:55 – 1:25 (Bayesian Proof & Cleanup — pre-computed results):** Show Experiment `#2` (`17.5% -> 49.2%`, `+181.0%`, `99.83%` win prob, `guardrailClean=true`) and [`cleanup-pr.diff`](docs/e2e-runs/cleanup-pr.diff).
4. **1:25 – 1:50 (Built on self-hosted Flagsmith: reusable packages):** Show `@flagship/mcp`, `@flagship/exp-client` + sparse-baseline guardrail evaluator, and `<FlagShipInspector />` on `/workbench`; note `infra/docker-compose.yml` is included to reproduce the demo.
5. **1:50 – 2:30 (Track 04 Skill + Close):** Show `SKILL.md` (`29` lines, `3,209` chars / `809` `o200k_base`; `provision.md` `3,007` chars / `758` `o200k_base` on demand), `npm run skill:verify` (`19/19`), running-experiment rollback finding, Antigravity `transcript.jsonl` (`26,477` input / `10,268` output across `7` MCP turns), and **`74.6%` fewer CLI output tokens (`o200k_base`, `1,658 -> 421`, 5 stages, measured with `3` metrics; earlier `77.5%` in commit `79a9c9f`)** (`github.com/toufiqfarhan0/flagsmith-hack`).

## Repository layout

```text
.mcp.json                      Root zero-secret Claude Code / Cursor MCP config for @flagship/mcp
apps/control-plane             Express HITL Autopilot, approval ledger, Bayesian & guardrail evaluator (:4041)
apps/web                       Vite + React Landing Overview (/), Checkout Workbench (/workbench), Results (/experiment), Autopilot (/autopilot), Verified (/verified), Docs (/docs) (:5173)
packages/flagsmith-exp-client  Shared typed Flagsmith Experimentation & Management API client
packages/flagship-mcp          Standalone 14-tool open-source MCP server bridging Flagsmith lifecycle endpoints
packages/flagship-inspector    Standalone drop-in <FlagShipInspector /> React DevTools overlay
infra/                         Pinned self-hosted Flagsmith 2.295.2 docker-compose.yml & env example
scripts/                       demo.mjs, bootstrap.mjs, simulate_traffic.mjs, approve.mjs, sync_docs.mjs, dev.mjs, verify_e2e.mjs, measure_tokens.mjs, skill_verify.mjs, consumer_smoke.mjs, build_pages.mjs
.agents/skills/                Track 04 Agent Skill (flagsmith-experiment-shipper/SKILL.md + exp_compact.sh)
docs/                          SUBMISSION.md, SUBMISSION_FORM.md, DEMO_SCRIPT.md, MCP_AGENT_RUN.md, AGENT_AUTONOMY.md, VIDEO_KIT.md & e2e-runs/ artifacts
tests/                         Shared Track 04 skill spec & workflow tests
LICENSE                        MIT License
env.example                    Environment variable template (copy to .env.local)
```
