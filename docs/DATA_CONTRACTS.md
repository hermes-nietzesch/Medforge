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
| `SourceDocument` | Full normalized educational source with dual SHA-256 fingerprints | `contentHash` (raw text/PDF bytes), `extractedTextHash` (`sha256(normalizedText)`), non-empty `pages`, `EducationalMetadata` |
| `DocumentChunk` | Deterministically sized source-aligned slice with document-scoped unique ID | `id` includes document identity hash, `span` slices `document.normalizedText`, `pageEnd >= pageStart`, `chunkHash` |
| `EvidenceReference` | Pointer to supporting excerpt | `documentId`, `chunkId`, single-page `pageNumber` (disallowed on multi-page spans), paired `pageStart`/`pageEnd`, exact `span` & `excerpt` |
| `MedicalConcept` | Concept metadata with conservative normalized key | `sourceDocumentIds` non-empty, explicit `contentOrigin` |
| `KnowledgeClaim` | Categorized educational assertion | Optional `conceptId` (never forces unrelated concept), rejects `verified-excerpt` without `EvidenceReference[]`; `medicallyReviewed: false`, `clinicallyValidated: false` |
| `EvidenceCoverage` | Truthful claim coverage summary | `totalClaims`, `verifiedExcerptClaims`, `unsupportedClaims`, `mismatchedClaims`, `missingSourceClaims`, `coveragePercent`, `allClaimsEvidenceVerified`, `coverageStatus` (`complete` \| `partial` \| `none`) |
| `KnowledgeObject` | Bundled source-grounded educational knowledge artifact | Enforces `provenance.allClaimsEvidenceVerified`, `hasVerifiedExcerpts`, `evidenceCoverage`, and forbids `sourceExtracted: true` on `ai-generated`/`synthetic` outputs |
| `KnowledgeCollection` | Container grouping documents, chunks, and knowledge objects | Shared `EducationalMetadata` |
| `RetrievalQuery` & `RetrievalResult` | Bounded BM25 lexical search request & ranked results | `rankingMethod: 'bm25-lexical'`, non-empty `limitations` |
| `IngestionResult` | Normalized ingestion status envelope | `status` (`ok` \| `ocr_required` \| `rejected`), `privacyFlags` |
| `KnowledgeValidationResult` | Combined integrity + schema + verbatim excerpt check report | `allClaimsEvidenceVerified`, `evidenceCoverage`, `evidenceVerified === (valid && allClaimsEvidenceVerified)`, `medicallyValidated: false`, `clinicallyValidated: false` |
| `AIKnowledgeEnrichmentProposal` & `KnowledgeEnrichmentOutput` | Task-specific `knowledge-extraction` payload & validated output | Validated strictly for live enrichment with zero simulated fallback |

## Sprint 3 Assessment Engine Contracts (`packages/schemas/src/assessment.ts`)

| Contract | Purpose | Key Invariants |
| --- | --- | --- |
| `AssessmentObjective`, `RubricCriterion`, `MarkingRubric` | Structured learning objectives & rubric definitions | Uniquely keyed criteria whose `maxPoints` sum equals `totalMaxPoints` (`ASSESSMENT_SCHEMA_VERSION = '1.0.0'`) |
| `MCQItem`, `SEQItem`, `OSCEStation`, `AssessmentItem` | Multi-modal educational assessment items | Valid `correctOptionId`, unique normalized option labels & texts, valid `distractorExplanations` keys, non-colliding OSCE checklist & global rating IDs, `markingRubric.totalMaxPoints === maxMarks`, `medicallyReviewed: false`, `clinicallyValidated: false`, `intendedDifficulty` (not IRT-calibrated) |
| `LearnerVisibleMCQItem`, `LearnerVisibleSEQItem`, `LearnerVisibleOSCEStation` | Answer-key isolated learner views | `.strict()` Zod objects forbidding `correctOptionId`, `correctExplanation`, `distractorExplanations`, `expectedAnswerOutline`, `markingRubric`, and `examinerInstructions`; `checklistPreview` optional and omitted in administered mode |
| `AssessmentBlueprint`, `QuestionBank` | Blueprint quotas & question bank serialization | Explicit quota dimensions, `roundingPolicy`, strict item validation, and `maxSearchSteps` budget handling |
| `AssessmentResponse`, `ManualEvaluationInput`, `AssessmentAttempt` | Learner submissions, examiner evaluations, and attempt state machine | Discriminated item types, `itemSnapshots`, `releaseCorrectnessOnSubmit`, `releaseExplanationsOnSubmit`, `revision` metadata (`evaluationRevisions`), `learnerFeedbackNote` vs `examinerNote`, `allowAuthorizedScoreOverride`, status lifecycle (`created` \| `in-progress` \| `submitted` \| `evaluated` \| `cancelled`) |
| `AssessmentScore`, `AssessmentFeedback`, `AssessmentValidationResult` | Auto/manual grading totals, factual vs heuristic feedback, and item verification | `finalScorePercent` stays `null` while `pendingManualGradingCount > 0`; `declaredEvidenceMatchesVerified` and `evidenceVerified: false` without source context; separates structural errors from heuristic warnings |
| `AssessmentPerformanceSummary`, `CohortItemAnalysisResult` | Synthetic/prototype progress buckets & item facility/discrimination | Explicit `scope`, `aggregationPolicy` (`submitted-and-evaluated-only` default), `excludedAttemptCount`, namespaced `${itemId}::${criterionId}` rubric performance with OSCE global weights; rejects item analysis below `minimumSampleSize` or on version mismatch |
| `AssessmentGenerationRequest`, `AssessmentGenerationResult`, `AIMcqGenerationProposal`, `AISeqGenerationProposal`, `AIOsceGenerationProposal` | Offline & task-specific AI assessment drafting contracts | Supports `insufficient_source_material`, `requestedCount`/`generatedCount`/`fulfillmentStatus`, and strict live proposal validation with zero fallback to mock |

