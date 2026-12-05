# Source-Grounded Medical Knowledge Engine (`@medforge/knowledge` & `@medforge/knowledge-server`)

Sprint 2 introduces a reusable, provider-independent, deterministic medical educational knowledge engine across two cleanly separated packages:

1. **`@medforge/knowledge` (Shared, Credential-Free):** Text normalization, source-aware chunking, SHA-256 content hashing, deterministic concept/claim construction, evidence span verification, lexical BM25 retrieval, and conservative deduplication. Zero filesystem I/O, zero PDF parsing binaries, zero React, and zero AI vendor SDKs.
2. **`@medforge/knowledge-server` (Server-Only):** In-memory content-signature inspection and text-based PDF parsing (`pdfjs-dist@6.5.438`, `Apache-2.0`) plus optional AI enrichment routed strictly through `AIOrchestrator` (`@medforge/providers-server`). Blocked in browsers by `assertKnowledgeServerRuntime()`, Vite's `forbidServerOnlyImports()`, workspace boundary tests, and CI bundle scans.

## Core Design Principles

- **Offline-First & Zero Required Credentials:** Complete ingestion, normalization, chunking, indexing, retrieval, deduplication, and validation run deterministically without any API keys or network access.
- **Coordinate Semantics:** Evidence spans explicitly specify `utf16-document-normalized` (offsets into `SourceDocument.normalizedText`) or `utf16-chunk-text` (offsets into `DocumentChunk.text`).
- **Source Existence != Medical Truth:** `validateKnowledgeObject` verifies JSON schema compliance and verbatim excerpt matching only. `medicallyReviewed` and `clinicallyValidated` remain `false` across all outputs.

## Limitations

- Handwritten notes, scanned image-only PDFs, and complex multi-column table layouts require OCR or layout reconstruction outside Sprint 2 (`OCR_REQUIRED` is returned for scanned PDFs).
- Lexical BM25 retrieval matches exact normalized terms rather than clinical synonyms.
- No persistent document database or user document library exists in Sprint 2; uploads are processed statelessly in memory.
