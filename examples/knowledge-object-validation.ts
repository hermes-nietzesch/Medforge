/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  buildDeterministicKnowledgeObject,
  ingestTextDocument,
  validateKnowledgeObject,
} from '@medforge/knowledge';

const ingested = ingestTextDocument({
  rawText:
    '# Mesenteric Ischemia\nSevere abdominal pain out of proportion to exam findings characterizes acute mesenteric ischemia.',
  specialty: 'Surgery',
});

const ko = buildDeterministicKnowledgeObject({
  document: ingested.document!,
  chunks: ingested.chunks,
});

const validation = validateKnowledgeObject(ko, [ingested.document!], ingested.chunks);

console.log(
  JSON.stringify(
    {
      example: 'knowledge-object-validation',
      knowledgeObjectId: ko.id,
      claimsCount: ko.claims.length,
      valid: validation.valid,
      evidenceVerified: validation.evidenceVerified,
      allClaimsEvidenceVerified: validation.allClaimsEvidenceVerified,
      evidenceCoverage: validation.evidenceCoverage,
      medicallyValidated: validation.medicallyValidated,
      clinicallyValidated: validation.clinicallyValidated,
      note: validation.note,
    },
    null,
    2,
  ),
);
