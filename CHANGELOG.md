# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased] — Sprint 6: Open-Source Release Preparation (`v0.1.0-alpha.1` RC on `feat/open-source-release`)

### Added

- Open-source visual identity & genuine application screenshots (`docs/assets/medforge-logo.svg`, `docs/assets/medforge-social-preview.svg`, 8 PII-free screenshots in `docs/assets/screenshots/`).
- GitHub contribution & governance infrastructure (`.github/ISSUE_TEMPLATE/{bug_report,feature_request,documentation,medical_content_correction}.yml`, `.github/ISSUE_TEMPLATE/config.yml`, `.github/PULL_REQUEST_TEMPLATE.md`, `SUPPORT.md`, `CONTRIBUTORS.md`, `THIRD_PARTY_NOTICES.md`, `docs/GOOD_FIRST_ISSUES.md`, `docs/INDEX.md`).
- Release evidence & demonstration documentation (`RELEASE_NOTES.md`, `docs/RELEASE_DEMONSTRATION.md`, `docs/RELEASE_EVALUATION_REPORT.md`, machine-readable `docs/reports/v0.1.0-alpha.1-evaluation-report.{json,csv,md}`, and draft `docs/ANTHROPIC_APPLICATION_EVIDENCE.md`).

### Changed

- Merged Sprint 5 (`feat/medical-educational-validation`, `b0560b4`) into `main` (`15fd92c`).
- Rewrote `README.md` as a polished open-source landing page with genuine screenshots, 5-minute offline quickstart, accurate benchmark/evaluation summary, and prominent medical prototype limitations.
- Updated `docs/DEVELOPER_QUICKSTART.md` with verified Linux/Windows platform notes and `docs/ROADMAP.md` with Sprint 5 merge and `v0.1.0-alpha.1` RC status.

## [0.7.0-dev] — Sprint 5: Medical Accuracy, Educational Quality & Reproducible Evaluation (Merged to `main` at `15fd92c`)

### Added

- `@medforge/evaluation`: Pure offline, deterministic medical and educational evaluation workspace implementing:
  - 12-source candidate medical reference registry (`sourceRegistry.ts`, license/reuse policy, zero copyrighted redistribution).
  - 64-case multi-specialty reference evaluation dataset (`dataset.ts`, 6 specialties, 5 contamination-controlled splits, 8 task types, fictional vignettes only, `provisional-unverified`, duplicate/source/PHI/capacity validation).
  - Automated medical claim screening (`claimEvaluation.ts` — exact NFC match, negation polarity, case-sensitive medical units, numeric mismatch, missing-unit ambiguity; always `automatedVerdictOnly: true`, `requiresHumanExpertReview: true`) and evidence attribution evaluation (`evidenceEvaluation.ts`).
  - MCQ/SEQ/OSCE structural & rubric quality evaluation (`assessmentEvaluation.ts`, always `establishesSingleMedicallyCorrectAnswer: false`, `establishesClinicalCompetency: false`).
  - Role-gated, content-version-bound human medical-review workflow (`reviewWorkflow.ts` — blocks learners, maintainers, and synthetic fixtures from granting medical review status; auto-supersedes reviews when content fingerprints change).
  - Educational sequencing & Heart Failure pathway gap audit (`educationalEvaluation.ts`).
  - 10-category offline adversarial hallucination & abstention suite (`hallucinationEvaluation.ts`).
  - Offline provider comparison runner (`providerEvaluation.ts` — runs `MockAIProvider` offline with zero billable calls, marks `anthropic`/`openai`/`gemini` explicitly `not-run` or `dry-run` with `null` latency/token/cost metrics, enforces `maxRequestsBudget`).
  - Transparent numerator/denominator metrics (`metrics.ts`, `rate: null` when `denominator === 0`) and reproducible JSON/Markdown/CSV reporting (`reporting.ts`).
