# Technical architecture

## Implemented topology

```mermaid
flowchart LR
  User["Browser"] --> UI["React workspace and local state"]
  UI --> Map["MapLibre worker and map"]
  Map -->|Opt-in style assets| Provider["Approved provider or same origin"]
  UI -->|Relative HTTP paths| Proxy["Vite proxy in local development"]
  Proxy --> API["Go HTTP server"]
  API -->|pgx| PG[("PostgreSQL and PostGIS")]
  Files["Private retained source files"] --> CLI["Offline Python CLI chain"]
  CLI --> PG
  Fixtures["Synthetic test fixtures"] --> Civil["Pinned civil normalizer"]
  Civil --> Proof["Exact UTC proof evaluator"]
```

[CONFIRMED] The browser state is React hooks and typed service calls, with separate readiness, viewport/release pin, selected feature and renderer lifecycle. The tracked web dependencies are React 19.3.1, MapLibre GL JS 6.19.0, TypeScript 5.9.3 and Vite 8.3.8. TanStack Query is in the long-term architecture. The present app has neither a TanStack Query dependency nor a global store. [Web package](../../apps/web/package.json) · [State hook](../../apps/web/src/discovery/useDiscovery.ts) · [Architecture baseline](../core/ARCHITECTURE_BASELINE_v1.0.md)

[CONFIRMED] `backend/cmd/api` is the only tracked runtime Go entry point. It uses standard-library HTTP, request contexts and structured logging. pgx v5 uses one configured database target and up to four pooled connections. The default API listener is loopback. Configured shutdown shares one deadline across HTTP drain and pool cleanup, with request cancellation/forced close on expiration. Readiness probes PostGIS and the applied migration 1 record. It does not probe M2 tables or establish publication readiness. [Startup](../../backend/cmd/api/main.go) · [Configuration](../../backend/cmd/api/config.go) · [Readiness SQL](../../backend/internal/platform/postgres/readiness.go)

[CONFIRMED] Discovery shares the pool and limits acquisition and SQL within the request deadline. Its ordinary path only checks known scope and returns no-release metadata. A separate synthetic test path can read a single statement snapshot. The pure Go `regulations` package has no runtime hookup, database access or external dependency. The normalizer projects bounded in-memory civil data, then calls the same exact UTC sweep for the final proof. [Discovery read](../../backend/internal/discovery/model.go) · [Normalizer](../../backend/internal/regulations/civil.go) · [Synthetic trust test](../../backend/internal/regulations/validation_test.go)

[CONFIRMED] Python packages use psycopg, jsonschema and simplejson under the pinned requirements. The private workflows read local files, retain content-addressed bytes, validate across linked evidence and emit deterministic reports. They connect to an explicitly local database. `tools/m0` runs separate research scripts, outside canonical ingestion. [Dependencies](../../data/cds_capture/requirements.txt) · [Capture DB adapter](../../data/cds_capture/database.py) · [M0 tools](../../tools/m0/README_M0_AUDIT.md)

## Eligibility proof and time normalization

[CONFIRMED] `Evaluate` validates input, rule relationships and work budgets before sweeping exact UTC boundaries. A proven prohibition anywhere makes the whole stay `PROHIBITED`. Otherwise, any unresolved portion produces `UNKNOWN`. Every interval must be proven for `PERMITTED`. A known independently decisive restriction survives unrelated gaps when its own possible exceptions and overrides are closed. A malformed or over-budget request provides no partial proof. Unassessed cost, fit, occupancy and arrival have independent result fields. [Sweep](../../backend/internal/regulations/evaluate.go) · [Proof](../../backend/internal/regulations/proof.go) · [Result model](../../backend/internal/regulations/model.go)

[CONFIRMED] `NormalizeCivil` requires explicitly bound synthetic timezone bytes, projects wall-clock labels across constant UTC offset spans, preserves overnight and date semantics, resolves bounded synthetic calendar entries, and rebinds related proof to stable UTC fragments. `EvaluateCivil` carries scoped removal/replacement evidence when it suppresses restrictions over a permitted interval. This is fixture provenance. The normalizer never grants legal authority. [Civil adapter](../../backend/internal/regulations/civil.go) · [Calendar model](../../backend/internal/regulations/civil_calendar.go) · [Calendar regression](../../backend/internal/regulations/civil_test.go)

| Admission area | Implemented ceilings |
| --- | --- |
| Shared evaluator | [CONFIRMED] 168 elapsed hours, 256 rules, 1,024 raw windows, 1,024 unique boundaries, 2,048 evidence-reference entries, and 2,050 endpoints. [Shared budgets](../../backend/internal/regulations/validation.go) |
| Civil expansion | [CONFIRMED] 256 raw declarations, 256 calendar entries, 10 civil dates including lookback, 32 offset spans, 256 KiB timezone bytes, and 1,024 intermediate windows within the shared budget. Expansion and calendar exclusion evidence count against admitted capacity. [Civil budgets](../../backend/internal/regulations/civil_time.go) · [Limit regressions](../../backend/internal/regulations/civil_limits_test.go) |

