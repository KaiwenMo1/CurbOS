# Roadmap and sequencing

[CONFIRMED] Planning milestones come from the accepted [Architecture baseline](../core/ARCHITECTURE_BASELINE_v1.0.md#9-release-milestones-plan-only), later milestone records and observed merged history. There is no recovered calendar or delivery estimate.

| Milestone | Intent and current state |
| --- | --- |
| M0 | [PARTIAL] Data feasibility and architecture confirmation. Source metadata and limited CDS evidence exist. Meter join/freshness and field/legal audits remain open. |
| M1 | [CONFIRMED] Runnable monorepo, HTTP health, dev database, map shell and CI delivered. |
| M2 | [PARTIAL] Evidence foundation, private approval and release engineering accepted in the demonstrated synthetic scope. Real-source acceptance is blocked and real publication remains NO-GO. |
| M3 | [PARTIAL] Pure absolute and civil-time synthetic evaluators merged. Reviewed authority and applicability merged in PR #20. D4 storage is approved for implementation. |
| M4 | [PLANNED] Routing, shared search and evidence-gated recommendations. Candidate-specific ETA, travel/walk bias and a full-stay legal gate. |
| M5 | [PLANNED] Durable inbox/outbox, Redis Streams, source-aware observation handling and isolated simulation. |
| M6 | [PLANNED] WebSocket state notifications with versioning and snapshot reconciliation. |
| M7 | [PLANNED] Private parking sessions and separately consented community evidence. |
| M8 | [PLANNED] Production hardening, measured benchmarks and public demo subject to independently approved data and deployment. |

## Next M3 design gates

1. [CONFIRMED] **PR-03**. The human approved a scoped reviewed synthetic manifest and explicit directed precedence. PR #20 merged with the temporary-order closure follow-up. [PR-03 requirements](../milestones/M3_PR_PLAN_AND_GATES.md#pr-03--reviewed-applicability-evidence-and-authority-profiles)
2. [PLANNED] **PR-04**. Implement the authorized additive synthetic storage using exact M2 keys, independent roles and immutable review. Audit retention remains PR-06 scope. [PR-04 requirements](../milestones/M3_PR_PLAN_AND_GATES.md#pr-04--additive-rules-evidence-storage)
3. [PLANNED] **PR-05**. After PR-04, agree on coherent snapshot loading, version/scope pinning, revocation generations and a current-use recheck. [PR-05 requirements](../milestones/M3_PR_PLAN_AND_GATES.md#pr-05--internal-coherent-evaluation-and-current-use-gate)
4. [PLANNED] **PR-06**. Approve the private synthetic audit/replay policy and gather scoped acceptance evidence. Keep real-world publication authorization independent. [PR-06 requirements](../milestones/M3_PR_PLAN_AND_GATES.md#pr-06--synthetic-replay-and-release-acceptance-evidence)

[CONFIRMED] The city-adapter Draft PR #19 proposes consolidation and format conformance. The original M3 roadmap stays in effect unless explicitly revised. Private real-source replay, D5 pilot evidence and D6 public legal use each require separate decisions. [Reuse spike](https://github.com/KaiwenMo1/CurbOS/pull/19) · [Gate overview](../milestones/M3_PR_PLAN_AND_GATES.md#acceptance-decisions-beyond-synthetic-engineering)

## Proposed parallel private real-data pilot

[PLANNED] Prepare **3–5 contiguous, individually identified curb faces in the DTLA Historic Core research Area**, the approved candidate geography pending source coverage and authorization. Its existing geometry review register is a starting point for sampling. It contains pending candidates, not approved curb placements or a legal boundary. Confirm the exact faces, side and independently reviewed polygon before importing. Include a clear example and a known uncertain policy or geometry case if present. This is a proposed private engineering slice. [DTLA research priority](../research/M0_06_CODE_THE_CURB_DISCOVERY_2026-11-18.md#4-updated-pilot-decision) · [M2 blocker register](../milestones/M2_ACCEPTANCE_REPORT.md#blocker-register)

| Available evidence | What it supports |
| --- | --- |
| Raw Batch 01 archive and local file inventory | [CONFIRMED] The archive is present locally at the recorded size. The approved pack's historical audit identifies DS13 Zones and DS11 Policies as CDS v1.0, CurbIQ, with matching reported source time 2026-03-26 04:00 UTC. It also inventories LADOT meter inventory and occupancy exports. The latter remain outside the first slice. |
| Supplement and audit output | [CONFIRMED] Extracted DS12 Areas and DS5/DS7/DS8/DS9 dictionaries are present. The pack records DS12 as v1.0 with the same source time and nine Areas. DS7 is an Objects dictionary. Actual Objects observations are unavailable. The approved pack lists the original supplement and separate audit ZIP by digest. Their ZIPs were not found in the inspected project locations. |
| Source rights | [PARTIAL] ROSA P Set 1 states CC BY 4.0 and provides a dataset citation and DOI. The audited CDS JSON had `license_url=null`. The M2 packet records LADOT portal metadata as Public Domain for the two meter datasets. On 2026-12-05 the streamed public DS11 and DS13 distributions matched the Batch 01 inventory by byte count and SHA-256. DS12 matched the Supplement 02 inventory. Private processing, operator access and retention still require the named internal approval. Preserve the supplied citation, DOI, license link and modification notes where applicable. [ROSA P catalog](https://rosap.ntl.bts.gov/view/dot/94217) · [M2 rights gate](../milestones/M2_ACCEPTANCE_REPORT.md#blocker-register) |
| Unsupported or unresolved policy mapping | [PARTIAL] The prior DS11 audit found scalar `user_classes` alongside arrays, travel/no-travel, undesignated, loading/standing, blocked and zero-emission commercial loading. These require structural disposition or a reviewed mapping of activity, users and temporary conditions. Preserve unresolved Policy references, rates and schedules with raw locators. Any encountered elapsed cap or return/reset condition outside the supported model goes to an unresolved exclusion. Those forms cannot establish permission. [M0 source research](../research/M0_06_CODE_THE_CURB_DISCOVERY_2026-11-18.md) · [Stage QA](../../data/cds_capture/README.md) |

[CONFIRMED] Local evidence inspected here was limited to the file inventory, archive documentation and already recorded audit findings. The approved sibling handoff identifies the source ZIPs in `05_SOURCE_EVIDENCE/SOURCE_ARCHIVES_MANIFEST.csv`, the earlier audit in `02_RESEARCH_AND_AUDITS/RAW_DATA_AUDIT_v0.1.md`, the Areas in `AREA_DEPENDENCY_REVIEW.md` and the review candidates in `GEOMETRY_AND_OBJECTS_REVIEW.md`. This verification streamed the catalog downloads to compute fingerprints without parsing or retaining them. No local archive was opened or replayed.

[PLANNED] After exact artifact and private-use approval, reuse the offline DS13/DS11 manifest capture, optional DS12, content-addressed store, private stage validation and PostGIS QA. Preserve the whole approved source bytes and limit the reviewed preview to the selected faces. Keep the preview in an authorized offline GIS workspace or private file view made from scoped candidate outputs, with source LineStrings, artifact locators, Policy IDs, omissions, timestamps and attribution. Label placement unverified until reviewed. Leave M2 activation and ordinary Discovery out of the preview path. [Capture](../../data/cds_capture/README.md) · [Validation](../../data/cds_validate/README.md) · [Discovery model](../../backend/internal/discovery/model.go)

[UNKNOWN] Private ingestion still needs documented authorization, exact hashes and acquisition rights, the named operators and reviewers, and isolated storage. Private legal evaluation also needs an approved D5 protocol and authoritative sign/order/permit evidence, applicable time and vehicle/permit facts, reviewed side, full-stay completeness, independent approval and safe unknown handling. Keep the existing M2 real-publication NO-GO. [D5/D6](../milestones/M3_DESIGN_SPEC.md#design-decision-register)
