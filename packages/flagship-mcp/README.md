# `@flagship/mcp` — Flagsmith Experimentation MCP Server

Experiment lifecycle mutations (`warehouse-connections`, `start`, `pause`, `complete`, `rollout`, `exposures/refresh`, `results/refresh`) are not exposed through Flagsmith's MCP server today (verified at [`v2.295.2` `openapi.json`](https://github.com/Flagsmith/flagsmith/blob/v2.295.2/mcp/src/flagsmith_mcp/openapi.json)).

`@flagship/mcp` provides these capabilities for coding agents through a **two-step Human-in-the-Loop (HITL) Approval Gate** on every Flagsmith write:

1. Agent calls `flagsmith_propose_experiment_plan`, `flagsmith_propose_rollout_decision`, `flagsmith_propose_pause_experiment`, or `flagsmith_propose_rollout_update` -> writes a pending proposal (`status: "pending"`) to `.flagship-state.json`.
2. A **human** approves the proposal via the Control Plane UI (`http://localhost:5173/autopilot`) or `npm run approve -- --id <proposalId>` (no MCP tool can self-approve).
3. Agent calls `flagsmith_execute_approved_plan`, `flagsmith_complete_experiment`, `flagsmith_pause_experiment`, or `flagsmith_update_experiment_rollout` -> blocked with `APPROVAL_REQUIRED` unless `status === "approved"`.

## Install & Run from a Fresh Clone or Tarball

```bash
# Option A: build from source
git clone https://github.com/toufiqfarhan0/flagsmith-hack.git
cd flagsmith-hack
npm install
npm run build -w @flagship/exp-client && npm run build -w @flagship/mcp
node ./packages/flagship-mcp/dist/index.js

# Option B: install from npm pack tarballs in a separate consumer project
npm pack -w @flagship/exp-client -w @flagship/mcp --pack-destination /tmp/flagship-packs
npm install /tmp/flagship-packs/flagship-exp-client-1.0.0.tgz /tmp/flagship-packs/flagship-mcp-1.0.0.tgz
npx flagship-mcp
```

Test stdio tool discovery directly:

```bash
printf '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"check","version":"1.0"}}}\n{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}\n' \
  | node ./packages/flagship-mcp/dist/index.js
```

## Use in Claude Code / Cursor / Antigravity / VS Code

The repository root includes a zero-secret [`.mcp.json`](../../.mcp.json) (`command: "node"`, `args: ["./packages/flagship-mcp/dist/index.js"]`) for Claude Code / Cursor / VS Code (Antigravity uses a `cmd /c` launcher in `mcp_config.json`; see [`docs/MCP_AGENT_RUN.md`](../../docs/MCP_AGENT_RUN.md)). At startup, `@flagship/mcp` loads `.env` / `.env.local` / `infra/flagsmith.env` automatically, or you can configure explicit env vars in your MCP client:

```json
{
  "mcpServers": {
    "flagship": {
      "command": "node",
      "args": ["./packages/flagship-mcp/dist/index.js"],
      "env": {
        "FLAGSMITH_API_URL": "http://localhost:8000",
        "FLAGSMITH_EVENTS_URL": "http://localhost:8000/api/",
        "FLAGSMITH_API_KEY": "your-master-api-key",
        "FLAGSMITH_PROJECT_ID": "1",
        "FLAGSMITH_ENVIRONMENT_KEY": "your-env-key"
      }
    }
  }
}
```

## Environment Variables

| Variable | Required | Purpose | Postgres Single-Stack Compose | Official ClickHouse Stack |
| :--- | :--- | :--- | :--- | :--- |
| `FLAGSMITH_API_URL` | Yes | Flagsmith REST Management API base URL | `http://localhost:8000` | `http://localhost:8000` |
| `FLAGSMITH_API_KEY` | Yes* | Flagsmith Master/Admin API key (*or host-scoped `FLAGSMITH_API_KEY_localhost_8000`) | `<master-api-key>` | `<master-api-key>` |
| `FLAGSMITH_PROJECT_ID` | Yes | Target Flagsmith project ID | `1` | `1` |
| `FLAGSMITH_ENVIRONMENT_KEY` | Yes | Target environment client SDK key | `<env-key>` | `<env-key>` |
| `FLAGSMITH_EVENTS_URL` | SDK/Traffic | SDK event ingestion URL (`eventsApiUrl`). Must end cleanly for your analytics backend | `http://localhost:8000/api/` | `http://localhost:8080/` |
| `FLAGSHIP_STATE_FILE` | No | Custom path to HITL proposal store JSON | `.flagship-state.json` | `.flagship-state.json` |

> **Stack note:** This repo's [`infra/docker-compose.yml`](../../infra/docker-compose.yml) sets `USE_POSTGRES_FOR_ANALYTICS=true`, so SDKs ingest events at `http://localhost:8000/api/`. If you drop `@flagship/mcp` into Flagsmith's official ClickHouse stack, configure your SDKs' `eventsApiUrl` / `FLAGSMITH_EVENTS_URL` to `http://localhost:8080/`.

## Available Tools (14 Registered)

| Tool | Approval Gate | Purpose |
| :--- | :--- | :--- |
| `flagsmith_check_warehouse` | Read-only | Verify environment warehouse `connected` status & event count |
| `flagsmith_list_experiments` | Read-only | List experiments and statuses in an environment |
| `flagsmith_get_experiment` | Read-only | Inspect experiment details, variants, metrics, exposures, results |
| `flagsmith_diagnose_experiment_health` | Read-only | Evaluate statistical floors (`50`/`5`/`100`), SRM, `not_increase` guardrails & win probability |
| `flagsmith_refresh_experiment` | Safe refresh | Trigger `exposures/refresh` & `results/refresh` (handles 5-min throttle) |
| `flagsmith_get_approval_status` | Read-only | Check whether a human has approved/rejected a pending `proposalId` |
| `flagsmith_propose_experiment_plan` | Propose only | Validate keyed variants & metrics and queue for human approval |
| `flagsmith_execute_approved_plan` | **Human Required** | Provision warehouse, keyed flag, metrics, experiment & `start` |
| `flagsmith_propose_rollout_decision` | Propose only | Package `variant` / `control` / `disable` completion decision for approval |
| `flagsmith_complete_experiment` | **Human Required** | Call `POST .../complete/` with approved rollout decision |
| `flagsmith_propose_pause_experiment` | Propose only | Propose pausing a running experiment for human approval |
| `flagsmith_pause_experiment` | **Human Required** | Pause a running experiment after human approval |
| `flagsmith_propose_rollout_update` | Propose only | Propose changing rollout % or variant weights for human approval |
| `flagsmith_update_experiment_rollout` | **Human Required** | Apply approved rollout % / split update (`PATCH .../rollout/`) |
