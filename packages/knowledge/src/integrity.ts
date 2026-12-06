/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  DocumentChunk,
  DocumentChunkSchema,
  KnowledgeValidationFinding,
  SourceDocument,
  SourceDocumentSchema,
} from '@medforge/schemas';
import {sha256Hex} from './hash.js';
import {resolveSpanPageRange} from './pageRange.js';

export interface SourceIntegrityResult {
  valid: boolean;
  findings: KnowledgeValidationFinding[];
  documentsById: Map<string, SourceDocument>;
  chunksById: Map<string, DocumentChunk>;
}

/**
 * Thrown when source documents or chunks fail deterministic internal consistency checks.
 *
 * Security boundary: In stateless API calls, internal consistency verification proves
 * that client-supplied chunks, hashes, pages, and normalized text match each other —
 * it does NOT cryptographically authenticate original third-party documents.
 */
export class SourceIntegrityError extends Error {
  readonly code = 'SOURCE_INTEGRITY_ERROR' as const;
  readonly findings: KnowledgeValidationFinding[];

  constructor(findings: KnowledgeValidationFinding[]) {
    const first = findings[0]?.message ?? 'Source document/chunk integrity verification failed.';
    super(`Source integrity check failed (${findings.length} finding(s)): ${first}`);
    this.name = 'SourceIntegrityError';
    this.findings = findings;
  }
}

/**
 * Verifies internal consistency across declared SourceDocuments and DocumentChunks:
 * - Unique document IDs and chunk IDs
 * - Extracted normalized text fingerprint (`extractedTextHash === sha256(normalizedText)`)
 * - Raw text hash for text/markdown (`contentHash === sha256(rawText)`); PDF `contentHash`
 *   fingerprints original binary PDF bytes and cannot be recomputed from text alone
 * - Page count, numbering, monotonic offsets, and exact page substring alignment
 * - Chunk ownership, `documentHash`, recomputed `chunkHash`, valid offsets, exact
 *   substring equality with `document.normalizedText`, and accurate page range metadata
 */
