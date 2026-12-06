# User flows and evidence workflows

## Ordinary browser

[CONFIRMED] The workspace loads with Going Home selected and the data notice visible. Going Out changes its description without replacing the renderer or starting a different search. With no configured style the map shows a fallback. The browser does not request location. Readiness renders separately and can be refreshed with Retry. Scope configuration is optional and validated independently of the basemap. [App](../../apps/web/src/App.tsx) · [Status UI](../../apps/web/src/BackendStatus.tsx) · [Discovery runbook](../../apps/web/DISCOVERY.md)

```mermaid
flowchart TD
  A["Open map workspace"] --> B["Choose trip mode"]
  A --> C["Check backend readiness"]
  A --> D{"Permitted style configured?"}
  D -->|Yes| E["Load MapLibre and publish viewport bounds"]
  D -->|No| F["Show no-basemap state"]
  A --> G{"Valid evidence scope configured?"}
  G -->|No| H["Show evidence not configured"]
  G -->|Yes| I["Check current publication"]
  I --> J["Ordinary known scope shows no public release"]
  I --> K["Report timeout, failure or missing scope"]
```

## Release-pinned inspection

[PARTIAL] The evidence UI can check a release, read bounded pages under that scope and pin, select a source segment from the line layer or native selector, and present attribution, source time if known, unverified curb placement and Policy references. Positive synthetic rendering uses a separate test build. The ordinary build and ordinary Go handler lack a synthetic-serving switch. A rejected pin or cursor, changed viewport or withdrawn release clears stale evidence when the client observes it. [Discovery hook](../../apps/web/src/discovery/useDiscovery.ts) · [Panel](../../apps/web/src/discovery/DiscoveryPanel.tsx) · [Browser gate and limit](../milestones/M2_ACCEPTANCE_REPORT.md#acceptance-evidence-and-exceptions)

## Private evidence operator

[CONFIRMED] An authorized operator supplies a local manifest and exact retained data → capture validates bytes and stores private provenance → validation produces deterministic QA and a candidate → registrar seals exact identity and plan → independent verifier checks files and attests → reviewer may approve and freeze eligible synthetic evidence → operator exercises CAS activation, rollback or withdrawal with an audit event. The readiness assessor follows a separate read-only path and preserves supplied claims without marking them verified. [Capture](../../data/cds_capture/README.md) · [Publication](../../data/cds_publish/README.md) · [Readiness](../../data/cds_readiness/README.md)

## Planned driver journeys

- [PLANNED] Going Home uses residential and overnight-oriented defaults. A future request needs a candidate-specific arrival and end time, with permit and vehicle applicability reviewed for the whole stay. [Architecture baseline](../core/ARCHITECTURE_BASELINE_v1.0.md) · [M3 contract](../milestones/M3_RULE_EVALUATION_CONTRACT.md)
- [PLANNED] Going Out uses the same search with destination convenience, metered/cost and walking preferences. Routing, fit, present observation and predicted availability have independent evidence and failure states. [Milestone roadmap](ROADMAP.md)
- [PLANNED] Save My Parking, complete the session, and optionally contribute an area-level experience with consent. Private history and public contribution require separate access decisions. [ADR-014, 025 and 027](../architecture/DECISION_REGISTER.md)