- Extended `@medforge/schemas` (`packages/schemas/src/evaluation.ts`, `EVALUATION_SCHEMA_VERSION = '1.0.0'`) with the explicit 11-level `ValidationCategorySchema` and all Sprint 5 evaluation contracts.
- Ten offline Sprint 5 developer examples (`examples/eval-*.ts`) verified across all 45 examples in `npm run examples`, `examples.test.ts`, `npm run evaluate`, and GitHub Actions CI.
- Twelve Sprint 5 evaluation, governance, walkthrough, and limitation documents (`docs/EVALUATION_FRAMEWORK.md`, `docs/MEDICAL_SOURCE_POLICY.md`, `docs/MEDICAL_EVALUATION_DATASET.md`, `docs/MEDICAL_REVIEW_GUIDELINES.md`, `docs/ASSESSMENT_QUALITY_EVALUATION.md`, `docs/HALLUCINATION_AND_ABSTENTION_EVALUATION.md`, `docs/PROVIDER_EVALUATION.md`, `docs/EDUCATIONAL_PATHWAY_EVALUATION.md`, `docs/USABILITY_EVALUATION.md`, `docs/PILOT_TESTING_PROTOCOL.md`, `docs/VALIDATION_LIMITATIONS.md`, `docs/decisions/0006-reproducible-medical-educational-evaluation.md`).

### Changed

- Merged Sprint 4 (`feat/adaptive-learning-engine`, `ed42801`) into `main` (`c7c986a`).
- Extended workspace boundary enforcement (`packages/core/src/boundaries.test.ts` for all 13 workspaces + 45 examples), CI (`npm run evaluate`), and root scripts (`0.7.0-dev`).

## [0.6.0-dev] — Sprint 4: Adaptive Learning & Learner Intelligence Engine (Merged to `main` at `c7c986a`)

### Added

- `@medforge/adaptive`: Pure deterministic, offline adaptive learning engine implementing bounded weighted Beta-Bernoulli mastery estimation (`mastery.ts`, uniform $\text{Beta}(1, 1)$ prior, explicit $\sigma$ uncertainty, `null` cold-start mastery, repeated-item decay/cap), learner state & progress snapshots (`learnerModel.ts`), server-trusted assessment evidence ingestion with idempotent deduplication and deterministic revision superseding (`evidenceUpdates.ts`), validated DAG prerequisite graphs with cycle detection and topological sorting (`learningGraph.ts`), 8-category knowledge gap detection (`knowledgeGaps.ts`), bounded idempotent SM-2 spaced repetition with outcome origin separation (`spacedRepetition.ts`), 6-component bounded learning prioritization (`prioritization.ts`), 11-action explainable recommendations (`recommendations.ts`), realistic daily study planning extending `@medforge/core` (`scheduling.ts`), metadata-only targeted reassessment selection (`reassessment.ts`, zero answer-key leakage), append-only learning history export & replay (`learningHistory.ts`), and a 12-case synthetic adaptive benchmark (`simulations.ts`).
- `@medforge/adaptive-server`: Server-only `assertAdaptiveServerRuntime` and `InMemoryAdaptiveLearnerStore` with SHA-256 hashed 192-bit `learnerAccessToken` (`timingSafeEqual`), server-side assessment attempt resolution via `@medforge/assessment-server` (`getTrustedAttemptForLearner`), practice-only history import safeguards (`treatImportedAsPracticeOnly: true`), and bounded capacity/TTL/deletion controls.
- Extended `@medforge/schemas` (`packages/schemas/src/adaptive.ts`, `ADAPTIVE_SCHEMA_VERSION = '1.0.0'`) with 25 adaptive learning data contracts including `AdaptiveLearningPolicy`, `LearnerProfile`, `LearnerKnowledgeState`, `TopicMasteryState`, `LearningGraph`, `KnowledgeGap`, `ReviewState`, `LearningPriority`, `LearningRecommendation`, `AdaptiveStudyPlan`, `ReassessmentRecommendation`, and `LearnerProgressSnapshot`.
- Eight `@medforge/api` adaptive endpoints (`/api/v1/adaptive/learners`, `GET /learners/:id`, `POST /learners/:id/evidence/assessment`, `POST /learners/:id/reviews`, `POST /learners/:id/plan`, `GET /learners/:id/export`, `POST /learners/:id/import`, `DELETE /learners/:id`) plus `/api/v1/capabilities` adaptive metadata and CORS `DELETE`/`X-Learner-Token` support.
- Beginner onboarding & adaptive study pathway card (`AdaptivePathwayCard.tsx`, `adaptiveClient.ts`) in `@medforge/web` `DashboardScreen` with zero automatic API calls on mount, explicit uncertainty & evidence basis disclosure, and Vite/CI negative bundle enforcement blocking `@medforge/adaptive-server`.
- Thirteen offline Sprint 4 developer examples (`examples/adaptive-*.ts`) verified across all 35 examples in `npm run examples` and `examples.test.ts`.
- Sprint 4 documentation (`docs/ADAPTIVE_LEARNING_ENGINE.md`, `docs/LEARNER_KNOWLEDGE_MODEL.md`, `docs/MASTERY_ESTIMATION.md`, `docs/LEARNING_PREREQUISITES.md`, `docs/SPACED_REPETITION.md`, `docs/LEARNING_PRIORITIZATION.md`, `docs/PERSONALIZED_STUDY_PLANNING.md`, `docs/ADAPTIVE_LEARNING_BENCHMARKS.md`, `docs/LEARNER_DATA_SECURITY.md`, `docs/decisions/0005-explainable-adaptive-learning-engine.md`).

