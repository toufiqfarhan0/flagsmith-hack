# MCP Agent Demo Run Kit (`@flagship/mcp` + Antigravity `gemini-4-hydrogen`)

Recorded on `2026-11-28`; that experiment was removed when the volume was reset for the final clean run.

This run kit documents the live `@flagship/mcp` -> Flagsmith `2.295.2` flow executed by **MCP agent: Antigravity, model gemini-4-hydrogen** (separate from Control Plane planner: `gemini-3-flash-preview via the Gemini API (live-tested)`), alongside standalone Cursor / stdio setup via [`.mcp.json`](../.mcp.json).

<p align="center">
  <img src="media/autopilot-hitl-flow.gif" alt="Autopilot Human Gate 403 Flow and Stale-Flag Cleanup Diff" width="820" />
</p>

<p align="center">
  <img src="media/full-terminal-proof.png" alt="Verified Live Terminal Proof Including 14-Tool MCP Smoke and 19/19 Skill Verify" width="820" />
</p>

---

## Pre-run checklist

```bash
# 1. Ensure Flagsmith Docker (2.295.2) and control plane are healthy
npm run demo -- --prepare-only
# (Do NOT re-run infra:reset or test:e2e if keeping frozen Experiment #2/#3 state)

# Confirm these are listening:
#   http://localhost:8000  -> Flagsmith dashboard & API
#   http://localhost:4041  -> FlagShip Control Plane
#   http://localhost:5173  -> FlagShip Web UI

# 2. Verify health endpoints cleanly
curl -s http://localhost:4041/health
curl -s http://localhost:8000/health/liveness/

# 3. Inspect .mcp.json (Claude Code / Cursor stdio config; zero secrets)
cat .mcp.json
```

---

## Configuring Antigravity vs Claude Code

- **Claude Code / Cursor (`.mcp.json`):** The repo root keeps [`.mcp.json`](../.mcp.json) as the Claude Code / Cursor stdio MCP definition (`"command": "node"`, `"args": ["./packages/flagship-mcp/dist/index.js"]`), relying on the client setting `cwd` to the repository root so `@flagship/mcp` auto-loads `.env.local` and `.flagship-state.json`.
- **Antigravity (`mcp_config.json`):** Antigravity's `mcp_config.json` does not take a `cwd` field, so configure `flagship` with a `cmd /c` launcher that `cd /d`s into `<REPO_DIR>` first (no secrets live in the config):

```json
{
  "mcpServers": {
    "flagship": {
      "command": "cmd",
      "args": ["/c", "cd /d <REPO_DIR> && node packages\\flagship-mcp\\dist\\index.js"]
    }
  }
}
```

---

## Live Run Prompt & Executed `@flagship/mcp` Tool Flow

Executed via **an MCP agent (Antigravity, model `gemini-4-hydrogen`)** on NEW flag `claude_mcp_checkout_cta` (leaving `checkout_estimator_flow` / Experiments `#1`–`#4` untouched):

```text
I want to run a NEW Flagsmith A/B experiment on the checkout flow using a fresh flag name `claude_mcp_checkout_cta` (do NOT touch or reuse `checkout_estimator_flow`).

Hypothesis: "Adding an interactive workload sizing hint under the checkout CTA (`claude_mcp_checkout_cta`) increases checkout_completed without increasing checkout_error."

Please follow these exact steps using the flagship MCP tools:
1. Call flagsmith_check_warehouse and flagsmith_list_experiments to inspect the current Flagsmith environment.
2. Inspect apps/web/src/components/CheckoutLab.tsx and call flagsmith_propose_experiment_plan to queue a pending proposal for NEW flag `claude_mcp_checkout_cta` (keyed variant `"sizing_hint"`, goal `checkout_completed`, guardrail `checkout_error`). Show me the proposalId, JSON plan, and SDK diff preview.
3. Try calling flagsmith_execute_approved_plan right now with that proposalId — verify it fails closed with APPROVAL_REQUIRED and leaves Flagsmith untouched.
4. Pause and wait while I approve the proposal in http://localhost:5173/autopilot or via `npm run approve -- --id <proposalId>`. Then call flagsmith_get_approval_status to confirm it is "approved".
5. Execute the approved plan with flagsmith_execute_approved_plan and verify the new flag + experiment ID returned from Flagsmith.
6. Call flagsmith_diagnose_experiment_health on that new experiment to inspect sample floors, SRM, Bayesian win probability, and the checkout_error guardrail.
```

