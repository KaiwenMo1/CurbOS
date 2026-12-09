# Codex handover

Start with [AGENTS.md](../../../AGENTS.md), the [master context](../MASTER_PROJECT_CONTEXT.md), the [development record](../DEVELOPMENT_STATUS.md) and the [decision log](../DECISION_LOG.md). The verified merged baseline is `c91742f82bbbcec6fe7236347934b5f8955b99fb`, the [PR #44](https://github.com/KaiwenMo1/CurbOS/pull/44) merge. Check current Git and draft status before making changes.

[CONFIRMED] Merged PR #39 built the paired map, geocoder and OSRM profiles. The local nine-area probe established separate source coverage and small-sample latency and memory measurements. The primary daily configuration still uses its approved artifacts. Keep municipal data and public-release permissions separate. Use the 25-face worksheet for residential field labels before scoring any forecast. [Regional runbook](../../../apps/web/PRIVATE_PREVIEW.md#prepare-a-greater-la-map) · [Residential evidence](../../milestones/M5_RESIDENTIAL_FEASIBILITY.md)

[CONFIRMED] Main is synchronized at PR #44 merge `c91742f82bbbcec6fe7236347934b5f8955b99fb`. The approved manifest `1827e7275c62a60d0efa26c139b6d92c31c093950a499ddb881ab86b479c58fe` is live at [Greater LA Lite](https://kaiwenmo1.github.io/CurbOS/). The [synthetic demo](https://kaiwenmo1.github.io/CurbOS/demo/) is separate. The public site serves the dated LADOT snapshot and historical CC0 districts. PR #43 merged the corrected cache. The approved Pages build still uses the snapshot. Oracle Always Free owner setup is next. Hosted verification, City derivative rights and dated field imagery are open. [Release assets](https://github.com/KaiwenMo1/CurbOS/releases/tag/curbos-lite-20261209) · [Deployment](https://github.com/KaiwenMo1/CurbOS/actions/runs/48246253314)


Use the depth-first roadmap and the [current launch evidence](../DEVELOPMENT_STATUS.md#public-release-and-independent-occupancy-refresh). The optional cache refreshes observations without rebuilding the map. The private eight-location Westwood worksheet and driveway-adjacent source-curb clips are ready for field comparison. BOE derivative terms, an authorized Mapillary export and independently dated street-side checks are open. Keep the primary private launch separate from public Pages and its synthetic demo. [Lite runbook](../../../apps/web/PUBLIC_DEMO.md#greater-la-lite) · [Roadmap](../ROADMAP.md#depth-first-breadth-ready)

[PARTIAL] Create one owner-controlled Oracle Always Free A1 VM, deploy the standalone cache, then qualify HTTPS, compression, restart and provider refresh before setting `CURBOS_LITE_FEED_URL`. The eight-pin owner packet supports dated owner photos and authorized Mapillary exports. The offline comparison tool passed synthetic checks, and the retained survey has zero dated photo observations. Keep photos, worksheets and City geometry private. [Oracle steps](../../../apps/web/PUBLIC_DEMO.md#deploy-the-cache-on-oracle-always-free) · [Field workflow](../../../apps/web/PUBLIC_DEMO.md#classify-dated-westwood-curb-evidence-offline)

[PARTIAL] Private review renders literal source categories over 15,200 Downtown CDS Zones, with original exclusions kept outside search. Westwood has zero CDS Zones in the measured source extent and eight historical City leads. The dated NAIP contact sheet is available privately. Paint, signs and current curb correspondence remain unknown. [Mapped counts and source status](../DEVELOPMENT_STATUS.md#private-curb-regulation-overlay)

## Baseline and execution

1. Use the primary `curbos` checkout on current main for normal development. The sibling `curbos-availability` is a review worktree. Use the map-first main build for daily work and the reuse-first branch for independent review. Preserve the existing worktrees and private artifacts.
2. Use the [canonical decision register](../../architecture/DECISION_REGISTER.md), [ADR-028](../../adr/ADR-028_VALIDATED_STAGING_ATOMIC_PUBLICATION.md) and task-specific source. M1 foundation, M2 bounded synthetic acceptance, M3 synthetic evaluator plus storage and replay, and M4 private Discovery are merged. M5-A and the next two reliability follow-ups are merged. The private real scope covers exact LADOT and DTLA source artifacts, while production activation and legal claims have separate gates.
3. Run `make private-dev` from primary main for [daily use](../../../apps/web/PRIVATE_PREVIEW.md#daily-launch). Keep `CURBOS_PRIVATE_WORKSPACE_DIR` outside Git, reuse the owner workspace with its original inventory pin and isolate tests from any running owner process. Protect per-SpaceID field data, private receipts, raw archives and source artifacts.
4. The live engineering slice is closed. Read the [measured source evidence](../../milestones/M5_AVAILABILITY_FEASIBILITY.md) and keep scheduled measurements and the September archive. Prioritize the Lite review and the 25-face LA residential study. Any real legal inference still requires D5 field and independent authority evidence. The Westwood field test and LADOT/CurbIQ requests remain with the owner. [D5 checklist](../ROADMAP.md#d5-field-review-before-real-legal-integration)
5. Report the baseline, exact commands and CI head, test outcomes, scope, disposition, limits and rollback. Update relevant context in the same PR and stop at the authorized review boundary. This handover supplies context and file links.

[CONFIRMED] The owner prefers a minimal, full-height map with compact search, compact route cards and one diagnostics surface. The map-first review uses the existing LADOT lineage and a separate older-report view. Daily use stays on primary main until independent approval. The age study measures later reported events. Field validation and authorized coverage are needed for predictions and additional sources. [Map-first review](../DEVELOPMENT_STATUS.md#map-first-private-planner-review) · [Availability evidence](../../milestones/M5_AVAILABILITY_FEASIBILITY.md#vacancy-age-and-map-coverage-review)

## Commands

[CONFIRMED] Use the pinned Go, Node and npm installation documented in the [root README](../../../README.md). Go commands run from `backend`. The remaining commands run from the repo root.

```sh
make bootstrap
make check
(cd backend && go test ./internal/regulations/... && go test -race ./internal/regulations/...)
bash db/goose.sh validate
make db-test
make api-test
make meter-test
make e2e-test
make cds-unit
make cds-lint
make cds-test
```

[CONFIRMED] The database/browser tests need the documented local Docker and Chromium prerequisites; use the pinned Python test requirements for CDS tests. The pure evaluator tests require neither database nor browser. Keep the test fixtures explicitly synthetic. Consult the private workflow runbooks via the [codebase map](../CODEBASE_STRUCTURE.md). Keep raw archives out of Git and use only separately authorized private inputs.

## Suggested skills

Use available skills when the work calls for them. For example, `diagnose` for a reproducible defect, `playwright` for real browser behavior and `gh-address-comments` for a specified review follow-up. Load their current instructions before using them.

[CONFIRMED] The unified map review uses regional known-report clustering, source-tagged OSM curbs, sweeping and facility layers, and optional CC0 LADOT district hints. Run `make private-dev` with an isolated review workspace. `make demo` needs no private data. Keep the City inputs to CURB out of the app until their terms are confirmed. [Development record](../DEVELOPMENT_STATUS.md#unified-parking-map)

[CONFIRMED] The parking polish review keeps the original shortlist and routing pinning. Its daily private preview uses a stable loopback origin for browser-local saved parking. Set a separate review port and workspace when testing alongside main. The foot route requires a user-selected start. The calendar event contains schedule times without coordinates. Keep the existing publisher request for CURB. [Polish validation](../DEVELOPMENT_STATUS.md#parking-product-polish)

[PARTIAL] The public-demo review starts from the PR #37 merge `63387ec91a40ccb2275b14121cfad1b51ba3c4c6`. The static Pages artifact uses fictional data and needs no Docker or API. Pages deployment remains a separate owner-triggered action on reviewed main. Keep any real parking beta behind per-source release approval and the public-only read boundary. [Static demo runbook](../../../apps/web/PUBLIC_DEMO.md)
