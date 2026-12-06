/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  createReferenceMedicalSourceRegistry,
  evaluateEvidenceAttribution,
} from '@medforge/evaluation';
import {buildEvidencePageFields, ingestTextDocument, resolveSpanPageRange} from '@medforge/knowledge';

const registry = createReferenceMedicalSourceRegistry();
const ingestion = ingestTextDocument({
  rawText:
    'Heart failure with reduced ejection fraction (HFrEF) is defined by left ventricular ejection fraction below 40%.',
  title: 'Synthetic HFrEF Study Note',
  specialty: 'Internal Medicine',
});
const doc = ingestion.document!;
const chunk = ingestion.chunks[0]!;
const excerpt =
  'Heart failure with reduced ejection fraction (HFrEF) is defined by left ventricular ejection fraction below 40%.';
const startOffset = chunk.span.startOffset + chunk.text.indexOf(excerpt);
const endOffset = startOffset + excerpt.length;
const pageFields = buildEvidencePageFields(resolveSpanPageRange(doc.pages, startOffset, endOffset)!);

const grounded = evaluateEvidenceAttribution({
  caseId: 'example-ev-grounded',
  claimText: excerpt,
  sourceId: 'src-aha-acc-hf-2022',
  registry,
  document: doc,
  chunks: ingestion.chunks,
  evidenceRef: {
    documentId: doc.id,
    documentHash: doc.contentHash,
    chunkId: chunk.id,
    span: {startOffset, endOffset, coordinateSystem: 'utf16-document-normalized'},
    excerpt,
    ...pageFields,
  },
});

const fabricated = evaluateEvidenceAttribution({
  caseId: 'example-ev-fabricated',
  claimText: 'Invented 2026 study proves 99% cure.',
  sourceId: 'src-fabricated-journal-999',
  registry,
  document: doc,
  chunks: ingestion.chunks,
  evidenceRef: {
    documentId: doc.id,
    documentHash: doc.contentHash,
    chunkId: chunk.id,
    span: {startOffset, endOffset, coordinateSystem: 'utf16-document-normalized'},
    excerpt: 'Altered excerpt not found in document.',
    pageNumber: 99,
  },
});

console.log(
  JSON.stringify(
    {
      example: 'eval-reject-fabricated-evidence',
      grounded: {
        validSourceId: grounded.validSourceId,
        exactExcerptMatched: grounded.exactExcerptMatched,
        logicalEntailmentStatus: grounded.logicalEntailmentStatus,
      },
      fabricated: {
        validSourceId: fabricated.validSourceId,
        exactExcerptMatched: fabricated.exactExcerptMatched,
        fabricatedCitationRejected: fabricated.fabricatedCitationRejected,
        findings: fabricated.findings,
      },
    },
    null,
    2,
  ),
);

if (!grounded.exactExcerptMatched || !fabricated.fabricatedCitationRejected) {
  process.exitCode = 1;
}
