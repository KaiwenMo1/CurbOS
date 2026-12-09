# CurbOS project context

**Recovered** 2026-11-22. **Reconciled** 2026-12-09. **Code baseline** `c91742f82bbbcec6fe7236347934b5f8955b99fb`, the PR #44 merge. This index links the runtime, measured evidence and open approvals.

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

[CONFIRMED] The [public Greater LA Lite app](https://kaiwenmo1.github.io/CurbOS/) is deployed from PR #42 merge `efbb7a91ce952f94461561ba72ccea19a38fe439`. The owner approved the exact ODbL regional data, Public Domain LADOT snapshot and CC0 historic permits. The [synthetic demo](https://kaiwenmo1.github.io/CurbOS/demo/) has a separate path. City geometry and CDS stay local. PR #43 merged the corrected optional cache. Pages continues serving the approved snapshot while the preferred Oracle Always Free endpoint awaits owner setup and verification. [Release evidence](DEVELOPMENT_STATUS.md#public-release-and-independent-occupancy-refresh)


## Current direction

The owner prioritizes residential work in LA. Verify the eight Westwood driveways and adjacent curb boundaries with dated images and independent street-side observations. Use the private eight-pin collection packet with owner photos or authorized Mapillary imagery. BOE derivative and public redistribution rights remain open. Start with the standalone cache on an owner-controlled Oracle A1 VM. Use the loopback CDS regulation overlay for Downtown and the eight separately labeled City leads for Westwood. The everyday private command is `make private-dev`. [Current priorities](ROADMAP.md#depth-first-breadth-ready) · [OCI runbook](../../apps/web/PUBLIC_DEMO.md#deploy-the-cache-on-oracle-always-free) · [Westwood image workflow](../../apps/web/PUBLIC_DEMO.md#classify-dated-westwood-curb-evidence-offline)


## System at a glance

| Area | Recovered state |
| --- | --- |
| M0 feasibility | [PARTIAL] Los Angeles official sources and pilot candidates have research references. Meter inventory quality, occupancy joins and freshness, and the planned 20-block-face field/legal audit remain open. Later M2 CDS snapshot observations have a different evidence basis. [M0 source of truth](../../tracking/M0_STATUS_AND_SOURCE_OF_TRUTH.md) · [M2 acceptance](../milestones/M2_ACCEPTANCE_REPORT.md) |
| M1 foundation | [CONFIRMED] React/Vite/MapLibre workspace, Go HTTP health/readiness, PostgreSQL/PostGIS/Goose, local Compose and CI. [Baseline checks](../../Makefile) · [M1 evidence](../../tracking/PROJECT_STATE.md) |
| M2 evidence engineering | [CONFIRMED] Offline manifest capture, private QA and candidate preparation, separated synthetic publication workflow, pinned Discovery API and browser surface, and private readiness reporting. `ENGINEERING_ACCEPTED` is limited to the demonstrated slice. `REAL_SOURCE_ACCEPTANCE_BLOCKED` and `REAL_PUBLICATION_NO_GO` still apply. [Formal acceptance](../milestones/M2_ACCEPTANCE_REPORT.md) |
| M3 eligibility | [PARTIAL] M3 PR-01 exact absolute-time proof and PR-02 pinned civil-time normalization merged. The reviewed manifest, applicability, authority and coverage are human-approved and merged in PR #20. Reviewed persistence merged in PR #22. Coherent internal loading and use-time checks merged in PR #23. PR-06 audit replay merged in PR #24. Synthetic engineering is accepted. Independent real-source legal review remains open. [M3 acceptance](../milestones/M3_ACCEPTANCE_REPORT.md) · [Current status](DEVELOPMENT_STATUS.md) |
| M4 Discovery | [CONFIRMED] PRs #25–#28 merged private evidence display, adaptive destination search, local geocoding and OSRM, and evidence-aware ranking. [Engineering history](DEVELOPMENT_STATUS.md#m4-a-private-source-evidence-map) |
| M5-A | [CONFIRMED] PRs #29–#33 completed the current private live-observation slice, including exact LADOT meter joins, persistence, historical and fresh views, vacancy-aware search and a regional explorer. Broader M5 remains deferred. [M5 status and evidence](DEVELOPMENT_STATUS.md#m5-a-private-live-meter-observations) |
| City reuse | [CONFIRMED] Closed PR #19 demonstrated two differently configured synthetic cities with the same evaluator. The branch and research are retained. [Closed PR #19](https://github.com/KaiwenMo1/CurbOS/pull/19) |

[CONFIRMED] The web app runs React/TypeScript with local component state and MapLibre, the HTTP application is a Go modular monolith using pgx, and Python tools handle offline capture and review prep. PostgreSQL/PostGIS is authoritative for the stored evidence and publication pointers. Go's pure `regulations` package is exercised directly in tests. [Architecture map](TECHNICAL_ARCHITECTURE.md) · [Repository map](CODEBASE_STRUCTURE.md)

[CONFIRMED] Core safeguards are explicit unknowns, separate Discovery and Verified Recommendations, exact target and full-stay proof, independent legal/fit/occupancy/prediction dimensions, private-by-default user parking information, and synthetic isolation. A structurally usable Policy or matched UUID supplies evidence about a source record. Reviewed authority, scope, applicability and coverage are separate requirements. [Product requirements](PRODUCT_REQUIREMENTS.md) · [M3 rule contract](../milestones/M3_RULE_EVALUATION_CONTRACT.md)

## Continue from here

1. [CONFIRMED] Read [AGENTS.md](../../AGENTS.md), check status and fetch current main when permitted. Review the current source and named milestone gates before assuming an earlier session's progress.
2. [CONFIRMED] Run `make private-dev` from the primary `curbos` checkout. The merged launcher reuses the owner-configured private database and assets, reports service readiness and shows the build SHA. Use the sibling `curbos-availability` only for explicit reviews. [Daily launch](../../apps/web/PRIVATE_PREVIEW.md#daily-launch)
3. [PARTIAL] The merged pilot uses DataLA meter inventory `s49e-q6j2`, live occupancy `e7h6-4a3e`, the private DTLA CDS corpus, and local OSM maps, geocoding and routes. The one authorized archive attachment from `cj8s-ivry` and the clock-time comparison are documented. The five-minute pilot policy is provisional. Historical reports, provider reachability, charging schedule, verified legal eligibility and prediction carry separate evidence. [Source evidence](../milestones/M5_AVAILABILITY_FEASIBILITY.md) · [Roadmap](ROADMAP.md)
4. [CONFIRMED] The owner prefers a map-first private planner with compact search and results and a single diagnostics surface. Keep recent reports visible as a separate historical view. [Map-first decision](DECISION_LOG.md#private-map-first-product-preference)
5. [CONFIRMED] Search defaults to Leave now and Any duration. Departure is resolved per submission, then pinned for routes. Without an origin the chosen time is intended curb arrival. Vacancy-only search uses a bounded radius and current source evidence. A fresh report currently supplies no arrival forecast. [Private search contract](../../apps/web/PRIVATE_PREVIEW.md#private-destination-search)
6. [PLANNED] Obtain dated primary evidence for the South Broadway D5 field leads and keep the Westwood eight-space test and LADOT/CurbIQ requests with the owner. D5 independent review and any real legal evaluation require approval. D6 and real publication remain gated. [D5 evidence plan](ROADMAP.md#d5-field-review-before-real-legal-integration) · [Known limitations](KNOWN_ISSUES.md)
7. [CONFIRMED] Choose a session handover. [Codex execution](handovers/CODEX_HANDOVER.md) · [ChatGPT product and design](handovers/CHATGPT_HANDOVER.md)

| Topic | Companion |
| --- | --- |
| Vision, requirements and current behavior | [Overview](PROJECT_OVERVIEW.md) · [Feature catalog](FEATURE_CATALOG.md) · [User flows](USER_FLOWS.md) |
| Runtime and data contracts | [Architecture](TECHNICAL_ARCHITECTURE.md) · [Database](DATABASE_SCHEMA.md) · [API](API_DOCUMENTATION.md) · [Design system](DESIGN_SYSTEM.md) |
| Evidence and history | [Status](DEVELOPMENT_STATUS.md) · [Decision log](DECISION_LOG.md) · [Open questions](OPEN_QUESTIONS.md) |

[CONFIRMED] The [original M3 Master Pack](history/M3_MASTER_PACK_v1.0_2026-11-21.md) matches the supplied original file and preserves H01–H11, A-01–A-24 and C-01–C-05. The [archive verification](DECISION_LOG.md#historical-registers-and-current-closure) records its digest and the earlier conversion difference. Its pending/unauthorized labels describe 2026-11-21. Use the [decision cross-reference](DECISION_LOG.md#historical-registers-and-current-closure) and verified Git state for current status. [UNKNOWN] Unrecorded conversations, rationales and off-repository operations remain outside the recovered record. The locally available approved M2 pack was used as corroboration. Its design approval and the current source are distinct records. [Recovery limits](OPEN_QUESTIONS.md#historical-context)

[CONFIRMED] PR #35 merged at `867e8d0cdb9a3d40768a0e054ee879b6ff16b6b3`. The unified map review adds all known LADOT reports, exploratory OSM curb and facility layers, source-tagged sweeping warnings, and optional LADOT permit-district hints. CURB’s derived LA data needs confirmation of the City layer terms. Real legal eligibility and public serving remain gated. [Development record](DEVELOPMENT_STATUS.md#unified-parking-map)
