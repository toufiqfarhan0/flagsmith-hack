# FlagShip — Toggle Wars Hackathon Submission

Numbers below come strictly from clean-volume Docker runs on pinned Flagsmith `2.295.2` ([`latest-e2e.json`](e2e-runs/latest-e2e.json) and [`skill-token-measure.json`](e2e-runs/skill-token-measure.json)), synced across docs via `npm run sync-docs`.

**Three differentiators:** (1) `guardrail_tripped` (`not_increase` + sparse `< 5`-error z-test fallback) overrides positive Bayesian lift and routes Gate #2 back to `control`; (2) verified running-experiment kill-switch safety on Flagsmith `2.295.2` (`flag disable` and `pause` keep serving treatment via segment override; only `complete` `"control"` stops it); (3) clean-volume machine-verified evidence with synced JSON artifacts.

---

## Track 02: AI Agents & Feature Flags (Primary)

**Guardrail harm overrides a Bayesian win — including sparse baselines.** FlagShip pairs a human-gated Control Plane (`@flagship/control-plane`) and 14-tool `@flagship/mcp` server with two hard stops: unapproved mutations fail closed with `HTTP 403 APPROVAL_REQUIRED`, and `guardrail_tripped` (Bayesian harm or sparse `< 5`-error z-test fallback) routes positive conversion lift back to `control`. Tested from wiped Docker volumes on pinned Flagsmith `2.295.2`: Gemini (`gemini-3-flash-preview`) plans keyed variants, metrics, and SDK diffs, Experiment `#2` hits `99.86%` win prob, and Experiment `#3` rolls back cleanly (`10/10` E2E; Claude/OpenAI adapters present, not live-tested).

---

## Track 04: Flagsmith Agent Skills (Included)

On Flagsmith `2.295.2`, `flag disable` and `pause` keep serving a running experiment's variant via segment override — **only `complete` `"control"` stops it**. `flagsmith-experiment-shipper` (`skills-ref`, `npm run skill:verify` `19/19` CLI steps) encodes that rule first. Reported separately (never blended): `SKILL.md` load cost is `29 lines` (`3,209` chars, `809` `o200k_base` tokens; `provision.md` `3,007` chars / `758` on demand); `exp_compact.sh` delivers **`77.5%` fewer CLI output tokens (`o200k_base`, `2,037 -> 459`, `5` stages)**; Antigravity (`gemini-4-hydrogen`) logged `26,477` uncached input / `10,268` output tokens across `7` live `@flagship/mcp` Experiment `#5` turns (`transcript.jsonl`; UI tracks quota % only).

---

## Track 03: Build on Open Source Flagsmith (Included)

**Uses the official Flagsmith CLI v2 wherever it has the verb, and REST where it doesn't (the experiment lifecycle).** Built on pinned open-source Flagsmith `2.295.2` (`EXPERIMENTATION_ENABLED=true`), FlagShip delivers three reusable MIT packages: `@flagship/mcp` (14 approval-gated lifecycle tools), `@flagship/inspector` (`<FlagShipInspector />` overlay for `$flag_exposure` and `flushEvents()`), and `@flagship/exp-client` (typed Experimentation client including the sparse-baseline guardrail evaluator `z >= 1.96` when `control < 5` errors), supporting Postgres `:8000/api/` or ClickHouse `:8080/`. `infra/docker-compose.yml` (`npm run demo`) is included so judges can reproduce the demo cleanly from wiped volumes (`13/13` unit, `10/10` E2E).

---

## Track 01: Test Something Real (Workbench)

FlagShip instruments **DevFlow Cloud Compute** checkout (`apps/web`) with `@flagsmith/flagsmith@12.6.0` on multivariate flag `checkout_estimator_flow` (`control`: `static_tiers`, 50/50 keyed variant `interactive_estimator`). Goal: `checkout_completed` (`occurrence`, `increase`); Secondary: `checkout_completed` (`mean`, `increase`); Guardrail: `checkout_error` (`occurrence`, `not_increase`). Against a deterministic 240-identity `@flagsmith/nodejs` cohort (`335` events, `0` quarantined), Flagsmith computed `+159.2%` lift (`95% CI [+55.0%, +263.4%]`, `99.86%` win prob, `guardrailClean: true`), shipped via Gate #2, and generated `docs/e2e-runs/cleanup-pr.diff`. The injected effect size is deliberately large so 240 identities clear Flagsmith's sample floors (`50` identities / `5` conversions per arm); it demonstrates the pipeline, not real-world lift.

---

## Simulated vs real cohort

All statistical numbers (`+159.2%`, `99.86%` win probability, `335` warehouse events; Experiment `#3` `19.4% -> 31.0%` conversion rate and `4.0% -> 23.3%` error rate) come from deterministic simulated cohorts emitted by `scripts/simulate_traffic.mjs` via `@flagsmith/nodejs` against pinned Docker Flagsmith `2.295.2` containers. Real browser SDK events (`@flagsmith/flagsmith@12.6.0`) also fire from interactive clicks on `/` (`eventsApiUrl: "http://localhost:8000/api/"`), while benchmark reports use deterministic 240-identity cohorts for repeatability.

## Known limitations

- **Simulated cohort data:** Lifts reflect injected effect sizes for pipeline proof rather than production user volume.
- **Live MCP agent telemetry (no UI `/cost` popup):** Documented in [`docs/MCP_AGENT_RUN.md`](MCP_AGENT_RUN.md) for **an MCP agent (Antigravity, model `gemini-4-hydrogen`)** (`prop_af2c2e8d86`, Experiment `#5` on `claude_mcp_checkout_cta`). Antigravity UI displays rolling quota % only; token counters (`26,477` uncached input / `10,268` output / `279,506–301,129` cached context across `7` live turns) come from `transcript.jsonl`.
- **Gemini live-tested only:** Tested with `gemini-3-flash-preview`; Claude and OpenAI adapters exist in `planner.ts` (not live-tested).
- **Flagsmith 5-minute refresh cooldown:** `exposures/refresh` and `results/refresh` return `HTTP 429` within 300s (handled cleanly as `{ accepted: false, throttled: true }`); record from already-computed results without re-running `test:e2e`.
- **`srm_p_value` is `null` in upstream Flagsmith response:** Rendered as `N/A`; `srm_warning` activates whenever upstream populates `srm_p_value < 0.01`.
- **Single-stack Postgres ingestion URL:** Repo defaults target `http://localhost:8000/api/`; official ClickHouse stacks must set `http://localhost:8080/`.
