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
  id: 'ex-mcq-anat-1',
  schemaVersion: ASSESSMENT_SCHEMA_VERSION,
  itemType: 'mcq',
  specialty: 'Cardiology',
  topicId: 'cardiac-anatomy',
  conceptIds: ['concept-mitral-valve'],
  learningObjective: 'Identify the valve between left atrium and left ventricle.',
  objectiveIds: ['obj-anat-1'],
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
  stem: 'Which valve separates the left atrium from the left ventricle?',
  options: [
    {id: 'opt-a', label: 'A', text: 'Mitral (bicuspid) valve'},
    {id: 'opt-b', label: 'B', text: 'Tricuspid valve'},
    {id: 'opt-c', label: 'C', text: 'Pulmonary valve'},
  ],
  correctOptionId: 'opt-a',
  correctExplanation: 'The mitral valve separates the left atrium and left ventricle.',
  distractorExplanations: {},
};

const attempt = submitAssessmentAttempt(
  startAssessmentAttempt(
    createAssessmentAttempt({id: 'ex-att-mcq-1', title: 'Anatomy Check', items: [mcq], now}),
    now,
  ),
  [{id: 'r-1', itemType: 'mcq', itemId: mcq.id, selectedOptionId: 'opt-a'}],
  now,
);

const learner = createLearnerKnowledgeState({learnerId: 'ex-learner-mcq', now});
const result = ingestAssessmentAttemptEvidence(learner, {
  attempt,
  assessmentMode: 'administered',
  now,
});

console.log(
  JSON.stringify(
    {
      example: 'adaptive-mcq-evidence',
      acceptedEvidenceIds: result.acceptedEvidenceIds,
      topicState: result.state.topicStates['cardiac-anatomy'],
      conceptState: result.state.conceptStates['concept-mitral-valve'],
      clinicallyValidated: result.state.clinicallyValidated,
    },
    null,
    2,
  ),
);