## Access, external services and deployment

- [CONFIRMED] No application user login, token/session middleware, personal-location persistence or authentication flow exists. Browser reads use same-origin relative paths with omitted credentials and redirect rejection. PostgreSQL login, capability roles and the separate trusted verifier are the implemented access mechanisms for evidence. [Web client](../../apps/web/src/discovery/client.ts) · [HTTP entry point](../../backend/cmd/api/main.go) · [Database access](DATABASE_SCHEMA.md)
- [CONFIRMED] Local Vite proxies only `/readyz` and `/v1/parking/` to an explicitly validated IPv4 loopback HTTP origin. Vite CORS is disabled. The production build needs same-origin routing to Go supplied by an operator. Basemap requests are opt-in, and the operator must verify terms, attribution, external asset endpoints and exposure of browser-visible configuration. No renderer/network boot is required for the no-basemap shell. [Vite config](../../apps/web/vite.config.ts) · [Map viewport](../../apps/web/src/MapViewport.tsx) · [Setup and deployment notes](../../README.md)
- [CONFIRMED] Local Compose configures the DB only. The API and web dev processes are started separately. GitHub Actions builds and tests. [UNKNOWN] No live deployment, provider, production network plan or production credential setup was verified. [Compose](../../compose.yaml) · [CI](../../.github/workflows/ci.yml)
- [PLANNED] sqlc, routing/OSRM, worker/simulator, Redis Streams and Inbox/Outbox, WebSocket reconciliation, object storage, and managed hosting are design choices or later dependencies. No current route or service assumes they exist. [Milestone roadmap](ROADMAP.md) · [ADR register](../architecture/DECISION_REGISTER.md)

## Configuration names

[CONFIRMED] The following names are checked into source or templates. Supply private connection material through local environment/secret handling and keep private paths and signed URLs out of committed manifests.

| Area | Names and semantics |
| --- | --- |
| Go API | `CURBOS_DATABASE_URL`, `CURBOS_HTTP_ADDR`, `CURBOS_READY_TIMEOUT`, `CURBOS_DISCOVERY_TIMEOUT`, `CURBOS_SHUTDOWN_TIMEOUT`. Defaults for the timeouts are 1s, 2s and 10s. A DB URL is required, and TLS defaults to `verify-full`. TLS disable is accepted only for loopback. [Config parser](../../backend/cmd/api/config.go) |
| Web | `VITE_MAP_STYLE_URL`, `VITE_PARKING_SCOPE`, `CURBOS_DEV_API_ORIGIN`. Vite variables are browser-visible. The dev proxy origin stays server side. [Example](../../apps/web/.env.example) · [Proxy](../../apps/web/vite.config.ts) |
| Compose and Goose | `CURBOS_DB_PORT`, `POSTGRES_PASSWORD`. Compose supplies `POSTGRES_DB`, `POSTGRES_USER` and `POSTGRES_INITDB_ARGS` to its container. The Goose wrapper selects its local Compose target and supplies `PGPASSWORD` to the process. [Compose](../../compose.yaml) · [Wrapper](../../db/goose.sh) |
| Offline tools | `CURBOS_CAPTURE_DB_PORT`, `PGUSER`, `PGDATABASE`, `PGPASSWORD`. A CLI flag selects an explicit local Unix socket. `PGSERVICE` and `PGHOSTADDR` are rejected when set. The readiness assessor requires explicit `PGUSER`. [DB adapter](../../data/cds_capture/database.py) · [Readiness entry point](../../data/cds_readiness/__main__.py) |
| Test harness | `PYTHON`, `RUFF`, `CURBOS_TEST_PYTHON`, `CURBOS_API_INTEGRATION`, `CURBOS_CDS_TEST_GATE`, `CURBOS_TEST_DB_CONTAINER`, `CURBOS_TEST_DB_ENDPOINT`, `CURBOS_TEST_DB_SOCKET`, `CURBOS_CIVIL_FIXTURE_CHILD`. These are tools or test sentinels. The normal server has no synthetic release switch. [Makefile](../../Makefile) · [Smoke harness](../../tests/db/smoke.sh) · [Civil tests](../../backend/internal/regulations/civil_test.go) |

## Test strategy

[CONFIRMED] `make check` covers Go format, vet and race tests plus frontend lint, typecheck, Vitest and both builds. `db-test`, `api-test`, `e2e-test` and `cds-test` use disposable Compose projects; `cds-unit` and `cds-lint` cover offline tooling. GitHub Actions runs the foundation and database/browser/CDS jobs. The accepted positive synthetic Go/PostGIS and rendered browser paths run as separate evidence. [Makefile](../../Makefile) · [CI workflow](../../.github/workflows/ci.yml) · [M2 test evidence](../milestones/M2_ACCEPTANCE_REPORT.md#acceptance-evidence-and-exceptions)
