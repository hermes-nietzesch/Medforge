/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  DocumentChunk,
  EvidenceCoverage,
  EvidenceVerificationStatus,
  KnowledgeObject,
  KnowledgeObjectSchema,
  KnowledgeValidationFinding,
  KnowledgeValidationResult,
  KnowledgeValidationResultSchema,
  SourceDocument,
} from '@medforge/schemas';
import {validateSourceIntegrity} from './integrity.js';
import {computeEvidenceCoverage, verifyEvidenceReference} from './provenance.js';

export const EVIDENCE_VALIDATION_NOTE =
  'Deterministic validation checks JSON schema compliance, internal source consistency, and verbatim excerpt matching only. It does NOT establish original-source authenticity, logical entailment, medical accuracy, or clinical validity.';

const EMPTY_COVERAGE: EvidenceCoverage = {
  totalClaims: 0,
  verifiedExcerptClaims: 0,
  unsupportedClaims: 0,
  mismatchedClaims: 0,
  missingSourceClaims: 0,
  coveragePercent: 0,
  allClaimsEvidenceVerified: false,
  coverageStatus: 'none',
};

/**
 * Validates a KnowledgeObject against runtime schemas AND deterministically verifies
 * internal source document/chunk integrity, concept/claim references, declared source
 * ownership, page ranges, span bounds, and verbatim excerpts.
 */
