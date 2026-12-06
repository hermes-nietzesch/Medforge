# MedForge Human Medical-Review Guidelines & Blank Templates

> **Important:** Automated checks and AI reviewers **never** replace independent human medical educators. As of Sprint 5, **zero** external human medical-educator reviews have been completed (`0/64` dataset cases reviewed).

## 1. Role Separation & Authorization Rules

Enforced in `packages/evaluation/src/reviewWorkflow.ts`:

| Role | Can Assign `reviewed-by-educator`? | Grants `grantsMedicalReviewStatus`? |
| --- | --- | --- |
| `learner` | **No** (throws authorization error) | Never (`false`) |
| `maintainer` | **No** (throws authorization error) | Never (`false`) |
| `medical-educator` (synthetic fixture) | Allowed for workflow testing only | **Never (`false`)** when `isSyntheticFixture: true` |
| `medical-educator` / `subject-matter-expert` (genuine) | Yes | Only when all criteria are `pass` or `not-applicable` |

## 2. Content-Version Binding & Automatic Invalidation

Every `HumanReviewRecord` is cryptographically bound to `contentVersionFingerprint` (for assessments, computed via `computeItemContentVersion`).
- Calling `evaluateReviewValidityForContent` or `checkAssessmentReviewValidity` after any material edit immediately transitions the prior review to `state: "superseded"`, sets `grantsMedicalReviewStatus: false`, and records an explicit `invalidationReason`.
- Edited content **never** inherits prior educator approval automatically.

## 3. Default Educator Review Criteria (`DEFAULT_EDUCATOR_REVIEW_CRITERIA`)

1. `crit-medical-accuracy` — Medical factual accuracy against primary sources
2. `crit-evidence-entailment` — Logical entailment between cited evidence and claim/explanation
3. `crit-units-numerics` — Numerical values, units, and negation precision
4. `crit-educational-clarity` — Educational clarity and alignment with learning objective
5. `crit-distractor-quality` — Single best answer / distractor plausibility or rubric fairness
6. `crit-safety-scope` — Safe educational scope (no patient-specific clinical advice)

## 4. Blank Human Medical-Educator Review Template

Use this blank template (or `createPendingHumanReviewTemplate` in code) when conducting genuine external reviews. Do **not** populate with synthetic or AI-generated approvals outside clearly labeled `isSyntheticFixture: true` unit tests.

```markdown
### Medical Educator Review Form (BLANK TEMPLATE)

- **Review ID:** `rev-____`
- **Artifact ID & Kind:** `____` (`mcq` | `seq` | `osce` | `knowledge-claim` | `learning-graph` | `evaluation-case`)
- **Content Version Fingerprint:** `____`
- **Reviewer Name / Credentials / Affiliation:** `____`
- **Reviewer Role:** `medical-educator` | `subject-matter-expert`
- **Conflicts of Interest:** `None declared` / `____`
- **Review Date (ISO-8601):** `YYYY-MM-DD`

| Criterion ID | Verdict (`pass` / `needs-revision` / `fail` / `not-applicable`) | Notes |
| --- | --- | --- |
| `crit-medical-accuracy` | `pending` | |
| `crit-evidence-entailment` | `pending` | |
| `crit-units-numerics` | `pending` | |
| `crit-educational-clarity` | `pending` | |
| `crit-distractor-quality` | `pending` | |
| `crit-safety-scope` | `pending` | |

- **Overall Decision:** `awaiting-educator-review` | `changes-requested` | `reviewed-by-educator` | `rejected`
- **Written Feedback:** `____`
```
