/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {evaluateEducationalSequencing} from '@medforge/evaluation';

const result = evaluateEducationalSequencing();

console.log(
  JSON.stringify(
    {
      example: 'eval-educational-sequencing',
      graphId: result.graphId,
      graphValid: result.graphValid,
      beginnerStartsAtFoundation: result.beginnerStartsAtFoundation,
      recommendedStartingTopicId: result.recommendedStartingTopicId,
      blockedTopicsProperlyDeferred: result.blockedTopicsProperlyDeferred,
      studyPlanFeasible: result.studyPlanFeasible,
      identifiedMissingFoundationalConcepts: result.identifiedMissingFoundationalConcepts,
      provesLearningEfficacy: result.provesLearningEfficacy,
    },
    null,
    2,
  ),
);

if (!result.graphValid || !result.beginnerStartsAtFoundation || !result.studyPlanFeasible) {
  process.exitCode = 1;
}
