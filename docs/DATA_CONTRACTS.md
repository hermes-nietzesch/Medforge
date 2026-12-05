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

## Sprint 2 Knowledge Engine Contracts (`packages/schemas/src/knowledge.ts`)

| Contract | Purpose | Key Invariants |
| --- | --- | --- |
| `DocumentMetadata` | Document title, source format, MIME, byte length, page count, optional license/attribution | `sourceType` (`plain-text` \| `markdown` \| `pdf`), `pageCount >= 1` |
| `ExtractedPage` | Per-page raw + normalized text and coordinate range | `coordinateSystem: 'utf16-document-normalized'`, `endOffset >= startOffset` |
| `TextSpan` | Explicit slice range within document or chunk text | `endOffset > startOffset`, explicit `coordinateSystem` |
| `SourceDocument` | Full normalized educational source with SHA-256 hash | `contentHash` (`64`-char hex), non-empty `pages`, `EducationalMetadata` |
| `DocumentChunk` | Deterministically sized source-aligned slice | `span` slices `document.normalizedText`, `pageEnd >= pageStart`, `chunkHash` |
| `EvidenceReference` | Pointer to supporting excerpt | `documentId`, `chunkId`, optional `pageNumber` & `documentHash`, exact `span` & `excerpt` |
| `MedicalConcept` | Concept metadata with conservative normalized key | `sourceDocumentIds` non-empty, explicit `contentOrigin` |
| `KnowledgeClaim` | Categorized educational assertion | Rejects `verified-excerpt` without `EvidenceReference[]`; `medicallyReviewed: false`, `clinicallyValidated: false` |
| `KnowledgeObject` | Bundled source-grounded educational knowledge artifact | `provenance.evidenceSupported` requires at least one verified-excerpt claim |
| `KnowledgeCollection` | Container grouping documents, chunks, and knowledge objects | Shared `EducationalMetadata` |
| `RetrievalQuery` & `RetrievalResult` | Bounded BM25 lexical search request & ranked results | `rankingMethod: 'bm25-lexical'`, non-empty `limitations` |
| `IngestionResult` | Normalized ingestion status envelope | `status` (`ok` \| `ocr_required` \| `rejected`), `privacyFlags` |
| `KnowledgeValidationResult` | Combined schema + verbatim excerpt check report | `medicallyValidated: false`, `clinicallyValidated: false`, explicit verification note |
