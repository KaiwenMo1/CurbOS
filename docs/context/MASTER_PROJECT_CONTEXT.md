# CurbOS project context

**Recovered** 2026-11-22. **Reconciled** 2026-12-06. **Code baseline** `af793fa907beb90f6f470c9243bd9028e29bbcb0`, the PR #26 merge. This index describes that runtime baseline and links current work. Recheck Git and the latest decision records when starting a new session.

## Start here

[CONFIRMED] CurbOS is a street-parking-first, map-oriented project. Its product goal is to help drivers compare potential parking near home or a destination using evidence about the entire stay and uncertainty at arrival. The ordinary app currently provides a map workspace and an evidence-labeled Discovery surface with no authorized public parking release. Its implemented legal evaluator is internal and synthetic-only. [Architecture baseline](../core/ARCHITECTURE_BASELINE_v1.0.md) · [Web entry point](../../apps/web/src/App.tsx) · [Ordinary Discovery read](../../backend/internal/discovery/model.go) · [Regulation model](../../backend/internal/regulations/model.go)

[CONFIRMED] ADR-001–028 and explicit later human decisions govern architecture. Use code, migrations and tests to establish observed behavior. Use milestone contracts and approval records to establish permitted scope. Preserve both when they differ and flag genuine conflicts. These summaries are a navigation and recovery layer. [AGENTS.md](../../AGENTS.md) · [Decision register](../architecture/DECISION_REGISTER.md) · [ADR-028](../adr/ADR-028_VALIDATED_STAGING_ATOMIC_PUBLICATION.md)

| Label | How to read it |
| --- | --- |
| `[CONFIRMED]` | Directly supported by source, configuration, tests, Git, or a named approved record. The claim specifies whether it concerns behavior, test evidence or design. |
| `[INFERRED]` | Supported by repository evidence but unstated as an explicit requirement or decision. |
| `[PLANNED]` | Recorded design or milestone work that is still pending. |
| `[PARTIAL]` | A specific subset exists or has evidence, with the missing scope stated. |
| `[UNKNOWN]` | The available records cannot establish the answer. |

## System at a glance

| Area | Recovered state |
| --- | --- |
| M0 feasibility | [PARTIAL] Los Angeles official sources and pilot candidates have research references. Meter inventory quality, occupancy joins and freshness, and the planned 20-block-face field/legal audit remain open. Later M2 CDS snapshot observations have a different evidence basis. [M0 source of truth](../../tracking/M0_STATUS_AND_SOURCE_OF_TRUTH.md) · [M2 acceptance](../milestones/M2_ACCEPTANCE_REPORT.md) |
| M1 foundation | [CONFIRMED] React/Vite/MapLibre workspace, Go HTTP health/readiness, PostgreSQL/PostGIS/Goose, local Compose and CI. [Baseline checks](../../Makefile) · [M1 evidence](../../tracking/PROJECT_STATE.md) |
| M2 evidence engineering | [CONFIRMED] Offline manifest capture, private QA and candidate preparation, separated synthetic publication workflow, pinned Discovery API and browser surface, and private readiness reporting. `ENGINEERING_ACCEPTED` is limited to the demonstrated slice. `REAL_SOURCE_ACCEPTANCE_BLOCKED` and `REAL_PUBLICATION_NO_GO` still apply. [Formal acceptance](../milestones/M2_ACCEPTANCE_REPORT.md) |
| M3 eligibility | [PARTIAL] M3 PR-01 exact absolute-time proof and PR-02 pinned civil-time normalization merged. The reviewed manifest, applicability, authority and coverage are human-approved and merged in PR #20. Reviewed persistence merged in PR #22. Coherent internal loading and use-time checks merged in PR #23. PR-06 audit replay merged in PR #24. Synthetic engineering is accepted. Independent real-source legal review remains open. [M3 acceptance](../milestones/M3_ACCEPTANCE_REPORT.md) · [Current status](DEVELOPMENT_STATUS.md) |
| City reuse | [CONFIRMED] Closed PR #19 demonstrated two differently configured synthetic cities with the same evaluator. The branch and research are retained. [Closed PR #19](https://github.com/KaiwenMo1/CurbOS/pull/19) |

[CONFIRMED] The web app runs React/TypeScript with local component state and MapLibre, the HTTP application is a Go modular monolith using pgx, and Python tools handle offline capture and review prep. PostgreSQL/PostGIS is authoritative for the stored evidence and publication pointers. Go's pure `regulations` package is exercised directly in tests. [Architecture map](TECHNICAL_ARCHITECTURE.md) · [Repository map](CODEBASE_STRUCTURE.md)

[CONFIRMED] Core safeguards are explicit unknowns, separate Discovery and Verified Recommendations, exact target and full-stay proof, independent legal/fit/occupancy/prediction dimensions, private-by-default user parking information, and synthetic isolation. A structurally usable Policy or matched UUID supplies evidence about a source record. Reviewed authority, scope, applicability and coverage are separate requirements. [Product requirements](PRODUCT_REQUIREMENTS.md) · [M3 rule contract](../milestones/M3_RULE_EVALUATION_CONTRACT.md)

## Continue from here

1. [CONFIRMED] Read [AGENTS.md](../../AGENTS.md), check status and fetch current main when permitted. Review the current source and named milestone gates before assuming an earlier session's progress.
2. [PLANNED] Review M4-C local routing against the separate private serving boundary. M4-A and M4-B merged the local map and shared destination search. The Historic Core pilot completed owner-authorized private capture, geometry QA, dataset-wide profiling and source visualization. Independent curb placement and legal evidence remain pending. Source use, private ingestion, private legal evaluation and public authorization are separate gates. [Roadmap](ROADMAP.md) · [Open decisions](OPEN_QUESTIONS.md)
3. [CONFIRMED] Keep real-source acquisition/replay, independently verified rights and evidence, public release and legal assertions behind their own approvals. Record exact checks, baseline and what remains unassessed. [Known limitations](KNOWN_ISSUES.md)
4. [CONFIRMED] Choose a session handover. [Codex execution](handovers/CODEX_HANDOVER.md) · [ChatGPT product and design](handovers/CHATGPT_HANDOVER.md)

| Topic | Companion |
| --- | --- |
| Vision, requirements and current behavior | [Overview](PROJECT_OVERVIEW.md) · [Feature catalog](FEATURE_CATALOG.md) · [User flows](USER_FLOWS.md) |
| Runtime and data contracts | [Architecture](TECHNICAL_ARCHITECTURE.md) · [Database](DATABASE_SCHEMA.md) · [API](API_DOCUMENTATION.md) · [Design system](DESIGN_SYSTEM.md) |
| Evidence and history | [Status](DEVELOPMENT_STATUS.md) · [Decision log](DECISION_LOG.md) · [Open questions](OPEN_QUESTIONS.md) |

[CONFIRMED] The [original M3 Master Pack](history/M3_MASTER_PACK_v1.0_2026-11-21.md) matches the supplied original file and preserves H01–H11, A-01–A-24 and C-01–C-05. The [archive verification](DECISION_LOG.md#historical-registers-and-current-closure) records its digest and the earlier conversion difference. Its pending/unauthorized labels describe 2026-11-21. Use the [decision cross-reference](DECISION_LOG.md#historical-registers-and-current-closure) and verified Git state for current status. [UNKNOWN] Unrecorded conversations, rationales and off-repository operations remain outside the recovered record. The locally available approved M2 pack was used as corroboration. Its design approval and the current source are distinct records. [Recovery limits](OPEN_QUESTIONS.md#historical-context)
