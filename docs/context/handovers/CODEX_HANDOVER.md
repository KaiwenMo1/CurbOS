# Codex handover

Start with [AGENTS.md](../../../AGENTS.md), the [master context](../MASTER_PROJECT_CONTEXT.md), the [development record](../DEVELOPMENT_STATUS.md) and the [decision log](../DECISION_LOG.md). The last verified main baseline is `9ba80910aa41b6ff633a099c29251a0441c0e385` from [PR #34](https://github.com/KaiwenMo1/CurbOS/pull/34). Check current Git and draft status before making changes.

## Baseline and execution

1. Use the primary `curbos` checkout on current main for normal development. The sibling `curbos-availability` is a review worktree. Use the map-first main build for daily work and the reuse-first branch for independent review. Preserve the existing worktrees and private artifacts.
2. Use the [canonical decision register](../../architecture/DECISION_REGISTER.md), [ADR-028](../../adr/ADR-028_VALIDATED_STAGING_ATOMIC_PUBLICATION.md) and task-specific source. M1 foundation, M2 bounded synthetic acceptance, M3 synthetic evaluator plus storage and replay, and M4 private Discovery are merged. M5-A and the next two reliability follow-ups are merged. The private real scope covers exact LADOT and DTLA source artifacts, while production activation and legal claims have separate gates.
3. Run `make private-dev` from primary main for [daily use](../../../apps/web/PRIVATE_PREVIEW.md#daily-launch). Keep `CURBOS_PRIVATE_WORKSPACE_DIR` outside Git, reuse the owner workspace with its original inventory pin and isolate tests from any running owner process. Protect per-SpaceID field data, private receipts, raw archives and source artifacts.
4. The live engineering slice is closed. Read the [measured source evidence](../../milestones/M5_AVAILABILITY_FEASIBILITY.md) and keep scheduled measurements and the September archive. The next implementation gate is D5 field and independent authority evidence for the South Broadway pilot. The Westwood field test and LADOT/CurbIQ requests remain with the owner. [D5 checklist](../ROADMAP.md#d5-field-review-before-real-legal-integration)
5. Report the baseline, exact commands and CI head, test outcomes, scope, disposition, limits and rollback. Update relevant context in the same PR and stop at the authorized review boundary. This handover supplies context and file links.

[CONFIRMED] The owner prefers a minimal, full-height map with compact search, compact route cards and one diagnostics surface. The map-first review uses the existing LADOT lineage and a separate older-report view. Daily use stays on primary main until independent approval. The age study measures later reported events. Field validation and authorized coverage are needed for predictions and additional sources. [Map-first review](../DEVELOPMENT_STATUS.md#map-first-private-planner-review) · [Availability evidence](../../milestones/M5_AVAILABILITY_FEASIBILITY.md#vacancy-age-and-map-coverage-review)

## Commands

[CONFIRMED] Use the pinned Go, Node and npm installation documented in the [root README](../../../README.md). Go commands run from `backend`. The remaining commands run from the repo root.

```sh
make bootstrap
make check
(cd backend && go test ./internal/regulations/... && go test -race ./internal/regulations/...)
bash db/goose.sh validate
make db-test
make api-test
make meter-test
make e2e-test
make cds-unit
make cds-lint
make cds-test
```

[CONFIRMED] The database/browser tests need the documented local Docker and Chromium prerequisites; use the pinned Python test requirements for CDS tests. The pure evaluator tests require neither database nor browser. Keep the test fixtures explicitly synthetic. Consult the private workflow runbooks via the [codebase map](../CODEBASE_STRUCTURE.md). Keep raw archives out of Git and use only separately authorized private inputs.

## Suggested skills

Use available skills when the work calls for them. For example, `diagnose` for a reproducible defect, `playwright` for real browser behavior and `gh-address-comments` for a specified review follow-up. Load their current instructions before using them.

[CONFIRMED] PR #34 merged at `9ba80910aa41b6ff633a099c29251a0441c0e385`. The new reuse-first review prioritizes OSM source coverage, simpler observation ages and a short local fallback plan. The review branch adds the clean-checkout synthetic demo and optional private OSM preparation. The real-data legality and publication gates continue. [Development record](../DEVELOPMENT_STATUS.md#reuse-first-parking-pilot)
