/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  DocumentChunk,
  EvidenceReference,
  KnowledgeValidationFinding,
  SourceDocument,
} from '@medforge/schemas';

export interface EvidenceVerificationReport {
  verified: boolean;
  status: 'verified-excerpt' | 'mismatched' | 'missing-source';
  findings: KnowledgeValidationFinding[];
}

/**
 * Deterministically verifies whether an EvidenceReference points to a real document,
 * owning chunk, valid page number, valid character span, and verbatim source excerpt.
 *
 * Important: Exact excerpt matching verifies the existence of supporting text ONLY —
 * it never establishes whether a claim is logically entailed or medically correct.
 */
export function verifyEvidenceReference(
  ref: EvidenceReference,
  documents: readonly SourceDocument[],
  chunks: readonly DocumentChunk[],
  claimId?: string,
): EvidenceVerificationReport {
  const findings: KnowledgeValidationFinding[] = [];
  const doc = documents.find((d) => d.id === ref.documentId);

  if (!doc) {
    findings.push({
      severity: 'error',
      code: 'MISSING_DOCUMENT',
      message: `Evidence reference points to nonexistent document "${ref.documentId}".`,
      claimId,
      documentId: ref.documentId,
      chunkId: ref.chunkId,
    });
    return {verified: false, status: 'missing-source', findings};
  }

  if (ref.documentHash && ref.documentHash !== doc.contentHash) {
    findings.push({
      severity: 'error',
      code: 'DOCUMENT_HASH_MISMATCH',
      message: `Evidence documentHash does not match stored contentHash for "${doc.id}".`,
      claimId,
      documentId: doc.id,
      chunkId: ref.chunkId,
    });
    return {verified: false, status: 'mismatched', findings};
  }

  const chunk = chunks.find((c) => c.id === ref.chunkId);
  if (!chunk) {
    findings.push({
      severity: 'error',
      code: 'MISSING_CHUNK',
      message: `Evidence reference points to nonexistent chunk "${ref.chunkId}".`,
      claimId,
      documentId: doc.id,
      chunkId: ref.chunkId,
    });
    return {verified: false, status: 'missing-source', findings};
  }

  if (chunk.documentId !== doc.id) {
    findings.push({
      severity: 'error',
      code: 'CROSS_DOCUMENT_CHUNK_MISMATCH',
      message: `Chunk "${chunk.id}" belongs to "${chunk.documentId}", not "${doc.id}".`,
      claimId,
      documentId: doc.id,
      chunkId: chunk.id,
    });
    return {verified: false, status: 'mismatched', findings};
  }

  if (ref.pageNumber !== undefined) {
    if (
      ref.pageNumber < 1 ||
      ref.pageNumber > doc.pages.length ||
      ref.pageNumber < chunk.pageStart ||
      ref.pageNumber > chunk.pageEnd
    ) {
      findings.push({
        severity: 'error',
        code: 'INVALID_PAGE_REFERENCE',
        message: `Page ${ref.pageNumber} is outside chunk "${chunk.id}" page range (${chunk.pageStart}-${chunk.pageEnd}).`,
        claimId,
        documentId: doc.id,
        chunkId: chunk.id,
      });
      return {verified: false, status: 'mismatched', findings};
    }
  }

  const targetText =
    ref.span.coordinateSystem === 'utf16-chunk-text' ? chunk.text : doc.normalizedText;

  if (ref.span.endOffset > targetText.length || ref.span.endOffset <= ref.span.startOffset) {
    findings.push({
      severity: 'error',
      code: 'SPAN_OUT_OF_BOUNDS',
      message: `Evidence span (${ref.span.startOffset}..${ref.span.endOffset}) exceeds target text bounds (0..${targetText.length}).`,
      claimId,
      documentId: doc.id,
      chunkId: chunk.id,
    });
    return {verified: false, status: 'mismatched', findings};
  }

  if (ref.span.coordinateSystem === 'utf16-document-normalized') {
    const overlapsChunk =
      ref.span.endOffset <= chunk.span.endOffset && ref.span.startOffset >= chunk.span.startOffset;
    if (!overlapsChunk) {
      findings.push({
        severity: 'error',
        code: 'SPAN_OUTSIDE_CHUNK_BOUNDARY',
        message: `Document span (${ref.span.startOffset}..${ref.span.endOffset}) does not lie inside referenced chunk "${chunk.id}" (${chunk.span.startOffset}..${chunk.span.endOffset}).`,
        claimId,
        documentId: doc.id,
        chunkId: chunk.id,
      });
      return {verified: false, status: 'mismatched', findings};
    }
  }

  const actualExcerpt = targetText.slice(ref.span.startOffset, ref.span.endOffset);
  if (actualExcerpt !== ref.excerpt) {
    findings.push({
      severity: 'error',
      code: 'EXCERPT_MISMATCH',
      message: `Quoted excerpt does not match exact source text in chunk "${chunk.id}".`,
      claimId,
      documentId: doc.id,
      chunkId: chunk.id,
    });
    return {verified: false, status: 'mismatched', findings};
  }

  return {verified: true, status: 'verified-excerpt', findings: []};
}
