# Learning Prioritization Engine

> **Prototype Heuristic Note:** Priority scores are bounded deterministic heuristics (`0..1`) designed to order study actions transparently. They are not empirically optimized utility functions.

## 1. Bounded Six-Component Scoring Model

`calculateLearningPriorities` (`packages/adaptive/src/prioritization.ts`) computes a bounded priority score $P(t) \in [0, 1]$ for each candidate topic $t$ as a normalized weighted sum of six interpretable components, each individually bounded to $[0, 1]$:

$$P(t) = \frac{\sum_{k=1}^{6} w_k \cdot c_k(t)}{\sum_{k=1}^{6} w_k}$$

| Component | Default Weight | Definition (Bounded $[0, 1]$) |
| --- | --- | --- |
| `knowledgeGap` | `0.30` | Reflects unmet foundational mastery or active knowledge gaps ($1 - \hat{m}_t$ when assessed, or `0.65` baseline gap when unassessed). |
| `prerequisiteImportance` | `0.20` | Scales with how many downstream nodes in the `LearningGraph` depend on $t$ (unblocking foundational prerequisites raises priority). |
| `examUrgency` | `0.15` | Increases smoothly as the nearest `ExamTarget` date covering $t$ approaches (within a 60-day horizon). |
| `overdueReview` | `0.15` | Increases when `ReviewCard` items linked to $t$ are due or overdue. |
| `learnerImportance` | `0.10` | Incorporates explicit learner `topicImportanceOverrides` (default `0.5`). |
| `evidenceNeed` | `0.10` | Scales with epistemic uncertainty ($\sigma_t / 0.5$) and low evidence sufficiency so under-assessed topics are surfaced for diagnostic checks. |

## 2. Deterministic Tie-Breaking & Explainability

When two topics have identical priority scores (within floating-point rounding):

1. Higher `prerequisiteImportance` wins (foundation-first).
2. Higher `overdueReview` wins.
3. Lexicographical `topicId` order breaks any remaining tie.

Every `LearningPriority` object returns:
- `priorityScore` (rounded to 4 decimal places),
- `components` (all 6 component scores),
- `normalizedWeights` (effective weights summing to `1.0`),
- `explanation` (human-readable summary citing the top driving factors).

## 3. Translating Priorities into Recommendations

`generateLearningRecommendations` combines `LearningPriority`, `KnowledgeGap`, `LearningGraph` readiness, and `ReviewSchedule` to emit typed `LearningRecommendation` actions across 11 explicit action types (`study-prerequisite`, `learn-new-topic`, `remediate-weak-concept`, `spaced-repetition-review`, `targeted-practice-assessment`, `diagnostic-baseline-check`, `consolidate-emerging-topic`, `await-manual-evaluation`, `mixed-revision-session`, `reassess-after-remediation`, `continue-progression`).

Recommendations **never** fabricate external textbook pages, videos, or unverified clinical guidelines; they reference only verified `LearningGraphNode`, `KnowledgeObject`, or `ReviewCard` IDs passed into the engine.
