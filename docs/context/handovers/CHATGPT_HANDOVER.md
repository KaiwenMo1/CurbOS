# ChatGPT handover

Use this document to start a new conversation about CurbOS product design, engineering planning or Codex prompts. Provide the [master project context](../MASTER_PROJECT_CONTEXT.md) and any referenced contracts relevant to the question. Ask for the exact approved artifact if the conversation lacks access.

## A concise starting brief

[CONFIRMED] CurbOS is a street-parking-first map product with two planned journeys, Going Home and Going Out, sharing one search engine. It distinguishes potential Discovery from evidence-backed Verified Recommendations. Full-stay legality is scoped to curb, arrival and duration, vehicle, permits and local time. Keep legality, cost, fit, observation and forecast separate. Unknown evidence stays unknown. [Project overview](../PROJECT_OVERVIEW.md) · [Product requirements](../PRODUCT_REQUIREMENTS.md)

[CONFIRMED] The local web/Go/PostGIS stack runs and exposes readiness plus ordinary no-release Discovery. The M2 private Python/DB workflow is engineered for immutable capture, validated staging and atomic release lifecycle with synthetic-only activation. M2 engineering acceptance has recorded exceptions. Real-source acceptance remains blocked and public publication remains NO-GO. [M2 acceptance](../../milestones/M2_ACCEPTANCE_REPORT.md)

[CONFIRMED] M3's synthetic absolute and civil-time evaluators, reviewed applicability, D4 private storage and loading, and replay are merged. PR #19 preserves the closed city-reuse study. D5 real legal evidence and D6 public legal claims remain open. [M3 acceptance](../../milestones/M3_ACCEPTANCE_REPORT.md) · [Engineering history](../DEVELOPMENT_STATUS.md)

[CONFIRMED] M4 merged a loopback map and destination search with real private DTLA source evidence, local OSM/geocoding and OSRM, and explainable ranking. M5-A merged LADOT exact-ID inventory plus live observations, a separate historical view, a private persistent workspace and fresh-vacancy radius expansion. Search defaults to Leave now and Any duration. A submitted time is pinned for route calculation. [Development status](../DEVELOPMENT_STATUS.md#m5-a-private-live-meter-observations) · [Launch runbook](../../../apps/web/PRIVATE_PREVIEW.md#daily-launch)

[PARTIAL] Current main baseline is `bb213d77ccb8b80137a7563e309697440e613147`. The product reliability draft provides `make private-dev`, a build SHA, startup-managed local autocomplete and a bounded Central LA vacancy explorer. Fresh and last-reported status are separate, the five-minute pilot freshness policy is provisional, and provider reachability says nothing about a sensor's present state. The date-specific charging schedule, legal eligibility and arrival availability remain unknown. The measured morning-to-overnight comparison is based on clock time. The September archive describes recorded events with material reporting gaps. [Measured coverage](../../milestones/M5_AVAILABILITY_FEASIBILITY.md) · [Current decisions](../OPEN_QUESTIONS.md)

## How to continue the design discussion

- Read the [decision index](../DECISION_LOG.md) and [canonical ADRs](../../architecture/DECISION_REGISTER.md) before revisiting a choice. Distinguish an accepted decision from an inference or a draft.
- Prioritize the Westwood physical check and authorized LADOT/CurbIQ access for dated SpaceID charge schedules, device coverage and explicit observation latency. Preserve the existing September evidence and scope. Review wider data acquisition or modeling only when the field and provider evidence justify it. [Private availability roadmap](../ROADMAP.md#m5-a-direct-observation-pilot)
- Carry both product safety and privacy into any plan. An authoritative-looking identifier, valid shape, precise timestamp, or parsed rule is insufficient on its own. Treat public output, reachability of internal evidence and physical location disclosure as separate decisions.
- When drafting a Codex prompt, provide repository, exact base/branch, allowed files or modules, evidence contracts, explicit non-goals, positive and adversarial test cases, commands and the definition of done. State whether drafting/committing/pushing is authorized and where independent review starts. The [Codex handover](CODEX_HANDOVER.md) describes execution.

[CONFIRMED] The [original numbered registers](../history/M3_MASTER_PACK_v1.0_2026-11-21.md) and the [decision reconciliation](../DECISION_LOG.md) are available. Unrecorded discussion remains unknown. Rely on recoverable records and the user's new confirmations. Leave launch, market sizing, source rights, approved reviewer identity and legal claims open where evidence is missing.

## Suggested skills

When a design really needs structured questioning, use a design-review or requirements-grilling skill if available. Keep its output aligned with the ADRs and record approvals in the repository.
