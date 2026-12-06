/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  createLearnerKnowledgeState,
  createSyntheticHeartFailureLearningGraph,
  detectKnowledgeGaps,
} from '@medforge/adaptive';

const now = () => new Date('2026-12-06T12:00:00.000Z');
const graph = createSyntheticHeartFailureLearningGraph();
const learner = createLearnerKnowledgeState({
  learnerId: 'ex-gaps-learner',
  initialTopics: [
    {topicId: 'cardiac-anatomy', specialty: 'Cardiology'},
    {topicId: 'hf-management', specialty: 'Cardiology'},
  ],
  now,
});

const gaps = detectKnowledgeGaps(learner, {
  graph,
  availableResourceTopicIds: ['cardiac-anatomy'],
  now,
});

console.log(
  JSON.stringify(
    {
      example: 'adaptive-knowledge-gaps',
      gapCount: gaps.length,
      categories: Array.from(new Set(gaps.map((g) => g.category))),
      topGap: gaps[0],
    },
    null,
    2,
  ),
);
