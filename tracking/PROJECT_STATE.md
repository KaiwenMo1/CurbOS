# CurbOS Project State

Updated 2026-12-06.

- **Milestone** M2 engineering closeout at main `646e2454c0c34655bad9962cd273c6a2860270b5`. `ENGINEERING_ACCEPTED` for the bounded merged slice. `REAL_SOURCE_ACCEPTANCE_BLOCKED` and `REAL_PUBLICATION_NO_GO`. M1 foundation merged. [M2 acceptance report](../docs/milestones/M2_ACCEPTANCE_REPORT.md)
- **PR-01** Merged in [PR #1](https://github.com/KaiwenMo1/CurbOS/pull/1) as `d023604`. [PR CI passed](https://github.com/KaiwenMo1/CurbOS/actions/runs/44622343482).
- **PR-02** Merged in [PR #2](https://github.com/KaiwenMo1/CurbOS/pull/2) as `bcfe3ec`. The [PR CI run passed](https://github.com/KaiwenMo1/CurbOS/actions/runs/44624913175).
- **PR-03** Merged in [PR #3](https://github.com/KaiwenMo1/CurbOS/pull/3) as `91bfbad`. The API provides process liveness and bounded PostgreSQL readiness with the PostGIS and Goose baseline. [PR CI passed](https://github.com/KaiwenMo1/CurbOS/actions/runs/44628781477).
- **PR-04** Merged in [PR #4](https://github.com/KaiwenMo1/CurbOS/pull/4) as `9e9aa0b`. The responsive shell and opt-in MapLibre keep the parking-data notice above the map. [PR CI passed](https://github.com/KaiwenMo1/CurbOS/actions/runs/44633196245).
- **PR-05** Merged in [PR #5](https://github.com/KaiwenMo1/CurbOS/pull/5) as `d6ae0d7`. The browser checks PostgreSQL readiness through the existing Go API. The parking-data notice remains visible in every readiness state. [PR CI passed](https://github.com/KaiwenMo1/CurbOS/actions/runs/44663981910).
- **M2 PR-01** Merged in [PR #7](https://github.com/KaiwenMo1/CurbOS/pull/7) as `e0267c0`. The evidence schema enforces release and QA lineage in PostgreSQL.
- **M2 PR-02** Merged in [PR #8](https://github.com/KaiwenMo1/CurbOS/pull/8) as `f35265b`. The final 30-test synthetic suite and [hosted checks](https://github.com/KaiwenMo1/CurbOS/actions/runs/44702356395) passed. [Capture runbook](../data/cds_capture/README.md)
- **M2 PR-03** Merged in [PR #9](https://github.com/KaiwenMo1/CurbOS/pull/9) as `f10ec69`. It validates Stage Schema v2 and prepares private candidate packages. [Hosted checks passed](https://github.com/KaiwenMo1/CurbOS/actions/runs/44705155071). [Validation runbook](../data/cds_validate/README.md)
- **M2 PR-04** Merged in [PR #10](https://github.com/KaiwenMo1/CurbOS/pull/10) as `47776d3`. Private registration, independent verification and approval, and audited pointer changes are available for enrolled synthetic fixtures. [Publication runbook](../data/cds_publish/README.md)
- **M2 PR-05** Merged in [PR #11](https://github.com/KaiwenMo1/CurbOS/pull/11) as `b54c54e`. The pinned Discovery API closes historical pins and cursors on scope withdrawal. [Discovery API contract](../contracts/openapi/DISCOVERY.md)
- **M2 PR-06** Merged in [PR #12](https://github.com/KaiwenMo1/CurbOS/pull/12) as `52e80ea`. The browser uses the pinned Discovery API and shows no verified parking data in ordinary mode. [Frontend runbook](../apps/web/DISCOVERY.md)
- **M2 PR-07** Merged in [PR #13](https://github.com/KaiwenMo1/CurbOS/pull/13) as `646e2454c0c34655bad9962cd273c6a2860270b5`. The offline assessor verifies private artifacts, stage, candidate and projection in a read-only transaction. The original synthetic CDS suite passed 72 tests, including no database changes after successful or failed assessments. The review fix preserves supplied approvals as unverified assertions in report schema v2. Its 74-test synthetic suite and both hosted jobs passed on the final PR head and merged `main`. Real-source independent verification remains `NOT_ASSESSED`. Technical integrity can pass while evidence and publication readiness remain blocked. [Final PR CI](https://github.com/KaiwenMo1/CurbOS/actions/runs/44881372175) · [Merged main CI](https://github.com/KaiwenMo1/CurbOS/actions/runs/44881832483) · [Readiness runbook](../data/cds_readiness/README.md)
- **M2 acceptance exceptions** Historical archive regression, rights/attribution and reviewer verification, per-record QA dispositions, field placement and scope approval, production authorization, and real withdrawal rehearsal remain open. Live synthetic Go/PostGIS reads and Chromium feature rendering were verified separately. The original composed browser-to-PostGIS feature test remains `NOT_ASSESSED`. [Acceptance evidence](../docs/milestones/M2_ACCEPTANCE_REPORT.md#acceptance-evidence-and-exceptions) · [Blocker register](../docs/milestones/M2_ACCEPTANCE_REPORT.md#blocker-register)
- **M3 PR-01 and PR-02** Merged in [PR #16](https://github.com/KaiwenMo1/CurbOS/pull/16) at `55c1a60` and [PR #18](https://github.com/KaiwenMo1/CurbOS/pull/18) at `75da062`. The pure Go evaluator supports exact absolute intervals and pinned synthetic civil-time normalization.
- **M3 PR-03** The reviewed-synthetic evaluator merged in [PR #20](https://github.com/KaiwenMo1/CurbOS/pull/20) at `e3ac571`. The recovered context and verified original Master Pack merged in [PR #21](https://github.com/KaiwenMo1/CurbOS/pull/21) at `5e5e3cd`. It binds fixture evidence, applicability and scoped precedence to the shared exact interval evaluator. The regulation matrix, race tests and `make check` passed locally. [PR-03 contract](../docs/milestones/M3_RULE_EVALUATION_CONTRACT.md#pr-03-reviewed-synthetic-entry-point)
- **M3 PR-04 and PR-05** [PR #22](https://github.com/KaiwenMo1/CurbOS/pull/22) merged synthetic rule evidence storage. [PR #23](https://github.com/KaiwenMo1/CurbOS/pull/23) merged the coherent internal evaluator and current-use recheck as `805531d5ea50ec511d16163bf95bf4da1b1228ad`. Both reviewed-head hosted jobs passed.
- **M3 PR-06** Synthetic replay and T40 passed locally on `m3/pr06-synthetic-replay`. Milestone engineering acceptance awaits independent review. The authorized private technical pilot and dataset profiling completed. Real legal evaluation is blocked and real public release remains NO-GO. [M3 acceptance report](../docs/milestones/M3_ACCEPTANCE_REPORT.md)
- **Next engineering action** Review PR-06, then authorize a bounded M4 Discovery slice and a private map integration. Review of real legal evidence proceeds independently. [Roadmap](../docs/context/ROADMAP.md#next-m4-engineering-slice)

## M1 acceptance evidence

| Requirement | Status | Evidence |
|---|---|---|
| PR-01 pinned toolchains, repository foundation, and reproducible checks | PASS | `make bootstrap` and `make check` passed from a clean export of the PR-05 source. The latter ran 29 frontend tests, Go race tests, and both builds. |
| PR-02 PostGIS startup, Goose migration and persistence | PASS | `make db-test` and the combined gate applied and repeated the migration on PostgreSQL 17.11/PostGIS 3.6.4 and preserved history through restart and container recreation. |
| PR-03 liveness, readiness and outage behavior | PASS | `make api-test` passed. The browser gate also observed `/healthz` at 200 while `/readyz` returned 503. |
| PR-04 responsive map and honest evidence state | PASS | Merged PR-04 desktop, tablet, mobile, and fallback checks. PR-05 Chromium verified that trip mode and backend readiness changes preserve the configured map and no-data notice. |
| PR-05 browser-to-Go-to-PostGIS and startup/teardown runbook | PASS locally | `make e2e-test` verified real ready, database-down, recovered, and API-down responses in Chromium. The offline check and rejected proxy targets showed safe behavior. SIGINT and SIGTERM tests while PostgreSQL was paused confirmed process, build, container, and volume cleanup. |
| PR-05 hosted CI on GitHub | PASS | [Hosted foundation and end-to-end checks](https://github.com/KaiwenMo1/CurbOS/actions/runs/44663981910). |
| Truthful data boundaries and secret hygiene | PASS | The only test style is a temporary synthetic background. The browser gate checked the parking notice across states. The changed-file credential scan and planning manifest verification passed. |
| Engineering review, runbook, and handoff | PASS locally | The README covers startup, failure recovery, data-preserving teardown, and the one-command integration gate. Local self-review is complete. |
| PR-05 merge | PASS | [GitHub records PR #5 as merged](https://github.com/KaiwenMo1/CurbOS/pull/5). |

M0 data feasibility remains open. The current evidence provides no basis for verified parking recommendations. Live basemap providers and browsers other than Chromium were outside the PR-05 validation. [M0/M1 acceptance gates](../docs/milestones/M0_M1_ACCEPTANCE_AND_GATES.md)

**Engineering Learning Note.** Go returns 503 when PostgreSQL cannot satisfy the baseline probe, even as its liveness route continues returning 200. The Vite proxy returns 502 when Go is stopped. The browser displays these separately from a failed fetch, and an explicit retry recovers after the database resumes without restarting the browser or Go.

## M2 Design Research Backlog

- Compare CurbLR, Open Mobility Foundation CDS, SharedStreets Curb Map, OSM Parking Lanes, and GeoLibre against the existing CurbOS schema and evidence requirements.
- Keep God's Eye View, Argos Atlas, and World Monitor as inspirations for future geospatial and event intelligence. This research is deferred beyond M1.

[AGENTS.md](../AGENTS.md) and the [accepted ADRs](../docs/architecture/DECISION_REGISTER.md) govern architecture. Update this record when PR status, evidence, blockers, or the next authorized action changes. Include an ADR compliance check and Engineering Learning Note in each PR. Propose changes to accepted ADRs for human review before implementing them.
