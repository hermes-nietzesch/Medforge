/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  DocumentChunk,
  EvidenceCoverage,
  EvidenceCoverageSchema,
  EvidenceReference,
  EvidenceVerificationStatus,
  KnowledgeClaim,
  KnowledgeValidationFinding,
  SourceDocument,
} from '@medforge/schemas';
import {validateSourceIntegrity} from './integrity.js';
import {buildEvidencePageFields, resolveSpanPageRange} from './pageRange.js';

export {buildEvidencePageFields, resolveSpanPageRange};

export interface EvidenceVerificationReport {
  verified: boolean;
  status: 'verified-excerpt' | 'mismatched' | 'missing-source';
  findings: KnowledgeValidationFinding[];
}

export interface VerifyEvidenceOptions {
  skipSourceIntegrityCheck?: boolean;
}

/**
 * Computes deterministic, non-inflated evidence coverage metrics over a claim list.
 * Supports optional actual-verification status overrides from deterministic verification.
 */
export function computeEvidenceCoverage(
  claims: readonly KnowledgeClaim[],
  verifiedStatusOverrides?: ReadonlyMap<string, EvidenceVerificationStatus>,
): EvidenceCoverage {
  const totalClaims = claims.length;
  let verifiedExcerptClaims = 0;
  let unsupportedClaims = 0;
  let mismatchedClaims = 0;
  let missingSourceClaims = 0;

  for (const claim of claims) {
    const effectiveStatus =
      verifiedStatusOverrides?.get(claim.id) ?? claim.evidenceVerificationStatus;
    switch (effectiveStatus) {
      case 'verified-excerpt':
        if (claim.evidenceReferences.length > 0) {
          verifiedExcerptClaims += 1;
        } else {
          unsupportedClaims += 1;
        }
        break;
      case 'mismatched':
        mismatchedClaims += 1;
        break;
      case 'missing-source':
        missingSourceClaims += 1;
        break;
      case 'unverified':
      default:
        unsupportedClaims += 1;
        break;
    }
  }

  const coveragePercent =
    totalClaims === 0 ? 0 : Number(((verifiedExcerptClaims / totalClaims) * 100).toFixed(2));
  const allClaimsEvidenceVerified = totalClaims > 0 && verifiedExcerptClaims === totalClaims;
  const coverageStatus =
    allClaimsEvidenceVerified ? 'complete' : verifiedExcerptClaims > 0 ? 'partial' : 'none';

  return EvidenceCoverageSchema.parse({
    totalClaims,
    verifiedExcerptClaims,
    unsupportedClaims,
    mismatchedClaims,
    missingSourceClaims,
    coveragePercent,
    allClaimsEvidenceVerified,
    coverageStatus,
  });
}

/**
 * Deterministically verifies whether an EvidenceReference points to a valid, internally
 * consistent document, owning chunk, exact page or multi-page range resolved from document
 * offsets, valid character span, and verbatim source excerpt.
 *
 * Important: Exact excerpt matching verifies the existence of supporting text ONLY —
 * it never establishes logical entailment, medical accuracy, or clinical validity.
 */
export function verifyEvidenceReference(
  ref: EvidenceReference,
  documents: readonly SourceDocument[],
  chunks: readonly DocumentChunk[],
  claimId?: string,
  options: VerifyEvidenceOptions = {},
): EvidenceVerificationReport {
  if (!options.skipSourceIntegrityCheck) {
    const integrity = validateSourceIntegrity(documents, chunks);
    if (!integrity.valid) {
      return {
        verified: false,
        status: 'mismatched',
        findings: integrity.findings,
      };
    }
  }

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

  // Convert chunk-local coordinates to document-normalized coordinates before resolving pages.
  const docStartOffset =
    ref.span.coordinateSystem === 'utf16-chunk-text'
      ? chunk.span.startOffset + ref.span.startOffset
      : ref.span.startOffset;
  const docEndOffset =
    ref.span.coordinateSystem === 'utf16-chunk-text'
      ? chunk.span.startOffset + ref.span.endOffset
      : ref.span.endOffset;

  const actualPageRange = resolveSpanPageRange(doc.pages, docStartOffset, docEndOffset);
  if (!actualPageRange) {
    findings.push({
      severity: 'error',
      code: 'INVALID_PAGE_REFERENCE',
      message: `Document span (${docStartOffset}..${docEndOffset}) does not map to any non-empty page in "${doc.id}".`,
      claimId,
      documentId: doc.id,
      chunkId: chunk.id,
    });
    return {verified: false, status: 'mismatched', findings};
  }

  if (ref.pageNumber !== undefined) {
    if (actualPageRange.pageStart !== actualPageRange.pageEnd) {
      findings.push({
        severity: 'error',
        code: 'MULTI_PAGE_SINGLE_PAGE_MISMATCH',
        message: `Evidence span crosses pages ${actualPageRange.pageStart}-${actualPageRange.pageEnd}; cannot assign single pageNumber=${ref.pageNumber}.`,
        claimId,
        documentId: doc.id,
        chunkId: chunk.id,
      });
      return {verified: false, status: 'mismatched', findings};
    }

    if (ref.pageNumber !== actualPageRange.pageStart) {
      findings.push({
        severity: 'error',
        code: 'INVALID_PAGE_REFERENCE',
        message: `Evidence claims pageNumber=${ref.pageNumber}, but span (${docStartOffset}..${docEndOffset}) lies on page ${actualPageRange.pageStart}.`,
        claimId,
        documentId: doc.id,
        chunkId: chunk.id,
      });
      return {verified: false, status: 'mismatched', findings};
    }
  }

  if (ref.pageStart !== undefined && ref.pageEnd !== undefined) {
    if (ref.pageStart !== actualPageRange.pageStart || ref.pageEnd !== actualPageRange.pageEnd) {
      findings.push({
        severity: 'error',
        code: 'INVALID_PAGE_RANGE_REFERENCE',
        message: `Evidence claims page range ${ref.pageStart}-${ref.pageEnd}, but span (${docStartOffset}..${docEndOffset}) covers pages ${actualPageRange.pageStart}-${actualPageRange.pageEnd}.`,
        claimId,
        documentId: doc.id,
        chunkId: chunk.id,
      });
      return {verified: false, status: 'mismatched', findings};
    }
  }

  return {verified: true, status: 'verified-excerpt', findings: []};
}
