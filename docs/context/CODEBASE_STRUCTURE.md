# Codebase structure

[CONFIRMED] The recovered baseline contained 143 Git-tracked paths before this context pack. The inventory below is by responsibility. Run `git ls-files` on the current branch for exact membership.

| Location | Ownership and entry points |
| --- | --- |
| [apps/web](../../apps/web) | React application. `src/main.tsx` mounts `App`. `App` owns trip mode and viewport. `BackendStatus` probes readiness. `MapViewport` integrates MapLibre, worker and renderer lifecycle. `src/discovery` has types/validation, requests, release-scoped state and the evidence panel. `src/index.css` and local assets define the visual system. Vite config owns the development proxy. |
| [backend/cmd/api](../../backend/cmd/api) | Only Go executable tracked. Config, pool, HTTP routing, health handlers, cancellation and shutdown. `backend/go.mod` is the module root. |
| [backend/internal/discovery](../../backend/internal/discovery) | HTTP input validation, cursor, evidence projection types and read path. Isolated Go tests create a synthetic-only handler and assert consistency and read permissions. |
| [backend/internal/platform/postgres](../../backend/internal/platform/postgres) | PostGIS/Goose readiness probe. Later persistence expectations belong to the milestone contracts. |
| [backend/internal/regulations](../../backend/internal/regulations) | Pure Go synthetic model, validation and budgets, UTC sweep and proof, civil schedules/timezone/calendar and tests. Start with `Evaluate`, `NormalizeCivil` and `EvaluateCivil`. |
| [data/cds_capture](../../data/cds_capture) | Manifest schema, private files/CAS, PostgreSQL transaction and deterministic Stage Schema v2. Entry point is `python -m data.cds_capture`. Shared dependencies are pinned here. |
| [data/cds_validate](../../data/cds_validate) | Registered lineage and stage integrity, independent geometry/Policy/Area QA and candidate creation. Validation writes private files under caller-provided roots. |
| [data/cds_publish](../../data/cds_publish) | Verifies the candidate before registration or independent attestation and exercises the guarded database workflow. |
| [data/cds_readiness](../../data/cds_readiness) | Read-only private evidence/technical assessment, report schema, checklist handling and dedicated reader grants. |
| [db](../../db) and [contracts/openapi](../../contracts/openapi) | Goose wrapper and ordered SQL history. Health/Discovery contracts and examples. The DB is authoritative for publication and the API contract documents safe disclosure. |
| [tests/db](../../tests/db), [tests/cds](../../tests/cds), [web tests](../../apps/web/tests) | Disposable Compose orchestration, SQL constraints, synthetic Python scenarios, real Chromium ordinary flow and separate injected positive browser exercise. Package-local Go and React tests cover smaller units and domain behavior. |
| [tools/m0](../../tools/m0), [research](../research) | Historical source feasibility scripts, templates, synthetic examples and research reports. Research measurements have their stated data basis. |
| [docs](..), [tracking](../../tracking) | Approved architecture, planning baselines, milestones, evidence tracking and this context pack. Some names and timestamps remain historical on purpose. |
| [Makefile](../../Makefile), [Compose](../../compose.yaml), [CI](../../.github/workflows/ci.yml) | Local entry points, pinned dev database, and hosted verification. Toolchain pins are `.go-version`, `.nvmrc`, Go metadata and the web package/lockfile. |

[CONFIRMED] The canonical architecture sketches `infra`, worker, simulator and additional domains. The baseline has no tracked `infra/`, worker entry point, Redis/OSRM runtime, sqlc generation, or production application deployment manifest. [Architecture baseline](../core/ARCHITECTURE_BASELINE_v1.0.md) · [Implementation topology](TECHNICAL_ARCHITECTURE.md)

[CONFIRMED] Generated dependency directories, build output and ignored research archives are outside the source inventory. Keep local inputs and credentials outside authored documentation. [Git ignores](../../.gitignore) · [ADR-028](../adr/ADR-028_VALIDATED_STAGING_ATOMIC_PUBLICATION.md)
