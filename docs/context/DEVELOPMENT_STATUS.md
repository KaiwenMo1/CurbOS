# Development status

**Reconciled 2026-12-07** on the M5-A review branch from main `0271dd86e20f0936ab7025fed21bbecd45576d52` after PR #28 merged. The original recovery baseline was `75da062f4fdf0f3b6cad7df6aad6d2ab2a32562f`. [Current baseline](https://github.com/KaiwenMo1/CurbOS/tree/0271dd86e20f0936ab7025fed21bbecd45576d52)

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

[CONFIRMED] Merged PR #25 added the loopback launcher. It renders a bounded GeoJSON bundle in the shared React/MapLibre canvas and evidence detail view. The owner approved the seven selected source Zones in an isolated local browser and the derived screenshots in the private pilot workspace. Local `make e2e-test` passed synthetic preview controls, request isolation and the composed M2 T19 path through the disposable PostgreSQL fixture, Go HTTP, Vite and Chromium. The production entry, ordinary API and publication gates retain their existing scope. [Preview runbook](../../apps/web/PRIVATE_PREVIEW.md) · [M4 sequence](ROADMAP.md#next-m4-engineering-slice)

## M4-B shared private destination search

[CONFIRMED] PR #26 merged private destination search. The owner extended local engineering use to the checksum-verified Historic Core source Area. The export checks reciprocal Area membership and retained QA. A temporary, indexed PostGIS corpus supports one shared adaptive query for both journeys. Private browser tests and the real pilot observed the radius, counts and repeatable ordering. The local measurements remain in the private workspace. Legal evidence, public serving, OSRM and ranking retain separate gates. [Runbook](../../apps/web/PRIVATE_PREVIEW.md#private-destination-search) · [Next slice](ROADMAP.md#next-m4-engineering-slice)

## M4-C local routing and map UX

[CONFIRMED] PR #27 merged the basemap, autocomplete, and local car and foot routing. Both hosted jobs passed on reviewed head `66f5cc5072ea78a07397b99e4fbe406ae5f2c4ae`. The earlier local E2E suite passed. The final local E2E repeat was interrupted by Docker Desktop. The graph and geocoder cover a bounded downtown crop, routing uses static weights, and a changed OSRM port requires a workspace relaunch. Geocoder pack and process identity rely on the operator, with no equivalent of the per-response OSRM graph/profile check. [Reviewed CI](https://github.com/KaiwenMo1/CurbOS/actions/runs/47740040474) · [Private planner setup](../../apps/web/PRIVATE_PREVIEW.md#downtown-basemap-and-address-search)

## M4-D private ranking

[CONFIRMED] [PR #28](https://github.com/KaiwenMo1/CurbOS/pull/28) merged at `0271dd86e20f0936ab7025fed21bbecd45576d52`. Both hosted jobs passed for the approved head `98a63c4bf3f9544517751bb013a04dbdcf07b227`. M4 engineering is complete within the approved private Discovery scope. The four ranking modes preserve evidence groups, distinguish missing metrics and use stable ties. The pilot verified three real landmarks, selected route consistency and loopback-only requests in Chromium. Real legal evaluation and public serving remain blocked. [Reviewed CI](https://github.com/KaiwenMo1/CurbOS/actions/runs/47742610059) · [Ranking runbook](../../apps/web/PRIVATE_PREVIEW.md#compare-nearby-curb-segments)

## M5-A private live meter observations

[PARTIAL] The review branch runs one LADOT polling worker with a separate private PostGIS meter schema, retained poll bytes, exact meter ID joins and bounded viewport reads. The browser displays stale, unknown and observed states with timestamps, independent of legal eligibility. Measured coverage was 35,024 usable inventory points and 3,354 joined feed spaces. The expanded DTLA CDS corpus retains all 22,794 source records with 10,901 searchable, and the central LA map includes Downtown, Hollywood and Westwood. [Source audit](../milestones/M5_A_LADOT_FEED_AUDIT.md) · [Runbook](../../apps/web/PRIVATE_PREVIEW.md#live-ladot-meter-occupancy)

[CONFIRMED] Local disposable meter, DB/API/Chromium E2E, CDS, rules and standard checks passed. Real Chromium checked downtown and Hollywood with loopback-only traffic, timestamped states and selected routes. The first shared-map regression was resolved. A transient WSL connection refusal on the earlier parallel rules run cleared on the sequential rerun. No verified parking legality, public activation, historic-attachment assessment, long-run feed SLA or non-Chromium compatibility is claimed. D5 needs exact posted-sign evidence, reviewed coverage and authority. Next action is review of the M5-A draft and independent preparation of the physical field packet.

[CONFIRMED] The product acceptance follow-up on PR #29 starts from `c37b188` and adds metered spaces to the same bounded destination search as CDS segments. The private Chromium check at Weyburn and Gayley found 43 meter spaces and zero CDS segments within 100 m, with zero fresh vacant and zero fresh occupied observations. The Last Bookstore search found 26 meter spaces and eight CDS segments at the same radius. The tests exercised both time defaults, a scheduled Los Angeles trip, exact route pinning and vacancy-only filtering. The separate source identities and real legal and public gates still apply. [Draft PR #29](https://github.com/KaiwenMo1/CurbOS/pull/29) · [Product acceptance evidence](../milestones/M5_A_LADOT_FEED_AUDIT.md#destination-search-acceptance)

[PARTIAL] The separate `m5/availability-coverage-review` worktree starts at PR #29 head `7f45bcd`. It adds a private live-feed diagnostic, provider check and last-reported map layer. Two sampled overnight windows confirm sparse fresh observations, while daytime coverage and historical session feasibility remain open. Return to the existing draft for independent integration review. [Availability feasibility](../milestones/M5_AVAILABILITY_FEASIBILITY.md)