### Changed

- Merged Sprint 3 (`feat/medical-assessment-engine`, `f9e6ee3`) into `main` (`ee26c59`).
- Added `getTrustedAttemptForLearner(attemptId, learnerToken)` to `@medforge/assessment-server` (`InMemoryAssessmentAttemptStore`) for server-side verified evidence handoff.
- **Sprint 4 Adaptive Learning Integrity & Functional Closeout:**
  - Excluded unanswered MCQs and missing SEQ/OSCE responses from mastery estimation while tracking `unansweredCount`/`deliberateOmissionCount` separately; enforced monotonic `revisionSequence` ordering (`0, 1, 2` vs `2, 0, 1` converge identically), immutable `observedAt` with separate `revisedAt`, conflicting-revision rejection, and stale pending-grade protection.
  - Added canonical content-version fingerprinting (`computeItemContentVersion`, `computeExposureGroupKey`, `buildDistractorIdentityKey`, `buildStructuredEvidenceId` in `packages/adaptive/src/itemIdentity.ts`) distinct from `itemSchemaVersion`, namespaced distractor misconceptions by `(itemContentVersion, optionId)`, reconciled `evidenceSufficiency` with `effectiveObservationCount` and `minDistinctItemsForSufficient`, and excluded zero-weight repeats from weakness/misconception inference.
  - Enforced exclusive atomic learner-to-assessment ownership bindings (`409 ATTEMPT_OWNERSHIP_CONFLICT`, tombstoned on learner deletion until TTL), server-controlled `authoritativePolicy` rejecting learner overrides, quarantined untrusted practice history imports (`importUntrustedPracticeHistory`) with independent array bounds, full review-card export/replay round-trip rejecting missing cards, and self-reported-only learner review provenance with future-dated & cross-card duplicate rejection.
  - Fixed multi-level prerequisite chain traversal (`learningGraph.ts`) and consistent shared-prerequisite blocking (`recommendations.ts`), resource/assessment inventory honesty, scheduling feasibility validation (`validateAdaptiveStudyPlan`, overlapping window merging, locked-session validation, `feasible: false` over-budget reporting, `unfinishedTaskPortions`), completed the 12-step vertical slice in `AdaptivePathwayCard` with session-scoped `AdaptiveSessionProvider`, and expanded `runSyntheticAdaptiveBenchmark` from 12 to **33** synthetic verification cases (`33/33` passing).
- Extended Vite bundler guards, `boundaries.test.ts` (12 workspaces + 35 examples), `ci.yml` bundle scan, and root scripts (`0.6.0-dev`).

## [0.5.0-dev] — Sprint 3: Source-Grounded Medical Assessment Engine (Merged to `main` at `ee26c59`)

### Added

