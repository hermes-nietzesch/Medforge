# ADR 0004: Source-Grounded Assessment Engine & Server-Side Answer-Key Isolation

- **Status:** Accepted (Sprint 3)
- **Date:** 2026-12-06

## Context

Sprint 2 established source-grounded document ingestion, deterministic chunking/provenance verification, and BM25 lexical retrieval (`@medforge/knowledge` / `@medforge/knowledge-server`). Sprint 3 requires building a full multi-modal educational assessment engine supporting MCQs, Short Essay Questions (SEQs), OSCE stations, blueprint assembly, deterministic and optional AI drafting, rubric/checklist scoring, and a browser assessment runner—without weakening package boundaries, live-AI cost controls, or answer-key integrity.

## Decision

1. **Pure vs. Server Package Split (`@medforge/assessment` vs `@medforge/assessment-server`):**
   - Keep validation, blueprint assembly, offline generation, bank management, attempt state machine, MCQ scoring, rubric/checklist tallying, feedback, analytics, and synthetic benchmarking pure and browser-safe inside `@medforge/assessment`.
   - Isolate AI generation (`AIOrchestrator` integration), PHI/injection defenses, runtime checks (`window`/`document` ban), and stateful attempt storage (`InMemoryAssessmentAttemptStore`) inside `@medforge/assessment-server`.
2. **Strict Schema Enforcement of Incomplete Grading & Non-Validation Invariants:**
   - Every assessment item permanently sets `medicallyReviewed: false`, `clinicallyValidated: false`, and uses `intendedDifficulty` rather than claiming empirical psychometric calibration.
   - `AssessmentScore.finalScorePercent` remains `null` whenever any SEQ/OSCE item is `pending-manual-grading`; formative SEQ keyword checks never award marks.
3. **Server-Side Answer-Key Isolation & Examiner Role Separation:**
   - Learner-facing endpoints return only `.strict()` `LearnerVisible*` projections stripping correct options, rationales, model outlines, rubrics, and examiner scripts.
   - Attempt creation mints independent random SHA-256-hashed learner (`X-Attempt-Token`) and examiner (`X-Examiner-Token`) secrets so learners cannot access answer keys pre-submission or invoke `/evaluate`.

## Consequences

- **Positive:** Safe static/Vite bundling boundaries (`@medforge/web` cannot import `@medforge/assessment-server` or answer keys), zero unintended AI usage during offline authoring/CI, clear faculty vs learner authorization, and full traceability from generated items back to exact UTF-16 document offsets.
- **Trade-offs:** In-memory attempt storage resets on server restart (intentional for an unauthenticated prototype) and still requires human educator review (`reviewStatus: 'review-required'`) before any real educational deployment.
