/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {validateAssessmentItem} from '@medforge/assessment';
import {ingestTextDocument} from '@medforge/knowledge';
import {
  ASSESSMENT_SCHEMA_VERSION,
  DEFAULT_EDUCATIONAL_DISCLAIMER,
  MCQItemSchema,
} from '@medforge/schemas';

const ingested = ingestTextDocument({
  title: 'Verified Cardiology Notes',
  specialty: 'Cardiology',
  rawText:
    'Loop diuretics such as furosemide inhibit sodium-potassium-chloride cotransport in the thick ascending limb.',
  ingestedAt: '2026-12-06T00:00:00.000Z',
});
const doc = ingested.document!;
const chunk = ingested.chunks[0]!;

const fabricatedItem = MCQItemSchema.parse({
  id: 'mcq-fabricated-ex',
  schemaVersion: ASSESSMENT_SCHEMA_VERSION,
  itemType: 'mcq',
  specialty: 'Cardiology',
  topicId: 'loop-diuretics',
  learningObjective: 'Describe diuretic site of action.',
  intendedDifficulty: 'foundational',
  cognitiveLevel: 'remember',
  maxMarks: 1,
  estimatedMinutes: 1.5,
  contentOrigin: 'synthetic',
  evidenceVerificationStatus: 'unverified',
  reviewStatus: 'review-required',
  medicallyReviewed: false,
  clinicallyValidated: false,
  disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
  stem: 'Where do loop diuretics primarily act within the nephron?',
  options: [
    {id: 'opt-a', label: 'A', text: 'Thick ascending limb of loop of Henle'},
    {id: 'opt-b', label: 'B', text: 'Glomerular podocytes'},
    {id: 'opt-c', label: 'C', text: 'Collecting duct principal cells only'},
  ],
  correctOptionId: 'opt-a',
  correctExplanation: 'Verified conceptually, but citing a nonexistent excerpt below.',
  distractorExplanations: {},
  evidenceReferences: [
    {
      documentId: doc.id,
      documentHash: doc.contentHash,
      chunkId: chunk.id,
      excerpt: 'Fabricated trial claim never stated inside this document.',
      span: {
        coordinateSystem: 'utf16-document-normalized',
        startOffset: 0,
        endOffset: 58,
      },
      pageStart: 1,
      pageEnd: 1,
    },
  ],
});

const validation = validateAssessmentItem(fabricatedItem, {
  documents: [doc],
  chunks: ingested.chunks,
  requireVerifiedEvidence: true,
});

console.log(
  JSON.stringify(
    {
      example: 'assessment-fabricated-evidence-rejection',
      itemId: fabricatedItem.id,
      valid: validation.valid,
      evidenceVerified: validation.evidenceVerified,
      findingCodes: validation.findings.map((f) => f.code),
      medicallyValidated: validation.medicallyValidated,
    },
    null,
    2,
  ),
);
