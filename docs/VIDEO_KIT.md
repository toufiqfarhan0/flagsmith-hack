# FlagShip 2:30 Demo Video Production Kit

All timing, metrics, and UI references below come strictly from [`docs/DEMO_SCRIPT.md`](DEMO_SCRIPT.md), [`docs/e2e-runs/latest-e2e.json`](e2e-runs/latest-e2e.json), and [`docs/e2e-runs/skill-token-measure.json`](e2e-runs/skill-token-measure.json).

---

## Recording Rules & Setup Tips

- **Resolution & scaling:** Record `1920x1080` (`1080p`), `30fps` or `60fps`, browser at **`125%` zoom** (`14px`–`16px` monospace terminal font) so credible-interval bars, badges, and diffs stay legible on YouTube.
- **Privacy & cleanliness:**
  - Hide browser bookmarks bar (`Ctrl+Shift+B`), notifications, and unrelated desktop tabs.
  - Never open `.env*`, `infra/flagsmith.env`, `.flagship-state.json`, or Flagsmith API key tabs on camera.
  - Only capture real UI/terminal footage of FlagShip; **do not** use AI-generated video of the product UI.
- **Runtime target:** `2:30` (safely under the 3-minute mark).
- **Pre-recording check:** Keep Docker Flagsmith (`2.295.2`), `:4041`, and `:5173` running via `npm run dev` (do **not** run `npm run test:e2e` or `npm run infra:reset`). In `/autopilot`, pick **Experiment `#2`** and **Experiment `#3`** cleanly from the selector.

---

## Shot-by-Shot List (`2:30`)

| Segment | Duration | Primary View / URL / File | Exact Actions / Clicks | Visual Focus |
| :--- | :--- | :--- | :--- | :--- |
| **1. Guardrail Moment** | `0:00 – 0:25` (`25s`) | `http://localhost:5173/autopilot` | Select **Experiment `#3` (`Guardrail Regression Probe`)** in the scorecard dropdown. Scroll briefly to show `checkout_completed` (`19.8% -> 29.4%`), `checkout_error` (`7.4% -> 26.1%`), and Gate #2 `control` decision. | Highlight `guardrail_tripped` badge (`Verdict: guardrail_tripped`) and `control` rollback decision despite `+48.3%` conversion lift. |
| **2. Live `@flagship/mcp` Run** | `0:25 – 0:55` (`30s`) | Screen-recorded **`MCP agent: Antigravity, model gemini-4-hydrogen`** (`2026-11-28`, removed when volume reset) + `http://localhost:5173/autopilot` + `http://localhost:8000` *(record separately)* | Run `flagsmith_propose_experiment_plan` (`prop_af2c2e8d86`) -> attempt unapproved `flagsmith_execute_approved_plan` (show `APPROVAL_REQUIRED`: `Human approval required before mutating Flagsmith`) -> click **Human Approve** in `/autopilot` -> `flagsmith_get_approval_status` -> `flagsmith_execute_approved_plan` starts the experiment on `claude_mcp_checkout_cta`. | Show `APPROVAL_REQUIRED` block, Human Approve click, and live `running` experiment on Flagsmith `:8000`. |
| **3. Bayesian Proof & Cleanup** | `0:55 – 1:25` (`30s`) | `http://localhost:5173/workbench` -> `http://localhost:5173/autopilot` (Exp `#2`) -> `docs/e2e-runs/cleanup-pr.diff` | On `/workbench`, click **Complete Provisioning** cleanly on `checkout_estimator_flow` (`<FlagShipInspector />` open showing `$flag_exposure` + `flushEvents()`). Switch to `/autopilot` (`#2`: `+181.0%`, `99.83%` win prob, `95% CI [+59.9%, +302.0%]`), then flash `docs/e2e-runs/cleanup-pr.diff`. | Highlight `ready_to_ship` CI bar (`[+59.9%, +302.0%]`), `guardrailClean=true`, and clean dead-flag removal patch. |
| **4. Track 03 Reusable Packages** | `1:25 – 1:50` (`25s`) | Editor split: `packages/flagship-mcp/README.md`, `packages/flagsmith-exp-client/src/evaluator.ts`, `packages/flagship-inspector/src/FlagShipInspector.tsx`, `infra/docker-compose.yml` | Show the 3 MIT package directories + CI workflow (`smoke:consumer`), then briefly open `infra/docker-compose.yml` (`flagsmith:2.295.2`, `EXPERIMENTATION_ENABLED=true`, Postgres `:8000/api/` / ClickHouse `:8080/`). | Emphasize `@flagship/mcp`, `@flagship/exp-client` + guardrail evaluator, `<FlagShipInspector />`, and compose included for reproduction. |
| **5. Track 04 Skill & Safety Finding** | `1:50 – 2:20` (`30s`) | `.agents/skills/flagsmith-experiment-shipper/SKILL.md`, `references/provision.md`, terminal showing `npm run skill:verify` table, `docs/e2e-runs/skill-token-measure.json` | Show concise `SKILL.md` (`29` lines, `3,209` chars / `809` `o200k_base` tokens) linking to `provision.md` (`3,007` chars on demand), scroll Rule 4 (`complete` `"control"` vs `flag disable`), show `19/19` `skill:verify` PASS table and `o200k_base` readout (`74.6%` fewer CLI output tokens, `1,658 -> 421`, measured with `3` metrics; earlier `77.5%`, `2,037 -> 459`, commit `79a9c9f`). | Call out the verified running-experiment `flag disable`/`pause` finding + `skill:verify` pass + separate unblended metrics. |
| **6. Close** | `2:20 – 2:30` (`10s`) | `http://localhost:5173/verified` & `http://localhost:5173/experiment` | Open `/verified` scorecard (`13/13 unit`, `10/10 E2E`) and `/experiment` hypothesis-to-result summary; overlay repo URL `github.com/toufiqfarhan0/flagsmith-hack`. | Clean final frame with verified scorecard and GitHub URL. |

