# FlagShip Demo Video Script (2:30)

**Freeze procedure before recording:** Do not re-run `npm run test:e2e` or `npm run infra:reset` after final numbers are synced (`npm run sync-docs` exits 0). Experiment `#2` and `#3` results are already computed on pinned Flagsmith `2.295.2`. Do not overwrite frozen JSON evidence before recording.

---

## 0:00 – 0:25 | Guardrail Moment
**On-screen caption:** `TRACK 02 · Guardrail Rollback & 403 Safety Gate`  
**URL / View:** `http://localhost:5173/autopilot` (Experiment `#3`: `checkout_guardrail_probe`)  
**Data source (`docs/e2e-runs/latest-e2e.json`):** `guardrailProbeExperimentId`, `guardrailProbeVerdict`, `guardrailProbeRollbackDecision`, `guardrailProbeStats.{controlIdentities,controlConversions,treatmentIdentities,treatmentConversions,goalLiftPct,controlErrors,treatmentErrors,guardrailLiftPct}`

> **Narration:**  
> "From clean-volume pinned Flagsmith `2.295.2`, FlagShip enforces two hard stops: `403` approval gates, and error guardrails overriding Bayesian wins — even on sparse baselines. On Experiment #3 (`checkout_guardrail_probe`), conversion rose from `19.4%` to `31.0%`, while `checkout_error` surged from `4.0%` to `23.3%` — about `+477.2%` — so FlagShip tripped `guardrail_tripped` and routed back to `control`."

*(54 words)*

---

## 0:25 – 0:55 | Live `@flagship/mcp` Run *(PRE-RECORD — Antigravity (`gemini-4-hydrogen`) + UI Approval)*
**On-screen caption:** `TRACK 02 · @flagship/mcp (Antigravity, model gemini-4-hydrogen)`  
**URL / View:** Antigravity `@flagship/mcp` session (`docs/MCP_AGENT_RUN.md`) side-by-side with `http://localhost:5173/autopilot` (`plannerMode` badge) and `http://localhost:8000`  
**Data source:** Live MCP run (`docs/claude-code-transcript-2026-11-28-redacted.md`) on NEW flag `claude_mcp_checkout_cta`; `APPROVAL_REQUIRED` block; `Flagsmith/flagsmith` `v2.295.2` `openapi.json`

> **Narration:**  
> "Flagsmith's `v2.295.2` MCP spec omits experiment lifecycle actions. Using `@flagship/mcp` from Antigravity (`gemini-4-hydrogen`), `flagsmith_propose_experiment_plan` queues `prop_af2c2e8d86` on `claude_mcp_checkout_cta`. Unapproved `flagsmith_execute_approved_plan` fails closed with `APPROVAL_REQUIRED` (`Human approval required before mutating Flagsmith`). After Human Approve in `/autopilot` and `flagsmith_get_approval_status`, `flagsmith_execute_approved_plan` starts live Experiment `#5`."

*(42 words)*

---

## 0:55 – 1:25 | Live Experiment, Bayesian Proof & Cleanup *(pre-computed results)*
**On-screen caption:** `TRACK 01 · Live SDK, Bayesian Results & Cleanup PR`  
**URL / View:** `http://localhost:5173/`, `http://localhost:5173/verified`, `docs/e2e-runs/cleanup-pr.diff`  
**Data source (`docs/e2e-runs/latest-e2e.json`):** `experimentId`, `featureName`, `totalIdentitiesSimulated`, `warehouseEventsIngested`, `liftPct`, `winProbability`, `credibleInterval95`, `quarantinedIdentities`, `guardrailClean`, `completedRolloutDecision`, `experimentStats.{controlIdentities,controlConversions,treatmentIdentities,treatmentConversions}`

> **Narration:**  
> "In DevFlow checkout (`@flagsmith/flagsmith`), `checkout_estimator_flow` splits traffic 50/50 between `static_tiers` and keyed `interactive_estimator`, tracking `checkout_completed` and `checkout_error`. Across `240` simulated identities (`335` events) with a large injected effect size, Experiment #2 lifted conversion rate from `20.4%` to `52.8%` (about `+159.2%` lift, `99.86%` win probability, `95% CI [+55.0%, +263.4%]`), clean guardrails, emitting `cleanup-pr.diff` after Gate #2."

