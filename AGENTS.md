# CurbOS — AGENTS.md (Coding Agent Rules)

**Status:** Approved execution guardrails, including the M1 scope freeze below. Read this first. Before major work, read `docs/context/MASTER_PROJECT_CONTEXT.md`, the canonical architecture and decision register, and the applicable milestone spec. **Do not implement code unless the human explicitly asks you to begin a task.**

## Mission
Build a trustworthy street-parking-first map application, **not** a parking guarantee or a simulator masquerading as real data. Two entry modes, Going Home and Going Out, share the same search engine. The stack and constraints follow ADR-001–028.

## Current product sequence

The owner prioritizes a useful Los Angeles residential workflow, with roughly 70% depth and 30% breadth. Keep the static Lite and full private workflows on shared UI components. Prefer free hosting for a rights-approved public Lite release. A public demo, an independently approved source release and a field-validated legal or availability claim each have their own gate. Do not publish or provision for the owner without the relevant authority. Evaluate a second city after the LA residential workflow is useful. [Current state](docs/context/MASTER_PROJECT_CONTEXT.md) · [Roadmap](docs/context/ROADMAP.md)

## Hard product invariants
1. `UNKNOWN` does **not** mean vacant, legal, free, fitting, or 50% probable. Never silently cast `NULL` to a positive answer.
2. Discovery is not Verified Recommendations. Legality is evaluated for the **entire requested stay**, vehicle, permits, candidate-specific arrival and local timezone, with evidence completeness. Posted signs and temporary restrictions may supersede a dataset.
3. A block-face/centerline is not measured curb geometry; do not derive observed free slots as curb length / car length. Distinguish delineated spaces, flexible curb zones, and facilities; avoid double counting parent/child resources.
4. Last-known sensor status is not guaranteed current or guaranteed free at arrival. Freshness and source clocks matter; community area-level feedback is not direct sensor truth.
5. Simulated events/data are isolated by DB, Redis and credentials. Fixtures **must be labeled synthetic**. Never publish synthetic performance or accuracy as real-world measurements.
6. Save My Parking data is private by default. No passive publication of personal coordinates; explicit opt-in is required to contribute community evidence.
7. Source ingestion follows **ADR-028**: immutable raw snapshot → validated staging → atomic published data version; previous published version remains readable if validation/publish fails.
8. Production-facing claims, counts, links and benchmarks require real evidence, not fabricated statistics.

## Architecture and dependencies
- Monorepo: `apps/web` (React/TS/Vite/MapLibre/TanStack Query), `backend` (Go modular monolith, HTTP entrypoint, later worker), `data` (Python ETL/simulator/evaluation), `db`, `contracts`, `infra`, `tests`, `docs`.
- PostgreSQL/PostGIS is the authority; `pgx`, `sqlc`, `goose`. Redis Streams + PostgreSQL Inbox/Outbox are **later** M5, not M1. WebSocket with snapshot reconciliation is **later** M6, not SSE. Routing adapter/OSRM starts M4.
- Domain ownership: `geo`, `regulations`, `occupancy`, `vehiclefit`, `routing`, `prediction`, `recommendation`, `community`, `sessions`, `ingestion`, `platform`. No circular dependencies or direct cross-domain writes; application use cases orchestrate ports/adapters. Add interfaces only at real boundaries.
- Commit schema changes through numbered goose migrations; never mutate prod DB manually. Keep migration order and generation reproducible.

## Agent execution protocol (mandatory)
1. Scope check: identify current PR/task, read relevant ADR + contracts, state intended files and why. Do not implement future milestones or create dozens of empty packages.
2. Check environment and existing repo state. Do not overwrite human changes; record baseline git status. No unrequested broad refactors, infra substitutions, third-party APIs, privileged credentials or external uploads.
3. Implement one vertical slice with its tests. Keep semantic errors explicit, API models typed, source provenance and geometry precision preserved. Auth, location data and secrets need protection.
4. Run feasible tests/lints/build/migrations with exact commands; report **PASS / FAIL / NOT RUN** truthfully with environment limitations. Do not claim success from a command that was not run.
5. Submit a review summary: changed files, decision rationale/tradeoffs, tests, observed results, risks, rollback, and a short **Engineering Learning Note** (explain how it works and what could fail).
6. Pause at the PR boundary for human review before proceeding. When blocked, explain options; never silently relax legal/evidence correctness gates.

## M1 scope freeze
**Allowed:** minimal documented monorepo, local PostGIS, Go `/healthz` and `/readyz` (readiness checks DB), Vite/React app with a plainly labeled **empty/unsupported data** map shell, baseline goose migration with PostGIS enablement, reproducible smoke/integration tests, GitHub Actions CI. Local MapLibre rendering requires a documented permitted tile/style endpoint (do not invent a token); if none is configured, show an explicit empty/no-basemap state.

**Not allowed in M1:** claim real LA legal availability; import unverified curb rules; ranking, occupancy predictions, Redis, WebSocket, user sessions/auth, auto GPS tracking, notifications, any payment/reservation, K8s/microservices, fictional p95 values, phantom datasets. Keep database tables minimal until M2 domain requirements are pinned.

## Data provenance and privacy
- M0 scripts in `tools/m0` are research tools, not canonical production ETL. Track source URL, license, access date, SHA-256, source as-of timestamp and mapping assumptions.
- Do not log individual search origins, home addresses, private parked locations or user-submitted coordinates by default; redact logs and test data.
- Avoid collecting user accounts or precise location in M1. Do not add external telemetry by default.

## Test obligations
- M1: deterministic build; API live health/readiness and DB-down behavior; migration apply from clean DB; frontend build/test; CORS/origin/config smoke test if exposed; CI green or clearly blocked.
- M2+: import atomicity and rollback; invalid/missing policy relationships; topology/precision; contradiction and full-stay rule cases; M5+: duplicate/out-of-order/crash recovery; M6+: websocket stale/duplicate/reconnect resync; M7+: access control/consent/deletion.

## Handoff
Canonical architecture lives in `docs/core/ARCHITECTURE_BASELINE_v1.0.md` and `docs/architecture/DECISION_REGISTER.md`. Read `docs/context/handovers/CODEX_HANDOVER.md` for session setup. The M1 implementation spec and first-PR task list preserve the historical M1 scope. Use current Git evidence and the applicable milestone contract for active work. When files disagree, **accepted ADRs and explicit later human decisions** govern the design. Verify implemented behavior from source and tests, and flag unresolved conflicts.

## Context maintenance

1. Read `docs/context/MASTER_PROJECT_CONTEXT.md` before major work. Before changes, read the relevant context page, technical contracts, implementation and tests. Verify the current branch and baseline.
2. Use the primary `curbos` checkout for normal development and the `curbos-availability` worktree for explicit reviews. Use `make private-dev` and the [private meter runbook](apps/web/PRIVATE_PREVIEW.md#daily-launch) for the live local launch. Keep test workspaces disposable.
3. Preserve accepted architectural decisions. Discuss major changes before implementation and obtain explicit approval before superseding an accepted ADR. Document inferred decisions as inferences.
4. In the same PR as a completed implementation, update `docs/context/DEVELOPMENT_STATUS.md` with actual scope, baseline, test results and open gates. When a decision is made, update `docs/context/DECISION_LOG.md` and link the governing approval record. Keep affected context pages synchronized with code and preserve historical evidence.
5. Keep planned, partial, unknown and confirmed capabilities explicit. Use the context labels consistently. Keep private data, credentials and unverified conclusions out of durable handovers.
