/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  createLearnerKnowledgeState,
  createSyntheticHeartFailureLearningGraph,
  generateAdaptiveStudyPlan,
} from '@medforge/adaptive';

const now = () => new Date('2026-12-06T12:00:00.000Z');
const graph = createSyntheticHeartFailureLearningGraph();
const learner = createLearnerKnowledgeState({
  learnerId: 'ex-sched-learner',
  targetSpecialties: ['Cardiology'],
  preferences: {
    dailyAvailableMinutes: 75,
    maxSessionMinutes: 30,
    minBreakMinutes: 10,
    clinicalPostingStart: '08:00',
    clinicalPostingEnd: '15:00',
  },
  initialTopics: [
    {topicId: 'cardiac-anatomy', specialty: 'Cardiology'},
    {topicId: 'cardiac-physiology', specialty: 'Cardiology'},
    {topicId: 'cardiac-output', specialty: 'Cardiology'},
  ],
  now,
});

const plan = generateAdaptiveStudyPlan(learner, {
  planDate: '2026-12-06',
  graph,
  now,
});

console.log(
  JSON.stringify(
    {
      example: 'adaptive-study-schedule',
      availableStudyMinutes: plan.availableStudyMinutes,
      scheduledStudyMinutes: plan.scheduledStudyMinutes,
      scheduledBreakMinutes: plan.scheduledBreakMinutes,
      sessionCount: plan.sessions.length,
      unscheduledCount: plan.unscheduledTasks.length,
      tradeOffExplanations: plan.tradeOffExplanations,
    },
    null,
    2,
  ),
);
