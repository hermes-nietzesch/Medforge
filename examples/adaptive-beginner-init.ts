/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {computeLearnerProgressSnapshot, createLearnerKnowledgeState} from '@medforge/adaptive';

const now = () => new Date('2026-12-06T12:00:00.000Z');
const state = createLearnerKnowledgeState({
  learnerId: 'ex-beginner-1',
  displayLabel: 'Year 1 Medical Learner',
  trainingStage: 'pre-clinical',
  targetSpecialties: ['Cardiology'],
  preferences: {dailyAvailableMinutes: 90, preferredGoal: 'foundation-building'},
  initialTopics: [
    {topicId: 'cardiac-anatomy', specialty: 'Cardiology'},
    {topicId: 'hf-management', specialty: 'Cardiology'},
  ],
  now,
});

const snapshot = computeLearnerProgressSnapshot(state, now);
console.log(
  JSON.stringify(
    {
      example: 'adaptive-beginner-init',
      learnerId: state.learnerId,
      algorithmVersion: state.algorithmVersion,
      unassessedMasteryIsNull: state.topicStates['hf-management']!.estimatedMastery === null,
      hfStatus: state.topicStates['hf-management']!.status,
      initialUncertainty: state.topicStates['hf-management']!.uncertainty,
      snapshot,
      clinicallyValidated: state.clinicallyValidated,
    },
    null,
    2,
  ),
);
