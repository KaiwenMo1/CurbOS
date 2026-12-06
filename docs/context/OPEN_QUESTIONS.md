# Open questions and human decisions

## Before PR-04 and PR-05

1. [CONFIRMED] PR-03 uses one scoped synthetic manifest, a test-owned independent review record and directed exact precedence. The synthetic implementation and temporary-order follow-up merged in PR #20. [D2 and D3](../milestones/M3_DESIGN_SPEC.md#design-decision-register)
2. [PLANNED] Approve the first persisted rule-set selection, seal/codec and precision contract. The synthetic manifest currently binds its own vehicle and permit facts. Decide a separate binding for request-specific facts before real use. [Rule contract](../milestones/M3_RULE_EVALUATION_CONTRACT.md) · [Next gate](../milestones/M3_PR_PLAN_AND_GATES.md#pr-03--reviewed-applicability-evidence-and-authority-profiles)
3. [UNKNOWN] Who approves the vocabulary, evidence mapping and orientation for a first private adapter? Review the separate draft before adopting any shared mapper. Draft PR #19 contains proposals. [Draft](https://github.com/KaiwenMo1/CurbOS/pull/19)
4. [PLANNED] D4 storage, explicit version selection, role separation, a one-way revocation and exact use-time checks are approved. Confirm the PR-05 integration evidence and review PR-06 audit access and retention before those slices. [D4 and sequencing](../milestones/M3_PR_PLAN_AND_GATES.md)

## Before private real-data replay or public operation

- [UNKNOWN] Confirm an actual pilot geography, reviewed versioned boundary, and exact official authorities for statutes, curb signage, permits, holidays and temporary restrictions. DTLA and Westwood are research candidates with distinct use cases. [Pilot shortlist](../research/M0_05_PILOT_SHORTLIST_2026-11-18.md) · [M2 gate](../milestones/M2_ACCEPTANCE_REPORT.md#blocker-register)
- [UNKNOWN] Identify exact source distribution rights and attribution, approved archivist/reviewer/operator roles, data retention and lawful reuse, including derivative geometry or downstream map display. Confirm who may run a private replay and see the evidence. [M2 blockers](../milestones/M2_ACCEPTANCE_REPORT.md#blocker-register)
- [UNKNOWN] Establish inventory quality, occupancy join/freshness and legal field coverage measurements, with denominators and exact source dates. For historical CDS exceptions, confirm source identities and individual dispositions. [M0 index](../../tracking/M0_STATUS_AND_SOURCE_OF_TRUTH.md) · [M2 exceptions](../milestones/M2_ACCEPTANCE_REPORT.md#acceptance-evidence-and-exceptions)
- [UNKNOWN] Decide real-source interpretations of DST, overnight anchor, holiday exceptions, expiry, continuous occupancy history and reset/re-parking in each legal profile. Synthetic examples cannot establish these legal meanings. [M3 civil-time contract](../milestones/M3_RULE_EVALUATION_CONTRACT.md#pr-02-civil-time-design)
- [UNKNOWN] Determine deployment ownership, approved basemap and routing integrations, account provider and privacy policy, operational objectives, viable load limit, retention, acceptable withdrawal latency and alert/rollback responsibility. D5/D6 and existing rights gates remain separate. [Deferred architecture decisions](../architecture/DECISION_REGISTER.md#decisions-still-intentionally-deferred) · [Acceptance gates](../milestones/M3_PR_PLAN_AND_GATES.md#acceptance-decisions-beyond-synthetic-engineering)

## Historical context

- [CONFIRMED] The [original M3 Master Pack](history/M3_MASTER_PACK_v1.0_2026-11-21.md) preserves the recovered numbered decisions, static audit and corrections. Other unrecorded discussion and off-repository approvals remain unknown.
- [CONFIRMED] The local sibling `curbos-m2-handoff/approved-pack` was visible during recovery. Its approval record and the M2 closeout corroborate design scope. Its raw-source artifacts and any confidential operational information stay private. Access to the sibling is workstation-specific. A fresh clone should use the linked in-repo contracts and ask for missing approved materials if needed. [M2 approved contract](../milestones/M2_ACCEPTANCE_REPORT.md#approved-contract)
- [UNKNOWN] Dates for broader delivery, public rollout, pricing/business commitments, final analytics metrics, quantified user demand and real parking accuracy were not recovered. Leave these open rather than inferring requirements. [Product overview](PROJECT_OVERVIEW.md)
