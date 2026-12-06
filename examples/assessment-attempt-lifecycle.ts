/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  createAssessmentAttempt,
  evaluateAssessmentAttempt,
  generateAssessmentFeedback,
  scoreAssessmentAttempt,
  startAssessmentAttempt,
  submitAssessmentAttempt,
  toLearnerAttemptSnapshot,
} from '@medforge/assessment';
import {
  ASSESSMENT_SCHEMA_VERSION,
  DEFAULT_EDUCATIONAL_DISCLAIMER,
  MCQItemSchema,
  SEQItemSchema,
} from '@medforge/schemas';

const mcq = MCQItemSchema.parse({
  id: 'mcq-life-1',
  schemaVersion: ASSESSMENT_SCHEMA_VERSION,
  itemType: 'mcq',
  specialty: 'Surgery',
  topicId: 'topic-biliary',
  learningObjective: 'Identify Murphy sign.',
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
  stem: 'Which sign represents inspiratory arrest during RUQ palpation?',
  options: [
    {id: 'opt-a', label: 'A', text: 'Murphy sign'},
    {id: 'opt-b', label: 'B', text: 'Psoas sign'},
    {id: 'opt-c', label: 'C', text: 'Rovsing sign'},
  ],
  correctOptionId: 'opt-a',
  correctExplanation: 'Hidden until submission.',
  distractorExplanations: {},
  evidenceReferences: [],
});

const seq = SEQItemSchema.parse({
  id: 'seq-life-1',
  schemaVersion: ASSESSMENT_SCHEMA_VERSION,
  itemType: 'seq',
  specialty: 'Surgery',
  topicId: 'topic-biliary',
  learningObjective: 'Describe RUQ ultrasound criteria.',
  intendedDifficulty: 'intermediate',
  cognitiveLevel: 'understand',
  maxMarks: 2,
  estimatedMinutes: 4,
  contentOrigin: 'synthetic',
  evidenceVerificationStatus: 'unverified',
  reviewStatus: 'review-required',
  medicallyReviewed: false,
  clinicallyValidated: false,
  disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
  prompt: 'State one gallbladder ultrasound parameter.',
  subquestions: [],
  expectedAnswerOutline: 'Gallbladder wall thickening > 3 mm.',
  requiredConcepts: ['wall thickening'],
  markingRubric: {
    id: 'rubric-seq-life-1',
    totalMaxPoints: 2,
    criteria: [
      {
        id: 'crit-1',
        description: 'Identifies wall thickening criterion',
        maxPoints: 2,
        partialCreditAllowed: true,
        requiredConcepts: ['wall thickening'],
        evidenceReferences: [],
      },
    ],
  },
  evidenceReferences: [],
});

const created = createAssessmentAttempt({
  id: 'attempt-life-ex',
  title: 'Biliary Block Practice',
  items: [mcq, seq],
  releaseExplanationsOnSubmit: true,
});
const started = startAssessmentAttempt(created);
const learnerSnapshot = toLearnerAttemptSnapshot(started);

const submitted = submitAssessmentAttempt(started, [
  {id: 'r1', itemType: 'mcq', itemId: 'mcq-life-1', selectedOptionId: 'opt-a'},
  {
    id: 'r2',
    itemType: 'seq',
    itemId: 'seq-life-1',
    responseText: 'Gallbladder wall thickening > 3 mm',
    subquestionResponses: {},
  },
]);

const evaluated = evaluateAssessmentAttempt(submitted, [
  {
    itemId: 'seq-life-1',
    itemType: 'seq',
    evaluatorId: 'faculty-examiner-1',
    criterionScores: [{criterionId: 'crit-1', awardedPoints: 2}],
  },
]);

const finalScore = scoreAssessmentAttempt({
  items: evaluated.itemSnapshots,
  responses: evaluated.responses,
  manualEvaluations: evaluated.manualEvaluations,
});
const feedback = generateAssessmentFeedback(evaluated, {releaseExplanations: true});

console.log(
  JSON.stringify(
    {
      example: 'assessment-attempt-lifecycle',
      learnerSnapshotHasCorrectOptionId: JSON.stringify(learnerSnapshot).includes('correctOptionId'),
      submittedGradingStatus: submitted.score?.gradingStatus,
      evaluatedStatus: evaluated.status,
      finalGradingStatus: finalScore.gradingStatus,
      finalMarksAwarded: finalScore.marksAwarded,
      finalScorePercent: finalScore.finalScorePercent,
      explanationsReleased: feedback.factualResults.itemFeedback.every((f) => f.explanationReleased),
    },
    null,
    2,
  ),
);
