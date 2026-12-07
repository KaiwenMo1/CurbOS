# Development status

**Reconciled 2026-12-06** on the M4-C branch from main `af793fa907beb90f6f470c9243bd9028e29bbcb0` after PR #26 merged. The original recovery baseline was `75da062f4fdf0f3b6cad7df6aad6d2ab2a32562f`. [Current baseline](https://github.com/KaiwenMo1/CurbOS/tree/af793fa907beb90f6f470c9243bd9028e29bbcb0)

| Status | Capability and evidence |
| --- | --- |
| Implemented | [CONFIRMED] M1 PRs #1–#5 merged, local foundation and ordinary browser-to-Go-to-PostGIS readiness. Map redesign #6 merged at `fa05138`. [M1 evidence](../../tracking/PROJECT_STATE.md) · [Workspace redesign](https://github.com/KaiwenMo1/CurbOS/pull/6) |
| Implemented, bounded synthetic evidence | [CONFIRMED] M2 PRs #7–#13 merged. PR #14 formalized engineering acceptance. Capture, validation, publication guard, Discovery and readiness tools exist. `ENGINEERING_ACCEPTED` has acceptance exceptions. [M2 work items and exact merged evidence](../milestones/M2_ACCEPTANCE_REPORT.md#seven-approved-work-items-and-merged-evidence) · [Closeout](https://github.com/KaiwenMo1/CurbOS/pull/14) |
| Implemented, synthetic only | [CONFIRMED] M3 design #15 merged `296c815`. PR-01 #16 merged `55c1a60`, including interval-relevant permit citations. Civil-time design #17 merged `bd00b42`. PR-02 #18 merged `75da062`, including final calendar removal/replacement provenance fix from `231aa3d`. [M3 design](https://github.com/KaiwenMo1/CurbOS/pull/15) · [Absolute core](https://github.com/KaiwenMo1/CurbOS/pull/16) · [Civil design](https://github.com/KaiwenMo1/CurbOS/pull/17) · [Civil implementation](https://github.com/KaiwenMo1/CurbOS/pull/18) |
| Partial or blocked | [PARTIAL] Discovery layers can render test evidence and pin details. Real-source public serving and legal eligibility remain blocked. The live synthetic PostGIS-to-Chromium feature path passed on the M4-A reviewed head and merged in PR #25. [Acceptance exceptions](../milestones/M2_ACCEPTANCE_REPORT.md#acceptance-evidence-and-exceptions) |
| Archived research | [CONFIRMED] PR #19 was closed without merge. Branch `spike/city-adapter-reuse` retains `ae1a3a717fa53b307bfc12a1e4b1c96ddb965ff8` and the two-profile synthetic experiment. [Closed PR](https://github.com/KaiwenMo1/CurbOS/pull/19) · [Draft CI](https://github.com/KaiwenMo1/CurbOS/actions/runs/45068264390) |
| Merged, synthetic only | [CONFIRMED] M3 PR-03 in merged PR #20 implements reviewed synthetic manifests, directed precedence, exclusions and tracked temporary-order freshness. The follow-up was pushed at `b610848a5b78dfc203cf3ca4a333241e683efd99`. Local focused regression, Go tests and race tests, and `make check` passed for that head. Both hosted CI jobs passed. [Merged PR #20](https://github.com/KaiwenMo1/CurbOS/pull/20) · [Exact-head CI](https://github.com/KaiwenMo1/CurbOS/actions/runs/47593271462) |
| Next gates | [PARTIAL] PR-04 storage and PR-05 internal integration merged. PR-06 synthetic replay passed local and hosted gates and merged. The private technical pilot completed capture, geometry QA, wider profiling and an offline preview. D5 private legal evaluation and D6 public authorization remain open. [M3 acceptance](../milestones/M3_ACCEPTANCE_REPORT.md) · [Roadmap](ROADMAP.md) |
| Known broken behavior | [UNKNOWN] No baseline runtime failure was reproduced in the recovery checks. This is bounded validation. [Known limitations](KNOWN_ISSUES.md) |
| Off-repository or unassessed | [UNKNOWN] Any production deployment, production migration application or operator approval, legal coverage, or performance beyond the recorded tests. [Open questions](OPEN_QUESTIONS.md) |

## PR-04 synthetic rule storage

[CONFIRMED] PR #21 reconciled context and the restored original Master Pack. It merged at `5e5e3cddf0e740a5d8607008d2dd22c6c8c5731f`, the baseline for `m3/pr04-rule-evidence`. PR-04 implements approved D4 storage with migration `00007`, a separately imported Go storage codec, and T51. Its runtime package remains outside the API command dependency graph. PR #22 merged at `265a2542791fd6fe140ac2fefa0052cb40ae797a`, the PR-05 base. [Storage merge](https://github.com/KaiwenMo1/CurbOS/pull/22) [Context merge](https://github.com/KaiwenMo1/CurbOS/pull/21) · [D4 storage](DATABASE_SCHEMA.md#d4-storage-and-loading)

| PR-04 local gate | Result |
| --- | --- |
| `make rules-test` | **PASS**. Clean Up to 7, repeat, strict typed round trip including nanoseconds, exact lineage and digest rejection, role separation, revocation and immutable records. Down to 6 preserved an active synthetic M2 release, its pointer, its events and previous migration history. Up recreated empty M3 storage. |
| `make check` and `make db-test` | **PASS**. Includes M3 regressions and the synthetic engine's isolation from the API, 48 frontend tests, and clean/repeat database checks. |
| Goose `validate`, `go mod verify`, shell syntax, Actionlint and whitespace | **PASS**. Migrations 00001–00006 have their original bytes. |
| `make cds-lint`, `make cds-test` | **PASS**. 74 synthetic CDS tests. |
| `make e2e-test` | **PASS** on retry. API, Discovery and Chromium gates completed. The first attempt lacked WSL Chromium libraries. The retry used a temporary user-space extraction of the missing libraries. |
| Private pilot capture, validation and preview during PR-04 | **NOT RUN** in that slice. The subsequent owner-authorized execution is recorded under the pilot in the roadmap. |

