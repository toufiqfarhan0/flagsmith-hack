#!/bin/sh
set -eu

# Token-minimal Flagsmith v2 CLI wrapper using --json --jq
# Docs use `flagsmith`; falls back to `flagsmith-cli` (`go install` default binary name).
# Usage:
#   sh exp_compact.sh warehouse <ENV_KEY>
#   sh exp_compact.sh features
#   sh exp_compact.sh metrics <ENV_KEY>
#   sh exp_compact.sh eval <ENV_KEY> <EXP_ID>
#   sh exp_compact.sh verify <FLAG_NAME> [IDENTITY]

CLI_BIN="${FLAGSMITH_CLI_BIN:-flagsmith}"
if ! command -v "$CLI_BIN" >/dev/null 2>&1; then
  if command -v flagsmith-cli >/dev/null 2>&1; then
    CLI_BIN="flagsmith-cli"
  fi
fi

CMD="${1:-}"
case "$CMD" in
  warehouse)
    ENV_KEY="${2:?ENV_KEY required}"
    "$CLI_BIN" api "api/v1/environments/${ENV_KEY}/warehouse-connections/" --jq 'map({id,type:.warehouse_type,status,events:.total_events_received})'
    ;;
  features)
    "$CLI_BIN" feature list --json --jq 'map({id,name,type,enabled,keys:(.variants|map(.key))})'
    ;;
  metrics)
    ENV_KEY="${2:?ENV_KEY required}"
    "$CLI_BIN" api "api/v1/environments/${ENV_KEY}/experiment-metrics/" --jq '(.results // .) | map({id,agg:.aggregation,dir:.direction,ev:.definition.event})'
    ;;
  eval)
    ENV_KEY="${2:?ENV_KEY required}"
    EXP_ID="${3:?EXP_ID required}"
    "$CLI_BIN" api "api/v1/environments/${ENV_KEY}/experiments/${EXP_ID}/" --jq '{id,status,dec:.rollout_decision,dirs:(.metrics|map({m:.metric,d:.expected_direction}))}'
    "$CLI_BIN" api "api/v1/environments/${ENV_KEY}/experiments/${EXP_ID}/results/" --jq '{as_of:.results.as_of,srm:.results.payload.srm_p_value,m:(.results.payload.metrics|map({id:.metric_id,v:(.variants|to_entries|map({(.key):{n:.value.n,sum:.value.sum}})|add),inf:.inference}))}'
    ;;
  verify)
    FLAG_NAME="${2:?FLAG_NAME required}"
    IDENTITY="${3:-verify_post_rollout}"
    "$CLI_BIN" evaluate "$FLAG_NAME" --identity "$IDENTITY" --json --jq '{enabled,value}'
    ;;
  *)
    echo "Usage: exp_compact.sh {warehouse <ENV_KEY>|features|metrics <ENV_KEY>|eval <ENV_KEY> <EXP_ID>|verify <FLAG_NAME> [IDENTITY]}" >&2
    exit 2
    ;;
esac
