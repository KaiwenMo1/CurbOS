# ChatGPT handover

Use this document to start a new conversation about CurbOS product design, engineering planning or Codex prompts. Provide the [master project context](../MASTER_PROJECT_CONTEXT.md) and any referenced contracts relevant to the question. Ask for the exact approved artifact if the conversation lacks access.

[CONFIRMED] Merged PR #39 built the paired map, geocoder and OSRM profiles. The local nine-area probe established separate source coverage and small-sample latency and memory measurements. The primary daily configuration still uses its approved artifacts. Keep municipal data and public-release permissions separate. Use the 25-face worksheet for residential field labels before scoring any forecast. [Regional runbook](../../../apps/web/PRIVATE_PREVIEW.md#prepare-a-greater-la-map) · [Residential evidence](../../milestones/M5_RESIDENTIAL_FEASIBILITY.md)

[CONFIRMED] Main is synchronized at PR #42 merge `efbb7a91ce952f94461561ba72ccea19a38fe439`. The approved manifest `1827e7275c62a60d0efa26c139b6d92c31c093950a499ddb881ab86b479c58fe` is live at [Greater LA Lite](https://kaiwenmo1.github.io/CurbOS/). The [synthetic demo](https://kaiwenmo1.github.io/CurbOS/demo/) is separate. The public site serves the dated LADOT snapshot and historical CC0 districts. PR #43 is the corrected cache review. Native OCI or Render access, City derivative rights and a current Mapillary export are open. [Release assets](https://github.com/KaiwenMo1/CurbOS/releases/tag/curbos-lite-20261209) · [Deployment](https://github.com/KaiwenMo1/CurbOS/actions/runs/48246253314)


