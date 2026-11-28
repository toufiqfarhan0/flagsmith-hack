---
name: flagsmith-experiment-shipper
description: End-to-end Flagsmith Experimentation lifecycle using Flagsmith CLI v2 (--json --jq), git, grep/rg, and gh with check-before-create idempotency, dry-run previews, verified rollback, minimal workflow tokens, and mandatory human approval gates.
license: MIT
compatibility: Requires Flagsmith CLI v2+ (commands use `flagsmith`; `go install` installs binary as `flagsmith-cli`), git, and optional gh CLI. Works with Flagsmith Cloud or self-hosted Flagsmith >= 2.263.0 with EXPERIMENTATION_ENABLED=true.
metadata:
  author: flagship
  version: "1.4"
---

# Flagsmith Experiment Shipper

Run the full Flagsmith Experiment lifecycle via CLI v2 (`--json --jq`).

## Safety Rules

1. **Compact JSON only:** Filter CLI output with `--jq` or `sh scripts/exp_compact.sh`.
2. **Check before create:** Run `sh scripts/exp_compact.sh features` and `sh scripts/exp_compact.sh metrics <ENV_KEY>` before creating entities.
3. **Gate every write:** Check existing state -> preview dry-run JSON/diff -> print verified rollback -> wait for explicit human confirmation.
4. **Rollback semantics (verified live):** While `running` or `paused`, neither `flagsmith flag disable` nor `pause` changes what users see (`SPLIT` continues serving treatment via segment override). **Only `complete` with `rollout_decision: "control"` removes the override.** Use `flagsmith flag disable` only as a post-experiment kill switch after `complete`.
5. **Secrets & refs:** Never expose `.env*` or `.flagship-state.json`. Load [references/provision.md](references/provision.md) at provision time and [references/api-gotchas.md](references/api-gotchas.md) only on errors.

## Steps (`sh scripts/` is relative to this skill directory)

1. **Preflight & warehouse:** Run `flagsmith --version` and `sh scripts/exp_compact.sh warehouse <ENV_KEY>`. If none connected, **STOP and ask the human** (see [references/provision.md](references/provision.md) for Postgres/ClickHouse options).
2. **Inspect & dry-run:** Run `rg -n "useExperiment|getExperimentFlag|trackEvent" apps/ src/`, `sh scripts/exp_compact.sh features`, and `sh scripts/exp_compact.sh metrics <ENV_KEY>`. Show missing items, dry-run payloads, SDK diff (`enableEvents: true`, `eventsApiUrl`), and rollback with `<EXP_ID>`.
3. **Provision & start (Human Gate #1):** After human approval, run the commands in [references/provision.md](references/provision.md), fill concrete `<EXP_ID>` in primary rollback (`complete/` `"rollout_decision":"control"`) before `start/`.
4. **Monitor:** Respect 5-min `429` cooldown and floors (`>=50` IDs, `>=5` conversions/arm, `>=100` SRM): `sh scripts/exp_compact.sh eval <ENV_KEY> <EXP_ID>`.
5. **Complete, kill switch & cleanup (Human Gate #2):** Preview eval, dry-run completion, primary rollback (`{"rollout_decision":"control"}`), and diff. After human approval, run `complete/` (`variant` or `control`) and `sh scripts/exp_compact.sh verify <FLAG_NAME> verify_post_rollout`. Reserve `flagsmith flag disable <FLAG_NAME> --environment <ENV_KEY> --yes` for post-complete kill switches; after cleanup approval, run `flagsmith feature update <FLAG_NAME> --archive --json --jq '{id,name}'` and `gh pr create`.
