# Codex handover

Start with [AGENTS.md](../../../AGENTS.md), the [master context](../MASTER_PROJECT_CONTEXT.md), the [development record](../DEVELOPMENT_STATUS.md) and the [decision log](../DECISION_LOG.md). The last verified main baseline here is `bb213d77ccb8b80137a7563e309697440e613147` from [PR #32](https://github.com/KaiwenMo1/CurbOS/pull/32). Check current Git and draft status before making changes.

## Baseline and execution

1. Use the primary `curbos` checkout on current main for normal development. The sibling `curbos-availability` is a review worktree. The product reliability branch `m5/product-reliability-explorer` carries `make private-dev`, build identification, local geocoder startup and the regional explorer for independent review. Preserve the existing worktrees and private artifacts.
2. Use the [canonical decision register](../../architecture/DECISION_REGISTER.md), [ADR-028](../../adr/ADR-028_VALIDATED_STAGING_ATOMIC_PUBLICATION.md) and task-specific source. M1 foundation, M2 bounded synthetic acceptance, M3 synthetic evaluator plus storage and replay, and M4 private Discovery are merged. M5-A and the next two reliability follow-ups are merged. The private real scope covers exact LADOT and DTLA source artifacts, while production activation and legal claims have separate gates.
3. Use `make private-dev` from the [canonical persistent launch](../../../apps/web/PRIVATE_PREVIEW.md#daily-launch) where the approved version is checked out. Keep `CURBOS_PRIVATE_WORKSPACE_DIR` outside Git, reuse it with the original inventory pin and use disposable test databases. Protect per-SpaceID field data, private receipts, raw history and source artifacts. Work with the existing Westwood packet and scheduled reads before requesting more archives.
4. Read the [source measurements](../../milestones/M5_AVAILABILITY_FEASIBILITY.md) before repeating investigations. They include the September archive, the 6 AM task's delayed clock, actual daytime and overnight cohorts, the alternate map schema, and provider access leads. The next evidence gates are physical SpaceID and feed latency validation, dated charge windows and authorized device coverage.
5. Report the baseline, exact commands and CI head, test outcomes, scope, disposition, limits and rollback. Update relevant context in the same PR and stop at the authorized review boundary. This handover supplies context and file links.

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
