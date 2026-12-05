/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {createHash} from 'node:crypto';
import {Worker} from 'node:worker_threads';
import {detectPotentialPatientIdentifiers} from '@medforge/core';
import {
  ChunkingOptions,
  chunkSourceDocument,
  ingestTextDocument,
  normalizeEducationalText,
  sha256Hex,
  TextNormalizationOptions,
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
  maxRawExtractedChars: number;
  maxExtractedChars: number;
  extractionTimeoutMs: number;
  maxConcurrentExtractions: number;
  workerMaxOldGenerationMb: number;
  workerMaxYoungGenerationMb: number;
}

export const DEFAULT_INGESTION_LIMITS: DocumentIngestionLimits = {
  maxFileBytes: 2 * 1024 * 1024,
  maxPages: 30,
  maxRawExtractedChars: 500_000,
  maxExtractedChars: 250_000,
  extractionTimeoutMs: 10_000,
  maxConcurrentExtractions: 2,
  workerMaxOldGenerationMb: 128,
  workerMaxYoungGenerationMb: 32,
};

/**
 * Atomic concurrency guard bounding active text/PDF extractions simultaneously.
 */
export class ExtractionConcurrencyLimiter {
  private active = 0;

  constructor(private readonly maxConcurrent: number) {}

  tryAcquire(overrideLimit?: number): boolean {
    const cap =
      overrideLimit !== undefined
        ? Math.min(this.maxConcurrent, Math.max(1, overrideLimit))
        : this.maxConcurrent;
    if (this.active >= cap) {
      return false;
    }
    this.active += 1;
    return true;
  }

  release(): void {
    this.active = Math.max(0, this.active - 1);
  }

  get activeCount(): number {
    return this.active;
  }
}

const DEFAULT_EXTRACTION_LIMITER = new ExtractionConcurrencyLimiter(
  DEFAULT_INGESTION_LIMITS.maxConcurrentExtractions,
);

export interface BufferIngestionInput {
  buffer: Uint8Array;
  fileName?: string;
  declaredMimeType?: string;
  title?: string;
  specialty?: string;
  license?: string;
  attribution?: string;
  limits?: Partial<DocumentIngestionLimits>;
  normalizationOptions?: TextNormalizationOptions;
  chunkOptions?: ChunkingOptions;
  signal?: AbortSignal;
  ingestedAt?: string;
  concurrencyLimiter?: ExtractionConcurrencyLimiter;
  /**
   * Optional worker entrypoint override for automated isolation/termination testing.
   */
  workerScriptUrl?: URL;
}

interface ExtractedPdfPageTemp {
  pageNumber: number;
  rawText: string;
  normalizedText: string;
  mappingLimitations: string[];
}

type WorkerMessage =
  | {type: 'page'; pageNumber: number; rawText: string}
  | {type: 'done'; pageCount: number}
  | {type: 'error'; code: string; message: string};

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

function countUnicodeAlnum(text: string): number {
  const matches = text.match(/[\p{L}\p{N}]/gu);
  return matches ? matches.length : 0;
}

class WorkerRejectionError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'WorkerRejectionError';
  }
}

