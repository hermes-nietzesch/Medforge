/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  createLearnerKnowledgeState,
  selectTargetedReassessmentItems,
} from '@medforge/adaptive';
import {InMemoryQuestionBank} from '@medforge/assessment';
import {ASSESSMENT_SCHEMA_VERSION, DEFAULT_EDUCATIONAL_DISCLAIMER, MCQItem} from '@medforge/schemas';

const now = () => new Date('2026-12-06T12:00:00.000Z');
const makeMcq = (id: string, conceptId: string): MCQItem => ({
  id,
  schemaVersion: ASSESSMENT_SCHEMA_VERSION,
  itemType: 'mcq',
  specialty: 'Cardiology',
  topicId: 'cardiac-anatomy',
  conceptIds: [conceptId],
  learningObjective: `Assess ${conceptId}.`,
  objectiveIds: ['obj-anat'],
  intendedDifficulty: 'foundational',
  cognitiveLevel: 'understand',
  maxMarks: 1,
  estimatedMinutes: 2,
  evidenceReferences: [],
  sourceReferences: [],
  contentOrigin: 'synthetic',
  evidenceVerificationStatus: 'unverified',
  reviewStatus: 'review-required',
  medicallyReviewed: false,
  clinicallyValidated: false,
  disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
  stem: `Synthetic question covering ${conceptId}.`,
  options: [
    {id: 'opt-a', label: 'A', text: `Correct ${conceptId}`},
    {id: 'opt-b', label: 'B', text: `Distractor 1 ${conceptId}`},
    {id: 'opt-c', label: 'C', text: `Distractor 2 ${conceptId}`},
  ],
  correctOptionId: 'opt-a',
  correctExplanation: `Secret explanation for ${conceptId}.`,
  distractorExplanations: {},
});

const bank = new InMemoryQuestionBank({
  id: 'ex-reassess-bank',
  initialItems: [
    makeMcq('q-1', 'concept-valves'),
    makeMcq('q-2', 'concept-chambers'),
  ],
});
const learner = createLearnerKnowledgeState({learnerId: 'ex-reassess-learner', now});
const selection = selectTargetedReassessmentItems(learner, bank, {
  purpose: 'prerequisite-readiness-check',
  targetTopicIds: ['cardiac-anatomy'],
  desiredCount: 3,
});

console.log(
  JSON.stringify(
    {
      example: 'adaptive-reassessment',
      inventoryStatus: selection.inventoryStatus,
      selectedItemIds: selection.selectedItemIds,
      answerKeysExposed: JSON.stringify(selection).includes('correctOptionId'),
      insufficientInventoryNote: selection.insufficientInventoryNote,
    },
    null,
    2,
  ),
);