## PR-05 internal evaluation

[CONFIRMED] PR #23 merged migration `00008`, a bounded synthetic loader and a separate use-time authorization statement. Local `make api-test` and `make e2e-test` passed T17, T38–T39 and T41–T43 with deterministic database interleavings, geometry and evidence mismatch rejection, exact review validity, cancellation and database failures. `make check`, `make rules-test`, `make cds-lint` and all 74 `make cds-test` cases passed. Both hosted jobs passed on the reviewed head. The proof path is available only internally. [Merged PR #23](https://github.com/KaiwenMo1/CurbOS/pull/23) · [Exact-head CI](https://github.com/KaiwenMo1/CurbOS/actions/runs/47616146552) [D4 contract](../milestones/M3_RULE_EVALUATION_CONTRACT.md#snapshot-current-use-and-replay) · [Private pilot findings](ROADMAP.md#proposed-parallel-private-real-data-pilot)

## PR-06 synthetic audit replay

[CONFIRMED] Merged PR #24 includes migration `00009`, a narrowly granted audit read, an internal receipt and replay, and T40. `make check`, `make db-test`, `make rules-test`, `make api-test`, `make e2e-test`, `make cds-lint` and `make cds-test` passed locally. The real-source technical pilot and the legal/publication gates have separate dispositions. [Exact scope and validation](../milestones/M3_ACCEPTANCE_REPORT.md)

## M4-A private source evidence map

[CONFIRMED] Merged PR #25 added the loopback launcher. It renders a bounded GeoJSON bundle in the shared React/MapLibre canvas and evidence detail view. The owner approved the seven selected source Zones in an isolated local browser and the derived screenshots in the private pilot workspace. Local `make e2e-test` passed synthetic preview controls, request isolation and the composed M2 T19 path through the disposable PostgreSQL fixture, Go HTTP, Vite and Chromium. The production entry, ordinary API and publication gates retain their existing scope. M4-D remains planned. [Preview runbook](../../apps/web/PRIVATE_PREVIEW.md) · [M4 sequence](ROADMAP.md#next-m4-engineering-slice)

## M4-B shared private destination search

[CONFIRMED] PR #26 merged private destination search. The owner extended local engineering use to the checksum-verified Historic Core source Area. The export checks reciprocal Area membership and retained QA. A temporary, indexed PostGIS corpus supports one shared adaptive query for both journeys. Private browser tests and the real pilot observed the radius, counts and repeatable ordering. The local measurements remain in the private workspace. Legal evidence, public serving, OSRM and ranking retain separate gates. [Runbook](../../apps/web/PRIVATE_PREVIEW.md#private-destination-search) · [Next slice](ROADMAP.md#next-m4-engineering-slice)

## M4-C local routing

[PARTIAL] The review branch enriches the same private search using pinned local car and foot OSRM graphs. The private pilot checked both profile matrices, compared selected routes with their matrix estimates, tested an out-of-graph origin and captured desktop and mobile Chromium. Routing keeps static ETAs, candidate snap evidence and estimated stays separate from legal eligibility and physical access. Measurements and screenshots are retained in the authorized private workspace. `make check`, `make db-test`, `make api-test`, `make e2e-test`, `make cds-lint`, `make cds-test`, `make rules-test` and Goose validation passed locally. Next action is independent M4-C review. [Routing runbook](../../apps/web/PRIVATE_PREVIEW.md#add-local-routing) · [Next slice](ROADMAP.md#next-m4-engineering-slice)

[PARTIAL] The M4-C scope correction adds local street, building and POI context and shared destination and origin autocomplete from the same OSM crop. The planner keeps manual coordinates and detailed evidence behind disclosures. Desktop and mobile Chromium exercised real address and POI suggestions, private PostGIS search, selected local routes and loopback-only browser requests. Screenshots and browser evidence remain in the authorized workspace. [Private setup](../../apps/web/PRIVATE_PREVIEW.md#downtown-basemap-and-address-search)

## Historical recovery checks

| Check | Result |
| --- | --- |
| `make check` on the recovery worktree | **PASS** [CONFIRMED]. Go race tests, frontend lint, typecheck and 48 Vitest tests, and Go/web builds. Existing Vite large-chunk warning remains. |
| `bash db/goose.sh validate` and `cd backend && go mod verify` | **PASS** [CONFIRMED]. Migration file validation and module checksum verification. |
| Hosted exact main baseline | **PASS** [CONFIRMED]. Foundation checks and Database foundation checks. [GitHub Actions](https://github.com/KaiwenMo1/CurbOS/actions/runs/45067738067) |
| Fresh local `make db-test`, `make api-test`, `make e2e-test`, `make cds-test` during recovery | **NOT RUN** [CONFIRMED]. Historical and hosted evidence is cited separately. |
| Real archive replay, production checks, and new browser/provider compatibility | **NOT RUN** [CONFIRMED]. Prior acceptance evidence remains bounded. |

[CONFIRMED] The older [Project State](../../tracking/PROJECT_STATE.md) preserves M1/M2 evidence and records the current review boundary. The [M0 source-of-truth index](../../tracking/M0_STATUS_AND_SOURCE_OF_TRUTH.md) is likewise a dated research index. Prefer the named current baseline and milestone gates when deciding next work. Update this file after future implementations and link the actual check output or CI run.