async function runPdfExtractionWorker(params: {
  workerUrl: URL;
  buffer: Uint8Array;
  limits: DocumentIngestionLimits;
  normalizationOptions?: TextNormalizationOptions;
  signal?: AbortSignal;
}): Promise<ExtractedPdfPageTemp[]> {
  if (params.signal?.aborted) {
    throw new WorkerRejectionError('EXTRACTION_CANCELLED', 'Document extraction was cancelled.');
  }

  const transferredCopy = new Uint8Array(params.buffer);
  const worker = new Worker(params.workerUrl, {
    execArgv: [],
    workerData: {
      data: transferredCopy,
      maxPages: params.limits.maxPages,
      maxRawExtractedChars: params.limits.maxRawExtractedChars,
    },
    transferList: [transferredCopy.buffer],
    resourceLimits: {
      maxOldGenerationSizeMb: params.limits.workerMaxOldGenerationMb,
      maxYoungGenerationSizeMb: params.limits.workerMaxYoungGenerationMb,
    },
  });

  const extractedPages: ExtractedPdfPageTemp[] = [];
  let cumulativeRawChars = 0;
  let cumulativeNormalizedChars = 0;

  return new Promise<ExtractedPdfPageTemp[]>((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const cleanupListeners = () => {
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
      params.signal?.removeEventListener('abort', onAbort);
      worker.removeAllListeners();
    };

    const terminateAndReject = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanupListeners();
      void worker.terminate().finally(() => reject(err));
    };

    const terminateAndResolve = (pages: ExtractedPdfPageTemp[]) => {
      if (settled) return;
      settled = true;
      cleanupListeners();
      void worker.terminate().finally(() => resolve(pages));
    };

    const onAbort = () => {
      terminateAndReject(
        new WorkerRejectionError('EXTRACTION_CANCELLED', 'Document extraction was cancelled.'),
      );
    };

    params.signal?.addEventListener('abort', onAbort, {once: true});

    timer = setTimeout(() => {
      terminateAndReject(
        new WorkerRejectionError(
          'EXTRACTION_TIMEOUT',
          `PDF extraction exceeded timeout limit of ${params.limits.extractionTimeoutMs}ms and worker was terminated.`,
        ),
      );
    }, params.limits.extractionTimeoutMs);

    worker.on('message', (msg: WorkerMessage) => {
      if (settled) return;

      if (msg.type === 'page') {
        cumulativeRawChars += msg.rawText.length;
        if (cumulativeRawChars > params.limits.maxRawExtractedChars) {
          terminateAndReject(
            new WorkerRejectionError(
              'EXTRACTION_CHAR_LIMIT_EXCEEDED',
              `Raw extracted PDF text exceeds limit of ${params.limits.maxRawExtractedChars} characters.`,
            ),
          );
          return;
        }

        const normalizedPage = normalizeEducationalText(msg.rawText, params.normalizationOptions);
        cumulativeNormalizedChars += normalizedPage.normalizedText.length;
        if (cumulativeNormalizedChars > params.limits.maxExtractedChars) {
          terminateAndReject(
            new WorkerRejectionError(
              'EXTRACTION_CHAR_LIMIT_EXCEEDED',
              `Normalized PDF text exceeds limit of ${params.limits.maxExtractedChars} characters.`,
            ),
          );
          return;
        }

        extractedPages.push({
          pageNumber: msg.pageNumber,
          rawText: msg.rawText,
          normalizedText: normalizedPage.normalizedText,
          mappingLimitations: normalizedPage.mappingLimitations,
        });
        return;
      }

      if (msg.type === 'error') {
        terminateAndReject(new WorkerRejectionError(msg.code, msg.message));
        return;
      }

      if (msg.type === 'done') {
        if (extractedPages.length === 0) {
          terminateAndReject(new WorkerRejectionError('CORRUPT_PDF', 'PDF contains zero pages.'));
          return;
        }
        terminateAndResolve(extractedPages);
      }
    });

    worker.on('error', () => {
      terminateAndReject(
        new WorkerRejectionError(
          'CORRUPT_PDF',
          'PDF worker terminated due to parsing or memory limit error.',
        ),
      );
    });

    worker.on('exit', (code) => {
      if (!settled) {
        terminateAndReject(
          new WorkerRejectionError(
            'CORRUPT_PDF',
            `PDF extraction worker exited unexpectedly with status ${code}.`,
          ),
        );
      }
    });
  });
}

/**
 * Safely ingests Plain Text, Markdown, or text-based PDF buffers purely in memory
 * on the server side (`@medforge/knowledge-server`). PDF parsing runs inside an isolated
 * `node:worker_threads` worker with heap `resourceLimits`, hard `worker.terminate()` on
 * timeout/cancellation, bounded concurrent extraction across formats, and verified
 * `pdfjs-dist@6.5.438` flags only (no external network fetching, no temporary files).
 */