Use the depth-first roadmap and the [current launch evidence](../DEVELOPMENT_STATUS.md#public-release-and-independent-occupancy-refresh). The optional cache refreshes observations without rebuilding the map. The private eight-location Westwood worksheet and driveway-adjacent source-curb clips are ready for field comparison. BOE derivative terms, an authorized Mapillary export and independently dated street-side checks are open. Keep the primary private launch separate from public Pages and its synthetic demo. [Lite runbook](../../../apps/web/PUBLIC_DEMO.md#greater-la-lite) · [Roadmap](../ROADMAP.md#depth-first-breadth-ready)

## A concise starting brief

[CONFIRMED] CurbOS is a street-parking-first map product with two planned journeys, Going Home and Going Out, sharing one search engine. It distinguishes potential Discovery from evidence-backed Verified Recommendations. Full-stay legality is scoped to curb, arrival and duration, vehicle, permits and local time. Keep legality, cost, fit, observation and forecast separate. Unknown evidence stays unknown. [Project overview](../PROJECT_OVERVIEW.md) · [Product requirements](../PRODUCT_REQUIREMENTS.md)

[CONFIRMED] The local web/Go/PostGIS stack runs and exposes readiness plus ordinary no-release Discovery. The M2 private Python/DB workflow is engineered for immutable capture, validated staging and atomic release lifecycle with synthetic-only activation. M2 engineering acceptance has recorded exceptions. Real-source acceptance remains blocked and public publication remains NO-GO. [M2 acceptance](../../milestones/M2_ACCEPTANCE_REPORT.md)

[CONFIRMED] M3's synthetic absolute and civil-time evaluators, reviewed applicability, D4 private storage and loading, and replay are merged. PR #19 preserves the closed city-reuse study. D5 real legal evidence and D6 public legal claims remain open. [M3 acceptance](../../milestones/M3_ACCEPTANCE_REPORT.md) · [Engineering history](../DEVELOPMENT_STATUS.md)

[CONFIRMED] M4 merged a loopback map and destination search with real private DTLA source evidence, local OSM/geocoding and OSRM, and explainable ranking. M5-A merged LADOT exact-ID inventory plus live observations, a separate historical view, a private persistent workspace and fresh-vacancy radius expansion. Search defaults to Leave now and Any duration. A submitted time is pinned for route calculation. [Development status](../DEVELOPMENT_STATUS.md#m5-a-private-live-meter-observations) · [Launch runbook](../../../apps/web/PRIVATE_PREVIEW.md#daily-launch)

[CONFIRMED] PR #33 merged at `54a7cb459d2e5d65cbc26b461cb95d821b362a9c`. Daily launch from primary main is `make private-dev`, with persistent local services, a visible build SHA and a bounded Central LA explorer. The live engineering slice is complete. Five-minute sensor evidence, historical reports, provider health, verified legal rules and prediction remain separate. The September archive records events with material reporting gaps. [Launch and measured results](../DEVELOPMENT_STATUS.md#m5-private-availability-follow-up) · [Daytime and overnight evidence](../../milestones/M5_AVAILABILITY_FEASIBILITY.md)

[CONFIRMED] The owner prefers a minimal, full-height map with compact search, compact route cards and one diagnostics surface. The map-first review uses the existing LADOT lineage and a separate older-report view. Daily use stays on primary main until independent approval. The age study measures later reported events. Field validation and authorized coverage are needed for predictions and additional sources. [Map-first review](../DEVELOPMENT_STATUS.md#map-first-private-planner-review) · [Availability evidence](../../milestones/M5_AVAILABILITY_FEASIBILITY.md#vacancy-age-and-map-coverage-review)

## How to continue the design discussion

- Read the [decision index](../DECISION_LOG.md) and [canonical ADRs](../../architecture/DECISION_REGISTER.md) before revisiting a choice. Distinguish an accepted decision from an inference or a draft.
- Resume D5 from the four South Broadway field leads. Obtain physical curb, effective signs and schedules, temporary-order coverage and an authorized independent review before asking Codex to implement real eligibility. Keep the Westwood observation test and LADOT/CurbIQ access requests as parallel owner actions. [D5 evidence plan](../ROADMAP.md#d5-field-review-before-real-legal-integration)
- Carry both product safety and privacy into any plan. An authoritative-looking identifier, valid shape, precise timestamp, or parsed rule is insufficient on its own. Treat public output, reachability of internal evidence and physical location disclosure as separate decisions.
- When drafting a Codex prompt, provide repository, exact base/branch, allowed files or modules, evidence contracts, explicit non-goals, positive and adversarial test cases, commands and the definition of done. State whether drafting/committing/pushing is authorized and where independent review starts. The [Codex handover](CODEX_HANDOVER.md) describes execution.

[CONFIRMED] The [original numbered registers](../history/M3_MASTER_PACK_v1.0_2026-11-21.md) and the [decision reconciliation](../DECISION_LOG.md) are available. Unrecorded discussion remains unknown. Rely on recoverable records and the user's new confirmations. Leave launch, market sizing, source rights, approved reviewer identity and legal claims open where evidence is missing.

## Suggested skills

When a design really needs structured questioning, use a design-review or requirements-grilling skill if available. Keep its output aligned with the ADRs and record approvals in the repository.

[CONFIRMED] PR #35 merged at `867e8d0cdb9a3d40768a0e054ee879b6ff16b6b3`. The unified map review makes all regional known LADOT reports discoverable, shows OSM curbs and facilities before search, and adds partial warnings from OSM-tagged sweeping and optional permit-district hints. Neither an old vacancy report nor the absence of a mapped restriction establishes availability or legal eligibility. Confirm the City terms before admitting CURB-derived data. [Development record](../DEVELOPMENT_STATUS.md#unified-parking-map)

[CONFIRMED] PR #36 merged at `8481e74952d04c6e79c33574d70185d40d800d4c`. The polish review adds source-aware filters, mapped permit areas, parking-plan reasons, and local saved parking with a foot route and optional sweeping reminder. Facility attributes come from retained OpenStreetMap tags. The existing CURB permission request remains open. [Polish and evidence](../DEVELOPMENT_STATUS.md#parking-product-polish)

[PARTIAL] The public-demo review starts from the PR #37 merge `63387ec91a40ccb2275b14121cfad1b51ba3c4c6`. The static Pages artifact uses fictional data and needs no Docker or API. Pages deployment remains a separate owner-triggered action on reviewed main. Keep any real parking beta behind per-source release approval and the public-only read boundary. [Static demo runbook](../../../apps/web/PUBLIC_DEMO.md)
