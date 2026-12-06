# Source-Grounded Medical Knowledge Engine (`@medforge/knowledge` & `@medforge/knowledge-server`)

Sprint 2 introduces a reusable, provider-independent, deterministic medical educational knowledge engine across two cleanly separated packages:

1. **`@medforge/knowledge` (Shared, Credential-Free):** Conservative medical text normalization (preserving inline hyphens like `beta-blocker`, `T-cell`, `COVID-19`, `5-FU`, decimals, negative values, units, and symbols; PDF line-break dehyphenation opt-in via `repairPdfLineBreakHyphens: true`), source-aware chunking with globally unique document-scoped chunk IDs, shared internal source integrity validation (`validateSourceIntegrity`), SHA-256 content + extracted-text fingerprints, offset-resolved single/multi-page evidence verification, truthful `evidenceCoverage` computation, lexical BM25 retrieval + synthetic benchmark (`runSyntheticRetrievalBenchmark`), and conservative deduplication.
2. **`@medforge/knowledge-server` (Server-Only):** In-memory content-signature inspection and worker-thread isolated PDF parsing (`pdfjs-dist@6.5.438`, `Apache-2.0`) plus strict task-specific AI enrichment (`AIKnowledgeEnrichmentProposal`) routed through `AIOrchestrator` (`@medforge/providers-server`) with zero silent fallback to simulated outputs. Blocked in browsers by `assertKnowledgeServerRuntime()`, Vite's `forbidServerOnlyImports()`, workspace boundary tests, and CI bundle scans.

## Core Design Principles & Explicit Boundaries

- **Offline-First & Zero Required Credentials:** Ingestion, normalization, chunking, indexing, retrieval, deduplication, and validation run deterministically without API keys or network access.
- **Coordinate Semantics & Mapping Disclosure:** Evidence spans specify `utf16-document-normalized` (offsets into `SourceDocument.normalizedText`) or `utf16-chunk-text` (offsets into `DocumentChunk.text`, converted via `chunk.span.startOffset` before page resolution). Whenever Unicode NFC, line-ending normalization, whitespace collapsing, empty-heading removal, or opt-in dehyphenation alters offsets (`exactRawMappingPreserved: false`), `mappingLimitations` explicitly discloses that exact raw-source character coordinates are unavailable.
- **Seven Distinct Properties (Never Conflated):**
  1. **Content identity:** SHA-256 `contentHash` (raw text or original PDF bytes) and `extractedTextHash` (`sha256(normalizedText)`).
  2. **Internal source consistency:** `validateSourceIntegrity()` proves supplied `SourceDocument` and `DocumentChunk` fields agree with each other.
  3. **Original-source authenticity:** Stateless API requests do **not** cryptographically authenticate the external origin or integrity of client-submitted source files (and PDF binary `contentHash` cannot be recomputed from text alone without binary bytes).
  4. **Exact excerpt verification:** `verifyEvidenceReference()` checks verbatim normalized text equality and resolved page/range accuracy (`allClaimsEvidenceVerified`).
  5. **Logical entailment:** Not verified; verbatim quotation match does not prove a claim logically follows from the text.
  6. **Medical accuracy:** Always `medicallyReviewed: false`.
  7. **Clinical validation:** Always `clinicallyValidated: false`.

## Limitations

- Handwritten notes, scanned image-only PDFs, and complex multi-column table layouts require OCR or layout reconstruction outside Sprint 2 (`OCR_REQUIRED` is returned when zero Unicode letters/digits are extracted; mixed scanned/text PDFs emit per-page warnings because heuristic detection is inconclusive).
- Lexical BM25 retrieval matches exact normalized terms rather than clinical synonyms or negation (documented in [RETRIEVAL_BENCHMARKS.md](RETRIEVAL_BENCHMARKS.md)).
- No persistent document database or user document library exists in Sprint 2; uploads are processed statelessly in memory under local-development trust boundaries.
