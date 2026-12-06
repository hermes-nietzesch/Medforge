# Source-Grounded Assessment Engine

The MedForge Assessment Engine (introduced in Sprint 3) separates pure, browser-safe deterministic assessment primitives from privileged server-side AI drafting and answer-key administration.

> [!IMPORTANT]
> **Educational & Non-Clinical Disclaimer:** All generated, derived, and synthetic items remain marked `medicallyReviewed: false` and `clinicallyValidated: false`. Deterministic validation checks schema shape, structural constraints, and exact source-excerpt substring correspondence; it **never** proves clinical accuracy, single-best-answer medical consensus, or psychometric validity.

## Architecture Split

| Workspace | Runtime Environment | Key Responsibilities |
| --- | --- | --- |
| [`@medforge/schemas`](../packages/schemas/package.json) | Isomorphic | Versioned contracts (`1.0.0`) for MCQ, SEQ, OSCE, `LearnerVisible*` projections, blueprints, attempts, scoring, feedback, analytics, and AI generation proposals |
| [`@medforge/assessment`](../packages/assessment/package.json) | Isomorphic / Browser-safe | Deterministic validation, seeded blueprint assembly, offline concept-based item derivation, question bank import/export + duplicate detection, attempt state machine, MCQ scoring, rubric/OSCE manual tallying, formative keyword hints, analytics, and synthetic benchmark suite |
| [`@medforge/assessment-server`](../packages/assessment-server/package.json) | Node.js Server-only | `assertAssessmentServerRuntime` browser guard, `AIOrchestrator` integration (`generateAssessmentWithOrchestrator`), upfront PHI + integrity checks, prompt-injection fencing, `InMemoryAssessmentDraftStore` for server-held administered drafts, and `InMemoryAssessmentAttemptStore` with fail-closed examiner auth and answer-key isolation |
| [`@medforge/api`](../apps/api/package.json) | Node.js Server-only | Rate-limited, body-bounded HTTP endpoints under `/api/v1/assessment/*` with separate learner (`X-Attempt-Token`), draft (`X-Draft-Token`), author (`X-Author-Token`), and fail-closed examiner (`X-Examiner-Token`) authorization |
| [`@medforge/web`](../apps/web/package.json) | Browser | Lab **Assessment Studio** panel defaulting to **Administered Learner Mode** (server-held drafts, zero answer keys in browser state) with an explicit opt-in **Authoring / Self-Study Mode** disclosure, runtime Zod response validation, and stale-draft reset on document changes |

## Provenance & Validation Separation

Every `AssessmentItem` carries explicit metadata distinguishing:
- **`contentOrigin`**: `'synthetic'`, `'user-supplied'`, `'deterministic-derived'`, `'source-extracted'`, or `'ai-generated'`.
- **`intendedDifficulty`**: `'foundational' | 'intermediate' | 'advanced'` — represents **author-intended difficulty**, not empirically calibrated Item Response Theory (IRT) difficulty.
- **`reviewStatus`**: `'review-required' | 'educator-reviewed-draft' | 'rejected'` (default `'review-required'`).
- **`medicallyReviewed: false` / `clinicallyValidated: false`**: Immutable invariants in current prototype releases.

See also:
- [Assessment Blueprints](./ASSESSMENT_BLUEPRINTS.md)
- [MCQ Generation and Validation](./MCQ_GENERATION_AND_VALIDATION.md)
- [SEQ and OSCE Rubrics](./SEQ_AND_OSCE_RUBRICS.md)
- [Assessment Scoring and Analytics](./ASSESSMENT_SCORING.md)
- [Assessment Security and Privacy](./ASSESSMENT_SECURITY.md)
- [ADR 0004: Source-Grounded Assessment Engine](./decisions/0004-source-grounded-assessment-engine.md)
