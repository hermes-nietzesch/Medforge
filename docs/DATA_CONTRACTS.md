# Data Contracts (`@medforge/schemas`)

All shared educational and provider payloads are validated at runtime using Zod in `packages/schemas`.

## Provenance & Safety Metadata

Every domain record carries `EducationalMetadata`:

- `educationalUseOnly: true` (literal `true`)
- `clinicallyValidated: false` (literal `false` — rejects unverified claims of clinical validation)
- `contentOrigin: 'synthetic' | 'user-supplied' | 'ai-generated'`
- `disclaimer: string` (defaults to `DEFAULT_EDUCATIONAL_DISCLAIMER`)

Fixtures, tests, and examples must **never** contain real patient identifiers or Protected Health Information (PHI).

## Contract Inventory

| Contract | Purpose | Key Validation Rules |
| --- | --- | --- |
| `StudyTopic` | Normalized medical study topic | Valid `StableId`, lowercase kebab-case `slug`, non-empty `title` & `specialty`, `EducationalMetadata` |
| `LearningObjective` | Measurable study goal linked to a topic | Links via `topicId`, optional Bloom-style `cognitiveLevel`, `EducationalMetadata` |
| `StudySession` | Scheduled clinical/study/rest block | 24h `HH:MM` `startTime` & `endTime`, `endTime > startTime`, exact `durationMinutes` match |
| `StudyPlan` | Single-day rotation & study schedule | `YYYY-MM-DD` `planDate`, `postingEndTime > postingStartTime`, unique session IDs, non-overlapping sessions, `totalStudyMinutes` == sum of `study` session durations |
| `SourceReference` | Provenance pointer for educational content | `sourceType` (`handout`, `textbook`, `guideline-summary`, `lecture-notes`, `synthetic-case`), optional URL/section |
| `LearningMaterial` | Structured notes summary & high-yield facts | Non-empty `summaryPoints`, optional `highYieldFacts`, `SourceReference[]`, `EducationalMetadata` |
| `AssessmentOption` | Single MCQ answer choice | Valid `StableId`, non-empty `label` and `text` |
| `AssessmentQuestion` | Multiple-choice question contract | At least 2 unique-ID `options`, `correctOptionId` must match an option ID, `SourceReference[]`, `EducationalMetadata` |
| `LearnerResponse` | Learner's selected option for a question | Valid `id`, `questionId`, `selectedOptionId`, optional ISO datetime & `timeSpentSeconds` |
| `SpecialtyProgress` | Aggregated progress metrics per specialty | `confidencePercent` (`0–100`), `totalTopics > 0`, `completedTopics >= 0`, `SpecialtyStatus` enum, `EducationalMetadata` |
| `AIProviderRequest` | Provider-independent task request | `requestId`, `task` (`study-plan` \| `note-summary` \| `mcq-generation` \| `mentor-guidance`), non-empty `prompt` |
| `AIProviderResponse` | Normalized provider output | `providerId`, `modelId`, explicit `simulated: boolean`, `outputText`, `SourceReference[]`, `EducationalMetadata` |
| `StructuredError` | Machine-readable error envelope | `UPPER_SNAKE_CASE` `code`, `category` (`validation` \| `configuration` \| `provider` \| `cancelled` \| `internal`), `retryable` |

## Scheduling & Scoring Constraints

### Same-Day `StudyPlan` Limitation

`StudyPlanSchema` enforces `00:00`–`23:59` single-day scheduling (`postingEndTime > postingStartTime` and non-overlapping `StudySession` intervals within `planDate`). Overnight or cross-midnight call shifts cannot be modeled until multi-day/timestamped schedule ranges are introduced in a future sprint.

### Assessment Scoring Integrity (`@medforge/core`)

`calculateAssessmentScore(questions, responses)` enforces the following runtime invariants:

- Rejects duplicate `question.id` entries in `questions`.
- Rejects any `LearnerResponse` whose `questionId` does not match a question in `questions` (fail-closed behavior so mismatched question banks or ID typos cannot silently skew scores).
- Rejects any `LearnerResponse` whose `selectedOptionId` is not a valid option ID on its referenced question (checked across all responses before deduplication).
- Preserves latest-response-wins semantics when multiple valid responses reference the same `questionId`.
