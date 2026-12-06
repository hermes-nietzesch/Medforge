/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {createLearnerKnowledgeState, ingestAssessmentAttemptEvidence} from '@medforge/adaptive';
import {
  createAssessmentAttempt,
  startAssessmentAttempt,
  submitAssessmentAttempt,
} from '@medforge/assessment';
import {ASSESSMENT_SCHEMA_VERSION, DEFAULT_EDUCATIONAL_DISCLAIMER, MCQItem} from '@medforge/schemas';

const now = () => new Date('2026-12-06T12:00:00.000Z');
const mcq: MCQItem = {
  id: 'ex-mcq-dup-1',
  schemaVersion: ASSESSMENT_SCHEMA_VERSION,
  itemType: 'mcq',
  specialty: 'Surgery',
  topicId: 'biliary-surgery',
  conceptIds: [],
  learningObjective: 'Recognize Murphy sign.',
  objectiveIds: ['obj-biliary'],
  intendedDifficulty: 'foundational',
  cognitiveLevel: 'remember',
  maxMarks: 1,
  estimatedMinutes: 1.5,
  evidenceReferences: [],
  sourceReferences: [],
  contentOrigin: 'synthetic',
  evidenceVerificationStatus: 'unverified',
  reviewStatus: 'review-required',
  medicallyReviewed: false,
  clinicallyValidated: false,
  disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
  stem: 'Which sign indicates focal RUQ tenderness?',
  options: [
    {id: 'opt-a', label: 'A', text: 'Murphy sign'},
    {id: 'opt-b', label: 'B', text: 'Psoas sign'},
    {id: 'opt-c', label: 'C', text: 'Rovsing sign'},
  ],
  correctOptionId: 'opt-a',
  correctExplanation: 'Murphy sign is classic for acute cholecystitis.',
  distractorExplanations: {},
};

const attempt = submitAssessmentAttempt(
  startAssessmentAttempt(
    createAssessmentAttempt({id: 'ex-att-dup-1', title: 'Dup Test', items: [mcq], now}),
    now,
  ),
  [{id: 'r-dup', itemType: 'mcq', itemId: mcq.id, selectedOptionId: 'opt-a'}],
  now,
);

const learner = createLearnerKnowledgeState({learnerId: 'ex-learner-dup', now});
const first = ingestAssessmentAttemptEvidence(learner, {attempt, assessmentMode: 'administered', now});
const second = ingestAssessmentAttemptEvidence(first.state, {attempt, assessmentMode: 'administered', now});

console.log(
  JSON.stringify(
    {
      example: 'adaptive-duplicate-detection',
      firstAccepted: first.acceptedEvidenceIds,
      secondAccepted: second.acceptedEvidenceIds,
      secondSkippedDuplicates: second.skippedDuplicateIds,
      observationCount: second.state.topicStates['biliary-surgery']!.observationCount,
    },
    null,
    2,
  ),
);
