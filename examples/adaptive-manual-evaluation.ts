/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {createLearnerKnowledgeState, ingestAssessmentAttemptEvidence} from '@medforge/adaptive';
import {
  createAssessmentAttempt,
  evaluateAssessmentAttempt,
  startAssessmentAttempt,
  submitAssessmentAttempt,
} from '@medforge/assessment';
import {ASSESSMENT_SCHEMA_VERSION, DEFAULT_EDUCATIONAL_DISCLAIMER, SEQItem} from '@medforge/schemas';

const now = () => new Date('2026-12-06T12:00:00.000Z');
const seq: SEQItem = {
  id: 'ex-seq-hf-1',
  schemaVersion: ASSESSMENT_SCHEMA_VERSION,
  itemType: 'seq',
  specialty: 'Cardiology',
  topicId: 'hf-pathophysiology',
  conceptIds: ['concept-raas-activation'],
  learningObjective: 'Describe neurohormonal activation in reduced ejection fraction.',
  objectiveIds: ['obj-hf-1'],
  intendedDifficulty: 'intermediate',
  cognitiveLevel: 'apply',
  maxMarks: 10,
  estimatedMinutes: 8,
  evidenceReferences: [],
  sourceReferences: [],
  contentOrigin: 'synthetic',
  evidenceVerificationStatus: 'unverified',
  reviewStatus: 'review-required',
  medicallyReviewed: false,
  clinicallyValidated: false,
  disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
  prompt: 'Summarize RAAS activation in chronic heart failure.',
  subquestions: [],
  expectedAnswerOutline: 'Reduced renal perfusion activates renin, angiotensin II, and aldosterone.',
  markingRubric: {
    id: 'rub-ex-1',
    totalMaxPoints: 10,
    criteria: [
      {
        id: 'c-1',
        description: 'Explains RAAS cascade',
        maxPoints: 10,
        partialCreditAllowed: true,
        requiredConcepts: [],
        evidenceReferences: [],
      },
    ],
  },
  requiredConcepts: [],
};

const submitted = submitAssessmentAttempt(
  startAssessmentAttempt(
    createAssessmentAttempt({id: 'ex-att-seq-1', title: 'HF SEQ', items: [seq], now}),
    now,
  ),
  [{id: 'r-seq-1', itemType: 'seq', itemId: seq.id, responseText: 'RAAS increases preload.', subquestionResponses: {}}],
  now,
);

let learner = createLearnerKnowledgeState({learnerId: 'ex-learner-manual', now});
const pendingStep = ingestAssessmentAttemptEvidence(learner, {
  attempt: submitted,
  assessmentMode: 'administered',
  now,
});
learner = pendingStep.state;

const evaluated = evaluateAssessmentAttempt(
  submitted,
  [{itemId: seq.id, itemType: 'seq', evaluatorId: 'examiner-1', criterionScores: [{criterionId: 'c-1', awardedPoints: 7}]}],
  () => new Date('2026-12-06T12:15:00.000Z'),
);

const gradedStep = ingestAssessmentAttemptEvidence(learner, {
  attempt: evaluated,
  assessmentMode: 'administered',
  now: () => new Date('2026-12-06T12:15:00.000Z'),
});

console.log(
  JSON.stringify(
    {
      example: 'adaptive-manual-evaluation',
      pendingMasteryIsNull: pendingStep.state.topicStates['hf-pathophysiology']!.estimatedMastery === null,
      pendingCountBeforeGrading: pendingStep.state.topicStates['hf-pathophysiology']!.pendingEvaluationCount,
      gradedMastery: gradedStep.state.topicStates['hf-pathophysiology']!.estimatedMastery,
      pendingCountAfterGrading: gradedStep.state.topicStates['hf-pathophysiology']!.pendingEvaluationCount,
    },
    null,
    2,
  ),
);
