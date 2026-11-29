# FlagShip — Hackathon Submission Form (Copy-Paste)

## Project Name
`FlagShip`

## One-Line Pitch (`128` chars)
`Human-gated Flagsmith experimentation control plane: 403 gates, sparse-error rollbacks, kill-switch safety & 74.6% o200k CLI savings.`

## Tracks to Select (in emphasis order)
1. **Track 02: AI Agents & Feature Flags** *(Primary)*
2. **Track 04: Flagsmith Agent Skills**
3. **Track 03: Build on Open Source Flagsmith**
4. **Track 01: Test Something Real**

## Links
- **GitHub Repository:** `https://github.com/toufiqfarhan0/flagsmith-hack`
- **Demo URL (Static Replay Pages):** `https://toufiqfarhan0.github.io/flagsmith-hack/`
- **Demo Video URL (`2:43`, YouTube):** `https://youtu.be/sTQ1p61NqiQ`

## Track 01 & Full Terminal Screenshots (for Upload)
- Track 01 Experiment `#2` UI: [`docs/media/experiment-results.png`](media/experiment-results.png)
- Live Full Terminal Proof (Docker + `exp_compact.sh eval` `#2`/`#3` + `421` tokens + `19/19` `skill:verify` + `13/13` unit + `14` MCP): [`docs/media/full-terminal-proof.png`](media/full-terminal-proof.png)
- Exp `#3` Guardrail Rollback UI: [`docs/media/autopilot-guardrail-rollback.png`](media/autopilot-guardrail-rollback.png)

## Track 04 Numeric Field
- **Token count for your demo run:** `421` (`o200k_base` compact payload tokens via `exp_compact.sh`; `1,658` raw tokens -> `74.6%` reduction in [`docs/e2e-runs/skill-token-measure.json`](e2e-runs/skill-token-measure.json))

## Flagsmith Features Used
- **Self-Hosted Flagsmith (`2.295.2`)** with `EXPERIMENTATION_ENABLED=true` and `USE_POSTGRES_FOR_ANALYTICS=true` (`flagsmith_database`) via `infra/docker-compose.yml`
- **Keyed Multivariate Feature Flags** (`checkout_estimator_flow`: `static_tiers` vs keyed `interactive_estimator`; `checkout_guardrail_probe`: `safe_baseline` vs keyed `aggressive_prefetch`)
- **Official Browser & Node SDKs** (`@flagsmith/flagsmith@12.6.0`, `@flagsmith/nodejs`) emitting `$flag_exposure`, `checkout_completed`, `checkout_error`, and calling `flushEvents()` / `close()` (`eventsApiUrl: "http://localhost:8000/api/"`)
- **Experimentation Engine & Bayesian Inference** (`experiment-metrics/`, `exposures/refresh`, `results/refresh`, `start/`, `pause/`, `complete/`, `rollout/`) + sparse `< 5`-error z-test guardrail override in `@flagship/exp-client`
- **Flagsmith CLI v2** (`flagsmith-cli`) wrapped with `--json --jq` projections (`exp_compact.sh`) in `.agents/skills/flagsmith-experiment-shipper` and verified kill-switch behavior (`complete` `"control"` vs `flag disable`/`pause`)
- **14-Tool Approval-Gated MCP Server (`@flagship/mcp`)** and **React DevTools Overlay (`@flagship/inspector`)**

## AI-Use Disclosure
AI coding assistance and MCP workflow orchestration were used per Toggle Wars Rule 07. Specifically: **MCP agent: Antigravity, model gemini-4-hydrogen** executed the dated live `@flagship/mcp` Experiment `#5` provisioning run (`prop_af2c2e8d86`, `claude_mcp_checkout_cta`, `26,477` uncached input / `10,268` output tokens across `7` live turns recorded on `2026-11-28`, removed when the Docker volume was reset for the final clean run). Separately, the FlagShip application's hypothesis planner is **Control Plane planner: gemini-3-flash-preview via the Gemini API (live-tested)** (Anthropic/OpenAI adapters exist in `planner.ts`, not live-tested; `deterministic-ast` fallback when offline). All `10/10` E2E paths (`Experiment #2` `+181.0%` lift, `99.83%` win prob; `Experiment #3` `guardrail_tripped` -> `control`), `19/19` CLI skill checks, `13/13` unit tests, and `74.6%` (`1,658 -> 421` `o200k_base` tokens, measured with `3` metrics) passed on `2026-11-28` from a wiped volume against real Docker Flagsmith `2.295.2` containers; benchmark traffic uses deterministic `240`-identity simulated cohorts with an injected effect size to clear Flagsmith's sample floors cleanly.

## Pre-Submit Checklist
- [ ] GitHub repository (`toufiqfarhan0/flagsmith-hack`) is public
- [ ] GitHub Pages live at `https://toufiqfarhan0.github.io/flagsmith-hack/` (`200` with latest numbers + replay banner)
- [ ] GitHub Actions `CI` and `Deploy GitHub Pages` workflows green on pushed `HEAD`
- [ ] Video URL added and verified playing in an incognito / logged-out browser
- [ ] Hackathon tracks ticked (`Track 02`, `Track 04`, `Track 03`, `Track 01`)
- [ ] `Flagsmith/flagsmith` repo starred on GitHub