| Step | Tool Called | Observed Result |
| :--- | :--- | :--- |
| 1 | `flagsmith_check_warehouse`, `flagsmith_list_experiments` | `connected: true` (`flagsmith_database`, `1005` events); existing `#1`–`#4` |
| 2 | `flagsmith_propose_experiment_plan` | Queued `prop_af2c2e8d86` (`status: "pending"`) at `2026-11-28T15:57:27.628Z` |
| 3 | `flagsmith_execute_approved_plan` (`prop_af2c2e8d86`) | `isError: true`: `{"error":"APPROVAL_REQUIRED","message":"Human approval required before mutating Flagsmith (proposalId=prop_af2c2e8d86, status=pending).","proposalId":"prop_af2c2e8d86","status":"pending"}` |
| 4 | Human Gate #1 + `flagsmith_get_approval_status` | Approved in `/autopilot` (`decidedBy: "human-operator"`, `2026-11-28T15:59:02.449Z`) |
| 5 | `flagsmith_execute_approved_plan` (`prop_af2c2e8d86`) | Created feature `claude_mcp_checkout_cta` (`id: 3`, keyed option `sizing_hint`) and started **Experiment `#5`** (`status: "running"`, `started_at: 2026-11-28T15:59:44.655456Z`) |
| 6 | `flagsmith_diagnose_experiment_health` (`5`) | `status: "running"`, `verdict: "collecting_data"`, `totalExposures: 0` |

---

## Human Gate Approval Commands (`npm run approve`)

```bash
# List proposals (find pending prop_... IDs)
npm run approve -- --list

# Approve or reject a specific proposal ID
npm run approve -- --id <PROPOSAL_ID>
# npm run approve -- --id <PROPOSAL_ID> --reject --reason "Need updated guardrail threshold"
```

---

## Measured Session Telemetry (Antigravity `transcript.jsonl`)

Antigravity's desktop UI tracks subscription quota percentages under **Settings -> Models** (or `/usage` in `agy` CLI) rather than a per-task dollar `/cost` banner. Below are the exact planner token counters logged in Antigravity's local conversation transcript across the `7` live planner turns (`2026-11-28T15:56:37Z`–`15:59:45Z`) executing Steps 1–5 above and saving the redacted transcript (reported separately from the CLI output `o200k_base` payload benchmark):

```text
Session date:          2026-11-28 (UTC)
Agent & model:         Antigravity (selected model: gemini-4-hydrogen; transcript model: gemini-4-hydrogen-xhigh)
UI quota / /cost view: Rolling quota % in Antigravity Settings -> Models (no UI dollar /cost readout)
Planner turns (Exp #5): 7 turns (flagsmith_check_warehouse -> executed Experiment #5 + redacted log)
Uncached input tokens: 26,477 (sum of `input_tokens` across those 7 live MCP turns)
Output tokens:         10,268 (sum of `output_tokens` across those 7 live MCP turns)
Cached context read:   279,506 to 301,129 `cache_read_tokens` per turn (multi-step chat context cache)
MCP tool calls:        6 @flagship/mcp calls (check_warehouse, list_experiments, propose_experiment_plan, 2x execute_approved_plan, get_approval_status) + subsequent read-only diagnose_experiment_health
Saved transcript:      docs/claude-code-transcript-2026-11-28-redacted.md
```

---

## Redaction checklist

- Never save any `FLAGSMITH_API_KEY*`, `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `Authorization: Api-Key ...`, `Bearer ...`, or admin password values (replace with `[REDACTED]`).
- Replace any local absolute user home paths (`<LOCAL_HOME_PATH>` / `<REPO_DIR>`) with `.` or placeholders.
