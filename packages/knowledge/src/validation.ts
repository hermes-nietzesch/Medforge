/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  DocumentChunk,
  KnowledgeObject,
  KnowledgeObjectSchema,
  KnowledgeValidationFinding,
  KnowledgeValidationResult,
  KnowledgeValidationResultSchema,
  SourceDocument,
} from '@medforge/schemas';
import {verifyEvidenceReference} from './provenance.js';

export const EVIDENCE_VALIDATION_NOTE =
  'Deterministic validation verifies JSON schema compliance and verbatim source excerpt matching only. It does NOT establish logical entailment, medical accuracy, or clinical validity.';

/**
 * Validates a KnowledgeObject against runtime schemas AND deterministically verifies
 * all source document IDs, chunk ownership, page ranges, span bounds, and verbatim excerpts.
 */
export function validateKnowledgeObject(
  candidate: unknown,
  documents: readonly SourceDocument[],
  chunks: readonly DocumentChunk[],
): KnowledgeValidationResult {
  const parsed = KnowledgeObjectSchema.safeParse(candidate);
  if (!parsed.success) {
    return KnowledgeValidationResultSchema.parse({
      valid: false,
      schemaValid: false,
      evidenceVerified: false,
      medicallyValidated: false,
      clinicallyValidated: false,
      note: EVIDENCE_VALIDATION_NOTE,
      findings: parsed.error.issues.map((issue) => ({
        severity: 'error',
        code: 'SCHEMA_VALIDATION_ERROR',
        message: `${issue.path.join('.') || 'root'}: ${issue.message}`,
      })),
    });
  }

  const obj: KnowledgeObject = parsed.data;
  const findings: KnowledgeValidationFinding[] = [];
  const docIds = new Set(documents.map((d) => d.id));

  for (const sourceDocId of obj.sourceDocumentIds) {
    if (!docIds.has(sourceDocId)) {
      findings.push({
        severity: 'error',
        code: 'MISSING_SOURCE_DOCUMENT',
        message: `KnowledgeObject references nonexistent source document "${sourceDocId}".`,
        documentId: sourceDocId,
      });
    }
  }

  for (const concept of obj.concepts) {
    for (const sourceDocId of concept.sourceDocumentIds) {
      if (!docIds.has(sourceDocId)) {
        findings.push({
          severity: 'error',
          code: 'MISSING_CONCEPT_SOURCE_DOCUMENT',
          message: `Concept "${concept.id}" references nonexistent document "${sourceDocId}".`,
          documentId: sourceDocId,
        });
      }
    }
    for (const ref of concept.evidenceReferences) {
      const check = verifyEvidenceReference(ref, documents, chunks);
      findings.push(...check.findings);
    }
  }

  let verifiedClaimCount = 0;

  for (const claim of obj.claims) {
    if (claim.evidenceReferences.length === 0) {
      if (claim.evidenceVerificationStatus === 'verified-excerpt') {
        findings.push({
          severity: 'error',
          code: 'MISSING_EVIDENCE_REFERENCE',
          message: `Claim "${claim.id}" claims verified-excerpt status with no EvidenceReference.`,
          claimId: claim.id,
        });
      } else {
        findings.push({
          severity: 'warning',
          code: 'UNVERIFIED_CLAIM',
          message: `Claim "${claim.id}" is explicitly unverified and lacks supporting excerpts.`,
          claimId: claim.id,
        });
      }
      continue;
    }

    let claimAllVerified = true;
    for (const ref of claim.evidenceReferences) {
      const check = verifyEvidenceReference(ref, documents, chunks, claim.id);
      if (!check.verified) {
        claimAllVerified = false;
      }
      findings.push(...check.findings);
    }

    if (claimAllVerified && claim.evidenceVerificationStatus === 'verified-excerpt') {
      verifiedClaimCount += 1;
    } else if (claimAllVerified && claim.evidenceVerificationStatus !== 'verified-excerpt') {
      findings.push({
        severity: 'warning',
        code: 'CLAIM_STATUS_NOT_VERIFIED',
        message: `Claim "${claim.id}" has matching excerpts but is marked "${claim.evidenceVerificationStatus}".`,
        claimId: claim.id,
      });
    }
  }

  const hasError = findings.some((f) => f.severity === 'error');
  const evidenceVerified = !hasError && verifiedClaimCount > 0;

  return KnowledgeValidationResultSchema.parse({
    valid: !hasError,
    schemaValid: true,
    evidenceVerified,
    medicallyValidated: false,
    clinicallyValidated: false,
    note: EVIDENCE_VALIDATION_NOTE,
    findings,
  });
}