export async function ingestDocumentBuffer(
  input: BufferIngestionInput,
): Promise<IngestionResult> {
  assertKnowledgeServerRuntime('ingestDocumentBuffer');

  const limits: DocumentIngestionLimits = {
    ...DEFAULT_INGESTION_LIMITS,
    ...input.limits,
  };

  const limiter = input.concurrencyLimiter ?? DEFAULT_EXTRACTION_LIMITER;
  if (!limiter.tryAcquire(limits.maxConcurrentExtractions)) {
    return makeRejectedResult(
      'EXTRACTION_CONCURRENCY_LIMIT_EXCEEDED',
      'Maximum concurrent document extractions reached. Retry shortly.',
    );
  }

  try {
    if (input.signal?.aborted) {
      return makeRejectedResult('EXTRACTION_CANCELLED', 'Document extraction was cancelled.');
    }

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
        maxRawExtractedChars: limits.maxRawExtractedChars,
        maxExtractedChars: limits.maxExtractedChars,
        normalizationOptions: input.normalizationOptions,
        chunkOptions: input.chunkOptions,
        ingestedAt: input.ingestedAt,
      });
    }

    const contentHash = createHash('sha256').update(input.buffer).digest('hex');
    const workerUrl = input.workerScriptUrl ?? new URL('./pdfWorker.mjs', import.meta.url);

    let rawPages: ExtractedPdfPageTemp[];
    try {
      rawPages = await runPdfExtractionWorker({
        workerUrl,
        buffer: input.buffer,
        limits,
        normalizationOptions: input.normalizationOptions,
        signal: input.signal,
      });
    } catch (err) {
      if (err instanceof WorkerRejectionError) {
        return makeRejectedResult(err.code, err.message);
      }
      return makeRejectedResult(
        'CORRUPT_PDF',
        'PDF structure could not be parsed safely; file may be malformed or corrupted.',
      );
    }

    // Unicode-aware text detection across scripts without misclassifying short or non-Latin PDFs
    let totalUnicodeAlnum = 0;
    const emptyPageNumbers: number[] = [];
    for (const p of rawPages) {
      const pageCount = countUnicodeAlnum(p.normalizedText);
      totalUnicodeAlnum += pageCount;
      if (pageCount === 0) {
        emptyPageNumbers.push(p.pageNumber);
      }
    }

    if (totalUnicodeAlnum === 0) {
      return IngestionResultSchema.parse({
        status: 'ocr_required',
        code: 'OCR_REQUIRED',
        message:
          'PDF yielded zero extractable Unicode letters or digits and may be image-only/scanned. OCR is outside Sprint 2 scope.',
        chunks: [],
        deduplicated: false,
        warnings: [
          'Zero Unicode letters or digits were extracted across all PDF pages. Note: scanned-document detection is heuristic only.',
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
    const extractedTextHash = sha256Hex(normalizedText);
    const rawText = rawPageTexts.join('\n\n');
    const phiCheck = detectPotentialPatientIdentifiers(normalizedText);
    const privacyFlags = phiCheck.hasPotentialIdentifiers
      ? phiCheck.matchedCategories.map((cat) => `potential-${cat}`)
      : [];

    const warnings: string[] = [
      'PDF text extraction order reflects PDF content streams and may differ from visual multi-column layout; offsets reference utf16-document-normalized rather than raw binary coordinates.',
    ];
    if (emptyPageNumbers.length > 0) {
      warnings.push(
        `Mixed or sparse PDF extraction: page(s) ${emptyPageNumbers.join(', ')} yielded no extractable Unicode text (blank or scanned/image pages). Heuristic scanned-document detection is inconclusive and OCR is not implemented.`,
      );
    } else if (totalUnicodeAlnum < 20) {
      warnings.push(
        `Low extracted text volume (${totalUnicodeAlnum} Unicode alphanumeric characters); accepted as short text PDF. Heuristic scanned-document detection cannot confirm completeness without OCR.`,
      );
    }
    if (privacyFlags.length > 0) {
      warnings.push(
        `Heuristic check flagged potential identifier patterns (${phiCheck.matchedCategories.join(', ')}). Heuristic checks never guarantee anonymization.`,
      );
    }

    const doc: SourceDocument = SourceDocumentSchema.parse({
      id: `doc-${contentHash.slice(0, 16)}`,
      contentHash,
      extractedTextHash,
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
  } finally {
    limiter.release();
  }
}
