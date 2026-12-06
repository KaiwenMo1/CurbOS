# Codex handover

[CONFIRMED] Start with [AGENTS.md](../../../AGENTS.md), the [master context](../MASTER_PROJECT_CONTEXT.md), [development status](../DEVELOPMENT_STATUS.md) and [decision log](../DECISION_LOG.md). Use the current user's authorized task and the actual checked-out source. The recovered baseline is `75da062f4fdf0f3b6cad7df6aad6d2ab2a32562f` on main and the separate city-reuse work is Draft PR #19. Recheck both before relying on those statuses.

## Baseline and execution

1. Record `git status --short --branch`, HEAD, current main and the task branch. Fetch or compare refs when authorized. Protect existing changes, published drafts and private local inputs.
2. Read the [canonical decision register](../../architecture/DECISION_REGISTER.md), [ADR-028](../../adr/ADR-028_VALIDATED_STAGING_ATOMIC_PUBLICATION.md) and the scope-specific source or contract. For M3, read the [design](../../milestones/M3_DESIGN_SPEC.md), [rule contract](../../milestones/M3_RULE_EVALUATION_CONTRACT.md), [test matrix](../../milestones/M3_TEST_MATRIX.md) and [PR gates](../../milestones/M3_PR_PLAN_AND_GATES.md).
3. [CONFIRMED] M3 PR-03 D2/D3 synthetic design is approved and the implementation is in Draft PR #20. Review the draft follow-up, then read the [D4 proposal](../DATABASE_SCHEMA.md#proposed-d4-storage-and-loading) before asking for PR-04 coding authorization. Keep M2 publication gates intact. A code commit, report or draft must never imply real-data approval.
4. Run checks relevant to the actual task. Report commands, outcomes, environmental limits, ADR compliance, remaining risks, rollback and an Engineering Learning Note. Use isolated disposable infrastructure for destructive tests.
5. Update [development status](../DEVELOPMENT_STATUS.md) and record accepted decisions in the [decision log](../DECISION_LOG.md). Keep rollout state and plan labels honest. Stop at the authorized review boundary.

## Commands

[CONFIRMED] Use the pinned Go, Node and npm installation documented in the [root README](../../../README.md). Go commands run from `backend`. The remaining commands run from the repo root.

```sh
make bootstrap
make check
(cd backend && go test ./internal/regulations/... && go test -race ./internal/regulations/...)
bash db/goose.sh validate
make db-test
make api-test
make e2e-test
make cds-unit
make cds-lint
make cds-test
```

[CONFIRMED] The database/browser tests need the documented local Docker and Chromium prerequisites; use the pinned Python test requirements for CDS tests. The pure evaluator tests require neither database nor browser. Keep the test fixtures explicitly synthetic. Consult the private workflow runbooks via the [codebase map](../CODEBASE_STRUCTURE.md). Keep raw archives out of Git and use only separately authorized private inputs.

## Suggested skills

Use available skills when the work calls for them. For example, `diagnose` for a reproducible defect, `playwright` for real browser behavior and `gh-address-comments` for a specified review follow-up. Load their current instructions before using them.