---

## Ready-to-Paste YouTube Description

```text
FlagShip — Human-Gated Flagsmith Experimentation Control Plane, 14-Tool MCP Server & Agent Skill
Submitted to Flagsmith Toggle Wars (Tracks 02, 04, 03, and 01)

Links:
- GitHub Repository: https://github.com/toufiqfarhan0/flagsmith-hack
- Static Replay Site (recorded run showcase, non-live): https://toufiqfarhan0.github.io/flagsmith-hack/
- Package READMEs: @flagship/mcp | @flagship/exp-client | @flagship/inspector
- Autonomy Policy & Tool Audit: docs/AGENT_AUTONOMY.md

Highlights verified on self-hosted Flagsmith 2.295.2:
1. Guardrail harm overrides Bayesian lift — including a sparse-baseline two-proportion z-test fallback when control has < 5 error events (Experiment #3 rolled back to control despite +48.3% simulated conversion lift; Experiment #2 +181.0% lift, 99.83% win prob, 95% CI [+59.9%, +302.0%]).
2. Approval-gated lifecycle MCP bridge (@flagship/mcp): unapproved Flagsmith writes fail closed with APPROVAL_REQUIRED (HTTP 403).
3. Verified running-experiment rollback finding on Flagsmith 2.295.2: `flagsmith flag disable` and `pause` keep serving treatment via segment overrides; only `complete` with `rollout_decision: "control"` stops it. Verified across 19 CLI steps by `npm run skill:verify`.
4. Three MIT packages tested from `npm pack` tarballs via `npm run smoke:consumer` and GitHub Actions CI.

Disclosures:
- Voice-over generated with AI (real screen recordings of local FlagShip & Flagsmith UIs only).
- AI coding assistance (Antigravity) was used per Toggle Wars Rule 07.
- Experiment #2 and #3 statistical numbers come from deterministic 240-identity simulated cohorts with an injected effect size via @flagsmith/nodejs against real local Docker Flagsmith 2.295.2 containers; they demonstrate the pipeline rather than production traffic.
```
