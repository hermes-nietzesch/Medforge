# Document Ingestion Pipeline (`@medforge/knowledge-server`)

## Parsing Library & Worker Isolation (`node:worker_threads`)

MedForge uses **`pdfjs-dist` (`^6.5.438`, `Apache-2.0`)** via its Node.js legacy build (`pdfjs-dist/legacy/build/pdf.mjs`) executed inside a dedicated **`node:worker_threads` Worker (`src/pdfWorker.mjs` / `dist/pdfWorker.mjs`)**:

- **License Compatibility & Zero Native Binaries:** Pure JS/ESM package aligned with Apache-2.0 without native canvas/C++ compilation dependencies. Requires Node.js `>=22.13.0`.
- **Verified `DocumentInitParameters` Options (`pdfjs-dist@6.5.438`):** Only options verified in `pdfjs-dist` v6 types are configured:
  `disableAutoFetch: true`, `disableRange: true`, `disableStream: true`, `useSystemFonts: false`, `useWorkerFetch: false`, `enableXfa: false`, `disableFontFace: true`, `isOffscreenCanvasSupported: false`, `isImageDecoderSupported: false`, `enableHWA: false`, `verbosity: 0`. Note: `isEvalSupported` was removed in upstream `pdfjs-dist` v6 and is not configured or claimed.
- **Worker Isolation & Termination:** Binary buffers are transferred to a short-lived `Worker` configured with V8 `resourceLimits` (`maxOldGenerationSizeMb: 128`, `maxYoungGenerationSizeMb: 32`). Pages stream incrementally back to the parent thread for character-limit checking and conservative normalization. On timeout (`10,000` ms default), `AbortSignal` cancellation, or character-limit overflow, the parent immediately calls `worker.terminate()` and waits for termination before releasing the extraction concurrency slot (`ExtractionConcurrencyLimiter`).
- **Trust Boundary:** Worker threads isolate CPU work and V8 heap limits from the Node event loop for the local development prototype, but they are **not** an OS-level security sandbox. Public multi-tenant hosting must run document parsing in isolated containers/subprocesses with OS/seccomp controls.

## Supported Formats & Content Signature Checks

- **Plain Text (`.txt`) & Markdown (`.md`, `.markdown`):** Must decode as valid UTF-8 with zero NUL (`\0`) bytes. Both raw text (`maxRawExtractedChars`) and normalized text (`maxExtractedChars`) limits apply consistently across all formats.
- **Text-Based PDF (`.pdf`):** Must contain `%PDF-` within leading header bytes and yield extractable text operators.
- **Rejected Content Signatures:** Executables (`MZ`, `ELF`), archives/ZIP (`PK`), and raster images (`PNG`, `JPEG`, `GIF`) are rejected with `UNSUPPORTED_FILE_SIGNATURE` or `INVALID_PDF_SIGNATURE`.

## Unicode-Aware Scanned & Mixed PDF Detection

- Scanned detection counts Unicode letters and numbers (`/\p{L}|\p{N}/gu`) rather than ASCII-only characters so valid short or non-Latin medical documents (e.g., Greek, Cyrillic, accented terms) are not misclassified as `OCR_REQUIRED`.
- **All pages `0` Unicode alphanumeric:** Returns `status: 'ocr_required'` (`OCR_REQUIRED`, HTTP `422` via API).
- **Non-zero total with blank/image pages:** Returns `status: 'ok'` with explicit per-page mixed scanned/empty warnings listing empty page numbers.
- **Short text PDFs (`1..19` Unicode alphanumeric):** Accepted as `status: 'ok'` with a low-text warning noting that heuristic scanned detection is inconclusive and OCR is not implemented in Sprint 2.

## Resource & Safety Limits

| Guard | Default | Rejection Code |
| --- | --- | --- |
| Max Upload Buffer Size | `2 MiB` (`2,097,152` bytes) | `FILE_TOO_LARGE` |
| API Ingestion Request Body | `3 MiB` (`3,145,728` bytes, base64 overhead) | `413 PAYLOAD_TOO_LARGE` |
| Max PDF Page Count | `30` pages (`KNOWLEDGE_MAX_PDF_PAGES`) | `PDF_PAGE_LIMIT_EXCEEDED` |
| Max Raw Extracted Characters | `500,000` chars (`KNOWLEDGE_MAX_RAW_EXTRACTED_CHARS`) | `EXTRACTION_CHAR_LIMIT_EXCEEDED` |
| Max Normalized Characters | `250,000` chars (`KNOWLEDGE_MAX_EXTRACTED_CHARS`) | `EXTRACTION_CHAR_LIMIT_EXCEEDED` |
| Max Concurrent Extractions | `2` (`KNOWLEDGE_MAX_CONCURRENT_EXTRACTIONS`) | `EXTRACTION_CONCURRENCY_LIMIT_EXCEEDED` (`429`) |
| Extraction Worker Timeout | `10,000` ms (`KNOWLEDGE_EXTRACTION_TIMEOUT_MS`) | `EXTRACTION_TIMEOUT` |
| Worker V8 Heap Limits | `128 MiB` old gen / `32 MiB` young gen | `CORRUPT_PDF` on worker OOM |
| Encrypted / Password PDFs | Blocked immediately | `PDF_ENCRYPTED` |
| Scanned / Zero-Text PDFs | `0` Unicode `/\p{L}\|\p{N}/gu` extracted | `OCR_REQUIRED` (`status: 'ocr_required'`) |

All buffers remain in memory with zero temporary disk files and zero remote fetches. In stateless API calls, PDF `contentHash` hashes original binary bytes while `extractedTextHash` independently fingerprints `normalizedText` (since raw binary hashes cannot be recomputed from extracted text alone).