*(55 words)*

---

## 1:25 – 1:50 | Built on self-hosted Flagsmith: reusable packages
**On-screen caption:** `TRACK 03 · Reusable Packages Built on Flagsmith 2.295.2`  
**URL / View:** `packages/flagship-mcp/README.md`, `packages/flagsmith-exp-client`, `http://localhost:5173/` (`<FlagShipInspector />`), `infra/docker-compose.yml`  
**Data source (`docs/e2e-runs/latest-e2e.json` & `infra/docker-compose.yml`):** `flagsmithVersion` (`2.295.2`), open-source packages (`@flagship/mcp`, `@flagship/exp-client`, `@flagship/inspector`)

> **Narration:**  
> "Built on pinned Flagsmith `2.295.2`, FlagShip ships reusable open-source packages: `@flagship/mcp` adds approval-gated lifecycle tools, `@flagship/exp-client` runs sample-floor, SRM, and sparse-baseline guardrail checks, and `<FlagShipInspector />` streams live bucketing, `$flag_exposure`, and `flushEvents()` for Postgres `:8000/api/` or ClickHouse `:8080/`. `infra/docker-compose.yml` and `npm run demo` are included so judges can reproduce everything cleanly."

*(51 words)*

---

## 1:50 – 2:20 | Track 04 Skill & Safety Finding
**On-screen caption:** `TRACK 04 · agentskills.io Skill & Rollback Safety`  
**URL / View:** `.agents/skills/flagsmith-experiment-shipper/SKILL.md`, `exp_compact.sh`, `docs/e2e-runs/skill-token-measure.json`, `docs/MCP_AGENT_RUN.md`  
**Data source (`docs/e2e-runs/skill-token-measure.json` + Antigravity `transcript.jsonl`):** `skillFiles.skillMd.o200kTokens` (`809`), `totalRawO200kTokens` (`2,037`), `totalCompactO200kTokens` (`459`), `o200kReductionPct` (`77.5%`); Antigravity `7` MCP turns: `26,477` input / `10,268` output

> **Narration:**  
> "`flagsmith-experiment-shipper` (`3,209` chars / `809` `o200k_base` tokens; `provision.md` on demand) passes `skills-ref` and `skill:verify`. On `2.295.2`, `flag disable` and `pause` kept serving treatment; only `complete` `"control"` stopped it. Antigravity logged `26,477` input / `10,268` output tokens across `7` MCP turns; `exp_compact.sh` gives `77.5%` fewer CLI output tokens (`o200k_base`, `2,037` -> `459`, `5` stages)."

*(53 words)*

---

## 2:20 – 2:30 | Close
**On-screen caption:** `TRACK 02 + 04 + 03 + 01 · github.com/toufiqfarhan0/flagsmith-hack`  
**URL / View:** `http://localhost:5173/verified` (`13/13 unit`, `10/10 E2E`)  
**Data source (`docs/e2e-runs/latest-e2e.json` + `npm test`):** `mcpStdioToolsVerified`, `liveUiProxyVerified`, `13/13 unit tests`, `10/10 E2E`

> **Narration:**  
> "FlagShip: one command for self-hosted Flagsmith experiments, human approval gates, automatic error rollbacks, and clean flag removal."

*(17 words)*

---

## Segment Requiring Separate Recording

1. **0:25 – 0:55 (Live `@flagship/mcp` Run):** Screen-recorded from **an MCP agent (Antigravity, model `gemini-4-hydrogen`)** on NEW flag `claude_mcp_checkout_cta` ([`docs/MCP_AGENT_RUN.md`](MCP_AGENT_RUN.md) and [`docs/claude-code-transcript-2026-11-28-redacted.md`](claude-code-transcript-2026-11-28-redacted.md)). Do not re-run `npm run test:e2e` or `npm run infra:reset`.
