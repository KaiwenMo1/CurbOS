# M3 acceptance report

Reviewed 2026-12-06 on `m3/pr06-synthetic-replay`, based on `805531d5ea50ec511d16163bf95bf4da1b1228ad` (the PR #23 merge). PR-06 merged as `7e617ccabc9758eadfeae46706a949b25351c073` in [PR #24](https://github.com/KaiwenMo1/CurbOS/pull/24). The PR #23 reviewed head `b1b4523df713f1a53913e7c5e9f7b17ee14b3860` passed both hosted jobs before merge. The [M3 decision register](M3_DESIGN_SPEC.md#design-decision-register), [evaluation contract](M3_RULE_EVALUATION_CONTRACT.md), [test matrix](M3_TEST_MATRIX.md) and [PR plan](M3_PR_PLAN_AND_GATES.md) define the accepted scope.

| Decision | State |
| --- | --- |
| Synthetic engineering | **ENGINEERING_ACCEPTED** for the demonstrated synthetic scope. Independent review accepted the exact PR-06 head and both hosted jobs passed before merge. |
| Private real-source technical pilot | **COMPLETE** for the authorized, checksum-pinned CDS capture, QA, analysis and offline source preview. |
| Private real-source legal evaluation | **BLOCKED**. D5 requires independent review of legal authority, coverage, applicability and the physical curb. |
| Real public publication and legal claims | **NO-GO**. M2 source acceptance and public authorization remain open. M3 D6 requires a separate decision. |

## Implementation and evidence

| Approved work item | Exact merged commit and hosted PR evidence | Local regression evidence |
| --- | --- | --- |
| PR-01 · Absolute-time Minimal Core | [#16](https://github.com/KaiwenMo1/CurbOS/pull/16) · `55c1a60f204f443843d4674b8322553a778b9fa5` · [PASS](https://github.com/KaiwenMo1/CurbOS/actions/runs/44972371265) | `make check` · exact UTC half-open intervals, per-interval and whole-stay outcomes, relevant permit facts, bounded work, corruption and synthetic isolation. [Core tests](../../backend/internal/regulations/evaluate_test.go) · [Failure and boundary tests](../../backend/internal/regulations/validation_test.go) |
| PR-02 · Civil-time normalization | [#18](https://github.com/KaiwenMo1/CurbOS/pull/18) · `75da062f4fdf0f3b6cad7df6aad6d2ab2a32562f` · [PASS](https://github.com/KaiwenMo1/CurbOS/actions/runs/44978109423) | `make check` · pinned DST folds/gaps, overnight/date boundaries, scoped calendar evidence, continuous capped stays and host timezone independence. [Civil tests](../../backend/internal/regulations/civil_test.go) · [Admission and cap tests](../../backend/internal/regulations/civil_limits_test.go) |
| PR-03 · Applicability and authority | [#20](https://github.com/KaiwenMo1/CurbOS/pull/20) · `e3ac5717259d7fdc13b914b47680db668d2ae93c` · [PASS](https://github.com/KaiwenMo1/CurbOS/actions/runs/47593271462) | `make check` · T08–T11, T15–T16, T19, T49–T50, T52 and T54. Reviewed scope, exact validity, conflicting authority, exclusions and negative proof for temporary-order gaps. [Reviewed proof tests](../../backend/internal/regulations/reviewed_test.go) |
| PR-04 · Evidence persistence | [#22](https://github.com/KaiwenMo1/CurbOS/pull/22) · `265a2542791fd6fe140ac2fefa0052cb40ae797a` · [PASS](https://github.com/KaiwenMo1/CurbOS/actions/runs/47596119344) | `make rules-test` · T51 exact M2 lineage, typed digest round trip, separated roles, immutability and rollback in disposable PostgreSQL. [Storage tests](../../backend/internal/discovery/rule_storage_test.go) |
| PR-05 · Internal coherent evaluation | [#23](https://github.com/KaiwenMo1/CurbOS/pull/23) · `805531d5ea50ec511d16163bf95bf4da1b1228ad` · [PASS](https://github.com/KaiwenMo1/CurbOS/actions/runs/47616146552) | `make e2e-test` · T17, T38–T39 and T41–T43 cover rollback and interleaved pointer switches, withdrawal, exact rights and review recheck, malformed bindings, cancellation and dependency failure. [Integration tests](../../backend/internal/discovery/rule_evaluation_test.go) |
| PR-06 · Historical synthetic audit | [#24](https://github.com/KaiwenMo1/CurbOS/pull/24) · `7e617ccabc9758eadfeae46706a949b25351c073` · [Reviewed head CI PASS](https://github.com/KaiwenMo1/CurbOS/actions/runs/47618284844) · [Merged main CI PASS](https://github.com/KaiwenMo1/CurbOS/actions/runs/47618915427) | `make e2e-test` · T40 repeats exact permitted and prohibited synthetic stays after scope withdrawal. Wrong role, altered inputs, changed evidence and revoked source rights return safe unavailability with no references. [Replay implementation](../../backend/internal/platform/postgres/ruleevidence/replay.go) · [T40](../../backend/internal/discovery/rule_evaluation_test.go) |

| Command | Observed result |
| --- | --- |
| `make check` | **PASS**. Go vet, Go race tests, web lint/typecheck, 48 web tests and both builds. The pre-existing MapLibre chunk-size advisory remains. |
| `make db-test` and `make rules-test` | **PASS**. Clean Goose Up to 00009, repeat, restart and disposable rollback/reapply. T51 preserves M2 state through rollback. |
| `make api-test` and `make e2e-test` | **PASS**. Live Go/PostgreSQL release and authorization tests, T40, ordinary Chromium readiness/Discovery through Vite and tested recovery. Chromium source-evidence rendering used an isolated synthetic response fixture. |
| `make cds-lint` and `make cds-test` | **PASS**. 74 synthetic tests. |
| `bash db/goose.sh validate`, `cd backend && go mod verify`, shell syntax, Actionlint and whitespace | **PASS**. Migration files 00001–00008 retain their previous bytes. |
| Positive Chromium feature rendering from a real synthetic PostGIS release through the API (M2 T19) | **NOT ASSESSED** at M3 closeout. The later M4-A local run verifies the composed path. [Current evidence](../context/DEVELOPMENT_STATUS.md#m4-a-private-source-evidence-map) [M2 exceptions](M2_ACCEPTANCE_REPORT.md#acceptance-evidence-and-exceptions) |
| Browser compatibility beyond Chromium, production migration/replay, performance or real legal outcomes | **NOT RUN**. |

## Audit use and rollback

An internal evaluation produces a replay receipt only after its original authorization check. The caller retains the receipt with the exact synthetic request, assessment time, release activation, reviewed version and digests of the typed bindings and result. The receipt is an internal integrity comparison, and trusted caller custody matters. Possessing one grants no access or external proof of issuance.

Migration `00009` grants a narrow read to a separate `NOLOGIN` capability. The PostgreSQL function checks membership, frozen synthetic lineage, the exact review and prior activation, and currently retained source rights in one statement. Go revalidates the binding against the original authorization observation, evaluates the original stay and assessment inputs, and compares digests. The result identifies the historical purpose and carries no current-use entitlement. Changed or missing evidence, rights denial and reader access fail closed. The original authorization timestamp and the audit rights observation are distinct. The latter describes the observation in that statement and has no ongoing authority. There is no public API, new receipt store or replay of real user history. [SQL capability and Down](../../db/migrations/00009_m3_synthetic_replay.sql) · [Internal result](../../backend/internal/platform/postgres/ruleevidence/evaluation.go)

Disable audit access by removing auditor membership and taking the internal caller out of use. If migration reversal is needed, the 00009 Down revokes schema usage and drops its reader function while retaining the role, stored evidence, receipts and M2 release history. Existing retained rights and independent review bindings continue to govern. This preserves PostgreSQL authority and bounded synthetic isolation under ADR-016, ADR-023 and ADR-024, the existing API surface under ADR-027, and ADR-028's immutable lineage and publication lifecycle. [Accepted ADRs](../architecture/DECISION_REGISTER.md)

## Real-source boundaries and next work

The owner authorized local technical processing, then dataset-wide profiling of the same three CDS artifacts. The private record retains exact checksums, original pipeline QA, attribution, the three excluded regression segments and a structurally simpler comparison sample. Independent public street centerline data corroborates the source coordinate order and scale for the test corridor. The export's CRS is still undeclared in the manifest. A conditional CRS84 analysis is retained separately from original QA. Physically verified curb faces and independently reviewed legal evidence remain outstanding. [Pilot and private map plan](../context/ROADMAP.md#proposed-parallel-private-real-data-pilot)

Prioritize missing Policy resolution, null/scalar user-class semantics, source activities and max-stay mapping, and field validation of geometry and orientation. Unsupported mappings remain unresolved. D5 needs independent issuers and reviewer evidence, exact scope, complete signs, permits and temporary orders, verified effective times and full-stay coverage. Public use also requires M2 rights and production approval and D6 serving/withdrawal evidence. M4 can proceed as a separately authorized bounded routing and Discovery slice while the legal work continues. [M2 blocker register](M2_ACCEPTANCE_REPORT.md#blocker-register) · [M3 D5/D6](M3_DESIGN_SPEC.md#design-decision-register) · [M4 sequencing](../context/ROADMAP.md#next-m4-engineering-slice)

## Engineering Learning Note

Replay needs both exact historical inputs and a fresh decision about access to retained evidence. Keeping those observations separate lets a withdrawn synthetic release explain a past result while current reads stay closed. The data pilot exposed a parallel distinction: a resolved Policy ID can point to an unusable rule, and a geographically plausible source line still needs field and authority review before it can support eligibility.
