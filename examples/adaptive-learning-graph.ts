/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  createLearnerKnowledgeState,
  createSyntheticHeartFailureLearningGraph,
  evaluatePrerequisiteReadiness,
  topologicalSortLearningGraph,
  validateLearningGraph,
} from '@medforge/adaptive';

const now = () => new Date('2026-12-06T12:00:00.000Z');
const graph = createSyntheticHeartFailureLearningGraph();
const validation = validateLearningGraph(graph);
const ordered = topologicalSortLearningGraph(graph);
const beginner = createLearnerKnowledgeState({learnerId: 'ex-graph-learner', now});
const readiness = evaluatePrerequisiteReadiness(graph, beginner, 'node-hf-management');

console.log(
  JSON.stringify(
    {
      example: 'adaptive-learning-graph',
      graphId: graph.id,
      valid: validation.valid,
      topologicalOrder: ordered.map((n) => n.id),
      hfManagementReady: readiness.ready,
      recommendedFirstNodeId: readiness.recommendedFirstNodeId,
      explanation: readiness.explanation,
      medicallyReviewed: graph.medicallyReviewed,
    },
    null,
    2,
  ),
);
