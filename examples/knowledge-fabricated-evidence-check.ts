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
    '# Cholecystitis Study\nUltrasound reveals gallbladder wall thickening and pericholecystic fluid.',
  specialty: 'Surgery',
});

const ko = buildDeterministicKnowledgeObject({
  document: ingested.document!,
  chunks: ingested.chunks,
});

const tampered = {
  ...ko,
  claims: [
    {
      ...ko.claims[0],
      evidenceReferences: [
        {
          ...ko.claims[0].evidenceReferences[0],
          documentId: 'doc-fabricated-999',
          excerpt: 'Fabricated guideline statement not present in document.',
        },
      ],
    },
  ],
};

const result = validateKnowledgeObject(tampered, [ingested.document!], ingested.chunks);

console.log(
  JSON.stringify(
    {
      example: 'knowledge-fabricated-evidence-check',
      valid: result.valid,
      evidenceVerified: result.evidenceVerified,
      findingCodes: result.findings.map((f) => f.code),
    },
    null,
    2,
  ),
);
