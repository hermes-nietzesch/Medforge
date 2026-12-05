/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {createHash} from 'node:crypto';
import {detectPotentialPatientIdentifiers} from '@medforge/core';
import {
  ChunkingOptions,
  chunkSourceDocument,
  ingestTextDocument,
  normalizeEducationalText,
} from '@medforge/knowledge';
import {
  DEFAULT_EDUCATIONAL_DISCLAIMER,
  ExtractedPage,
  IngestionResult,
  IngestionResultSchema,
  SourceDocument,
  SourceDocumentSchema,
} from '@medforge/schemas';
import {assertKnowledgeServerRuntime} from './runtimeGuard.js';

export interface DocumentIngestionLimits {
  maxFileBytes: number;
  maxPages: number;
  maxExtractedChars: number;
  extractionTimeoutMs: number;
}

export const DEFAULT_INGESTION_LIMITS: DocumentIngestionLimits = {
  maxFileBytes: 2 * 1024 * 1024,
  maxPages: 30,
  maxExtractedChars: 250_000,
  extractionTimeoutMs: 10_000,
};

export interface BufferIngestionInput {
  buffer: Uint8Array;
  fileName?: string;
  declaredMimeType?: string;
  title?: string;
  specialty?: string;
  license?: string;
  attribution?: string;
  limits?: Partial<DocumentIngestionLimits>;
  chunkOptions?: ChunkingOptions;
  signal?: AbortSignal;
  ingestedAt?: string;
}

interface PdfTextContentItem {
  str?: string;
  hasEOL?: boolean;
}

function hasPrefix(bytes: Uint8Array, signature: readonly number[]): boolean {
  if (bytes.length < signature.length) return false;
  for (let i = 0; i < signature.length; i += 1) {
    if (bytes[i] !== signature[i]) return false;
  }
  return true;
}

function detectDisallowedBinarySignature(bytes: Uint8Array): string | null {
  if (hasPrefix(bytes, [0x4d, 0x5a])) return 'executable (PE/MZ)';
  if (hasPrefix(bytes, [0x7f, 0x45, 0x4c, 0x46])) return 'executable (ELF)';
  if (hasPrefix(bytes, [0x50, 0x4b, 0x03, 0x04])) return 'compressed archive (ZIP/DOCX/JAR)';
  if (hasPrefix(bytes, [0x89, 0x50, 0x4e, 0x47])) return 'PNG image';
  if (hasPrefix(bytes, [0xff, 0xd8, 0xff])) return 'JPEG image';
  if (hasPrefix(bytes, [0x47, 0x49, 0x46, 0x38])) return 'GIF image';
  return null;
}

function hasPdfMagicHeader(bytes: Uint8Array): boolean {
  // PDF spec allows header within first 1024 bytes, typically at byte 0 (`%PDF-`)
  const probeLimit = Math.min(bytes.length, 64);
  const head = Buffer.from(bytes.subarray(0, probeLimit)).toString('latin1');
  return head.includes('%PDF-');
}

function makeRejectedResult(code: string, message: string, warnings: string[] = []): IngestionResult {
  return IngestionResultSchema.parse({
    status: 'rejected',
    code,
    message,
    chunks: [],
    deduplicated: false,
    warnings,
    privacyFlags: [],
  });
}

function extractPageStrings(items: readonly unknown[]): string {
  const parts: string[] = [];
  for (const rawItem of items) {
    const item = rawItem as PdfTextContentItem;
    if (typeof item?.str !== 'string') continue;
    parts.push(item.str);
    parts.push(item.hasEOL ? '\n' : ' ');
  }
  return parts.join('');
}

