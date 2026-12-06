# Evidence Verification and Content Provenance

## Seven Explicit Concepts (Never Conflated)

MedForge contracts and validators keep seven distinct properties strictly separate:

1. **Content Identity:** `SourceDocument.contentHash` (SHA-256 of raw text or original PDF bytes), `SourceDocument.extractedTextHash` (`sha256(normalizedText)`), and `DocumentChunk.chunkHash` (`sha256(chunk.text)`).
2. **Internal Source Consistency (`validateSourceIntegrity`):** Verifies before retrieval, validation, and enrichment that client-supplied documents and chunks have unique IDs, consistent `extractedTextHash` (and `contentHash` for plain-text/markdown), exact `normalizedText` slice alignment, valid chunk ownership/hashes, and accurate page counts/offsets/text.
3. **Original-Source Authenticity:** Stateless requests do **not** cryptographically verify the external origin of user-supplied files, and PDF `contentHash` cannot be recomputed from extracted text alone without the binary PDF.
4. **Exact Excerpt Verification (`verifyEvidenceReference` & `EvidenceCoverage`):** Converts `utf16-chunk-text` offsets to document offsets, checks verbatim substring equality, and verifies resolved `pageNumber` (single-page only) or `pageStart`..`pageEnd` (multi-page spans, disallowing a single `pageNumber` on cross-page spans).
   - `KnowledgeValidationResult.evidenceCoverage` reports `totalClaims`, `verifiedExcerptClaims`, `unsupportedClaims`, `mismatchedClaims`, `missingSourceClaims`, `coveragePercent`, `allClaimsEvidenceVerified`, and `coverageStatus` (`complete` | `partial` | `none`).
   - `allClaimsEvidenceVerified` and `evidenceVerified` are `true` **only** when zero validation errors exist AND **100%** of claims have verified excerpts.
5. **Logical Entailment:** Not established by string matching; a claim can misinterpret or overgeneralize a verbatim quote.
6. **Medical Accuracy:** Locked to literal `medicallyReviewed: false` / `medicallyValidated: false`.
7. **Clinical Validation:** Locked to literal `clinicallyValidated: false`.

## Origin & Verification Separation

- **`KnowledgeContentOrigin`:** `source-extracted` (verbatim deterministic claims), `deterministic-derived` (algorithmic assembly), `ai-generated` (live provider output), `synthetic` (mock/fixture demonstrations).
- **AI-Generated & Mock Provenance Guard:** `KnowledgeObjectSchema` rejects `sourceExtracted: true` whenever `contentOrigin` is `'ai-generated'` or `'synthetic'`. Quoting an excerpt never turns an AI claim into `sourceExtracted: true`, and malformed live proposals throw `INVALID_KNOWLEDGE_PROPOSAL` instead of falling back to simulated content.
- **`EvidenceVerificationStatus`:** `verified-excerpt`, `unverified` (`createUnverifiedClaim`), `mismatched`, or `missing-source`. Unlinked claims omit `conceptId` rather than silently binding to an unrelated concept.
