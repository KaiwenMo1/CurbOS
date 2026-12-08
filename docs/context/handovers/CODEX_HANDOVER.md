# Codex handover

Start with [AGENTS.md](../../../AGENTS.md), the [master context](../MASTER_PROJECT_CONTEXT.md), the [development record](../DEVELOPMENT_STATUS.md) and the [decision log](../DECISION_LOG.md). The last verified main baseline is `8481e74952d04c6e79c33574d70185d40d800d4c` from [PR #36](https://github.com/KaiwenMo1/CurbOS/pull/36). Check current Git and draft status before making changes.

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

[CONFIRMED] The unified map review uses regional known-report clustering, source-tagged OSM curbs, sweeping and facility layers, and optional CC0 LADOT district hints. Run `make private-dev` with an isolated review workspace. `make demo` needs no private data. Keep the City inputs to CURB out of the app until their terms are confirmed. [Development record](../DEVELOPMENT_STATUS.md#unified-parking-map)

[CONFIRMED] The parking polish review keeps the original shortlist and routing pinning. Its daily private preview uses a stable loopback origin for browser-local saved parking. Set a separate review port and workspace when testing alongside main. The foot route requires a user-selected start. The calendar event contains schedule times without coordinates. Keep the existing publisher request for CURB. [Polish validation](../DEVELOPMENT_STATUS.md#parking-product-polish)

[PARTIAL] The Greater LA review verified the dated public OSM crop and measured its source overlay. Finish the paired map/graph build on a healthy WSL volume and run real browser and resource acceptance before claiming broader coverage. Private LADOT scope and the CURB license blocker still apply. Use the 25-face worksheet to establish residential labels before assessing prediction quality. [Regional runbook](../../../apps/web/PRIVATE_PREVIEW.md#prepare-a-greater-la-map) · [Residential evidence](../../milestones/M5_RESIDENTIAL_FEASIBILITY.md)
