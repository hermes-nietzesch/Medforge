# Learner Knowledge Model

> **Non-Clinical Educational Prototype:** All learner state structures in `@medforge/schemas` (`packages/schemas/src/adaptive.ts`) model study progress for educational self-assessment only (`clinicallyValidated: false`).

## 1. Overview

The learner knowledge model is represented by `LearnerKnowledgeState` (`schemaVersion: '1.0.0'`) and combines four auditable layers:

1. **Profile & Preferences (`LearnerProfile`, `LearnerPreferences`)**:
   - Non-PII opaque `displayLabel`, `trainingStage` (`pre-clinical`, `clinical-clerkship`, `exam-candidate`, `self-directed`), and `targetSpecialties`.
   - Schedule and study constraints: `dailyAvailableMinutes`, `maxSessionMinutes`, `minBreakMinutes`, `preferredStudyWindows`, `clinicalPostingStart`/`End`, `examTargets`, `topicImportanceOverrides`, and `allowPrerequisiteSkipOverrides`.
2. **Topic & Concept Mastery States (`TopicMasteryState`, `ConceptMasteryState`)**:
   - Keyed by `topicId` and `conceptId`.
   - Tracks `masteryScore` (`number | null` — `null` when zero evidence exists), `uncertainty` ($\sigma \in (0, 0.5]$), `evidenceSufficiency` (`none`, `insufficient`, `emerging`, `sufficient`), `masteryStatus` (non-clinical labels: `unknown`, `not-introduced`, `insufficient-evidence`, `needs-foundation`, `developing`, `proficient-estimate`, `needs-review`), `evidenceCount`, `effectiveObservations`, `administeredEvidenceCount`, `practiceEvidenceCount`, `lastEvidencedAt`, and `explanation`.
3. **Append-Only Learning History (`LearningHistory`, `LearningEvent`)**:
   - Immutable ordered log of events (`material-viewed`, `learning-objective-introduced`, `study-session-completed`, `assessment-submitted`, `assessment-evaluated`, `assessment-score-revised`, `review-completed`, `prerequisite-override-granted`, `preferences-updated`, `history-imported`).
   - Supports deterministic export and replay (`exportLearningHistory`, `replayLearningHistory`).
4. **Spaced Repetition & Evidence Ledger (`MasteryEvidence`, `ReviewState`, `prerequisiteOverrides`)**:
   - Stores every normalized `MasteryEvidence` item with `dedupeKey`, `supersededByEvidenceId`, `evidenceOrigin`, `itemType`, `effectiveWeight`, and `attemptId`.
   - Stores per-card SM-2 `ReviewState` records and explicit learner-acknowledged `prerequisiteOverrides`.

## 2. Cold-Start & Zero-History Representation

When `createLearnerKnowledgeState` initializes a new learner:

- `topicMastery` is initialized only for explicitly declared `initialTopics` (if any), each with `masteryScore: null`, `masteryStatus: 'unknown'` (or `'not-introduced'`), `evidenceSufficiency: 'none'`, `evidenceCount: 0`, and prior uncertainty $\sigma_0 = \sqrt{\frac{\alpha_0 \beta_0}{(\alpha_0+\beta_0)^2(\alpha_0+\beta_0+1)}} \approx 0.289$ for $\alpha_0 = \beta_0 = 1$.
- The engine **never** fabricates `0%` mastery or `100%` certainty for unassessed topics.
- `computeLearnerProgressSnapshot` explicitly separates `assessedTopicCount`, `unassessedTopicCount`, `meanMasteryAcrossAssessedTopics` (`null` when no topic has evidence), `averageUncertainty`, `overdueReviewCount`, `pendingManualEvaluationCount`, and `overallSummary`.

## 3. Deterministic History Replay

Because `LearnerKnowledgeState` is derived from `MasteryEvidence`, `ReviewEvent`, and `LearningEvent` records:

- Calling `replayLearningHistory(exportedHistory, { policy, treatImportedAsPracticeOnly })` deterministically reproduces the exact topic mastery scores, uncertainties, review intervals, and progress snapshots.
- When `treatImportedAsPracticeOnly: true` (the server default for external imports), any imported `administered-assessment` evidence is downgraded to `practice-assessment` weight so untrusted client exports cannot forge administered mastery.
