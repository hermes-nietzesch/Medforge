/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  createLearnerKnowledgeState,
  exportLearningHistory,
  ingestAssessmentAttemptEvidence,
  replayLearningHistory,
} from '@medforge/adaptive';
import {
  createAssessmentAttempt,
  startAssessmentAttempt,
  submitAssessmentAttempt,
} from '@medforge/assessment';
import {ASSESSMENT_SCHEMA_VERSION, DEFAULT_EDUCATIONAL_DISCLAIMER, MCQItem} from '@medforge/schemas';

const now = () => new Date('2026-12-06T12:00:00.000Z');
const mcq: MCQItem = {
  id: 'ex-replay-mcq-1',
  schemaVersion: ASSESSMENT_SCHEMA_VERSION,
  itemType: 'mcq',
  specialty: 'Cardiology',
  topicId: 'cardiac-anatomy',
  conceptIds: ['concept-valves'],
  learningObjective: 'Identify cardiac valves.',
  objectiveIds: ['obj-1'],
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
  stem: 'Which valve lies between the right atrium and right ventricle?',
  options: [
    {id: 'opt-a', label: 'A', text: 'Tricuspid valve'},
    {id: 'opt-b', label: 'B', text: 'Mitral valve'},
    {id: 'opt-c', label: 'C', text: 'Aortic valve'},
  ],
  correctOptionId: 'opt-a',
  correctExplanation: 'The tricuspid valve separates the right atrium and right ventricle.',
  distractorExplanations: {},
};

const attempt = submitAssessmentAttempt(
  startAssessmentAttempt(
    createAssessmentAttempt({id: 'ex-att-replay', title: 'Replay Check', items: [mcq], now}),
    now,
  ),
  [{id: 'r-1', itemType: 'mcq', itemId: mcq.id, selectedOptionId: 'opt-a'}],
  now,
);

const initial = createLearnerKnowledgeState({learnerId: 'ex-replay-learner', now});
const updated = ingestAssessmentAttemptEvidence(initial, {
  attempt,
  assessmentMode: 'administered',
  now,
}).state;

const exported = exportLearningHistory(updated, {now});
const replayed = replayLearningHistory(updated.profile, updated.policy, exported, {now});

console.log(
  JSON.stringify(
    {
      example: 'adaptive-history-replay',
      originalMastery: updated.topicStates['cardiac-anatomy']!.estimatedMastery,
      replayedMastery: replayed.topicStates['cardiac-anatomy']!.estimatedMastery,
      exactMatch:
        updated.topicStates['cardiac-anatomy']!.estimatedMastery ===
        replayed.topicStates['cardiac-anatomy']!.estimatedMastery,
    },
    null,
    2,
  ),
);
