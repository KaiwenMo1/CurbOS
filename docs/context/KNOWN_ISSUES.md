# Known issues, evidence gaps and limitations

## Current Lite and residential limits

- The public Lite root serves the approved regional assets and dated snapshot. The synthetic demo is at `/demo/`. Public PMTiles byte-range delivery and complete data hashes were verified.
- Lite place search indexes approximate OSM points and named streets. It has no address resolver or OSRM service. A residential lead retains a source point and no vacancy, legal or capacity claim.
- The public site currently shows the approved dated LADOT snapshot. The optional refresh cache merged in PR #43. Cloud hosting is deferred. The new OSM restriction package needs exact approval before Pages can serve it. Source event freshness remains independent of process readiness. City geometry remains private.
- The OSM crop contains one Westwood loading line and has no supported restrictions on the studied Gayley block. SCAG linework and authorized dated street imagery await access. The eight Westwood source-geometry clips record mapped driveway adjacency. BOE derivative rights, LARIAC processing and sharing terms, dated owner or authorized Mapillary images, independently checked curb-side and driveway evidence, and residential arrival labels remain open. Keep numerical forecasting and city expansion behind those checks.

## Publication blockers

| Area | Recovered limitation |
| --- | --- |
| Rights and reviewer records | [PARTIAL] Capture retains provenance and the readiness report can verify technical integrity. Exact distribution rights, attribution and independent, authorized judgments remain outstanding. A valid digest or supplied `APPROVED` reference establishes neither reviewer identity nor permission. |
| Private regression and legal coverage | [PARTIAL] Synthetic replay is demonstrated. The authorized small CDS pilot and one LADOT historical profile provide bounded technical evidence. A reviewed geometric boundary, field curb placement, signed legal coverage and source-specific rules review are still open. |
| Source exceptions | [PARTIAL] Earlier CDS snapshot observations include missing Policy links, repeated vertices, absent side and road/Area evidence, and empty or unsupported Area geometry. Exact-basis replay and disposition of each relevant cohort remain open. |
| Production operation | [UNKNOWN] Production verifier, reviewer and operator identities, custody, rights revocation/restore, production migration status and operational withdrawal drill are unassessed. |

[CONFIRMED] The M2 CDS limit is `REAL_SOURCE_ACCEPTANCE_BLOCKED` plus `REAL_PUBLICATION_NO_GO`. The separately approved Lite release has its own exact artifact scope. The formal record specifies acceptance evidence per blocker. [M2 blocker register](../milestones/M2_ACCEPTANCE_REPORT.md#blocker-register) · [Readiness policy](../../data/cds_readiness/review.py)

## Engineering limits

- [CONFIRMED] Readiness tests the M1 PostgreSQL baseline. Availability of M2 Discovery reads and the existence of parking evidence are distinct. [Readiness code](../../backend/internal/platform/postgres/readiness.go) · [Discovery read](../../backend/internal/discovery/model.go)
- [PARTIAL] The positive live synthetic API and positive MapLibre rendering were verified separately. PR #25 verified the composed synthetic feature path, and later private tests observed live LADOT ingestion in Chromium. Firefox, WebKit and broader provider reliability remain unassessed. [M2 test limits](../milestones/M2_ACCEPTANCE_REPORT.md#acceptance-evidence-and-exceptions)
- [CONFIRMED] The browser polls 30 seconds after the previous check, with six-second Discovery operation deadlines. A withdrawn layer can remain until a new check observes the change. There is no measured production removal time. [Discovery timing](../../apps/web/DISCOVERY.md#publication-and-viewport-behavior)
- [CONFIRMED] Viewport page and vertex budgets can bound a rendered view. Antimeridian-spanning requests are unsupported. Discovery signed cursors are process-local in the synthetic handler. The pinned compose image is documented for Linux amd64. [API contract](../../contracts/openapi/DISCOVERY.md) · [Web limits](../../apps/web/DISCOVERY.md) · [Local DB](../../README.md#local-postgresql-and-postgis)
- [CONFIRMED] Capture uses bounded in-memory reads and Linux/WSL filesystem semantics, with private owner-controlled roots. Storage owner and PostgreSQL administrator are trusted inside the current verification boundary. [Capture runbook](../../data/cds_capture/README.md) · [Publication trust](../../data/cds_publish/README.md#verify-independently)
- [CONFIRMED] Existing Vite output warns about large MapLibre chunks. The build completes. No performance SLA, production benchmark, formal complete response-schema suite or accessibility compliance audit was recovered. [Development evidence](DEVELOPMENT_STATUS.md) · [Technical limitations](../milestones/M2_ACCEPTANCE_REPORT.md#engineering-follow-ups-and-operational-limitations)
- [PARTIAL] Civil support is the bounded synthetic contract. Unsupported holiday conditions, history/reset cases, unresolved binding and invalid pins fail closed. Real source legal interpretations and PR-03 authority are outside that evidence. [Civil code](../../backend/internal/regulations/civil.go) · [M3 matrix](../milestones/M3_TEST_MATRIX.md)

- [CONFIRMED] Meter observations are sparse and have variable age. A known historical state may survive a restart while becoming stale. A missing source row supplies no sensor-health evidence. The viewport may show only the first 500 loaded meters. The search radius and candidate shortlist have independent limits. [Live evidence and current limits](../milestones/M5_AVAILABILITY_FEASIBILITY.md)
- [UNKNOWN] Actual paid hours, individual device status, physical-to-feed latency and continuous observed windows remain unverified for the Westwood study. Field evidence and authorized provider scope are the next gates. [Current questions](OPEN_QUESTIONS.md)

## Documentation drift

- [CONFIRMED] The root start guide, M0 index and project-state record preserve earlier planning or acceptance snapshots. Their milestone scope and next actions predate the current source. [Current baseline and history](DEVELOPMENT_STATUS.md)
- [CONFIRMED] The planning file manifest records v1.3 snapshot hashes. Verify it against the PR #1 baseline `d023604`. The live `AGENTS.md` now has maintenance instructions. [Manifest](../../tracking/FILE_MANIFEST.json) · [AGENTS.md](../../AGENTS.md)
- [CONFIRMED] The historical M3 checkpoint predates the PR-02 authorization. Merged PR-02 implements and tests the approved D1-F ceilings. The active contract records approval and the original Master Pack preserves the earlier checkpoint. [Design register](../milestones/M3_DESIGN_SPEC.md#design-decision-register) · [Limits and tests](../../backend/internal/regulations/civil_limits_test.go)
