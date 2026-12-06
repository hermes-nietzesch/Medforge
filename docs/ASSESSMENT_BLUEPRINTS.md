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

1. **Input Validation & Duplicate ID Rejection:** Candidate items are validated upfront via `AssessmentItemSchema`. Conflicting duplicate item IDs across candidate inputs are rejected with `status: 'invalid-input'`, `satisfied: false`, and explanatory `unmetConstraints`.
2. **Contradictory Blueprints Rejected:** If any quota sum exceeds `totalItems` or contradicts another dimension, assembly returns `status: 'impossible'`, `satisfied: false`, empty `selectedItems`, and explanatory `unmetConstraints`. Note that partial quotas (where a dimension's quota sum is less than `totalItems`) leave the remaining slots unconstrained along that dimension unless another quota binds them.
3. **Explicit Search Budget Exhaustion vs. Impossibility:** `assembleAssessmentFromBlueprint` supports `maxSearchSteps` and distinguishes proven constraint impossibility (`status: 'impossible'`) from deterministic search-budget exhaustion (`status: 'search-budget-exhausted'`, `searchBudgetExhausted: true`).
4. **No Silent Substitution:** If the bank contains insufficient items matching a required specialty, topic, type, or objective, `@medforge/assessment` **never** backfills with unrelated items to hit `totalItems`.
5. **Seeded Determinism & Immutability:** Supplying `{ seed }` produces identical item ordering and selection across runs while returning deep-cloned items so caller mutations cannot corrupt the bank.

## Question Bank Operations

[`InMemoryQuestionBank`](../packages/assessment/src/questionBank.ts) provides:
- `addItems` / `updateItemMetadata` / `getItem` / `listItems`: validates every entry via `AssessmentItemSchema`, rejects duplicate item IDs, and deep-clones items on both insert/update and read (`structuredClone`) so external mutations never corrupt bank state.
- `getItemVerificationStatus(itemId)`: explicitly distinguishes schema-valid stored items from source-evidence-verified items (`schemaValid`, `evidenceVerified`).
- `detectDuplicates()`: identifies normalized stem/prompt collisions across different IDs without silently deleting or merging items.
- `filterItems` / `selectSeeded`: deterministic filtering by specialty, topic, itemType, intendedDifficulty, cognitiveLevel, and objectiveIds (returning deep-cloned copies).
- `importJson` / `exportJson`: strict schema-validated versioned `QuestionBankSchema` (`1.0.0`) round-tripping.
