# Data Contracts (`@medforge/schemas`)

All shared educational and provider payloads are validated at runtime using Zod in `packages/schemas`.

## Provenance & Validation Separation

Sprint 1 explicitly separates schema validity from AI origin, grounding, and clinical review via `ContentProvenance`:

- `schemaValid: boolean` — JSON payload matched `StructuredEducationalContentSchema`
- `aiGenerated: boolean` — `true` for live provider execution, `false` for deterministic mock output
- `sourceGrounded: boolean` — `true` only when non-empty `sourceReferences` are attached (rejected if `sourceReferences` is empty)
- `medicallyReviewed: false` (literal `false` in prototype)
- `clinicallyValidated: false` (literal `false` in prototype)

**Important:** Successful JSON schema validation means only that a response matches the expected structure—never that its medical content is accurate or clinically validated.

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
| `AIProviderRequest` | Provider-independent task request | `requestId`, `task`, non-empty `prompt`, optional `providerId`, `maxTokens`, `temperature` |
| `AIProviderResponse` | Normalized provider output | `executionMode` (`mock` \| `live`), `simulated`, `structuredContent`, optional `usage`, `durationMs`, `validationStatus`, `provenance`, `sourceReferences`, `EducationalMetadata` |
| `StructuredError` | Machine-readable error envelope | `UPPER_SNAKE_CASE` `code`, `category` (`validation`, `configuration`, `authentication`, `rate_limit`, `timeout`, `unavailable`, `provider`, `cancelled`, `internal`), `retryable`, optional `retryAfterSeconds` |

## Scheduling & Scoring Constraints

- **Same-Day `StudyPlan` Limitation:** Single-day `00:00`–`23:59` scheduling only (`postingEndTime > postingStartTime`, non-overlapping sessions).
- **Assessment Scoring Integrity (`@medforge/core`):** `calculateAssessmentScore` rejects duplicate question IDs, unknown `questionId` responses, and invalid `selectedOptionId` selections, while preserving latest-response-wins for valid duplicate responses.
