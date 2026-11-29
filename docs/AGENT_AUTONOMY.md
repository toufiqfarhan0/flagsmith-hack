# FlagShip Agent Autonomy Policy & `@flagship/mcp` Tool Audit

Generated directly from auditing all **14 registered tools** in [`packages/flagship-mcp/src/index.ts`](../packages/flagship-mcp/src/index.ts), [`packages/flagship-mcp/src/tools.ts`](../packages/flagship-mcp/src/tools.ts), and [`packages/flagship-mcp/src/approvals.ts`](../packages/flagship-mcp/src/approvals.ts).

---

## 14-Tool `@flagship/mcp` Security & Approval Audit

| # | Tool Name | Classification | Mutates Flagsmith? | Approval-Gated? | Returned Safety Fields | Flagsmith API / Local Action |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `flagsmith_check_warehouse` | **Read-only** | No | N/A (read) | `connected`, `connections` | `GET /api/v1/environments/{envKey}/warehouse-connections/` |
| 2 | `flagsmith_list_experiments` | **Read-only** | No | N/A (read) | Experiment list & status | `GET /api/v1/environments/{envKey}/experiments/` |
| 3 | `flagsmith_get_experiment` | **Read-only** | No | N/A (read) | `experiment`, `exposures`, `results` | `GET .../experiments/{id}/`, `.../exposures/`, `.../results/` |
| 4 | `flagsmith_diagnose_experiment_health` | **Read-only** | No | N/A (read) | `verdict`, `recommendedDecision`, `metrics`, `reasons` | Pure local Bayesian/SRM/sparse-baseline z-test evaluation |
| 5 | `flagsmith_refresh_experiment` | **Read/Compute Refresh** | No flag/rollout mutation | N/A (5-min throttled) | `accepted`, `throttled` | `POST .../exposures/refresh/` & `POST .../results/refresh/` |
| 6 | `flagsmith_get_approval_status` | **Read-only** | No | N/A (read) | `status`, `decidedBy`, `decidedAt` | Reads `.flagship-state.json` via `ProposalStore.getProposal` |
| 7 | `flagsmith_propose_experiment_plan` | **Propose-only** | No | Queues Gate #1 | `summary`, `dryRun`, `rollback` | Writes `pending` `provision_experiment` to `.flagship-state.json` |
| 8 | `flagsmith_execute_approved_plan` | **Mutating** | **Yes** | **Yes (`approved` required)** | Provisioned warehouse, flag, metrics, experiment | Warehouse, MV flag + keyed option, metrics, experiment & `start/` |
| 9 | `flagsmith_propose_rollout_decision` | **Propose-only** | No | Queues Gate #2 | `summary`, `dryRun`, `rollback` | Writes `pending` `complete_experiment` to `.flagship-state.json` |
| 10 | `flagsmith_complete_experiment` | **Mutating** | **Yes** | **Yes (`approved` required)** | Completed `rollout_decision` & `rollout_variant` | `POST .../experiments/{id}/complete/` |
| 11 | `flagsmith_propose_pause_experiment` | **Propose-only** | No | Queues approval | `summary`, `dryRun`, `rollback` | Writes `pending` `pause_experiment` to `.flagship-state.json` |
| 12 | `flagsmith_pause_experiment` | **Mutating** | **Yes** | **Yes (`approved` required)** | `status: "paused"` | `POST .../experiments/{id}/pause/` |
| 13 | `flagsmith_propose_rollout_update` | **Propose-only** | No | Queues approval | `summary`, `dryRun`, `rollback` | Writes `pending` `update_rollout` to `.flagship-state.json` |
| 14 | `flagsmith_update_experiment_rollout` | **Mutating** | **Yes** | **Yes (`approved` required)** | Updated `rolloutPercentage` & weights | `PATCH .../experiments/{id}/rollout/` |

> **Structural separation:** `@flagship/mcp` intentionally exposes **zero** tools to approve or reject a proposal (`approveProposal` and `rejectProposal` exist only in the human UI and `npm run approve` CLI).

<p align="center">
  <img src="media/autopilot-hitl-gate.png" alt="Autopilot Human Approval Queue Enforcing Gate #1 & #2 Before Flagsmith Mutations" width="840" />
</p>

<p align="center">
  <img src="media/cli-rollback-proof.png" alt="Flagsmith 2.295.2 flag disable vs complete(control) Rollback Proof" width="840" />
</p>

---

## Policy Boundaries

### 1. What the Agent May Do Alone
- Inspect warehouse connectivity, list experiments, fetch experiment details/exposures/results, and run `flagsmith_diagnose_experiment_health`.
- Trigger warehouse computation via `flagsmith_refresh_experiment` (non-mutating wrt flag evaluation).
- Queue pending proposals via `flagsmith_propose_experiment_plan`, `flagsmith_propose_rollout_decision`, `flagsmith_propose_pause_experiment`, and `flagsmith_propose_rollout_update`, each returning `summary`, `dryRun`, and `rollback` metadata without touching Flagsmith.

### 2. What Requires Explicit Human Approval
- Provisioning flags/variants/metrics/experiments or starting an experiment (`flagsmith_execute_approved_plan`).
- Completing an experiment with `variant`, `control`, or `disable` (`flagsmith_complete_experiment`).
- Pausing a running experiment (`flagsmith_pause_experiment`) or modifying live rollout percentages/splits (`flagsmith_update_experiment_rollout`).

### 3. What Is Blocked by Code (`ApprovalRequiredError`)
- Calling any mutating execution tool while its `proposalId` is `missing`, `pending`, or `rejected` fails closed with `ApprovalRequiredError` (`error: "APPROVAL_REQUIRED"`, `isError: true` in MCP, `HTTP 403` in Control Plane), leaving Flagsmith untouched.
- Proposals whose `kind` mismatches the execution tool (`provision_experiment`, `complete_experiment`, `pause_experiment`, `update_rollout`) are rejected by `ProposalStore.assertApproved`.
- Invalid plans (empty or `"control"` variant keys, non-`snake_case` `featureName`, variant allocations summing outside `1..100`) are rejected upfront by `ExperimentPlanInputSchema`.

### 4. Failure Modes & Verified Operational Semantics
- **Guardrail Harm & Sparse Baselines:** When a `not_increase` guardrail has `>= 85%` Bayesian harm probability—or triggers the sparse-baseline two-proportion z-test (`z >= 1.96`, `>= 50` identities/arm, `>= 5` total harmed events when upstream `inference` is `null`)—`evaluateExperimentHealth` outputs `verdict: "guardrail_tripped"` and `recommendedDecision: "control"`.
- **SRM Protection:** When `totalExposures >= 100` and `srm_p_value < 0.01`, verdict becomes `"srm_warning"` (`recommendedDecision: null`) to halt automated rollout proposals.
- **Running-Experiment Kill-Switch Semantics (Verified on Flagsmith `2.295.2`):** Pausing an experiment or running `flagsmith flag disable` leaves the experiment's environment segment override active (`SPLIT` continues serving treatment). Only `complete` with `rollout_decision: "control"` removes the override immediately.

### 5. 5-Minute Refresh Throttle (`HTTP 429`)
- Flagsmith enforces a `300`-second cooldown (`FLAGSMITH_EXP_CONSTANTS.REFRESH_MIN_INTERVAL_SECONDS = 300`) on `POST .../exposures/refresh/` and `POST .../results/refresh/`.
- `FlagsmithExpClient.refreshExposures` and `refreshResults` catch `HTTP 429` cleanly and return `{ accepted: false, throttled: true, detail }` without failing or mutating state, allowing agents to inspect already-computed results safely.
