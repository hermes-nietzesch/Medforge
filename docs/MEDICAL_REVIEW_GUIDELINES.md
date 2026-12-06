# MedForge Human Medical-Review Guidelines & Blank Templates

> **Important:** Automated checks and AI reviewers **never** replace independent human medical educators. As of Sprint 5, **zero** external human medical-educator reviews have been completed (`0/64` dataset cases reviewed).

## 1. Role Separation, Non-Authority & Verification Levels

Enforced in `packages/evaluation/src/reviewWorkflow.ts`:

A caller-supplied role string (`medical-educator` or `subject-matter-expert`) does **not** authenticate a medical educator in local software calls. MedForge explicitly separates three `verificationLevel` states:

1. `template` — Blank pending review template (`createPendingHumanReviewTemplate`), `grantsMedicalReviewStatus: false`.
2. `local-unverified-submission` — Locally constructed submission (`submitHumanReviewDecision`). Rejects `learner`/`maintainer` roles, rejects missing/duplicate/pending/conflicting criteria, and **always sets `grantsMedicalReviewStatus: false`** until independently verified outside local caller inputs.
3. `independently-verified-review` — Reserved exclusively for genuine, independently authenticated external medical-educator reviews (zero completed in Sprint 5).

Synthetic review fixtures (`isSyntheticFixture: true`) **never** grant genuine `medicallyReviewed` status.

## 2. Comprehensive Content-Version Binding, Artifact Identity & Automatic Invalidation

Every `HumanReviewRecord` is cryptographically bound to both **artifact identity (`artifactId`, `artifactKind`)** and a comprehensive SHA-256 medical-content fingerprint (`computeComprehensiveAssessmentFingerprint`) covering question stems/prompts, options, answer keys, explanations, distractor explanations, rubrics/scoring semantics, evidence references, and referenced source document hashes.
- Calling `evaluateReviewValidityForContent` or `checkAssessmentReviewValidity` verifies artifact identity **and** content fingerprint; any mismatch or meaningful edit immediately transitions the prior review to `state: "superseded"`, sets `grantsMedicalReviewStatus: false`, and records an explicit `invalidationReason`.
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
