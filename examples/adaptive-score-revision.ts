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

const t1 = () => new Date('2026-12-06T12:00:00.000Z');
const t2 = () => new Date('2026-12-06T12:30:00.000Z');

const seq: SEQItem = {
  id: 'ex-seq-rev-1',
  schemaVersion: ASSESSMENT_SCHEMA_VERSION,
  itemType: 'seq',
  specialty: 'Cardiology',
  topicId: 'hf-management',
  conceptIds: [],
  learningObjective: 'Outline chronic HF pharmacotherapy.',
  objectiveIds: ['obj-hf-mgmt'],
  intendedDifficulty: 'advanced',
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
  prompt: 'List foundational therapies in HFrEF.',
  subquestions: [],
  expectedAnswerOutline: 'ARNI/ACEi, beta-blocker, MRA, SGLT2i.',
  markingRubric: {
    id: 'rub-rev-1',
    totalMaxPoints: 10,
    criteria: [
      {
        id: 'c-1',
        description: 'Four pillar classes',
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
    createAssessmentAttempt({id: 'ex-att-rev-1', title: 'HF Revision', items: [seq], now: t1}),
    t1,
  ),
  [{id: 'r-rev', itemType: 'seq', itemId: seq.id, responseText: 'ACEi, BB, MRA, SGLT2i', subquestionResponses: {}}],
  t1,
);

const eval4 = evaluateAssessmentAttempt(
  submitted,
  [{itemId: seq.id, itemType: 'seq', evaluatorId: 'ex-1', criterionScores: [{criterionId: 'c-1', awardedPoints: 4}]}],
  t1,
);

const eval8 = evaluateAssessmentAttempt(
  eval4,
  [
    {
      itemId: seq.id,
      itemType: 'seq',
      evaluatorId: 'ex-1',
      criterionScores: [{criterionId: 'c-1', awardedPoints: 8}],
      revision: {reason: 'Updated mark from 4/10 to 8/10 after rubric calibration review.'},
    },
  ],
  t2,
);

const learner = createLearnerKnowledgeState({learnerId: 'ex-learner-rev', now: t1});
const step1 = ingestAssessmentAttemptEvidence(learner, {attempt: eval4, assessmentMode: 'administered', now: t1});
const step2 = ingestAssessmentAttemptEvidence(step1.state, {attempt: eval8, assessmentMode: 'administered', now: t2});

console.log(
  JSON.stringify(
    {
      example: 'adaptive-score-revision',
      masteryAt4of10: step1.state.topicStates['hf-management']!.estimatedMastery,
      masteryAt8of10: step2.state.topicStates['hf-management']!.estimatedMastery,
      activeObservationCount: step2.state.topicStates['hf-management']!.observationCount,
      supersededEvidenceIds: step2.supersededEvidenceIds,
    },
    null,
    2,
  ),
);
