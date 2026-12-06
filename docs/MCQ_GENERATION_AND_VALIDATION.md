# MCQ Generation and Validation

MedForge enforces strict boundaries around Multiple-Choice Question (MCQ) construction so neither offline heuristics nor live AI models can inject unverified claims or disguised guesses into study materials.

## Deterministic Offline MCQ Generation

[`generateAssessmentItemsOffline`](../packages/assessment/src/generation.ts) operates purely locally with zero AI calls:
1. Verifies document and chunk provenance upfront via `assertSourceIntegrity` and rejects requested `specialty` values that contradict declared source document specialties (`SPECIALTY_MISMATCH`).
2. Validates supplied `KnowledgeObject` instances via `validateKnowledgeObject`.
3. Prefers `source-extracted` claims over `ai-generated` claims (excluding `ai-generated` claims unless `allowAiGeneratedClaims: true` is explicitly opted into).
4. Deduplicates MCQ candidates by `conceptId` (falling back to chunk ID) and requires **at least 3 distinct verified concepts** before generating MCQs, so statements from the same concept cannot act as distractors for one another.
5. Preserves distractor `EvidenceReference` entries alongside the correct option's evidence, reports explicit partial fulfillment (`requestedCount`, `generatedCount`, `fulfillmentStatus: 'complete' | 'partial' | 'insufficient'`), and returns `status: 'insufficient_source_material'` (`code: 'INSUFFICIENT_SOURCE_CONCEPTS'`) if fewer than 3 distinct verified concepts exist.
6. Shuffles options reproducibly with `seed` and attaches verbatim `EvidenceReference` spans and page ranges.

## Optional Server-Side AI Drafting

[`generateAssessmentWithOrchestrator`](../packages/assessment-server/src/aiGeneration.ts) runs strictly server-side (`assertAssessmentServerRuntime`):
- Screens source excerpts + metadata for potential patient identifiers (`POTENTIAL_PHI_DETECTED`).
- Wraps document excerpts inside `<UNTRUSTED_SOURCE_DOCUMENT>` tags to mitigate source-embedded prompt injection.
- Routes `'assessment-mcq-generation'`, `'assessment-seq-generation'`, and `'assessment-osce-generation'` through [`AIOrchestrator`](../packages/providers-server/src/orchestrator.ts).
- Validates live model JSON against strict `AIMcqGenerationProposalSchema`, `AISeqGenerationProposalSchema`, and `AIOsceGenerationProposalSchema` contracts — **failing loudly** (`INVALID_ASSESSMENT_PROPOSAL`) rather than falling back to simulated output.
- Verifies every proposed `EvidenceReference` against actual document chunks and runs `validateAssessmentItem`.

## Deterministic Validation & Heuristic Cues

[`validateAssessmentItem`](../packages/assessment/src/validation.ts) separates **structural errors** (causing `valid: false`) from **heuristic quality warnings** (informational only):

| Check Type | Examples | Effect |
| --- | --- | --- |
| Structural (`error`) | Invalid Zod schema, duplicate option IDs, duplicate option labels, duplicate normalized option text, invalid `distractorExplanations` keys, missing `correctOptionId`, fabricated/mismatched `EvidenceReference` (at item, rubric criterion, or OSCE checklist level), declared-vs-verified evidence status mismatch (`DECLARED_EVIDENCE_STATUS_MISMATCH`), missing required verified evidence | Sets `valid: false` |
| Heuristic Quality (`warning`) | `"all of the above"` / `"none of the above"` option phrasing, excessive option length disparity, stem-to-correct-option lexical leakage | Increments `heuristicWarningCount`; educator decides acceptance |

When no source documents/chunks are supplied to `validateAssessmentItem`, `evidenceVerified` is strictly `false` regardless of the item's declared `evidenceVerificationStatus`. Every validation result explicitly sets `medicallyValidated: false` and `clinicallyValidated: false`.
