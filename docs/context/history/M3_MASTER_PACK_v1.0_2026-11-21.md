# CurbOS — M3 Master Pack v1.0 · Pre-Coding Design Freeze

**Date:** 2026-11-21  
**Status:** Human-led M3 design and scoped static audit consolidated; **DESIGN CORRECTION REQUIRED** before PR #15 merge; runtime coding **NOT AUTHORIZED**. No re-run of tests or real-source validation in this audit.  
**Repository:** https://github.com/KaiwenMo1/CurbOS  
**Design Draft PR:** https://github.com/KaiwenMo1/CurbOS/pull/15  
**Verified draft head (rechecked 2026-11-21):** `33ce8262073f30df031be8ad1f71cdc2ddfab514` (open, draft, unmerged).  
**M2 closeout main baseline:** `3483502f2afec0159ca430abb9e8fc5a62e7a7f5` (PR #14 merged).  

> This pack is a *local handoff artifact*, not a commit to GitHub. It records explicit human design choices and proposed gates; it does **not** attest real-world legal authority, data rights, completeness, performance, approval of M3 D5/D6, or passing tests not actually executed.

## 0. Operating model

- **User + ChatGPT:** product/architecture decisions, independent source and legal-evidence research, audit design, targeted code inspection, evidence evaluation, risk acceptance, PR reviews, merge decisions.
- **Codex:** bounded implementation, doc reconciliation after human decisions, routine repo inventory/testing, mechanical reports, tests, proposed diffs. Codex never independently approves data rights or legal authority; never merges on its own.
- **Every PR:** one scoped task → Codex baseline/file/test plan → changes → actual tests and feedback → ChatGPT+user review against acceptance criteria → corrective loop if needed → human merge decision → next PR.
- **Token efficiency:** research once and cite artifact/version; send Codex narrow acceptance-oriented prompts, not the entire discussion; Codex reports succinctly by diff, tests, blockers. Review changed/affected files rather than rereading entire repo every turn.
- **Freeze invariant:** design PR approval ≠ coding approval; synthetic engineering success ≠ real-source acceptance ≠ public serving authorization.

## 1. Verified project state / M2 inherited evidence

Source: `docs/milestones/M2_ACCEPTANCE_REPORT.md`, `docs/milestones/M3_DESIGN_REVIEW_HANDOFF.md`, `docs/core/ARCHITECTURE_BASELINE_v1.0.md`, `AGENTS.md`, and the four documents on the verified PR #15 head. M2 acceptance report reviewed the main baseline after PR #13; M2 closeout PR #14 merged later. No fresh code execution was performed to prepare this pack.

| Gate | State | Interpretation |
|---|---|---|
| M2 engineering closeout | `ENGINEERING_ACCEPTED` | Seven accepted synthetic implementation PRs (#7–#13), followed by merged closeout PR #14. |
| M2 source-rights and real archive validation | `REAL_SOURCE_ACCEPTANCE_BLOCKED` | Exact licenses, independent approval, private real archive re-run, sides/geometry/coverage require human review. |
| Real public publication | `REAL_PUBLICATION_NO_GO` | Readiness gate disallows public eligibility; synthetic approvals are not transferable. |
| Composed positive browser-to-real-API-to-PostGIS synthetic feature path (M2 T19) | `NOT_ASSESSED` | Database/API and browser positive tests ran separately. |
| Real data quality provenance | Historical observations only | Prior snapshot: 22,794 Zones, 108 Policies, missing policy references and geometry anomalies. Not a new validated replay; do not present as current measurements. |

**Carry forward M2 blockers:** source URI + applicable redistribution license and attribution; per-artifact hashes; independently verified rights/reviewer identity and powers; authorized private archive regression; DS11 missing/ambiguous/unsupported references; DS12/DS13 topology, orientation and physical curb binding; sign and temporary-order completeness; real publication and withdrawal rehearsal; composed T19 browser positive path. Preserve their exact statuses from current M2 blocker register rather than automatically resolving them in M3.

## 2. Human-approved M3 design log (chat decisions, not yet repo ADRs)

| ID | Decision | Binding boundary |
|---|---|---|
| H01 | Hybrid: strict **Legal Eligibility** plus independently useful **Evidence-Aware Discovery**. | Evidence-aware discovery is not a legal recommendation. |
| H02 | Legal result includes **overall plus machine-readable per-interval details**, typed reasons and proof/evidence refs. | One prohibited sub-interval can decide overall stay; other slices remain UNKNOWN. |
| H03 | **UNKNOWN over unsupported positive claims**. | Legal, cost, fit, occupancy and predicted availability stay separate. |
| H04 | **Scoped authority resolution:** verified authority + temporal validity + location/vehicle/permit applicability + reviewed profile. | No universal source ranking, last-update-wins, majority-vote, or numerical legal confidence. |
| H05 | Product may say **known rules appear compatible** while `legal_outcome=UNKNOWN`. | No `CONDITIONALLY_PERMITTED` legal status; interface must make uncertainty clear. |
| H06 | Future map has **three switchable layers**: Verified Legal Candidates, Potential Discovery, Known Restrictions; searches group legal vs potential results. | Layers are query/stay-dependent; not permanent labels on streets. Verified legal does not prove vacancy. |
| H07 | **Source/rule-specific freshness** and street evidence timeline showing last reported, last independently verified, official notice, changes, source clocks. | Old/no report is not proof of clearance. Maps/construction/traffic are signals to inspect, not automatic legal authority. |
| H08 | **Community evidence** first enters review queue as unverified; privacy/moderation applies. Independent reports may later prioritize review. | Cannot self-upgrade legal verdict; background GPS opt-in separate; never auto-publish personal location. |
| H09 | **Event-driven exact temporal boundaries**, half-open absolute UTC intervals, not fixed-minute sampling. | UI may merge equivalent intervals without concealing evidence changes. |
| H10 | **M3 PR-01 = Minimal Core**, pure synthetic Go, small bounded implementation. | DST, recurring civil rules, advanced authority, storage, public routes and real data deferred. |
| H11 | Longer horizon **multi-source parking intelligence**: historical demand bar charts, typical durations, calibrated future vacancy chance where justified, optional consented GPS and context signals. | M5+ / later design, NEVER inferred directly from legal status or unsupported proxy; user cited restaurant 'Popular Times' as UX analogy, not restaurant foot traffic as proof of parking. |

**Terminology under review:** 'Verified Recommendations' as future UX category vs 'Verified Legal Candidates' if only legality proven; whether any recommended result requires arrival-availability evidence belongs to M4. Do not silently treat legal PERMITTED as known vacant.

## 3. M3 legal evaluation contract

### Input and isolation
- One exact synthetic target, fixed side/orientation/geometry version, verified jurisdiction binding, vehicle/opaque permit facts, requested `stay=[start,end)`, bounded absolute-time normalized rules, snapshot identity, synthetic coverage and proof facts.
- Input clock and timezone/calendar versions externally pinned where relevant. PR-01 handles only already-normalized UTC instants and no DST conversion.
- Pure Go `backend/internal/regulations` does no IO, clock reads, DB reads or network requests. A caller-supplied `approved=true` boolean is NOT independent reviewer verification.

### Output
- `EvaluationStatus`: `COMPLETE | INVALID_INPUT | FAILED`.
- `LegalOutcome`: `PERMITTED | PROHIBITED | UNKNOWN`.
- `EvaluationResult`: status, legal outcome, ordered `[]IntervalResult`, typed reasons, pinned snapshot reference.
- Each interval has exact UTC start/end, outcome, reasons, evidence/rule/proof refs, with access controls at integration layer.
- Separate cost/physical fit/occupancy/arrival-availability fields remain `NOT_ASSESSED` in M3.

### Proof and aggregation
- `PERMITTED` only if every positive-length atomic interval is affirmatively allowed by complete required authority/coverage proof and all applicable whole-stay constraints are verified satisfied.
- `PROHIBITED` if **any** positive-length sub-interval has a decisive reviewed and applicable prohibition after all outcome-changing exceptions, exemptions, authority conflicts and superseding permissions are accounted for. Other intervals may still be UNKNOWN.
- Else `UNKNOWN`. An unverified sign, unresolved geometry/side, missing permit facts or relevant incomplete temporal coverage does not get converted to permission or prohibition.
- Malformed request, reversed dates, stay > 168h: `INVALID_INPUT / UNKNOWN`; corrupt snapshot, budget overflow, unsupported internal integrity: `FAILED / UNKNOWN`. No positive result after failure.

### Exact boundary algorithm
1. Validate synthetic request and snapshot lineage/identity before large allocations.
2. Clip already-normalized absolute rule and permit/coverage transitions to `[stay.start,stay.end)`.
3. Collect start/end and all effective/applicability/coverage event boundaries; sort and deduplicate UTC instants.
4. Evaluate each resulting half-open interval with explicit three-valued applicability and fixture-reviewed proof assumptions.
5. Evaluate whole-stay constraints where supported (not generic max stay in PR-01).
6. Aggregate outcome, preserve atomic interval explanations and deterministic reason/evidence ordering; never truncate missing evidence.

**Proposed synthetic v1 work budgets (benchmark-adjustable, subject to final audit):** 168 elapsed hours maximum requested stay; 256 rules; 1,024 unique boundaries; 2,048 evidence refs. Check before expensive allocations where possible; `EVALUATION_LIMIT` on work budget failures. No invented P95 target.

## 4. Original audit scope and evidence checklist (historical planning record)

**Audit A — Existing implementation surface and integration contracts**
- [ ] Verify main SHA, PR #15 head/diff/status, current AGENTS.md and CI commands, exact Go module and `internal` packages.
- [ ] Read existing `backend/internal/discovery`, `backend/internal/platform/postgres` and related tests: where does snapshot pinning occur and which version/generation is read?
- [ ] Trace M2 policy source records → validated staging → publication → read projection; identify which identifiers are source-only vs reviewed physical resources.
- [ ] Inspect schema DDL migrations `00002`–`00006`; find real trusted/untrusted boundaries and existing approval checks.
- [ ] Check M2 revoked/current-use behavior versus expected future M3 loader; confirm no coupling in PR-01.
- [ ] Confirm `make check`, `make e2e-test`, race/integration tests, CI environment; separately record evidence for composed T19.
- [ ] Review test matrix to ensure PR-01 expectations do not require PR-02 or PR-03 semantics; identify precise unresolved cases.
- [ ] Produce `AUDIT_FINDINGS` table: ID, evidence/file lines, severity, type (blocker/decision/defer), owner, closure test, current status.
- [ ] Decide whether PR #15 needs corrections; ONLY AFTER audit can it be edited for approved scope.

**Audit B — Independent data and law evidence research (separate from code acceptance)**
- [ ] Confirm exact source file URI, checksum, legal usage/retention/redistribution permissions and attribution; do not infer authorization from open webpage visibility.
- [ ] Under authorized, isolated private use, replay real DS11/DS13 and optional DS12 through capture/QA; compare identical denominators to historical M0 observations.
- [ ] Choose narrow pilot block faces; independently check side/orientation and source geometry versus real physical curb.
- [ ] Identify authoritative ordinance, posted-sign, permit and temporary-order coverage including effective dates, conflict/exception types and jurisdiction.
- [ ] Decide minimum completeness and freshness by source/rule type; identify reviewer qualification and independent approval procedure.
- [ ] Capture exact evidence, unknowns, reproducible result and source citations; do not assert pilot can be publicly served.

**Audit C — Risk and readiness matrix**
- [ ] Confirm M2 closeout remains `ENGINEERING_ACCEPTED / REAL_SOURCE_ACCEPTANCE_BLOCKED / REAL_PUBLICATION_NO_GO` until verified evidence changes it.
- [ ] Identify real-source blockers whose resolution is needed for private audit vs private legal evaluation vs public serving; these are distinct gates.
- [ ] Explicitly classify relevant M3 D1–D4 synthetic design approvals and still-open D5 (real pilot/evidence) and D6 (public legal claims).

## 5. M3 PR plan and feedback/checkpoint protocol

| Stage | Owner | Gate / feedback | Authorized now? |
|---|---|---|---|
| **M3-00A Audit** | User + ChatGPT | Audit findings + evidenced blockers; optionally Codex read-only repo inventory/test logs. | **Yes — review/research only** |
| **M3-00B Master Pack reconciliation** | User + ChatGPT | Confirm decisions H01–H11 and concrete PR-01 acceptance scope. | **Yes — this document** |
| **M3-00C Update Draft PR #15** | Codex (docs only) | Codex reports exact diff, tests and unresolved questions → independent review → human approval/merge. | **Not until audit approval** |
| **M3 PR-01** | Codex | Minimal pure Go synthetic core; exact interval tests, work budgets; stop at draft PR. | **Not yet** |
| **M3 PR-02** | Codex | Civil/DST/holiday/whole-stay semantics; freeze independently before implementation. | Not yet |
| **M3 PR-03** | Codex | Reviewed applicability, evidence and scoped authority profiles. | Not yet |
| **M3 PR-04** | Codex | Additive rule/evidence persistence and cross-release constraints. | Not yet |
| **M3 PR-05** | Codex | Private coherent Postgres loader/use-time recheck; no public route. | Not yet |
| **M3 PR-06** | Codex | Bounded synthetic replay, acceptance evidence and milestone closeout. | Not yet |

**Codex response template for EVERY step:**
1. Baseline commit/branch and current repo state (dirty? divergence?).
2. Scope and files inspected/changed.
3. Relevant decision(s), design ambiguity, and proposed minimal resolution; **do not self-approve**.
4. Exact tests executed with PASS/FAIL/NOT RUN, command/result and CI link if applicable.
5. Acceptance mapping: each scoped test ID → evidence or failure.
6. Risks, trust boundary impact, source/data rights impact, rollback.
7. Engineering Learning Note (3–6 sentences).
8. Stop and ask for human review; do not merge or start next PR.

## 6. Earliest real-data checkpoints (stage-based, not promised dates)

| When | What can be observed | What cannot be claimed |
|---|---|---|
| **Now, separate M0/M2 research audit** | Licensed/authorized **private** source data can be parsed, counted, geospatially examined and QA'd using existing pipeline; not contingent on M6/M7. | Public-use rights, verified legal parking, live occupancy, public launch. |
| **M3 later private pilot after D5 and relevant M2 gates** | Internal stay legality outcomes on small real, independently reviewed block-face evidence with explicit UNKNOWNs. | Full LA coverage, legal certainty without complete review, public permission. |
| **M4 + approved real-source gates** | Destination-oriented search and evidence-aware real-source results; verified legality only for actually covered pilot scope. | Guaranteed parking spots. |
| **M5** | Historical observations / demand model evaluation and calibrated prediction if representative labels and permissions exist. | Model accuracy inferred from simulation, restaurant traffic alone or GPS stop alone. |
| **M6** | Live transport/reconciliation of already authorized observations if a live feed exists. | Authorization or real coverage created by WebSocket technology. |
| **M7** | Opt-in community reports, private sessions, review and privacy controls. | Community consensus substitutes for law or sensor authority. |
| **M8 / later operational gate** | Production hardening, monitoring, independent acceptance, deployment and public demo only when approved. | Automatic public go-live from engineering test success. |

## 7. Open questions and deliberate deferrals

- Real pilot geography, source files, applicability/redistribution rights, physical curb alignment, independent reviewer qualification (**D5 unresolved**).
- Public legal claim wording, publishing authorization, runtime recheck and withdrawal latency (**D6 unresolved**).
- Formal `IntervalResult` exact identifiers, output shape, reason vocabulary; compatibility of T01–T44 and PR-01 minimal boundary.
- Decide whether 'Verified Recommendations' means merely verified legal candidate or also backed by measured arrival-availability data (M4 decision).
- Evidence timeline/updates UX, media retention, community trust and opt-in GPS (later design; do not build in M3 PR-01).
- Separate explicit permission for local authorized real archive replay and any source downloads; no secret/public leak.

## 8. First next action (not a coding task)

**M3-00D: Docs-only correction of Draft PR #15 is the next eligible Codex task, after explicit human approval of this handoff.** Independent static audit is documented below; test execution and real-source audits remain separate open gates. Do not implement M3 runtime or merge without subsequent review and authorization.

## 9. Required source paths for future cross-chat handoff

- https://github.com/KaiwenMo1/CurbOS/pull/15
- `docs/milestones/M2_ACCEPTANCE_REPORT.md`
- `docs/milestones/M3_DESIGN_REVIEW_HANDOFF.md`
- `docs/milestones/M3_DESIGN_SPEC.md` (draft PR #15)
- `docs/milestones/M3_RULE_EVALUATION_CONTRACT.md` (draft PR #15)
- `docs/milestones/M3_TEST_MATRIX.md` (draft PR #15)
- `docs/milestones/M3_PR_PLAN_AND_GATES.md` (draft PR #15)
- `docs/core/ARCHITECTURE_BASELINE_v1.0.md`
- `docs/architecture/DECISION_REGISTER.md`
- `AGENTS.md`

**Refresh refs/status before taking any action.** This pack is a checkpoint of the 2026-11-21 discussion, not automatically synchronized with GitHub.


---

## 10. M3-00A static audit summary — 2026-11-21

**Scope and epistemic limit.** This was a source-code and design-contract inspection, not a full security audit, test re-run, field survey, or approval of real legal claims. The team reviewed actual main-branch sources (`backend/internal/discovery/{model,http,integration_test}.go`, `backend/cmd/api/main.go`, `db/migrations/00004–00006`, `data/cds_capture/stage.py`, `data/cds_validate/quality.py`, `data/cds_readiness/{review,snapshot}.py`, `AGENTS.md`, M2 closeout) and PR #15 design sources at `33ce826`. Static observations below must not be conflated with a CI pass. A-IDs are discussion audit labels, not GitHub issues.

### 10.1 Findings and closure ownership

| IDs | Source-supported observation or identified requirement | Severity / role | Closure gate |
|---|---|---|---|
| A-01 | `backend/internal/regulations` not present in inspected main directory listing. | Expected; new code | PR-01 package and focused tests. |
| A-02 | Discovery representation exposes source Zone / Policy references, not independently normalized legal rules. | Medium integration risk | PR-03 reviewed rules + PR-05 adapter. |
| A-03 | M2 single-statement synthetic read and historical pin/withdrawal tests already exist. | Positive precedent, NOT full M3 authorization | PR-05 adapt coherent loader/recheck; new race tests. |
| A-04 | M2 publication verification protects release integrity but is not independent legal-authority or exception review. | High trust-boundary risk | PR-03/05 approved provenance separation. |
| A-05 | `discovery.NewHandler` normal path has no synthetic access; synthetic path constructed in tests and DB-granted separately. | Positive isolation evidence | PR-01 must not change API or privileges; regression test later. |
| A-06 | M2 report marks complete positive Browser→API→PostGIS synthetic feature rendering NOT_ASSESSED. | Medium validation gap | Before real UI/demo serving; composed test. |
| A-07 | M2 rights, actual geometry and real source acceptance remain blocked. | Real pilot/public blocker | Independent source-and-field gate. |
| A-08 | `stage._policy_supported` defaults absent `user_classes` to `[]` in structural checks; no legal interpretation follows. | High if later interpreted legally | PR-01 synthetic applicability never treats missing as universal; PR-03 parser semantics. |
| A-09 | Structural acceptance checks simple `activity` / user-classes types; does not validate legal meaning of `priority`, times, exceptions. | High if promoted | PR-03 normalization + reviewed semantics; PR-02 temporal rules. |
| A-10 | `policy_ref_status=COMPLETE` means complete references under structural tests, not complete legal restrictions. | High | PR-03 separate legal coverage proof. |
| A-11 | Validator excludes unsupported/missing policy inputs from accepted published candidates. | High silent-omission hazard | PR-03/05 trace excluded source scope into legal unknown gaps. |
| A-12 | `review._policy_usage` explicitly reports `legal_semantics: UNKNOWN`; readiness blocks independent unverified approvals. | Positive boundary | Keep behavior; targeted regressions. |
| A-13 | Candidate output is restricted to accepted link records; excluded potentially relevant rows are not normalized effects. | High | PR-03 exclusion-aware coverage; PR-05 evidence loader. |
| A-14 | One source's full spatial/structural coverage does not prove complete law/sign/order coverage. | Critical for real claims | Source-specific legal coverage certificate + real independent review. |
| A-15 | Draft `CoverageReview` names review layers but has not specified operational proof sourcing/verification or certified absence conditions. | Design correction | PR #15 doc clarification; PR-03 actual proof model. |
| A-16 | Restrictions can decisively prohibit with unrelated gaps ONLY if every outcome-changing exception/override conflict is resolved for that prohibition. | High correctness requirement | PR-01 synthetic assumptions + PR-03 reviewed proof. |
| A-17 | A synthetic fixture claim such as `APPROVED` is not independent real reviewer verification. | High trust-boundary risk | PR-01 explicit synthetic-only boundary; PR-05 independent authorization. |
| A-18 | Official Code the Curb data is source evidence; current legal meaning and validity are separate. | Real legal data requirement | Real pilot authority review and PR-03/05 normalization. |
| A-19 | Different authorized agencies and delegated authority may issue temporary restrictions; no global source rank. | Real legal data requirement | Scoped reviewed authority profile; verify statutes/scope. |
| A-20 | Narrow legal overrides can have exclusions; precedence is rule/class/location/time specific. | High | PR-03 tested precedence; source-law verification. |
| A-21 | Notice period end, physical construction completion and termination of applicable restriction are distinct facts. | High | Temporal evidence model, timeline later. |
| A-22 | Public USDOT dataset page indicates CC BY 4.0; exact file- and use-bound rights approvals not independently verified. | Medium research lead, gate still open | Artifact hash/terms/attribution receipt, review D5. |
| A-23 | No independently checked block-face sample has been admitted as real M3 eligibility evidence. | Real pilot blocker | Select 3–5 then target 20 reviewed pilot faces, exact scope/evidence. |
| A-24 | Enforcement suspension, citation practices, and legal parking permission are distinct. | High semantic issue | PR-03 authoritative mapping/exception review. |

**Source pointers (main unless noted):** `data/cds_capture/stage.py` `_policy_supported`, `_zone_policies`; `data/cds_validate/quality.py` `_EXCLUSIONS`, `_policy_qa`, `assess`; `data/cds_readiness/review.py` `_policy_usage`, `checklist`, `outcomes`; `db/migrations/00004_m2_candidate_verification.sql`, `00005_m2_discovery_reads.sql`, `00006_m2_scope_withdrawal_reads.sql`; `backend/internal/discovery/model.go`, `integration_test.go`; PR #15 `M3_RULE_EVALUATION_CONTRACT.md` sections “Time and interval semantics,” “Applicability, authority and full-stay decision,” “Snapshot, current use and replay.” Refresh exact lines and SHAs before reviewing implementation.

**Real-law caveat:** A-18–A-24 were gathered as research concerns, not independently adjudicated ordinance interpretations or permission to use any specific street record. Confirm official/current provision, effective date, exceptions, issuing authority, acquisition URL, license and reviewer before admitting as real proof. A standalone web page or street photo is not automatically certified coverage.

### 10.2 Five required design-document corrections

| Correction | Required edit on Draft PR #15 | Acceptance condition |
|---|---|---|
| C-01 | Add typed, first-class `[]IntervalResult` to `Result` and documented exact UTC intervals/proof refs. | Deterministic complete partition of `[start,end)` without gaps/overlap; preserve separate UNKNOWN slices when global PROHIBITED. |
| C-02 | Distinguish synthetic sealed-fixture proof assumptions from real verified approvals, permissions, rights and current-use authorization. | No arbitrary caller `approved=true` becomes a real positive conclusion; no production API or privilege added PR-01. |
| C-03 | Define exclusion-aware, per-layer, per-target and per-time legal Coverage Certificate review boundary; distinguish source-structural coverage vs legal completeness. | Relevant unsupported/excluded record prevents false PERMITTED, unless reviewed non-impact proof; unrelated gaps only bypass proven decisive restriction with closed exception/authority scope. |
| C-04 | State mandatory event-driven exact-boundary algorithm + synthetic initial work limits 168h / 256 rules / 1,024 unique boundaries / 2,048 evidence refs. | No fixed-interval sampling; resource limit fail-closed, input duration violation invalid, no fabricated P95. |
| C-05 | Allocate test-matrix sections to PR-01 absolute normalized core, PR-02 calendar/DST/max stay, PR-03 authority/proof, PR-05 concurrency and PR-06 replay. | Each PR test actually checks supported scope; no fake support or deleting hard tests to green CI. |

**Time validation nuance:** PR-01 receives `time.Time` values; it can validate zero/equal/reversed instants, elapsed stay length and half-open intervals. It cannot claim comprehensive RFC3339 text parsing coverage unless a separate parser exists. Capture this distinction in PR #15.

### 10.3 Required proof closure model

- **Source coverage:** input dataset and geometry completeness for a bounded artifact, not a declaration that all legal restrictions were discovered.
- **Legal coverage certificate:** exact target/side/geometry/revision, jurisdiction, activity, vehicle/permit applicability, stay interval and required layers (base ordinances, signs, permits, exemptions, temporary orders, source exclusions) with evidence artifact, reviewed source method, timestamps, approval identity and version, exclusions and unresolved gaps.
- **PERMITTED:** reviewed affirmative permission + all outcome-changing restriction/exception layers closed for each atomic interval + verified applicable whole-stay constraints. Absence of a record is not proof of absence of restriction.
- **PROHIBITED:** one exact reviewed applicable restriction and complete *restriction-specific* negative proof for every potentially applicable exception, superseding permission and authority conflict in that subinterval. Unrelated unknown intervals stay visible.
- **UNKNOWN:** no conclusive proof; preserve provenance and structured reasons including relevant omissions. Missing permits do not mean verified absent.
- **Snapshot trust:** M2 publication receipts certify a publication path within its bounded trust model; M3 legal review must be separately authorized. Recheck current-use eligibility after coherent load at the later application boundary (PR-05); a previously checked result may become stale after return, hence any later use needs authorization recheck.

## 11. Detailed PR gates and research split

| Stage | Human+ChatGPT required review | Codex allowed action | Gate to next |
|---|---|---|---|
| M3-00D Docs-only PR #15 | Diff check C-01–C-05 against H01–H11, AGENTS.md and M2 report | Update only four Draft PR design docs, report diff/links/test mapping | Independent review + explicit human merge decision. |
| PR-01 Minimal Core | Input/output contract, trusted synthetic fixture boundary, exact intervals, failure status, coverage semantics | Pure Go evaluator and table-driven tests under `backend/internal/regulations` | Tests passing with exact interval proofs + human review; **no API, DB, real data**. |
| PR-02 Civil Time | Pinned calendar/tzdata, folds/gaps, overnight, holidays, whole-stay max-stay accumulation | Go temporal extensions/tests | Frozen exact UTC assertions; host timezone independence; human review. |
| PR-03 Proof & Authority | Reviewed authority, exceptions, source omissions, restricted evidence, negative proof | Typed proof and authority implementation | Unsupported/authority conflicts remain UNKNOWN where decisive; human review. |
| PR-04 Persistence | Additive migrations, lineage FKs, permission boundaries, reversibility in disposable DB | SQL/constraints/tests | Cross-release mismatch rejection; no alteration of merged migration bytes. |
| PR-05 Internal Integration | Coherent PG snapshot, current-use revocation recheck, internal purpose and trust boundary | Internal private loader/integration tests | Deterministic concurrent withdrawal/switch tests, no public route. |
| PR-06 Synthetic Closeout | Audit/replay privacy and authorization, tests/CI, acceptance/rollback | Bounded synthetic audit + acceptance docs | Recorded synthetic engineering ACCEPTED/BLOCKED with actual evidence, separate real NO-GO. |
| Real Pilot Track | Independent laws, rights, geometry, signage, temporary notices and review D5/D6 | Optional small tooling only after authorization | Actual verified evidence; **not** automatically closed by M3 PR-06. |

**Real-data pilot research approach:** request exact complete DS11/DS13/optional DS12 artifact bytes and applicable rights, record SHA-256/uri/source-as-of, replay private QA under permission; select diverse pilot classes (metered/loading/permit/unsupported/temporary) using actual released source rows; independently check 3–5 block faces then expand toward 20 if feasible. No pilot location/name claimed verified before sampling. Never substitute a source data dictionary for current signs or temporary orders.

## 12. Codex Feedback Contract (mandatory for every task)

Ask for a brief, structured PR response:

1. `BASELINE`: base SHA, branch, worktree clean/dirty, expected files.
2. `CHANGESET`: actual diff file list and one-line rationale per file; no unrelated edits.
3. `DECISIONS`: exact H/C/A IDs implemented; any gap or alternative requiring human choice.
4. `TESTS`: exact commands, result PASS/FAIL/NOT RUN (do not call skipped tests PASS); CI URL if available.
5. `ACCEPTANCE`: scoped test IDs mapped to assertions, expected and observed behavior incl. negative tests.
6. `RISKS`: remaining source rights, coverage, snapshot, concurrency, privileges, privacy and rollout risks.
7. `ROLLBACK`: safe revert approach, impact on existing migrations/data.
8. `LEARNING NOTE`: concise description of algorithm, tradeoffs and failure cases.
9. `STOP`: ask for human review; never merge, launch next PR, change real publication status, or invent evidence.

**Efficiency:** Codex should NOT re-research LA law or broadly refactor. Supply links/SHAs and a bounded checklist. Reviewer should independently inspect changed code and relevant adjacent contracts rather than trusting agent summary. If tests fail, resolve scoped issue and rerun; no shortcuts that weaken the safety invariants.

## 13. Gate state at design freeze

- [x] M2 accepted bounded synthetic engineering baseline located; real-source/public NO-GO inherited.
- [x] M3 design decisions H01–H11 written into this external master pack.
- [x] Static source/contract audit A-01–A-24 consolidated with limits stated.
- [x] Five required Draft PR corrections C-01–C-05 specified for human review.
- [ ] Draft PR #15 amended and independently reviewed.
- [ ] M3 PR-01 synthetic D1–D4 scoped approvals reconciled in versioned repo docs.
- [ ] Actual updated documentation CI and PR review complete.
- [ ] Human explicitly authorizes implementation PR-01.
- [ ] Production or real-data source acceptance (separate gate; NOT required for synthetic PR-01).

**Decision:** `DOC_ONLY_CORRECTION_READY`; `PR01_IMPLEMENTATION_NOT_AUTHORIZED`; `REAL_SOURCE_ELIGIBILITY_BLOCKED`; `REAL_PUBLICATION_NO_GO`. User+ChatGPT control review and merge. The Master Pack is an external handoff artifact only; committing it or merging draft PR #15 requires separate explicit action.
