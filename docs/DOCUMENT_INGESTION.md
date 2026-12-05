# Document Ingestion Pipeline (`@medforge/knowledge-server`)

## Parsing Library Selection

MedForge selected **`pdfjs-dist` (`^6.5.438`, `Apache-2.0`)** via its Node.js legacy build (`pdfjs-dist/legacy/build/pdf.mjs`) inside `@medforge/knowledge-server` for the following reasons:

- **License Compatibility:** Apache-2.0 aligns directly with MedForge AI's root `Apache-2.0` license.
- **Zero Native Binary Tooling:** Avoids native canvas/C++ compilation dependencies on CI and Windows/Linux contributors.
- **Security Hardening Options:** Supports `disableAutoFetch: true`, `disableRange: true`, `disableStream: true`, `useSystemFonts: false`, per-page extraction (`page.cleanup()`), and `loadingTask.destroy()` cleanup. Modern `pdfjs-dist` v6 also removes dynamic `eval()`/`Function` font execution.
- **Trade-Off:** Requires Node.js `>=22.13.0` per upstream `pdfjs-dist` engine constraints.

## Supported Formats & Content Signature Checks

- **Plain Text (`.txt`) & Markdown (`.md`, `.markdown`):** Must decode as valid UTF-8 with zero NUL (`\0`) bytes.
- **Text-Based PDF (`.pdf`):** Must contain the `%PDF-` signature within header bytes and valid extractable text operators.
- **Rejected Content Signatures:** Filenames and MIME types are never trusted alone; executable (`MZ`, `ELF`), archive (`PK`), and raster image (`PNG`, `JPEG`, `GIF`) magic headers are rejected with `UNSUPPORTED_FILE_SIGNATURE` or `INVALID_PDF_SIGNATURE`.

## Resource & Safety Limits

| Guard | Default | Rejection Code |
| --- | --- | --- |
| Max Upload Buffer Size | `2 MiB` (`2,097,152` bytes) | `FILE_TOO_LARGE` |
| API Ingestion Request Body | `3 MiB` (`3,145,728` bytes, accounts for base64) | `413 PAYLOAD_TOO_LARGE` |
| Max PDF Page Count | `30` pages (`KNOWLEDGE_MAX_PDF_PAGES`) | `PDF_PAGE_LIMIT_EXCEEDED` |
| Max Extracted Characters | `250,000` chars (`KNOWLEDGE_MAX_EXTRACTED_CHARS`) | `EXTRACTION_CHAR_LIMIT_EXCEEDED` |
| Extraction Timeout | `10,000` ms (`KNOWLEDGE_EXTRACTION_TIMEOUT_MS`) | `EXTRACTION_TIMEOUT` |
| Encrypted / Password PDFs | Blocked immediately | `PDF_ENCRYPTED` |
| Corrupt / Malformed PDFs | Caught & sanitized | `CORRUPT_PDF` |
| Scanned / Image-Only PDFs | `< 20` alphanumeric chars extracted | `OCR_REQUIRED` (`status: 'ocr_required'`) |

All buffers remain strictly in memory with zero temporary files written and zero remote URLs fetched.
