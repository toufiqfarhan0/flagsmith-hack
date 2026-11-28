# Flagsmith CLI Provisioning Reference

Load this file during Human Gate #1 provisioning only. Always check existing features/metrics first (`exp_compact.sh`) and confirm dry-run payloads + primary rollback with the human before running mutations.

## 1. Conditional Warehouse Setup

Only run if `sh scripts/exp_compact.sh warehouse <ENV_KEY>` shows no connected warehouse and the human approves connecting one:

```sh
# Option A (for this repo's Postgres compose; no credentials):
printf '{"warehouse_type":"postgres","config":{"source":"flagsmith_database"}}\n' | flagsmith api "api/v1/environments/<ENV_KEY>/warehouse-connections/" -X POST --input - --jq '{id,status,warehouse_type}'
# Option B (official ClickHouse stack): follow Flagsmith's "connect a warehouse" docs for the ClickHouse payload and credentials.
```

## 2. Feature, Keyed Variant, Metrics, Experiment & Start (Human Gate #1)

After explicit human confirmation, create missing entities, fill concrete `<EXP_ID>` into the primary rollback command from `POST experiments/` output, then call `start/`:

```sh
# Primary rollback command (print with <EXP_ID>, fill concrete ID right after POST experiments/ BEFORE start/):
# printf '{"rollout_decision":"control"}\n' | flagsmith api "api/v1/environments/<ENV_KEY>/experiments/<EXP_ID>/complete/" -X POST --input - --jq '{id,status,rollout_decision}'

flagsmith feature create <FLAG_NAME> --value control --enabled --description "<HYPOTHESIS>" --json --jq '{id,name,type}'
flagsmith feature variant add <FLAG_NAME> --value <VARIANT> --key <VARIANT_KEY> --weight 0 --json --jq '{id,key,value}'
flagsmith feature get <FLAG_NAME> --json --jq '{id,name,type,variants:(.variants|map({id,key,value}))}'

printf '{"name":"<GOAL_NAME>","description":"Goal","aggregation":"occurrence","direction":"up","definition":{"version":1,"event":"<GOAL_EVENT>"}}\n' \
  | flagsmith api "api/v1/environments/<ENV_KEY>/experiment-metrics/" -X POST --input - --jq '{id,name,event:.definition.event}'
printf '{"name":"<GUARD_NAME>","description":"Guardrail","aggregation":"occurrence","direction":"down","definition":{"version":1,"event":"<GUARD_EVENT>"}}\n' \
  | flagsmith api "api/v1/environments/<ENV_KEY>/experiment-metrics/" -X POST --input - --jq '{id,name,event:.definition.event}'

printf '{"feature":<FEATURE_ID>,"name":"<EXP_NAME>","hypothesis":"<HYPOTHESIS>","metrics":[{"metric":<GOAL_ID>,"expected_direction":"increase"},{"metric":<GUARD_ID>,"expected_direction":"not_increase"}],"experiment_rollout":{"enabled":true,"rollout_percentage":100,"feature_state_value":{"type":"string","value":"control"},"multivariate_feature_state_values":[{"multivariate_feature_option":<VARIANT_ID>,"percentage_allocation":50}]}}\n' \
  | flagsmith api "api/v1/environments/<ENV_KEY>/experiments/" -X POST --input - --jq '{id,name,status}'

# Now print rollback with concrete <EXP_ID> above, then start:
flagsmith api "api/v1/environments/<ENV_KEY>/experiments/<EXP_ID>/start/" -X POST --jq '{id,status,started_at}'
```