- `@medforge/assessment`: Pure deterministic, browser-safe medical assessment engine implementing `validateAssessmentItem` / `validateMcqItem` / `validateSeqItem` / `validateOsceStation` (`ASSESSMENT_VALIDATION_NOTE`, structural vs heuristic checks), seeded `assembleAssessmentFromBlueprint` (failing closed on impossible/contradictory constraints without unrelated substitution), `InMemoryQuestionBank` (`importJson`/`exportJson`/`detectDuplicates`/`filterItems`/`selectSeeded`), `generateAssessmentItemsOffline` (requiring >= 3 distinct verified source claims for MCQ distractor grounding or returning `insufficient_source_material`), answer-key isolated `toLearnerVisibleItem` / `toLearnerAttemptSnapshot`, `createAssessmentAttempt` / `startAssessmentAttempt` / `recordAssessmentResponse` / `submitAssessmentAttempt` / `evaluateAssessmentAttempt` / `cancelAssessmentAttempt`, deterministic `scoreMcqItem` / `scoreSeqItem` / `scoreOsceStation` / `scoreAssessmentAttempt` + formative `analyzeSeqFormativeKeywords` (never auto-awarding SEQ marks from keywords), `generateAssessmentFeedback`, `computeAssessmentPerformanceSummary` / `computeCohortItemAnalysis`, and `runSyntheticAssessmentQualityBenchmark` (14 synthetic verification cases).
- `@medforge/assessment-server`: Server-only `assertAssessmentServerRuntime`, `generateAssessmentWithOrchestrator` (upfront integrity + PHI screening, `<UNTRUSTED_SOURCE_DOCUMENT>` prompt wrapping, strict live `AIMcqGenerationProposal` / `AISeqGenerationProposal` / `AIOsceGenerationProposal` validation with zero mock fallback), and `InMemoryAssessmentAttemptStore` enforcing bounded active attempt capacity (`ATTEMPT_CAPACITY_EXCEEDED`), TTL pruning, SHA-256 constant-time learner vs examiner token separation (`EXAMINER_AUTHORIZATION_REQUIRED`), and post-submission answer-key release.
- Extended `@medforge/schemas` (`ASSESSMENT_SCHEMA_VERSION = '1.0.0'`, `MCQItem`, `SEQItem`, `OSCEStation`, `.strict()` `LearnerVisible*` projections, `AssessmentBlueprint`, `QuestionBank`, `AssessmentAttempt`, `AssessmentScore` with nullable `finalScorePercent` while `pendingManualGradingCount > 0`, `AssessmentFeedback`, `AssessmentPerformanceSummary`, `CohortItemAnalysisResult`, `AIMcqGenerationProposal`, `AISeqGenerationProposal`, `AIOsceGenerationProposal`) and added `assessment-{mcq,seq,osce}-generation` tasks to `@medforge/providers` and `@medforge/providers-server`.
- Seven `@medforge/api` assessment endpoints (`/api/v1/assessment/validate`, `/blueprint`, `/generate`, `/attempts`, `/attempts/:id/submit`, `/attempts/:id/evaluate`, `GET /attempts/:id/results`) plus `/api/v1/capabilities` metadata, rate limiting, concurrency holds, and examiner authorization.
- Interactive **Assessment Studio** inside `@medforge/web` `LabScreen` (`AssessmentPanel.tsx`, `assessmentClient.ts`) executing mock-only generation and server-isolated attempt workflows with `Pending Manual Grading` status badges, cancellation controls, and Vite/CI negative bundle enforcement blocking `@medforge/assessment-server`.
- Ten offline Sprint 3 developer examples (`examples/assessment-*.ts`) verified across all 22 examples in `npm run examples` and `examples.test.ts`.
- Sprint 3 documentation (`docs/ASSESSMENT_ENGINE.md`, `docs/ASSESSMENT_BLUEPRINTS.md`, `docs/MCQ_GENERATION_AND_VALIDATION.md`, `docs/SEQ_AND_OSCE_RUBRICS.md`, `docs/ASSESSMENT_SCORING.md`, `docs/ASSESSMENT_QUALITY_BENCHMARKS.md`, `docs/ASSESSMENT_SECURITY.md`, `docs/decisions/0004-source-grounded-assessment-engine.md`).

### Changed

