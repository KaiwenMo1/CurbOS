# ChatGPT handover

Use this document to start a new conversation about CurbOS product design, engineering planning or Codex prompts. Provide the [master project context](../MASTER_PROJECT_CONTEXT.md) and any referenced contracts relevant to the question. Ask for the exact approved artifact if the conversation lacks access.

## A concise starting brief

[CONFIRMED] CurbOS is a street-parking-first map product with two planned journeys, Going Home and Going Out, sharing one search engine. It distinguishes potential Discovery from evidence-backed Verified Recommendations. Full-stay legality is scoped to curb, arrival and duration, vehicle, permits and local time. Keep legality, cost, fit, observation and forecast separate. Unknown evidence stays unknown. [Project overview](../PROJECT_OVERVIEW.md) · [Product requirements](../PRODUCT_REQUIREMENTS.md)

[CONFIRMED] The local web/Go/PostGIS stack runs and exposes readiness plus ordinary no-release Discovery. The M2 private Python/DB workflow is engineered for immutable capture, validated staging and atomic release lifecycle with synthetic-only activation. M2 engineering acceptance has recorded exceptions. Real-source acceptance remains blocked and public publication remains NO-GO. [M2 acceptance](../../milestones/M2_ACCEPTANCE_REPORT.md)

[PARTIAL] M3 absolute and pinned civil-time evaluators are merged as isolated synthetic Go packages. Reviewed authority, applicability and coverage were approved for synthetic use and implemented in Draft PR #20. The next original gate is storage design for PR-04. Draft PR #19 separately explores reuse across cities without replacing the evaluator. [Current history](../DEVELOPMENT_STATUS.md) · [Open questions](../OPEN_QUESTIONS.md)

## How to continue the design discussion

- Read the [decision index](../DECISION_LOG.md) and [canonical ADRs](../../architecture/DECISION_REGISTER.md) before revisiting a choice. Distinguish an accepted decision from an inference or a draft.
- Use Draft PR #20 as the reviewed proof surface. Ask the human to approve exact persistence keys, trusted writes and current-use rechecks before PR-04/05. The proposed parallel private pilot requires separate artifact and evidence approval. Use the [M3 design](../../milestones/M3_DESIGN_SPEC.md), [contract](../../milestones/M3_RULE_EVALUATION_CONTRACT.md) and [gates](../../milestones/M3_PR_PLAN_AND_GATES.md). Private real-source work and public claims have separate approvals.
- Carry both product safety and privacy into any plan. An authoritative-looking identifier, valid shape, precise timestamp, or parsed rule is insufficient on its own. Treat public output, reachability of internal evidence and physical location disclosure as separate decisions.
- When drafting a Codex prompt, provide repository, exact base/branch, allowed files or modules, evidence contracts, explicit non-goals, positive and adversarial test cases, commands and the definition of done. State whether drafting/committing/pushing is authorized and where independent review starts. The [Codex handover](CODEX_HANDOVER.md) describes execution.

[CONFIRMED] The [original numbered registers](../history/M3_MASTER_PACK_v1.0_2026-11-21.md) and the [decision reconciliation](../DECISION_LOG.md) are available. Unrecorded discussion remains unknown. Rely on recoverable records and the user's new confirmations. Leave launch, market sizing, source rights, approved reviewer identity and legal claims open where evidence is missing.

## Suggested skills

When a design really needs structured questioning, use a design-review or requirements-grilling skill if available. Keep its output aligned with the ADRs and record approvals in the repository.
