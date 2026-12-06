# Implemented HTTP API

[CONFIRMED] The checked-in OpenAPI contracts are [health.yaml](../../contracts/openapi/health.yaml) and [discovery.yaml](../../contracts/openapi/discovery.yaml). The single Go entry point dispatches `/v1/parking/` to Discovery and everything else to the health handler. The contracts and handlers are the detailed interface reference. [API startup](../../backend/cmd/api/main.go)

| GET endpoint | Live behavior and inputs |
| --- | --- |
| `/healthz` | [CONFIRMED] `200` and JSON status `ok` while HTTP can serve. No database check. |
| `/readyz` | [CONFIRMED] `200 ready` when the PostGIS and Goose baseline check succeeds, `503 not_ready` on database outage, timeout, or missing baseline. |
| `/v1/parking/releases/current` | [CONFIRMED] Requires `scope`. The ordinary known-scope response is `NO_PUBLIC_RELEASE` with `NO_ACTIVE_RELEASE`. Unknown scope is `404 SCOPE_UNKNOWN`. |
| `/v1/parking/map` | [CONFIRMED] Requires `scope` and WGS84 `bbox` in west/south/east/north order. Supports `limit`, `release_id` and `cursor` in the contract. An ordinary known-scope unpinned request has an empty GeoJSON collection with explicit no-release state. |
| `/v1/parking/zones/{source_zone_id}` | [PARTIAL] Contract requires exact source UUID, `scope` and `release_id`. Ordinary mode has no eligible pinned release. Isolated synthetic mode returns a release-scoped feature and ordered Policy references. |

[CONFIRMED] Health and Discovery reject unsupported methods with `405` and `Allow: GET`. Health errors use the compact status body. Discovery returns typed code/message JSON; map responses use `application/geo+json`. Discovery uses `Cache-Control: no-store`. Its request validation rejects repeated or unknown parameters, invalid IDs, malformed bounds, and span larger than 0.25° per axis. Map limit defaults to 100 and is capped at 250. No antimeridian wrapping. [Health handler](../../backend/cmd/api/health.go) · [Discovery handler](../../backend/internal/discovery/http.go) · [Contract detail](../../contracts/openapi/DISCOVERY.md)

[CONFIRMED] Synthetic cursor scope, release and bounding box are authenticated by a process-local HMAC and expire 15 minutes after issuance of the first page. A mismatched release context is `409 RELEASE_CONTEXT_MISMATCH`, withdrawn historical pins are `410 RELEASE_WITHDRAWN`, and unavailable database or query deadlines produce `503 DISCOVERY_UNAVAILABLE`. Unknown feature or release yields typed 404. Synthetic geometry stays source-reported and its placement, legal, occupancy and availability status remain unverified or unknown as applicable. [Cursor code](../../backend/internal/discovery/cursor.go) · [API runbook](../../contracts/openapi/DISCOVERY.md#pins-errors-and-recovery)

[CONFIRMED] No M3 rules endpoint, activation/approval HTTP API or user-authenticated route exists. Authenticated DB roles used by private CLI tools are separate from browser HTTP. [PLANNED] Routing/search, private sessions and WebSocket snapshot reconciliation have later contracts. [API entry](../../backend/cmd/api/main.go) · [Roadmap](ROADMAP.md)
