# Assessment Blueprints & Deterministic Assembly

[`assembleAssessmentFromBlueprint`](../packages/assessment/src/blueprints.ts) constructs balanced practice or assessment sets deterministically from an `InMemoryQuestionBank` or item array according to an [`AssessmentBlueprint`](../packages/schemas/src/assessment.ts).

## Blueprint Constraints

- `specialtyQuotas`: exact item counts per medical specialty.
- `topicQuotas`: exact item counts per `topicId`.
- `questionTypeQuotas`: exact counts across `mcq`, `seq`, and `osce`.
- `difficultyQuotas`: counts across author-intended difficulty labels (`foundational`, `intermediate`, `advanced`).
- `cognitiveLevelQuotas`: counts across Bloom-style cognitive levels (`remember`, `understand`, `apply`, `analyze`, `evaluate`, `create`).
- `totalItems`: required total number of selected items.
- `totalMarks` (optional): exact target cumulative `maxMarks`.
- `durationMinutes` (optional): upper bound on cumulative `estimatedMinutes`.
- `requiredObjectiveIds`: objective identifiers that must be covered across the assembled set.

## Fail-Closed Guarantees

1. **Contradictory Blueprints Rejected:** If any quota sum exceeds `totalItems` or contradicts another dimension, assembly returns `satisfied: false` with empty `selectedItems` and explanatory `unmetConstraints`.
2. **No Silent Substitution:** If the bank contains insufficient items matching a required specialty, topic, type, or objective, `@medforge/assessment` **never** backfills with unrelated items to hit `totalItems`.
3. **Seeded Determinism:** Supplying `{ seed }` to `assembleAssessmentFromBlueprint(bank, blueprint, { seed })` produces identical item ordering and selection across runs while respecting all constraints.

## Question Bank Operations

[`InMemoryQuestionBank`](../packages/assessment/src/questionBank.ts) provides:
- `addItems` / `getItem` / `listItems`: validates every entry via `AssessmentItemSchema` and rejects duplicate item IDs.
- `detectDuplicates()`: identifies normalized stem/prompt collisions across different IDs without silently deleting or merging items.
- `filterItems` / `selectSeeded`: deterministic filtering by specialty, topic, itemType, intendedDifficulty, cognitiveLevel, and objectiveIds.
- `importJson` / `exportJson`: strict schema-validated versioned `QuestionBankSchema` (`1.0.0`) round-tripping.