## Sprint 4 Adaptive Learning Contracts (`packages/schemas/src/adaptive.ts`)

| Contract | Purpose | Key Invariants |
| --- | --- | --- |
| `AdaptiveLearningPolicy`, `AdaptiveLearningPolicyPatch` | Configurable Beta-Bernoulli priors, weights, repeat decay/caps, SM-2 interval bounds, and priority weights | `ADAPTIVE_SCHEMA_VERSION = '1.0.0'`, `maxReviewIntervalDays >= minReviewIntervalDays`, `sufficientObservationThreshold >= emergingObservationThreshold`, `clinicallyValidated: false` |
| `LearnerProfile`, `LearnerPreferences`, `ExamTarget` | Non-PII learner onboarding profile, study windows, clinical postings, and exam targets | `dailyAvailableMinutes` (`15..480`), `maxSessionMinutes` (`15..120`), `minBreakMinutes` (`5..60`), `educationalUseOnly: true`, `clinicallyValidated: false` |
| `TopicMasteryState`, `ConceptMasteryState`, `MasteryEvidence`, `MasteryUpdate` | Beta-Bernoulli mastery posterior, epistemic uncertainty, and auditable evidence ledger | `masteryScore` is `null` when zero evidence exists (never fabricated), `uncertainty` $\in (0, 0.5]$, non-clinical `masteryStatus` labels, deterministic `dedupeKey`, and `supersededByEvidenceId` |
| `LearningGraph`, `LearningGraphNode`, `LearningPrerequisite` | Directed curriculum prerequisite graph | Validated acyclic graph (`validateLearningGraph`), explicit `required` vs `recommended` edges, `medicallyReviewed: false` for synthetic fixtures |
| `KnowledgeGap` | Structured diagnostic gap across 8 categories | Explicit `category`, `severity`, `evidenceBasis`, and `recommendedAction` |
| `ReviewCard`, `ReviewState`, `ReviewEvent`, `ReviewSchedule` | Bounded SM-2 spaced repetition state & schedule | `easeFactor` $\in [1.3, 3.0]$, bounded `intervalDays`, `outcomeOrigin` (`self-rated-review` vs `assessed-retrieval`), and `processedReviewEventIds` deduplication |
| `LearningPriority`, `LearningRecommendation`, `RecommendationExplanation` | 6-component bounded priority ranking & 11 typed study actions | Normalized weights summing to `1.0`, explicit component breakdown, human-readable rationale, zero fabricated external resources |
| `AdaptiveStudyPlan`, `AdaptiveStudySession`, `ReassessmentRecommendation` | Realistic daily schedule & metadata-only reassessment selection | Respects available time/postings/breaks/locked sessions, reports `unscheduledTasks` & `tradeOffExplanations`, exposes metadata-only `selectedItemSummaries` (zero answer keys) |
| `LearningEvent`, `LearningHistory`, `LearnerKnowledgeState`, `LearnerProgressSnapshot` | Append-only history, full state container, and dashboard progress summary | Deterministic export/replay, separates `assessedTopicCount` vs `unassessedTopicCount`, `meanMasteryAcrossAssessedTopics` is `null` when no topic has evidence |
