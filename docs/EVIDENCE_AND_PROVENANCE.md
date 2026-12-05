# Evidence Verification and Content Provenance

## Explicit Origin & Review Separation

MedForge contracts enforce non-clinical provenance boundaries across schemas, deterministic derivation, retrieval, and optional AI enrichment:

1. **Content Origin (`KnowledgeContentOrigin`):**
   - `source-extracted`: Quotes/claims directly sliced from an ingested document.
   - `deterministic-derived`: Knowledge objects assembled algorithmically without AI calls.
   - `ai-generated`: Output produced by a live AI vendor API.
   - `synthetic`: Offline mock/fixture demonstrations.
2. **Evidence Verification (`EvidenceVerificationStatus`):**
   - `verified-excerpt`: Document ID, optional SHA-256 `documentHash`, chunk ownership, page number bounds, span bounds, and exact substring match all passed `verifyEvidenceReference()`.
   - `unverified`: Explicitly unsupported claim (`createUnverifiedClaim()`) with `evidenceReferences: []` (permitted rather than inventing fake citations).
   - `mismatched` / `missing-source`: Failed deterministic evidence checks (`EXCERPT_MISMATCH`, `MISSING_DOCUMENT`, `MISSING_CHUNK`, `CROSS_DOCUMENT_CHUNK_MISMATCH`, `INVALID_PAGE_REFERENCE`, `SPAN_OUT_OF_BOUNDS`, `SPAN_OUTSIDE_CHUNK_BOUNDARY`).
3. **Medical Review & Clinical Validation:** Locked to literal `false` (`medicallyReviewed: false`, `clinicallyValidated: false`) throughout Sprint 2.

**Critical Warning:** Exact verbatim substring verification confirms only that quoted characters exist at that location in the ingested document. It does **not** establish logical entailment, medical accuracy, or guideline currency.