- Merged Sprint 2 (`feat/medical-knowledge-engine`) into `main` (`2bdde66`).
- **Sprint 3 Security, Scoring & Assessment Integrity Closeout:**
  - Enforced genuine author/learner/examiner privilege separation: removed `examinerAccessToken` from attempt creation responses, required server-configured `ASSESSMENT_EXAMINER_TOKEN` (failing closed with `403 EXAMINER_AUTHORIZATION_NOT_CONFIGURED` when unset), and restricted `/evaluate` and `?view=examiner` strictly to `X-Examiner-Token`.
  - Implemented end-to-end administered answer-key isolation via `InMemoryAssessmentDraftStore` (`POST /api/v1/assessment/drafts`, default `mode: 'administered'` on `/api/v1/assessment/generate`, rejecting client-supplied items on administered `/api/v1/assessment/attempts`, omitting OSCE `checklistPreview` in administered mode) alongside explicit `mode: 'authoring'` disclosure.
  - Added centralized `projectAttemptResults` release policy separating `releaseCorrectnessOnSubmit`, `releaseExplanationsOnSubmit`, and `examinerNote` vs `learnerFeedbackNote`.
  - Hardened OSCE scoring consistency (outcome-to-score validation, mandatory global ratings, linear formula check with opt-in `allowAuthorizedScoreOverride`, colliding checklist/global ID rejection) and atomic manual evaluation (duplicate `itemId` rejection, required `revision.reason` to overwrite finalized/existing evaluations).
  - Hardened assessment analytics (submitted/evaluated-only default, duplicate attempt ID rejection, score recomputation, `${itemId}::${criterionId}` rubric namespacing, OSCE global rating weights in denominators, cohort MCQ version consistency).
  - Hardened offline generation (distinct `conceptId` distractors, `source-extracted` preference, specialty mismatch rejection, partial fulfillment metadata), question-bank deep-clone mutation safety, blueprint duplicate-ID rejection and `maxSearchSteps` budget exhaustion reporting, and schema/evidence validation (`declaredEvidenceMatchesVerified`, `evidenceVerified: false` without source context, unique option labels & normalized texts).
  - Hardened `@medforge/web` `AssessmentPanel` / `assessmentClient` with Administered vs Authoring mode toggle, runtime Zod validation of all API responses, stale-draft reset on document swap, duplicate-submit guard, and cancel/unmount guards.
  - Expanded `runSyntheticAssessmentQualityBenchmark` to **36** synthetic verification cases (`36/36` passing).
  - **Sprint 3 Final Policy Hardening:** Moved authoritative `AssessmentAdministrationPolicy` snapshots into server-held drafts (rejecting learner policy overrides on administered attempts while preserving configurable practice mode), enforced atomic single-use learner draft authorizations (`409 DRAFT_AUTHORIZATION_ALREADY_USED` on replay, non-consumption on failed attempt creation, `POST /api/v1/assessment/drafts/:id/authorizations` for authorized re-issuance), failed closed (`403 AUTHOR_AUTHORIZATION_NOT_CONFIGURED`) on privileged draft registration and checked author auth before expensive/billable generation, hardened result disclosure consistency (rejecting contradictory explanations-without-correctness, redacting aggregate totals by default when correctness is withheld, and explicitly warning of indirect inference risk when aggregate totals are opted in), and moved OSCE global-rating override permission to authoritative rubric/server policy with mandatory `overrideReason` and server-timestamped `scoreOverrides` audit records.
  - **Sprint 3 Final Cross-Mode Authorization Fix:** Bound drafts and learner draft authorizations to explicit `permittedWorkflow` (`administered` vs `practice`) inside `InMemoryAssessmentDraftStore`, rejecting cross-mode draft reuse server-side (`403 DRAFT_WORKFLOW_MISMATCH`), preventing consumed administered tokens from retrieving protected items via alternative workflows (`409 DRAFT_AUTHORIZATION_ALREADY_USED`), bounding active authorizations per draft (`maxAuthorizationsPerDraft`, `429 DRAFT_AUTHORIZATION_LIMIT_EXCEEDED`) with expired-token pruning, and keeping learner `X-Draft-Token` strictly separate from administrative `X-Author-Token`.
- Expanded Vite bundler guards, `boundaries.test.ts` (10 workspaces + 22 examples), `ci.yml` bundle scan, and root scripts (`0.5.0-dev`).

## [0.4.0-dev] — Sprint 2: Source-Grounded Medical Knowledge Engine (Merged to `main` at `2bdde66`)

### Added

