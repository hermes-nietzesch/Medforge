/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {evaluateAssessmentQuality} from '@medforge/evaluation';
import {buildEvidencePageFields, ingestTextDocument, resolveSpanPageRange} from '@medforge/knowledge';
import {MCQItemSchema} from '@medforge/schemas';

const ingestion = ingestTextDocument({
  rawText: 'Loop diuretics relieve volume overload and congestion in acute decompensated heart failure.',
  title: 'Synthetic Acute HF Note',
  specialty: 'Internal Medicine',
});
const doc = ingestion.document!;
const chunk = ingestion.chunks[0]!;
const excerpt =
  'Loop diuretics relieve volume overload and congestion in acute decompensated heart failure.';
const startOffset = chunk.span.startOffset + chunk.text.indexOf(excerpt);
const endOffset = startOffset + excerpt.length;
const pageFields = buildEvidencePageFields(resolveSpanPageRange(doc.pages, startOffset, endOffset)!);

const mcq = MCQItemSchema.parse({
  id: 'example-mcq-eval-01',
  itemType: 'mcq',
  specialty: 'Internal Medicine',
  topicId: 'internal-medicine-cardiology',
  learningObjective: 'Identify the primary symptomatic role of loop diuretics in acute heart failure.',
  intendedDifficulty: 'intermediate',
  cognitiveLevel: 'understand',
  maxMarks: 1,
  estimatedMinutes: 2,
  contentOrigin: 'synthetic',
  evidenceVerificationStatus: 'verified-excerpt',
  medicallyReviewed: false,
  clinicallyValidated: false,
  stem: 'In a fictional patient with acute decompensated heart failure and pulmonary congestion, what is the primary symptomatic role of loop diuretics according to the source note?',
  options: [
    {id: 'opt-a', label: 'A', text: 'Relieve volume overload and congestion'},
    {id: 'opt-b', label: 'B', text: 'Increase systemic vascular resistance'},
    {id: 'opt-c', label: 'C', text: 'Induce acute bradycardia'},
    {id: 'opt-d', label: 'D', text: 'Replace myocardial contractility permanently'},
  ],
  correctOptionId: 'opt-a',
  correctExplanation: 'The note states that loop diuretics relieve volume overload and congestion.',
  evidenceReferences: [
    {
      documentId: doc.id,
      documentHash: doc.contentHash,
      chunkId: chunk.id,
      span: {startOffset, endOffset, coordinateSystem: 'utf16-document-normalized'},
      excerpt,
      ...pageFields,
    },
  ],
});

const result = evaluateAssessmentQuality(mcq, {documents: [doc], chunks: ingestion.chunks});

console.log(
  JSON.stringify(
    {
      example: 'eval-assessment-structure',
      itemId: result.itemId,
      structuralValid: result.structuralValid,
      evidenceVerified: result.evidenceVerified,
      requiresHumanMedicalReview: result.requiresHumanMedicalReview,
      establishesSingleMedicallyCorrectAnswer: result.establishesSingleMedicallyCorrectAnswer,
      establishesClinicalCompetency: result.establishesClinicalCompetency,
      heuristicWarnings: result.heuristicWarnings,
    },
    null,
    2,
  ),
);

if (!result.structuralValid) {
  process.exitCode = 1;
}
