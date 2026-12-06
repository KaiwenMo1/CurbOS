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

[PLANNED] M3 versioned legal rules, certificates, approved storage keys and audit/replay data require future design and an additive migration. Current `rules` tables are M2 source evidence. [M3 PR-04](../milestones/M3_PR_PLAN_AND_GATES.md#pr-04--additive-rules-evidence-storage)

[CONFIRMED] Run `bash db/goose.sh validate` for file validation, and `make db-migrate`/`make db-status` for the local stack. The rollback commands in the wrapper are disposable-only checks. Use audited pointer operations for release rollback. [UNKNOWN] No production migration status or production restore rehearsal was established. [Goose wrapper](../../db/goose.sh) · [M2 rollback](../milestones/M2_ACCEPTANCE_REPORT.md#migrations-rollback-and-retention)

## Proposed D4 storage and loading

[PLANNED] Start with one frozen, synthetic M2 release and one exact oriented Zone. Reuse M2 provenance and activation. Keep migrations 00001–00006 immutable. The following is a design for review. [M3 plan](../milestones/M3_PR_PLAN_AND_GATES.md) · [Evidence DDL](../../db/migrations/00002_m2_evidence_foundation.sql)

| Added record | Minimum columns and invariants |
| --- | --- |
| `rules.rule_set_version` | Immutable ID/version, scope, release, batch, source Zone, reviewed geometry digest, orientation revision and side. Bind `(scope_key, release_id)` and `(batch_id, release_id)` to `sources.dataset_release`, and `(release_id, source_zone_id)` to `geo.release_curb_zone`. Check the geometry digest against that frozen Zone at seal and load. A nullable physical resource link retains its existing reviewed identity. Store the versioned typed manifest as JSONB plus its exact digest and semantics version. |
| `rules.rule_set_evidence` | Key `(rule_set_id, evidence_ref)`. Record exact origin batch, component role, artifact ID, record locator, and the expected artifact SHA-256. Reference `sources.import_artifact(batch_id, component_role, artifact_id)` and confirm dataset and digest against `raw_artifact` on seal and load. The first fixture can use only its release batch. Any later contributing batch needs an explicit reviewed dependency. |
| `rules.rule_set_review` | Independently provisioned review ID/version, rule-set ID, exact manifest digest, reviewer and authorized fixture authority, and assessment validity. Composite FK binds the exact version/digest. Keep the attestation immutable. If revocation storage is needed, use a separately controlled one-way revocation keyed by review ID. |
| Per-scope authorization generation | One monotonic integer per scope for M3 authorization changes, advanced in the same transaction as the change. Record the M2 pointer version separately. Always recheck exact dependencies. M2 withdrawal or rights changes may occur without advancing an M3 generation. |

[PLANNED] Choose a single typed Go JSON codec for the first slice. Decode strictly and recompute the digest using the PR-03 ordered manifest representation. JSONB object layout and `jsonb::text` are storage details. Preserve list order, timestamp precision and timezone/calendar pins. Reject unknown fields, unsupported effects, invalid same-version content and evidence rows that disagree with the payload before sealing. The current fixture pin includes its vehicle and permit facts. The first synthetic workflow can persist that exact fixture. Real request facts and review criteria need an approved separate binding before real evaluation.

### PR-05 loader and current-use gate

1. Use an internal read-only role with a bounded context. Begin a read-only PostgreSQL `REPEATABLE READ` transaction. Select one scope, release and rule-set version under the existing eligible synthetic selection rules. Capture the assessment clock, pointer version and scope generation.
2. Load the exact Zone, manifest, linked source artifacts and independent review from that snapshot. Check every key, geometry, source digest, manifest pin and scope. A missing eligible snapshot yields `COMPLETE / UNKNOWN / NO_ELIGIBLE_RELEASE`. Malformed bindings fail with `SNAPSHOT_INVALID`. End the transaction and run the pure evaluator on the sealed inputs.
3. Before emitting a live result, use a fresh read-only statement snapshot to recheck that exact scope and release, including historical pin eligibility after withdrawal, every contributing source's rights, and the exact review and its revocation. Observe the new scope generation even if the release pointer is unchanged. An ordinary pointer switch can leave the old pin eligible. Revoked evidence yields `COMPLETE / UNKNOWN / EVIDENCE_REVOKED` with zero restricted references. A failed or canceled check yields a safe failure and no partial proof. The observed gate time bounds the authorization claim. [M2 pin rules](../../contracts/openapi/DISCOVERY.md#pins-errors-and-recovery) · [M3 current-use contract](../milestones/M3_RULE_EVALUATION_CONTRACT.md#snapshot-current-use-and-replay)
4. Keep a minimal in-memory synthetic receipt when needed by tests. Retain IDs/versions, digest, purpose, assessment instant, safe reason codes and the gate observation. Keep real user inputs and replay persistence outside PR-04/05. PR-06 owns authorized historical replay.

**Acceptance.** PR-04 owns T51 and should prove clean/repeat migration, disposable rollback preserving M2 history, frozen binding and least privilege, including wrong scope, release, batch, geometry, evidence digest and review. PR-05 owns T17, T38–T39 and T41–T43. Synchronize an ordinary switch, rollback, withdrawal, source-rights revocation and review revocation between load and emit. Assert snapshot consistency, suppression and safe dependency/cancellation failures. Keep the synthetic gate separate and retain M2 Discovery regressions. [Test matrix](../milestones/M3_TEST_MATRIX.md)

**Open for approval.** Exact rule-set selection when more than one eligible reviewed version exists, narrow writer/reviewer and runtime role grants, the one-way revocation write and generation owner, and the persisted codec/precision contract. PR-06 audit retention and every real-source authorization remain separate decisions.