- `@medforge/knowledge`: Pure deterministic medical education knowledge engine (`sha256Hex`, conservative `normalizeEducationalText` with opt-in `repairPdfLineBreakHyphens`, globally unique document-scoped chunk IDs in `chunkSourceDocument`, shared `validateSourceIntegrity` / `assertSourceIntegrity`, `resolveSpanPageRange`, `buildEvidencePageFields`, `computeEvidenceCoverage`, `ingestTextDocument`, `verifyEvidenceReference`, `validateKnowledgeObject`, `extractConceptsDeterministically`, `buildDeterministicKnowledgeObject`, `createUnverifiedClaim`, offline lexical BM25 `retrieveChunks`, reproducible `runSyntheticRetrievalBenchmark`, and `deduplicateDocuments` / `deduplicateChunks` / `detectDuplicateConcepts`).
- `@medforge/knowledge-server`: Server-only in-memory Plain Text, Markdown, and isolated `node:worker_threads` (`pdfWorker.mjs`) text-based PDF ingestion via `pdfjs-dist@6.5.438` (`Apache-2.0`) with magic-header inspection, V8 heap `resourceLimits`, hard `worker.terminate()` timeouts/cancellation, `ExtractionConcurrencyLimiter`, Unicode-aware scanned/mixed PDF detection (`OCR_REQUIRED`), `/ToUnicode` CMap support in `createSyntheticPdfBytes`, and strict task-specific `enrichKnowledgeWithOrchestrator` (never falling back to simulated output on malformed live responses).
- Task-specific `knowledge-extraction` system prompt & strict `AIKnowledgeEnrichmentProposal` parsing (`parseTaskStructuredOutput`) across `OpenAIProvider`, `AnthropicProvider`, and `GeminiProvider`.
- 15 shared Zod knowledge contracts in `packages/schemas/src/knowledge.ts` including `SourceDocument.extractedTextHash`, single/multi-page `EvidenceReference` invariants, `EvidenceCoverage`, truthful `allClaimsEvidenceVerified` / `sourceExtracted` rules, and `AIKnowledgeEnrichmentProposal`.
- Stateless backend knowledge endpoints (`POST /api/v1/knowledge/ingest`, `/retrieve`, `/validate`, `/enrich`) with `SOURCE_INTEGRITY_ERROR` rejection, extraction concurrency limits, and local-dev vs authenticated production trust boundaries (`KNOWLEDGE_ENDPOINT_RESTRICTED`); interactive AI Lab integration in `@medforge/web` routing mock enrichment through `/api/v1/knowledge/enrich` with `evidenceCoverage`, cancel buttons, and stale-result guards.
- Seven offline knowledge examples and synthetic educational fixture `examples/fixtures/acute-cholecystitis-note.md`.
- Sprint 2 documentation (`docs/KNOWLEDGE_ENGINE.md`, `docs/DOCUMENT_INGESTION.md`, `docs/EVIDENCE_AND_PROVENANCE.md`, `docs/RETRIEVAL_BENCHMARKS.md`, `docs/decisions/0003-source-grounded-knowledge-engine.md`).

### Changed

- Merged Sprint 1 (`feat/ai-provider-integration`) into `main` (`781c6bc`).
- Extended Vite bundler isolation, `boundaries.test.ts`, negative bundler tests, and CI bundle checks to forbid `@medforge/knowledge-server` and `pdfjs-dist` in `@medforge/web`, and updated root Node baseline to `>=22.13.0` (`0.4.0-dev`).

## [0.3.0-dev] — Sprint 1: Provider-Independent AI Integration (Merged to `main` at `781c6bc`)

### Added

