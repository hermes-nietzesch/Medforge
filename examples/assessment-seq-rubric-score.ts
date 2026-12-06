/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {analyzeSeqFormativeKeywords, scoreSeqItem} from '@medforge/assessment';
import {
  ASSESSMENT_SCHEMA_VERSION,
  DEFAULT_EDUCATIONAL_DISCLAIMER,
  SEQItemSchema,
} from '@medforge/schemas';

const seqItem = SEQItemSchema.parse({
  id: 'seq-ex-01',
  schemaVersion: ASSESSMENT_SCHEMA_VERSION,
  itemType: 'seq',
  specialty: 'Surgery',
  topicId: 'topic-cholecystitis',
  learningObjective: 'Describe key ultrasound indicators and Critical View of Safety criteria.',
  intendedDifficulty: 'intermediate',
  cognitiveLevel: 'apply',
  maxMarks: 4,
  estimatedMinutes: 5,
  contentOrigin: 'synthetic',
  evidenceVerificationStatus: 'unverified',
  reviewStatus: 'review-required',
  medicallyReviewed: false,
  clinicallyValidated: false,
  disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
  prompt: 'State two ultrasound findings of acute cholecystitis and one laparoscopic safety landmark.',
  subquestions: [],
  expectedAnswerOutline:
    'Gallbladder wall thickening > 3 mm, pericholecystic fluid, and clearing the hepatocystic triangle.',
  requiredConcepts: ['wall thickening', 'pericholecystic fluid', 'hepatocystic triangle'],
  markingRubric: {
    id: 'rubric-seq-ex-01',
    totalMaxPoints: 4,
    criteria: [
      {
        id: 'crit-us',
        description: 'Identifies wall thickening and pericholecystic fluid',
        maxPoints: 2,
        partialCreditAllowed: true,
        requiredConcepts: ['wall thickening', 'pericholecystic fluid'],
        evidenceReferences: [],
      },
      {
        id: 'crit-cvs',
        description: 'Describes clearing the hepatocystic triangle',
        maxPoints: 2,
        partialCreditAllowed: false,
        requiredConcepts: ['hepatocystic triangle'],
        evidenceReferences: [],
      },
    ],
  },
});

const learnerText = 'Ultrasound demonstrates wall thickening and pericholecystic fluid.';
const formativeHints = analyzeSeqFormativeKeywords(seqItem, learnerText);

const pendingBeforeManual = scoreSeqItem(seqItem, undefined);
const evaluatedScore = scoreSeqItem(seqItem, {
  itemId: seqItem.id,
  itemType: 'seq',
  evaluatorId: 'examiner-faculty-01',
  criterionScores: [
    {criterionId: 'crit-us', awardedPoints: 2, feedbackNote: 'Complete ultrasound parameters.'},
    {criterionId: 'crit-cvs', awardedPoints: 0, feedbackNote: 'Omitted Critical View landmark.'},
  ],
});

console.log(
  JSON.stringify(
    {
      example: 'assessment-seq-rubric-score',
      pendingStatus: pendingBeforeManual.gradingStatus,
      evaluatedStatus: evaluatedScore.gradingStatus,
      marksAwarded: evaluatedScore.marksAwarded,
      marksAvailable: evaluatedScore.marksAvailable,
      formativeMatchedConcepts: formativeHints.matchedConcepts,
      formativeMissingConcepts: formativeHints.missingConcepts,
      medicallyReviewed: seqItem.medicallyReviewed,
    },
    null,
    2,
  ),
);
