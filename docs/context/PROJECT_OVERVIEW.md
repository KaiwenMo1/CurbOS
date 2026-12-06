# Project overview

## Purpose and users

[CONFIRMED] The accepted product vision is a street-parking-first geospatial app that helps a driver discover potential options and compare evidence and convenience for arrival. It prioritizes residential and metered curb parking and may represent facilities separately. Planning distinguishes flexible curb, physical/delineated spaces and facilities. Resource identity is separate from a source identifier and from geometry revision. [Architecture baseline](../core/ARCHITECTURE_BASELINE_v1.0.md) · [ADR-002, 005, 008 and 022](../architecture/DECISION_REGISTER.md)

| Audience | Recovered intent |
| --- | --- |
| Drivers parking near home | [CONFIRMED] Going Home is the planned journey for residential, free and overnight needs. The current radio option changes explanatory copy. [Architecture baseline](../core/ARCHITECTURE_BASELINE_v1.0.md#1-vision-and-scope) · [App](../../apps/web/src/App.tsx) |
| Drivers visiting a destination | [CONFIRMED] Going Out is the planned journey for destination convenience, permitted metered parking, cost and walking distance. The current mode shares the same map and Discovery state. [App](../../apps/web/src/App.tsx) · [ADR-009](../architecture/DECISION_REGISTER.md) |
| Source and evidence reviewers | [INFERRED] There is an internal engineering/reviewer audience in addition to drivers. Separate review, verification, and activation capabilities and private CLI runbooks establish workflows. The repo does not identify a staffed operations organization or an account-facing reviewer console. [Publication runbook](../../data/cds_publish/README.md) · [Readiness runbook](../../data/cds_readiness/README.md) |

## What problem it addresses

- [CONFIRMED] Parking data can differ by source, time, intended use and geometry. The product needs to show what evidence a source supports and when it becomes stale or incomplete. [ADR-006, 007 and 024](../architecture/DECISION_REGISTER.md)
- [CONFIRMED] Legal eligibility is the whole intended stay for the exact curb, applicable vehicle, permits, arrival and local time. A lawful interval says nothing by itself about occupancy, free price, physical fit or a guaranteed space. [Rule evaluation contract](../milestones/M3_RULE_EVALUATION_CONTRACT.md)
- [INFERRED] Trustworthy handling of empty and uncertain states is a core product experience. The persistent notice and explicit empty, unavailable and withdrawn views are evidence of that emphasis. [Web workspace](../../apps/web/src/App.tsx) · [Discovery UX](../../apps/web/DISCOVERY.md)
- [UNKNOWN] No authoritative launch city, audience sizing, monetization, business KPI, app distribution commitment or go-live date was recovered. DTLA leads CDS audit research and Westwood is a comparison case. [M0 pilot shortlist](../research/M0_05_PILOT_SHORTLIST_2026-11-18.md) · [Open questions](OPEN_QUESTIONS.md)

[CONFIRMED] Product planning excludes a parking guarantee, automated vehicle control and payment/reservations within the initial scope. The currently inspectable features are cataloged separately from the long-term vision. [Architecture baseline](../core/ARCHITECTURE_BASELINE_v1.0.md) · [Feature catalog](FEATURE_CATALOG.md)