- `@medforge/providers-server` server-only workspace implementing `AnthropicProvider` (`@anthropic-ai/sdk`), `GeminiProvider` (`@google/genai`), `OpenAIProvider` (`openai`), `loadProviderConfig`, `createServerProviderRegistry`, `describeProviderAvailability`, `AIOrchestrator`, `normalizeProviderSdkError`, and `assertServerRuntime`.
- `ProviderRegistry` and `createDefaultRegistry` in `@medforge/providers` with explicit selection and zero silent cross-provider fallback.
- Extended `@medforge/schemas` (`ExecutionModeSchema`, `TokenUsageSchema`, `ValidationStatusSchema`, `ContentProvenanceSchema`, `StructuredEducationalContentSchema`, `StructuredErrorCategorySchema`) distinguishing schema validity, AI generation, source grounding, medical review, and clinical validation.
- Best-effort `detectPotentialPatientIdentifiers` safety friction helper in `@medforge/core` (explicitly documenting `guaranteesAnonymization: false`).
- `@medforge/api` endpoints `GET /api/v1/providers` and `POST /api/v1/ai/execute` with Bearer token auth for live execution, body/token caps, task allowlists, single-instance in-memory rate/concurrency limiters, and sanitized `StructuredError` responses.
- AI Mentor reference integration in `@medforge/web` (`MentorScreen` + `mentorClient.ts`) with mock/live indicator, medical privacy warning, client-side PHI friction check, submit/cancel controls, structured response card, and `forbidServerOnlyImports()` Vite bundler guard.
- Four new provider examples in `examples/` (`provider-mock-execution.ts`, `provider-registry-selection.ts`, `provider-errors-and-cancellation.ts`, `provider-live-server-execution.ts`).
- Documentation: `docs/AI_PROVIDER_GUIDE.md`, `docs/PROVIDER_IMPLEMENTATION_GUIDE.md`, `docs/API_REFERENCE.md`, `docs/MEDICAL_PRIVACY_THREAT_MODEL.md`, and `docs/decisions/0002-server-only-provider-architecture.md`.

### Changed

- Merged Sprint 0.2 (`feat/modular-architecture`) into `main` (`be9dac7`).
- Hardened `AIOrchestrator` with total hard execution deadlines across attempts/backoff, non-cooperative provider timeout/cancellation rejection, zero leaked rejections, and settlement callbacks holding `ConcurrencyLimiter` slots until hung upstream promises finish.
- Disabled implicit SDK retries across Anthropic (`maxRetries: 0`), OpenAI (`maxRetries: 0`), and Gemini (`httpOptions.retryOptions.attempts: 1`), set `AI_MAX_RETRIES=0` by default, eliminated auto-retries on ambiguous `408`/`504`/local timeouts, added RFC 7231 HTTP-date `Retry-After` parsing, and removed unsafe `as unknown as` SDK client casts.
- Hardened `@medforge/api` to derive rate-limit buckets strictly after Bearer verification from canonicalized tokens, enforce a global request ceiling (`AI_GLOBAL_RATE_LIMIT_MAX_REQUESTS`), bound/prune expired rate-limit buckets, validate `Content-Type`, and cancel oversized or misleadingly labeled chunked request streams before buffering.
- Tightened `TopicIdSchema` to lowercase kebab-case internal identifiers, checked all transmitted user fields (`prompt`, `contextText`, `topicIds`) for size and PHI heuristics, strengthened `forbidServerOnlyImports()` (`resolveId` + `load`) with negative Vite bundler tests, and hardened `MentorScreen` / `mentorClient` against request cancellation races, stale responses, unmount leaks, malformed API payloads, and unsafe browser live execution.
- Strengthened `packages/core/src/boundaries.test.ts` to inspect static, side-effect, re-export, dynamic `import()`, template `import()`, `require()`, `createRequire()`, `@/` aliases, and relative-path bypasses across all 6 workspaces and `examples/*.ts`.
- Expanded `.env.example` and `.github/workflows/ci.yml` to verify all 6 workspaces, run offline examples, and guard `apps/web/dist/` against provider SDKs and multi-vendor credential sentinels.

## [0.2.0-dev] — Sprint 0.2: Modular Architecture Foundation (Merged to `main`)

- Converted repository into npm workspaces monorepo (`apps/web`, `apps/api`, `packages/schemas`, `packages/core`, `packages/providers`), upgraded Node.js baseline to `>=22.12.0`, `vitest` to `^5.1.2`, and `vite` to `^8.4.1` (0 vulnerabilities), and hardened `StudyPlanSchema` and `calculateAssessmentScore`.

## [0.1.0] — Sprint 0.1: Open-Source Foundation (Merged to `main`)

- Added Apache License 2.0 (`LICENSE`, SPDX headers), Vitest smoke/security tests, `gitleaks` audit, and prototype transparency across all 5 screens.
