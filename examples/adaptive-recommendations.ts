/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  createLearnerKnowledgeState,
  createSyntheticHeartFailureLearningGraph,
  generateLearningRecommendations,
} from '@medforge/adaptive';

const now = () => new Date('2026-12-06T12:00:00.000Z');
const graph = createSyntheticHeartFailureLearningGraph();
const learner = createLearnerKnowledgeState({
  learnerId: 'ex-recs-learner',
  targetSpecialties: ['Cardiology'],
  initialTopics: [
    {topicId: 'cardiac-anatomy', specialty: 'Cardiology'},
    {topicId: 'hf-management', specialty: 'Cardiology'},
  ],
  now,
});

const recs = generateLearningRecommendations(learner, {
  graph,
  maxRecommendations: 3,
  now,
});

console.log(
  JSON.stringify(
    {
      example: 'adaptive-recommendations',
      recommendationCount: recs.length,
      topRecommendation: recs[0],
    },
    null,
    2,
  ),
);
