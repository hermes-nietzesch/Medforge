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
  title: 'Acute Biliary Notes',
  specialty: 'Surgery',
  rawText:
    'Murphy sign is focal right upper quadrant tenderness with inspiratory arrest. Gallstones obstruct the cystic duct in acute cholecystitis. Urgent surgical evaluation reduces complication risk.',
  ingestedAt: '2026-12-06T00:00:00.000Z',
});

const doc = ingested.document!;
const chunk = ingested.chunks[0]!;
const excerpt = 'Murphy sign is focal right upper quadrant tenderness with inspiratory arrest.';
const startOffset = doc.normalizedText.indexOf(excerpt);

const mcq = MCQItemSchema.parse({
  id: 'mcq-ex-01',
  schemaVersion: ASSESSMENT_SCHEMA_VERSION,
  itemType: 'mcq',
  specialty: 'Surgery',
  topicId: 'topic-cholecystitis',
  learningObjective: 'Recognize classic physical examination sign in acute cholecystitis.',
  intendedDifficulty: 'foundational',
  cognitiveLevel: 'understand',
  maxMarks: 1,
  estimatedMinutes: 1.5,
  contentOrigin: 'synthetic',
  evidenceVerificationStatus: 'verified-excerpt',
  reviewStatus: 'review-required',
  medicallyReviewed: false,
  clinicallyValidated: false,
  disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
  stem: 'Which bedside examination finding characterizes acute gallbladder inflammation?',
  options: [
    {id: 'opt-a', label: 'A', text: 'Murphy sign with inspiratory arrest'},
    {id: 'opt-b', label: 'B', text: 'Psoas sign on passive hip extension'},
    {id: 'opt-c', label: 'C', text: 'Cullen sign with periumbilical bruising'},
    {id: 'opt-d', label: 'D', text: 'Brudzinski neck-flexion sign'},
  ],
  correctOptionId: 'opt-a',
  correctExplanation: 'Verified directly in the Acute Biliary Notes document.',
  distractorExplanations: {
    'opt-b': 'Evaluates retrocecal irritation rather than gallbladder tenderness.',
  },
  evidenceReferences: [
    {
      documentId: doc.id,
      documentHash: doc.contentHash,
      chunkId: chunk.id,
      excerpt,
      span: {
        coordinateSystem: 'utf16-document-normalized',
        startOffset,
        endOffset: startOffset + excerpt.length,
      },
      pageStart: chunk.pageStart,
      pageEnd: chunk.pageEnd,
    },
  ],
});

const validation = validateAssessmentItem(mcq, {
  documents: [doc],
  chunks: ingested.chunks,
  requireVerifiedEvidence: true,
});

console.log(
  JSON.stringify(
    {
      example: 'assessment-mcq-build-validate',
      itemId: mcq.id,
      valid: validation.valid,
      evidenceVerified: validation.evidenceVerified,
      structuralErrorCount: validation.structuralErrorCount,
      medicallyValidated: validation.medicallyValidated,
      clinicallyValidated: validation.clinicallyValidated,
    },
    null,
    2,
  ),
);
