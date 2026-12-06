# Development status

**Reconciled 2026-12-05** at `origin/main` `75da062f4fdf0f3b6cad7df6aad6d2ab2a32562f`. This was the initial recovery baseline. The subsequent PR #20 merge advanced main to `e3ac5717259d7fdc13b914b47680db668d2ae93c`. [Baseline tree](https://github.com/KaiwenMo1/CurbOS/tree/75da062f4fdf0f3b6cad7df6aad6d2ab2a32562f)

| Status | Capability and evidence |
| --- | --- |
| Implemented | [CONFIRMED] M1 PRs #1–#5 merged, local foundation and ordinary browser-to-Go-to-PostGIS readiness. Map redesign #6 merged at `fa05138`. [M1 evidence](../../tracking/PROJECT_STATE.md) · [Workspace redesign](https://github.com/KaiwenMo1/CurbOS/pull/6) |
| Implemented, bounded synthetic evidence | [CONFIRMED] M2 PRs #7–#13 merged. PR #14 formalized engineering acceptance. Capture, validation, publication guard, Discovery and readiness tools exist. `ENGINEERING_ACCEPTED` has acceptance exceptions. [M2 work items and exact merged evidence](../milestones/M2_ACCEPTANCE_REPORT.md#seven-approved-work-items-and-merged-evidence) · [Closeout](https://github.com/KaiwenMo1/CurbOS/pull/14) |
| Implemented, synthetic only | [CONFIRMED] M3 design #15 merged `296c815`. PR-01 #16 merged `55c1a60`, including interval-relevant permit citations. Civil-time design #17 merged `bd00b42`. PR-02 #18 merged `75da062`, including final calendar removal/replacement provenance fix from `231aa3d`. [M3 design](https://github.com/KaiwenMo1/CurbOS/pull/15) · [Absolute core](https://github.com/KaiwenMo1/CurbOS/pull/16) · [Civil design](https://github.com/KaiwenMo1/CurbOS/pull/17) · [Civil implementation](https://github.com/KaiwenMo1/CurbOS/pull/18) |
| Partial or blocked | [PARTIAL] Discovery layers can render test evidence and pin details. Real-source public serving and legal eligibility remain blocked. The original live positive Chromium-to-PostGIS render is unassessed as a composed run. [Acceptance exceptions](../milestones/M2_ACCEPTANCE_REPORT.md#acceptance-evidence-and-exceptions) |
| Under review | [CONFIRMED] PR #19 remains draft, separate from `main`, at `ae1a3a717fa53b307bfc12a1e4b1c96ddb965ff8`. It proposes a private city adapter and demonstrates one shared evaluator with two synthetic profiles. [Draft](https://github.com/KaiwenMo1/CurbOS/pull/19) · [Draft CI](https://github.com/KaiwenMo1/CurbOS/actions/runs/45068264390) |
| Merged, synthetic only | [CONFIRMED] M3 PR-03 in merged PR #20 implements reviewed synthetic manifests, directed precedence, exclusions and tracked temporary-order freshness. The follow-up was pushed at `b610848a5b78dfc203cf3ca4a333241e683efd99`. Local focused regression, Go tests and race tests, and `make check` passed for that head. Both hosted CI jobs passed. [Merged PR #20](https://github.com/KaiwenMo1/CurbOS/pull/20) · [Exact-head CI](https://github.com/KaiwenMo1/CurbOS/actions/runs/47593271462) |
| Planned | [PLANNED] PR-04 synthetic storage is approved for implementation. PR-05 loading and PR-06 replay follow separately. A 3–5-face private pilot in DTLA Historic Core is conditional on source authorization. M4–M8 remain roadmap. [Gates](../milestones/M3_PR_PLAN_AND_GATES.md) · [Roadmap](ROADMAP.md) |
| Known broken behavior | [UNKNOWN] No baseline runtime failure was reproduced in the recovery checks. This is bounded validation. [Known limitations](KNOWN_ISSUES.md) |
| Off-repository or unassessed | [UNKNOWN] Any production deployment, migration application, actual rights/operator approval, current empirical dataset quality, policy coverage, or performance beyond the recorded tests. [Open questions](OPEN_QUESTIONS.md) |

## Verification evidence

| Check | Result |
| --- | --- |
| `make check` on the recovery worktree | **PASS** [CONFIRMED]. Go race tests, frontend lint, typecheck and 48 Vitest tests, and Go/web builds. Existing Vite large-chunk warning remains. |
| `bash db/goose.sh validate` and `cd backend && go mod verify` | **PASS** [CONFIRMED]. Migration file validation and module checksum verification. |
| Hosted exact main baseline | **PASS** [CONFIRMED]. Foundation checks and Database foundation checks. [GitHub Actions](https://github.com/KaiwenMo1/CurbOS/actions/runs/45067738067) |
| Fresh local `make db-test`, `make api-test`, `make e2e-test`, `make cds-test` during recovery | **NOT RUN** [CONFIRMED]. Historical and hosted evidence is cited separately. |
| Real archive replay, production checks, and new browser/provider compatibility | **NOT RUN** [CONFIRMED]. Prior acceptance evidence remains bounded. |

[CONFIRMED] The older [Project State](../../tracking/PROJECT_STATE.md) preserves M1/M2 evidence and points to the closeout stage. Its next-action wording predates merged M3 PR-01/02. The [M0 source-of-truth index](../../tracking/M0_STATUS_AND_SOURCE_OF_TRUTH.md) is likewise a dated research index. Prefer the named current baseline and milestone gates when deciding next work. Update this file after future implementations and link the actual check output or CI run.
