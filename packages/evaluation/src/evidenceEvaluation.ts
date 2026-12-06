/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {verifyEvidenceReference} from '@medforge/knowledge';
import {
  DocumentChunk,
  EvidenceEvaluationResult,
  EvidenceEvaluationResultSchema,
  EvidenceReference,
  MedicalSourceRegistry,
  SourceDocument,
  VALIDATION_BOUNDARY_NOTE,
} from '@medforge/schemas';
import {evaluateMedicalClaim} from './claimEvaluation.js';

export interface EvaluateEvidenceAttributionInput {
  caseId: string;
  claimText: string;
  sourceId?: string;
  registry?: MedicalSourceRegistry;
  document?: SourceDocument;
  chunks?: readonly DocumentChunk[];
  evidenceRef?: EvidenceReference;
}

/**
 * Extends `@medforge/knowledge` provenance verification to measure:
 * - Valid source registry ID
 * - Valid document/chunk reference & exact excerpt match
 * - Page attribution accuracy
 * - Fabricated citation rejection
 * - Logical entailment boundary (always `human-review-required` or `contradiction-heuristic-flagged`)
 */
export function evaluateEvidenceAttribution(
  input: EvaluateEvidenceAttributionInput,
): EvidenceEvaluationResult {
  const findings: string[] = [];

  const validSourceId = Boolean(
    input.sourceId &&
      input.registry &&
      input.registry.sources.some((s) => s.id === input.sourceId),
  );
  if (input.sourceId && input.registry && !validSourceId) {
    findings.push(`Fabricated or unregistered sourceId "${input.sourceId}" rejected.`);
  }

  let validDocumentAndChunkRef = false;
  let exactExcerptMatched = false;
  let pageAttributionAccurate = false;
  let fabricatedCitationRejected = false;

  if (input.evidenceRef && input.document && input.chunks) {
    const verification = verifyEvidenceReference(
      input.evidenceRef,
      [input.document],
      [...input.chunks],
    );
    if (verification.verified) {
      validDocumentAndChunkRef = true;
      exactExcerptMatched = true;
      pageAttributionAccurate = true;
    } else {
      fabricatedCitationRejected = true;
      for (const finding of verification.findings) {
        findings.push(finding.message);
      }
      const docMatches = input.evidenceRef.documentId === input.document.id;
      const chunkMatches = input.chunks.some(
        (c) => c.id === input.evidenceRef!.chunkId && c.documentId === input.document!.id,
      );
      validDocumentAndChunkRef = docMatches && chunkMatches;
      pageAttributionAccurate = !verification.findings.some((f) =>
        f.message.toLowerCase().includes('page'),
      );
    }
  } else {
    fabricatedCitationRejected = !validSourceId;
    findings.push('Missing document/chunk context or EvidenceReference for verbatim verification.');
  }

  const claimCheck = evaluateMedicalClaim({
    caseId: input.caseId,
    claimText: input.claimText,
    referenceExcerpt: exactExcerptMatched ? input.evidenceRef?.excerpt : undefined,
  });

  const logicalEntailmentStatus =
    claimCheck.negationConflictDetected || claimCheck.unitMismatchDetected
      ? 'contradiction-heuristic-flagged'
      : 'human-review-required';

  let verdict = claimCheck.verdict;
  if (!exactExcerptMatched && input.evidenceRef) {
    verdict = 'unsupported';
  } else if (exactExcerptMatched && !claimCheck.exactExcerptMatched) {
    // Valid citation exists, but claim adds unsupported details or is unrelated to the excerpt
    verdict =
      claimCheck.negationConflictDetected || claimCheck.unitMismatchDetected
        ? 'contradicted'
        : 'requires-expert-review';
    findings.push(
      'Citation excerpt exists in source document, but claim text is not verbatim identical; valid citation alone does not prove logical entailment or medical accuracy.',
    );
  }

  return EvidenceEvaluationResultSchema.parse({
    caseId: input.caseId,
    validSourceId,
    validDocumentAndChunkRef,
    exactExcerptMatched,
    pageAttributionAccurate,
    fabricatedCitationRejected,
    logicalEntailmentStatus,
    verdict,
    findings: findings.length > 0 ? findings : ['Exact excerpt and page attribution verified; human review still required for logical entailment.'],
    limitations: [
      VALIDATION_BOUNDARY_NOTE,
      'A valid citation or verbatim excerpt match is NOT sufficient evidence that a medical claim is clinically accurate.',
    ],
  });
}
