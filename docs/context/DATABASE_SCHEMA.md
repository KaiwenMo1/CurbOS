# Database schema and trust boundaries

[CONFIRMED] PostgreSQL is the authority for persisted evidence and release state. The working local configuration is PostgreSQL 17 with PostGIS 3.6 in a digest-pinned Compose image, persistent development volume and authenticated health probe on a loopback binding. The container can become healthy before schema installation. [Compose](../../compose.yaml) · [DB runbook](../../README.md#local-postgresql-and-postgis)

## Migrations

| Version | Observed purpose |
| --- | --- |
| `00001` | [CONFIRMED] Creates PostGIS. API readiness checks the extension and applied Goose version 1. [Migration](../../db/migrations/00001_enable_postgis.sql) · [Readiness](../../backend/internal/platform/postgres/readiness.go) |
| `00002` | [CONFIRMED] Creates `sources`, `geo` and `rules`, with provenance, scoped batches, QA, resource identity and release linkage. [Migration](../../db/migrations/00002_m2_evidence_foundation.sql) |
| `00003` | [CONFIRMED] Adds `publication`, capability roles, immutable evidence and frozen projection guards, reviewer approval, synthetic fixture gates, atomic pointer changes and audit. [Migration](../../db/migrations/00003_m2_publication.sql) |
| `00004` | [CONFIRMED] Separates sealed `CANDIDATE` registration from `VALIDATED` using a verifier capability and exact digest binding, with independent reviewer checks. [Migration](../../db/migrations/00004_m2_candidate_verification.sql) |
| `00005` | [CONFIRMED] Adds the `discovery` schema, read capabilities, indexed synthetic release selection and same-statement projections. [Migration](../../db/migrations/00005_m2_discovery_reads.sql) |
| `00006` | [CONFIRMED] Wraps synthetic reads in a same-statement historical pin check against the last scope withdrawal. Later audited selection of a particular pin can restore that pin under the underlying gates. [Migration](../../db/migrations/00006_m2_scope_withdrawal_reads.sql) |
| `00007` | [CONFIRMED] Adds private synthetic rule-set, evidence, review and revocation storage, plus a per-scope generation view. [Migration](../../db/migrations/00007_m3_rule_evidence.sql) |


```mermaid
flowchart LR
  Scope["Publication scope"] --> Batch["Import batch"]
  Dataset["Source dataset"] --> Raw["Raw artifact metadata"]
  Raw --> Link["Import artifact by role"]
  Batch --> Link
  Batch --> Release["Scope-consistent dataset release"]
  Batch --> QA["QA issue with optional same-batch release"]
  Release --> Geo["Release Zone and optional resource link"]
  Release --> Policy["Release Policy definitions"]
  Release --> Area["Release Areas"]
  Geo --> Policy
  Area --> Geo
  Scope --> Pointer["Nullable active pointer"]
  Pointer --> Release
  Pointer --> Audit["Activation event history"]
```

[CONFIRMED] `sources` carries publisher/source identity, capture/artifact links, optional QA release lineage, Area associations and publication control. `geo.parking_resource` and `geo.source_resource_link` distinguish physical identity from source evidence. `geo.release_curb_zone` keeps original WGS84 LineStrings with a GiST geometry index. `rules.release_policy_definition` and `rules.release_zone_policy_link` are same-release source definition/reference records with parse and sequence metadata. WGS84 validity and Area membership cannot establish curb placement or legal coverage. [Evidence DDL](../../db/migrations/00002_m2_evidence_foundation.sql) · [Constraint tests](../../tests/db/evidence_constraints.sql)

[CONFIRMED] Source file bytes live in private content-addressed storage with DB hashes/locators. Registration stores evidence and projections privately against the scoped batch. Registrar, verifier, reviewer and operator perform separate steps; PostgreSQL validates privileges, identities and digests. The trusted verifier CLI checks actual files. Possession of verifier credentials can attest directly via SQL, so credential custody is part of the trust model. Freeze and pointer guards prevent ordinary bypass. A pointer change compares expected state, retains audit evidence and supports deliberate rollback or withdrawal. [Publication runbook](../../data/cds_publish/README.md) · [M2 trust assessment](../milestones/M2_ACCEPTANCE_REPORT.md#adr-compliance-and-trust-boundaries)

[CONFIRMED] The API reader and synthetic reader have separate capabilities. The readiness assessor uses column-limited grants and a read-only transaction; its grants are separately provisioned. It preserves stated checklist approvals as unverified. [Discovery grants](../../db/migrations/00005_m2_discovery_reads.sql) · [Readiness grants](../../data/cds_readiness/reader_privileges.sql) · [Readiness schema](../../data/cds_readiness/readiness.schema.json)

[CONFIRMED] Import status and release status are separate. Capture registers a `CAPTURED` batch and promotes it to `STAGED` after durable private outputs. Private candidate validation reads batch status and registered hashes. A release proceeds from `CANDIDATE` to `VALIDATED`, `APPROVED` and `FROZEN` under its separate capabilities. Activation changes the scope pointer and audit history. It does not change the approved evidence bytes. [Capture recovery](../../data/cds_capture/README.md#state-and-recovery) · [Candidate verification](../../db/migrations/00004_m2_candidate_verification.sql) · [Publication lifecycle](../../data/cds_publish/README.md#lifecycle-and-independent-evidence)

[PARTIAL] PR-04 adds synthetic reviewed-rule storage alongside the existing M2 source evidence. PR-05 owns coherent loading and use-time eligibility. PR-06 owns authorized audit replay. [M3 PR-04](../milestones/M3_PR_PLAN_AND_GATES.md#pr-04--additive-rules-evidence-storage)

[CONFIRMED] Run `bash db/goose.sh validate` for file validation, and `make db-migrate`/`make db-status` for the local stack. The rollback commands in the wrapper are disposable-only checks. Use audited pointer operations for release rollback. [UNKNOWN] No production migration status or production restore rehearsal was established. [Goose wrapper](../../db/goose.sh) · [M2 rollback](../milestones/M2_ACCEPTANCE_REPORT.md#migrations-rollback-and-retention)

## D4 storage and loading

[CONFIRMED] PR-04 binds one exact oriented Zone in a frozen, verified synthetic release. The storage code lives in a separate internal package outside the API command's dependency graph. [D4 decision](../milestones/M3_DESIGN_SPEC.md#d4-synthetic-storage-and-selection) · [Go adapter](../../backend/internal/platform/postgres/ruleevidence/store.go)

| Record | Identity and guard |
| --- | --- |
| `rules.rule_set_version` | Rule-set UUID and scoped manifest version, with composite references to the M2 scope/release, batch/release and release/Zone. The stored JSONB retains the ordered v1 typed value and Go encoding digest. |
| `rules.rule_set_evidence` | One source artifact link and record locator per evidence reference. Exact batch, role, dataset and artifact digest must agree with verified release lineage before the submission commits. |
| `rules.rule_set_review` | Review UUID and authenticated reviewer bound to the immutable rule-set version and digest. Validity endpoints retain nanoseconds. |
| `rules.rule_review_revocation` | One irreversible record per review. The committed count per scope is its generation. Scope withdrawal and source rights may change independently. |

Run `make rules-test` on a local Docker engine for T51. It applies Goose from zero, exercises round trip, scope and evidence mismatches, privileges and revocation, then uses the disposable-only `test-down-to-6` command and compares retained M2 release, activation and migration history. It reapplies `00007` to confirm the empty storage can be recreated. A production rollback must retain records and stop consumers. Dropping version 7 would destroy M3 evidence. [Typed storage contract](../milestones/M3_RULE_EVALUATION_CONTRACT.md#pr-04-versioned-synthetic-storage)

### PR-05 loader and current-use gate

1. Use an internal read-only role with a bounded context. Begin a read-only PostgreSQL `REPEATABLE READ` transaction. Load explicitly selected rule-set and review versions under the eligible synthetic scope, release and oriented target. Capture the assessment clock, pointer version and scope generation.
2. Load the exact Zone, manifest, linked source artifacts and independent review from that snapshot. Check every key, geometry, source digest, manifest pin and scope. A missing eligible snapshot yields `COMPLETE / UNKNOWN / NO_ELIGIBLE_RELEASE`. Malformed bindings fail with `SNAPSHOT_INVALID`. End the transaction and run the pure evaluator on the sealed inputs.
3. Before emitting a live result, use a fresh read-only statement snapshot to recheck that exact scope and release, including historical pin eligibility after withdrawal, every contributing source's rights, and the exact review and its revocation. Observe the new scope generation even if the release pointer is unchanged. An ordinary pointer switch can leave the old pin eligible. Revoked evidence yields `COMPLETE / UNKNOWN / EVIDENCE_REVOKED` with zero restricted references. A failed or canceled check yields a safe failure and no partial proof. The observed gate time bounds the authorization claim. [M2 pin rules](../../contracts/openapi/DISCOVERY.md#pins-errors-and-recovery) · [M3 current-use contract](../milestones/M3_RULE_EVALUATION_CONTRACT.md#snapshot-current-use-and-replay)
4. Keep a minimal in-memory synthetic receipt when needed by tests. Retain IDs/versions, digest, purpose, assessment instant, safe reason codes and the gate observation. Keep real user inputs and replay persistence outside PR-04/05. PR-06 owns authorized historical replay.

**Acceptance.** PR-04 owns T51. PR-05 owns T17, T38–T39 and T41–T43. Synchronize an ordinary switch, rollback, withdrawal, source-rights revocation and review revocation between load and emit. Assert snapshot consistency, suppression and safe dependency/cancellation failures. Keep the synthetic gate separate and retain M2 Discovery regressions. [Test matrix](../milestones/M3_TEST_MATRIX.md)

**Implementation.** Migration `00008` exposes the synthetic-only read gate. PR-05 tests coherent load and current-use checks on disposable PostgreSQL. PR-06 audit retention and real-source legal authorization remain separate decisions. [Migration](../../db/migrations/00008_m3_internal_evaluation.sql) · [Integration tests](../../backend/internal/discovery/rule_evaluation_test.go)
