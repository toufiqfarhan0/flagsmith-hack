# Flagsmith Experimentation API & CLI Gotchas

Verified directly from `Flagsmith/flagsmith` (`api/experimentation/`) and `Flagsmith/flagsmith-cli`:

1. **Keyed Multivariate Variants Required:** Options created via `flagsmith feature create --variants` lack a `key` and record **zero exposures**. Always add variants with `flagsmith feature variant add <flag> --value <val> --key <key> --weight 0` (or `POST /mv-options/` with `"key"`). `"control"` is reserved for the baseline value.
2. **Self-Hosted CLI Auth:** Against `http://localhost:8000`, `flagsmith` CLI v2 reads host-scoped env var `FLAGSMITH_API_KEY_localhost_8000` + `FLAGSMITH_API_URL=http://localhost:8000`.
3. **Self-Hosted SDK Events URL:** SDKs default to Flagsmith Cloud unless `eventsApiUrl` is set to `http://localhost:8000/api/` (trailing `/api/`, **not** `/api/v1/`). Always flush (`flushEvents()` / `close()`) before process exit.
4. **Expected Direction Enum:** Use `increase`, `decrease`, `not_increase`, or `not_decrease` (not `should_not_increase`).
5. **Statistical Floors & Throttle:**
   - `RESULTS_MIN_IDENTITIES_PER_VARIANT = 50`
   - `RESULTS_MIN_CONVERSIONS_PER_VARIANT = 5`
   - `SRM_MIN_TOTAL_IDENTITIES = 100`
   - `exposures/refresh` & `results/refresh` enforce a 5-minute cooldown (`429 Throttled`).
6. **Completing an Experiment:** Use `POST /api/v1/environments/{env}/experiments/{id}/complete/` with `{"rollout_decision": "variant", "rollout_variant": <option_id>}` or `{"rollout_decision": "control"}` or `{"rollout_decision": "disable"}`.
7. **Rollback Semantics (`flag disable` and `pause` vs `complete`):** Flagsmith implements experiment splits as a segment override (`Segment overrides: 1`). While an experiment is `running` or `paused`, neither `flagsmith flag disable` (exits 0, toggles base `State: off`) nor `POST .../pause/` clears the segment override — SDKs still evaluate the treatment split (`reason: SPLIT`). To roll back what users see immediately, run `POST .../complete/` with `{"rollout_decision": "control"}`. Use `flagsmith flag disable` only as a post-experiment kill switch once `complete` removes the segment override.