export function validateSourceIntegrity(
  documents: readonly SourceDocument[],
  chunks: readonly DocumentChunk[],
): SourceIntegrityResult {
  const findings: KnowledgeValidationFinding[] = [];
  const documentsById = new Map<string, SourceDocument>();
  const chunksById = new Map<string, DocumentChunk>();

  for (const rawDoc of documents) {
    const parsed = SourceDocumentSchema.safeParse(rawDoc);
    if (!parsed.success) {
      findings.push({
        severity: 'error',
        code: 'INVALID_SOURCE_DOCUMENT_SCHEMA',
        message: `SourceDocument failed schema validation: ${parsed.error.issues[0]?.message ?? 'invalid structure'}`,
        documentId: typeof (rawDoc as {id?: unknown})?.id === 'string'
          ? (rawDoc as {id: string}).id
          : undefined,
      });
      continue;
    }

    const doc = parsed.data;
    if (documentsById.has(doc.id)) {
      findings.push({
        severity: 'error',
        code: 'DUPLICATE_DOCUMENT_ID',
        message: `Duplicate source document identifier "${doc.id}".`,
        documentId: doc.id,
      });
      continue;
    }

    documentsById.set(doc.id, doc);

    const recomputedExtractedHash = sha256Hex(doc.normalizedText);
    if (recomputedExtractedHash !== doc.extractedTextHash) {
      findings.push({
        severity: 'error',
        code: 'DOCUMENT_EXTRACTED_TEXT_HASH_MISMATCH',
        message: `Document "${doc.id}" extractedTextHash does not match SHA-256 of normalizedText.`,
        documentId: doc.id,
      });
    }

    if (doc.metadata.sourceType === 'plain-text' || doc.metadata.sourceType === 'markdown') {
      const recomputedRawHash = sha256Hex(doc.rawText);
      if (recomputedRawHash !== doc.contentHash) {
        findings.push({
          severity: 'error',
          code: 'DOCUMENT_CONTENT_HASH_MISMATCH',
          message: `Document "${doc.id}" contentHash does not match SHA-256 of rawText.`,
          documentId: doc.id,
        });
      }
    }

    if (doc.metadata.pageCount !== doc.pages.length) {
      findings.push({
        severity: 'error',
        code: 'PAGE_COUNT_MISMATCH',
        message: `Document "${doc.id}" metadata.pageCount (${doc.metadata.pageCount}) does not match pages.length (${doc.pages.length}).`,
        documentId: doc.id,
      });
    }

    let previousEnd = 0;
    const nonEmptyPageTexts: string[] = [];
    for (let i = 0; i < doc.pages.length; i += 1) {
      const page = doc.pages[i];
      if (page.pageNumber !== i + 1) {
        findings.push({
          severity: 'error',
          code: 'INVALID_PAGE_SEQUENCE',
          message: `Document "${doc.id}" expected pageNumber ${i + 1} at index ${i}, got ${page.pageNumber}.`,
          documentId: doc.id,
        });
      }

      if (
        page.startOffset < previousEnd ||
        page.endOffset < page.startOffset ||
        page.endOffset > doc.normalizedText.length
      ) {
        findings.push({
          severity: 'error',
          code: 'INVALID_PAGE_OFFSETS',
          message: `Document "${doc.id}" page ${page.pageNumber} has out-of-order or out-of-bounds offsets (${page.startOffset}..${page.endOffset}).`,
          documentId: doc.id,
        });
        continue;
      }

      const gap = doc.normalizedText.slice(previousEnd, page.startOffset);
      if (gap.trim().length > 0) {
        findings.push({
          severity: 'error',
          code: 'DOCUMENT_PAGES_TEXT_MISMATCH',
          message: `Document "${doc.id}" contains non-whitespace text outside declared page offsets (${previousEnd}..${page.startOffset}).`,
          documentId: doc.id,
        });
      }

      const slice = doc.normalizedText.slice(page.startOffset, page.endOffset);
      if (slice !== page.normalizedText) {
        findings.push({
          severity: 'error',
          code: 'PAGE_TEXT_MISMATCH',
          message: `Document "${doc.id}" page ${page.pageNumber} normalizedText does not match document slice (${page.startOffset}..${page.endOffset}).`,
          documentId: doc.id,
        });
      }

      if (page.normalizedText.length > 0) {
        nonEmptyPageTexts.push(page.normalizedText);
      }
      previousEnd = page.endOffset;
    }

    if (
      doc.normalizedText.slice(previousEnd).trim().length > 0 ||
      nonEmptyPageTexts.length === 0
    ) {
      findings.push({
        severity: 'error',
        code: 'DOCUMENT_PAGES_TEXT_MISMATCH',
        message: `Document "${doc.id}" pages do not cover all non-whitespace content in normalizedText.`,
        documentId: doc.id,
      });
    }
  }

  for (const rawChunk of chunks) {
    const parsed = DocumentChunkSchema.safeParse(rawChunk);
    if (!parsed.success) {
      findings.push({
        severity: 'error',
        code: 'INVALID_CHUNK_SCHEMA',
        message: `DocumentChunk failed schema validation: ${parsed.error.issues[0]?.message ?? 'invalid structure'}`,
        chunkId: typeof (rawChunk as {id?: unknown})?.id === 'string'
          ? (rawChunk as {id: string}).id
          : undefined,
      });
      continue;
    }

    const chunk = parsed.data;
    if (chunksById.has(chunk.id)) {
      findings.push({
        severity: 'error',
        code: 'DUPLICATE_CHUNK_ID',
        message: `Duplicate chunk identifier "${chunk.id}".`,
        documentId: chunk.documentId,
        chunkId: chunk.id,
      });
      continue;
    }

    chunksById.set(chunk.id, chunk);

    const ownerDoc = documentsById.get(chunk.documentId);
    if (!ownerDoc) {
      findings.push({
        severity: 'error',
        code: 'ORPHAN_CHUNK_DOCUMENT',
        message: `Chunk "${chunk.id}" references undeclared or invalid document "${chunk.documentId}".`,
        documentId: chunk.documentId,
        chunkId: chunk.id,
      });
      continue;
    }

    if (chunk.documentHash !== ownerDoc.contentHash) {
      findings.push({
        severity: 'error',
        code: 'CHUNK_DOCUMENT_HASH_MISMATCH',
        message: `Chunk "${chunk.id}" documentHash does not match owning document "${ownerDoc.id}" contentHash.`,
        documentId: ownerDoc.id,
        chunkId: chunk.id,
      });
    }

    const recomputedChunkHash = sha256Hex(chunk.text);
    if (recomputedChunkHash !== chunk.chunkHash) {
      findings.push({
        severity: 'error',
        code: 'CHUNK_HASH_MISMATCH',
        message: `Chunk "${chunk.id}" chunkHash does not match SHA-256 of chunk.text.`,
        documentId: ownerDoc.id,
        chunkId: chunk.id,
      });
    }

    if (chunk.span.coordinateSystem !== 'utf16-document-normalized') {
      findings.push({
        severity: 'error',
        code: 'INVALID_CHUNK_COORDINATE_SYSTEM',
        message: `Chunk "${chunk.id}" must use utf16-document-normalized coordinates.`,
        documentId: ownerDoc.id,
        chunkId: chunk.id,
      });
      continue;
    }

    if (chunk.span.endOffset > ownerDoc.normalizedText.length) {
      findings.push({
        severity: 'error',
        code: 'CHUNK_SPAN_OUT_OF_BOUNDS',
        message: `Chunk "${chunk.id}" span (${chunk.span.startOffset}..${chunk.span.endOffset}) exceeds normalizedText length (${ownerDoc.normalizedText.length}).`,
        documentId: ownerDoc.id,
        chunkId: chunk.id,
      });
      continue;
    }

    const slicedText = ownerDoc.normalizedText.slice(chunk.span.startOffset, chunk.span.endOffset);
    if (slicedText !== chunk.text) {
      findings.push({
        severity: 'error',
        code: 'CHUNK_TEXT_MISMATCH',
        message: `Chunk "${chunk.id}" text does not match normalizedText substring (${chunk.span.startOffset}..${chunk.span.endOffset}).`,
        documentId: ownerDoc.id,
        chunkId: chunk.id,
      });
    }

    const actualPages = resolveSpanPageRange(
      ownerDoc.pages,
      chunk.span.startOffset,
      chunk.span.endOffset,
    );
    if (
      !actualPages ||
      actualPages.pageStart !== chunk.pageStart ||
      actualPages.pageEnd !== chunk.pageEnd
    ) {
      findings.push({
        severity: 'error',
        code: 'CHUNK_PAGE_RANGE_MISMATCH',
        message: `Chunk "${chunk.id}" declares pages ${chunk.pageStart}-${chunk.pageEnd}, but span covers pages ${actualPages ? `${actualPages.pageStart}-${actualPages.pageEnd}` : 'none'}.`,
        documentId: ownerDoc.id,
        chunkId: chunk.id,
      });
    }
  }

  return {
    valid: findings.every((f) => f.severity !== 'error'),
    findings,
    documentsById,
    chunksById,
  };
}

/**
 * Throws SourceIntegrityError if any document or chunk fails internal consistency checks.
 */
export function assertSourceIntegrity(
  documents: readonly SourceDocument[],
  chunks: readonly DocumentChunk[],
): SourceIntegrityResult {
  const result = validateSourceIntegrity(documents, chunks);
  if (!result.valid) {
    throw new SourceIntegrityError(result.findings);
  }
  return result;
}