export function validateKnowledgeObject(
  candidate: unknown,
  documents: readonly SourceDocument[],
  chunks: readonly DocumentChunk[],
): KnowledgeValidationResult {
  const integrity = validateSourceIntegrity(documents, chunks);
  const findings: KnowledgeValidationFinding[] = [...integrity.findings];

  const parsed = KnowledgeObjectSchema.safeParse(candidate);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      findings.push({
        severity: 'error',
        code: 'SCHEMA_VALIDATION_ERROR',
        message: `${issue.path.join('.') || 'root'}: ${issue.message}`,
      });
    }
    return KnowledgeValidationResultSchema.parse({
      valid: false,
      schemaValid: false,
      evidenceVerified: false,
      allClaimsEvidenceVerified: false,
      evidenceCoverage: EMPTY_COVERAGE,
      medicallyValidated: false,
      clinicallyValidated: false,
      note: EVIDENCE_VALIDATION_NOTE,
      findings,
    });
  }

  const obj: KnowledgeObject = parsed.data;
  const declaredSourceIds = new Set(obj.sourceDocumentIds);

  for (const sourceDocId of obj.sourceDocumentIds) {
    if (!integrity.documentsById.has(sourceDocId)) {
      findings.push({
        severity: 'error',
        code: 'MISSING_SOURCE_DOCUMENT',
        message: `KnowledgeObject references nonexistent source document "${sourceDocId}".`,
        documentId: sourceDocId,
      });
    }
  }

  const validConceptIds = new Set<string>();
  for (const concept of obj.concepts) {
    if (validConceptIds.has(concept.id)) {
      findings.push({
        severity: 'error',
        code: 'DUPLICATE_CONCEPT_ID',
        message: `Duplicate concept identifier "${concept.id}" in KnowledgeObject.`,
      });
    }
    validConceptIds.add(concept.id);

    for (const sourceDocId of concept.sourceDocumentIds) {
      if (!integrity.documentsById.has(sourceDocId)) {
        findings.push({
          severity: 'error',
          code: 'MISSING_CONCEPT_SOURCE_DOCUMENT',
          message: `Concept "${concept.id}" references nonexistent document "${sourceDocId}".`,
          documentId: sourceDocId,
        });
      } else if (!declaredSourceIds.has(sourceDocId)) {
        findings.push({
          severity: 'error',
          code: 'UNDECLARED_CONCEPT_SOURCE_DOCUMENT',
          message: `Concept "${concept.id}" references document "${sourceDocId}" outside KnowledgeObject.sourceDocumentIds.`,
          documentId: sourceDocId,
        });
      }
    }

    for (const ref of concept.evidenceReferences) {
      if (!declaredSourceIds.has(ref.documentId)) {
        findings.push({
          severity: 'error',
          code: 'UNDECLARED_EVIDENCE_DOCUMENT',
          message: `Concept "${concept.id}" evidence points to "${ref.documentId}", which is not in KnowledgeObject.sourceDocumentIds.`,
          documentId: ref.documentId,
          chunkId: ref.chunkId,
        });
      }
      const check = verifyEvidenceReference(ref, documents, chunks, undefined, {
        skipSourceIntegrityCheck: true,
      });
      findings.push(...check.findings);
    }
  }

  const seenClaimIds = new Set<string>();
  const verifiedStatusOverrides = new Map<string, EvidenceVerificationStatus>();

  for (const claim of obj.claims) {
    if (seenClaimIds.has(claim.id)) {
      findings.push({
        severity: 'error',
        code: 'DUPLICATE_CLAIM_ID',
        message: `Duplicate claim identifier "${claim.id}" in KnowledgeObject.`,
        claimId: claim.id,
      });
    }
    seenClaimIds.add(claim.id);

    if (claim.conceptId !== undefined && !validConceptIds.has(claim.conceptId)) {
      findings.push({
        severity: 'error',
        code: 'INVALID_CONCEPT_REFERENCE',
        message: `Claim "${claim.id}" references nonexistent conceptId "${claim.conceptId}".`,
        claimId: claim.id,
      });
    } else if (claim.conceptId === undefined && obj.concepts.length > 0) {
      findings.push({
        severity: 'warning',
        code: 'UNLINKED_CLAIM_CONCEPT',
        message: `Claim "${claim.id}" has no matched conceptId.`,
        claimId: claim.id,
      });
    }

    if (claim.evidenceReferences.length === 0) {
      if (claim.evidenceVerificationStatus === 'verified-excerpt') {
        verifiedStatusOverrides.set(claim.id, 'missing-source');
        findings.push({
          severity: 'error',
          code: 'MISSING_EVIDENCE_REFERENCE',
          message: `Claim "${claim.id}" claims verified-excerpt status with no EvidenceReference.`,
          claimId: claim.id,
        });
      } else {
        verifiedStatusOverrides.set(claim.id, claim.evidenceVerificationStatus);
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
    let sawMissingSource = false;

    for (const ref of claim.evidenceReferences) {
      if (!declaredSourceIds.has(ref.documentId)) {
        claimAllVerified = false;
        findings.push({
          severity: 'error',
          code: 'UNDECLARED_EVIDENCE_DOCUMENT',
          message: `Claim "${claim.id}" evidence references document "${ref.documentId}" outside KnowledgeObject.sourceDocumentIds.`,
          claimId: claim.id,
          documentId: ref.documentId,
          chunkId: ref.chunkId,
        });
      }

      const check = verifyEvidenceReference(ref, documents, chunks, claim.id, {
        skipSourceIntegrityCheck: true,
      });
      if (!check.verified) {
        claimAllVerified = false;
        if (check.status === 'missing-source') {
          sawMissingSource = true;
        }
      }
      findings.push(...check.findings);
    }

    if (claimAllVerified) {
      if (claim.evidenceVerificationStatus === 'verified-excerpt') {
        verifiedStatusOverrides.set(claim.id, 'verified-excerpt');
      } else {
        verifiedStatusOverrides.set(claim.id, claim.evidenceVerificationStatus);
        findings.push({
          severity: 'warning',
          code: 'CLAIM_STATUS_NOT_VERIFIED',
          message: `Claim "${claim.id}" has matching excerpts but is marked "${claim.evidenceVerificationStatus}".`,
          claimId: claim.id,
        });
      }
    } else {
      verifiedStatusOverrides.set(claim.id, sawMissingSource ? 'missing-source' : 'mismatched');
    }
  }

  const evidenceCoverage = computeEvidenceCoverage(obj.claims, verifiedStatusOverrides);
  const hasError = findings.some((f) => f.severity === 'error');
  const allClaimsEvidenceVerified = !hasError && evidenceCoverage.allClaimsEvidenceVerified;

  return KnowledgeValidationResultSchema.parse({
    valid: !hasError,
    schemaValid: true,
    evidenceVerified: allClaimsEvidenceVerified,
    allClaimsEvidenceVerified,
    evidenceCoverage,
    medicallyValidated: false,
    clinicallyValidated: false,
    note: EVIDENCE_VALIDATION_NOTE,
    findings,
  });
}