async function runWithTimeoutAndAbort<T>(
  operation: () => Promise<T>,
  timeoutMs: number,
  signal: AbortSignal | undefined,
  onTimeoutOrAbort: () => void,
): Promise<T> {
  if (signal?.aborted) {
    onTimeoutOrAbort();
    const err = new Error('Document extraction was aborted by caller.');
    err.name = 'AbortError';
    throw err;
  }

  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      onTimeoutOrAbort();
      const err = new Error('Document extraction was aborted by caller.');
      err.name = 'AbortError';
      reject(err);
    };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      onTimeoutOrAbort();
      const err = new Error(`Document extraction exceeded ${timeoutMs}ms resource timeout.`);
      err.name = 'ExtractionTimeoutError';
      reject(err);
    }, timeoutMs);

    signal?.addEventListener('abort', onAbort, {once: true});

    operation().then(
      (res) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(res);
      },
      (err) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      },
    );
  });
}

/**
 * Safely ingests Plain Text, Markdown, or text-based PDF buffers purely in memory
 * on the server side (`@medforge/knowledge-server`). Never trusts filenames or MIME
 * types alone, writes zero temporary files, executes no macros/eval, fetches no
 * external URLs, and returns OCR_REQUIRED for image-only PDFs.
 */
export async function ingestDocumentBuffer(
  input: BufferIngestionInput,
): Promise<IngestionResult> {
  assertKnowledgeServerRuntime('ingestDocumentBuffer');

  const limits: DocumentIngestionLimits = {
    ...DEFAULT_INGESTION_LIMITS,
    ...input.limits,
  };

  if (input.buffer.byteLength === 0) {
    return makeRejectedResult('EMPTY_DOCUMENT', 'Uploaded document buffer is empty.');
  }

  if (input.buffer.byteLength > limits.maxFileBytes) {
    return makeRejectedResult(
      'FILE_TOO_LARGE',
      `Document size (${input.buffer.byteLength} bytes) exceeds limit of ${limits.maxFileBytes} bytes.`,
    );
  }

  const disallowedSig = detectDisallowedBinarySignature(input.buffer);
  if (disallowedSig) {
    return makeRejectedResult(
      'UNSUPPORTED_FILE_SIGNATURE',
      `Rejected unsupported binary file content detected as ${disallowedSig}.`,
    );
  }

  const lowerName = (input.fileName ?? '').trim().toLowerCase();
  const lowerMime = (input.declaredMimeType ?? '').split(';')[0].trim().toLowerCase();
  const expectsPdf = lowerName.endsWith('.pdf') || lowerMime === 'application/pdf';
  const hasPdfHeader = hasPdfMagicHeader(input.buffer);

  if (expectsPdf && !hasPdfHeader) {
    return makeRejectedResult(
      'INVALID_PDF_SIGNATURE',
      'File declared as PDF does not begin with a valid %PDF- signature.',
    );
  }

  if (!hasPdfHeader) {
    const allowedTextExt =
      !lowerName ||
      lowerName.endsWith('.md') ||
      lowerName.endsWith('.markdown') ||
      lowerName.endsWith('.txt');
    const allowedTextMime =
      !lowerMime ||
      lowerMime === 'text/plain' ||
      lowerMime === 'text/markdown' ||
      lowerMime === 'text/x-markdown';

    if (!allowedTextExt || !allowedTextMime) {
      return makeRejectedResult(
        'UNSUPPORTED_FILE_TYPE',
        'Only plain text (.txt), Markdown (.md), and text-based PDF (.pdf) documents are supported.',
      );
    }

    let decodedText: string;
    try {
      decodedText = new TextDecoder('utf-8', {fatal: true}).decode(input.buffer);
    } catch {
      return makeRejectedResult(
        'INVALID_ENCODING',
        'Text/Markdown document must be valid UTF-8.',
      );
    }

    const sourceType =
      lowerName.endsWith('.txt') || lowerMime === 'text/plain' ? 'plain-text' : 'markdown';

    return ingestTextDocument({
      rawText: decodedText,
      sourceType,
      title: input.title,
      fileName: input.fileName,
      specialty: input.specialty,
      license: input.license,
      attribution: input.attribution,
      maxBytes: limits.maxFileBytes,
      chunkOptions: input.chunkOptions,
      ingestedAt: input.ingestedAt,
    });
  }

  // Server-only text-based PDF parsing via pdfjs-dist legacy build with eval/stream/fetch disabled
  const contentHash = createHash('sha256').update(input.buffer).digest('hex');
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');

  let activeDoc: Awaited<ReturnType<typeof pdfjs.getDocument>['promise']> | undefined;
  let cancelled = false;

  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(input.buffer),
    disableAutoFetch: true,
    disableRange: true,
    disableStream: true,
    useSystemFonts: false,
    verbosity: 0,
  });

  try {
    const rawPages = await runWithTimeoutAndAbort(
      async () => {
        activeDoc = await loadingTask.promise;
        if (activeDoc.numPages < 1) {
          throw Object.assign(new Error('PDF contains zero pages.'), {code: 'CORRUPT_PDF'});
        }
        if (activeDoc.numPages > limits.maxPages) {
          throw Object.assign(
            new Error(
              `PDF page count (${activeDoc.numPages}) exceeds maximum limit of ${limits.maxPages} pages.`,
            ),
            {code: 'PDF_PAGE_LIMIT_EXCEEDED'},
          );
        }

        const extracted: Array<{pageNumber: number; rawText: string; normalizedText: string}> = [];
        let cumulativeChars = 0;

        for (let pageNum = 1; pageNum <= activeDoc.numPages; pageNum += 1) {
          if (cancelled || input.signal?.aborted) {
            const abortErr = new Error('Extraction cancelled.');
            abortErr.name = 'AbortError';
            throw abortErr;
          }

          const page = await activeDoc.getPage(pageNum);
          try {
            const textContent = await page.getTextContent();
            const rawPageText = extractPageStrings(textContent.items);
            const normalizedPage = normalizeEducationalText(rawPageText);
            cumulativeChars += normalizedPage.normalizedText.length;

            if (cumulativeChars > limits.maxExtractedChars) {
              throw Object.assign(
                new Error(
                  `Extracted PDF text exceeds limit of ${limits.maxExtractedChars} characters.`,
                ),
                {code: 'EXTRACTION_CHAR_LIMIT_EXCEEDED'},
              );
            }

            extracted.push({
              pageNumber: pageNum,
              rawText: rawPageText,
              normalizedText: normalizedPage.normalizedText,
            });
          } finally {
            page.cleanup();
          }
        }

        return extracted;
      },
      limits.extractionTimeoutMs,
      input.signal,
      () => {
        cancelled = true;
        void loadingTask.destroy().catch(() => undefined);
      },
    );

    const totalAlnum = rawPages
      .map((p) => p.normalizedText.replace(/[^a-zA-Z0-9]/g, ''))
      .join('').length;

    if (totalAlnum < 20) {
      return IngestionResultSchema.parse({
        status: 'ocr_required',
        code: 'OCR_REQUIRED',
        message:
          'PDF appears image-only or scanned with insufficient extractable text. OCR is outside Sprint 2 scope.',
        chunks: [],
        deduplicated: false,
        warnings: [
          'Detected fewer than 20 alphanumeric characters across extracted PDF pages; upload a text-based PDF, Markdown, or plain text file instead.',
        ],
        privacyFlags: [],
      });
    }

    const pages: ExtractedPage[] = [];
    const nonEmptyNormalizedSegments: string[] = [];
    const rawPageTexts: string[] = [];
    let cursor = 0;

    for (let i = 0; i < rawPages.length; i += 1) {
      const p = rawPages[i];
      rawPageTexts.push(p.rawText);

      if (!p.normalizedText) {
        pages.push({
          pageNumber: p.pageNumber,
          rawText: p.rawText,
          normalizedText: '',
          startOffset: cursor,
          endOffset: cursor,
          coordinateSystem: 'utf16-document-normalized',
        });
        continue;
      }

      if (nonEmptyNormalizedSegments.length > 0) {
        cursor += 2; // separator '\n\n'
      }

      const startOffset = cursor;
      const endOffset = startOffset + p.normalizedText.length;
      cursor = endOffset;
      nonEmptyNormalizedSegments.push(p.normalizedText);

      pages.push({
        pageNumber: p.pageNumber,
        rawText: p.rawText,
        normalizedText: p.normalizedText,
        startOffset,
        endOffset,
        coordinateSystem: 'utf16-document-normalized',
      });
    }

    const normalizedText = nonEmptyNormalizedSegments.join('\n\n');
    const rawText = rawPageTexts.join('\n\n');
    const phiCheck = detectPotentialPatientIdentifiers(normalizedText);
    const privacyFlags = phiCheck.hasPotentialIdentifiers
      ? phiCheck.matchedCategories.map((cat) => `potential-${cat}`)
      : [];

    const warnings: string[] = [
      'PDF text extraction order reflects PDF content streams and may differ from visual multi-column layout; offsets reference utf16-document-normalized.',
    ];
    if (privacyFlags.length > 0) {
      warnings.push(
        `Heuristic check flagged potential identifier patterns (${phiCheck.matchedCategories.join(', ')}). Heuristic checks never guarantee anonymization.`,
      );
    }

    const doc: SourceDocument = SourceDocumentSchema.parse({
      id: `doc-${contentHash.slice(0, 16)}`,
      contentHash,
      metadata: {
        title: input.title?.trim() || input.fileName?.trim() || 'Uploaded PDF Document',
        sourceType: 'pdf',
        mimeType: 'application/pdf',
        fileName: input.fileName?.trim() || undefined,
        byteLength: input.buffer.byteLength,
        pageCount: rawPages.length,
        specialty: input.specialty?.trim() || undefined,
        license: input.license?.trim() || undefined,
        attribution: input.attribution?.trim() || undefined,
        ingestedAt: input.ingestedAt ?? new Date().toISOString(),
        extractionMethod: 'pdf-text',
      },
      rawText,
      normalizedText,
      pages,
      extractionWarnings: warnings,
      educationalMetadata: {
        educationalUseOnly: true,
        clinicallyValidated: false,
        contentOrigin: 'user-supplied',
        disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
      },
    });

    const chunks = chunkSourceDocument(doc, input.chunkOptions);

    return IngestionResultSchema.parse({
      status: 'ok',
      code: 'INGESTED_OK',
      message: `Ingested PDF "${doc.metadata.title}" (${doc.metadata.pageCount} page(s), ${chunks.length} chunk(s)).`,
      document: doc,
      chunks,
      deduplicated: false,
      warnings,
      privacyFlags,
    });
  } catch (err) {
    const typedErr = (typeof err === 'object' && err !== null ? err : {}) as {
      name?: string;
      code?: string;
      message?: string;
    };

    if (typedErr.name === 'AbortError') {
      return makeRejectedResult('EXTRACTION_CANCELLED', 'Document extraction was cancelled.');
    }
    if (typedErr.name === 'ExtractionTimeoutError') {
      return makeRejectedResult(
        'EXTRACTION_TIMEOUT',
        `PDF extraction exceeded timeout limit of ${limits.extractionTimeoutMs}ms.`,
      );
    }
    if (
      typedErr.code === 'PDF_PAGE_LIMIT_EXCEEDED' ||
      typedErr.code === 'EXTRACTION_CHAR_LIMIT_EXCEEDED'
    ) {
      return makeRejectedResult(typedErr.code, typedErr.message ?? 'PDF resource limit exceeded.');
    }
    if (
      typedErr.name === 'PasswordException' ||
      (typeof typedErr.message === 'string' && /password|encrypt/i.test(typedErr.message))
    ) {
      return makeRejectedResult(
        'PDF_ENCRYPTED',
        'Encrypted or password-protected PDFs cannot be ingested safely.',
      );
    }
    return makeRejectedResult(
      'CORRUPT_PDF',
      'PDF structure could not be parsed safely; file may be malformed or corrupted.',
    );
  } finally {
    if (activeDoc) {
      await activeDoc.cleanup().catch(() => undefined);
    }
    await loadingTask.destroy().catch(() => undefined);
  }
}
