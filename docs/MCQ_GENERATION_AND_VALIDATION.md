# MCQ Generation and Validation

MedForge enforces strict boundaries around Multiple-Choice Question (MCQ) construction so neither offline heuristics nor live AI models can inject unverified claims or disguised guesses into study materials.

## Deterministic Offline MCQ Generation

[`generateAssessmentItemsOffline`](../packages/assessment/src/generation.ts) operates purely locally with zero AI calls:
1. Verifies document and chunk provenance upfront via `assertSourceIntegrity`.
2. Validates supplied `KnowledgeObject` instances via `validateKnowledgeObject`.
3. Requires **at least 3 distinct verified source claims** across unique concepts before generating MCQs, so distractors come exclusively from verified contrasting statements inside the ingested document rather than fabricated clinical statements.
4. Returns `status: 'insufficient_source_material'` (`code: 'INSUFFICIENT_SOURCE_CONCEPTS'`) if fewer than 3 distinct verified claims exist.
5. Shuffles options reproducibly with `seed` and attaches verbatim `EvidenceReference` spans and page ranges.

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
| Structural (`error`) | Invalid Zod schema, duplicate option IDs, missing `correctOptionId`, fabricated/mismatched `EvidenceReference`, missing required verified evidence | Sets `valid: false` |
| Heuristic Quality (`warning`) | `"all of the above"` / `"none of the above"` option phrasing, excessive option length disparity, stem-to-correct-option lexical leakage | Increments `heuristicWarningCount`; educator decides acceptance |

Every validation result explicitly sets `medicallyValidated: false` and `clinicallyValidated: false`.
