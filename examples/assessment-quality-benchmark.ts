/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {runSyntheticAssessmentQualityBenchmark} from '@medforge/assessment';

const report = runSyntheticAssessmentQualityBenchmark();
const failedCases = report.cases.filter((c) => !c.actualOutcomeMatched).length;

console.log(
  JSON.stringify(
    {
      example: 'assessment-quality-benchmark',
      evaluationScope: report.evaluationScope,
      evaluatedCaseCount: report.evaluatedCaseCount,
      passedCases: report.evaluatedCaseCount - failedCases,
      failedCases,
      expectedValidCount: report.expectedValidCount,
      expectedValidAcceptanceRate: report.expectedValidAcceptanceRate,
      expectedInvalidCount: report.expectedInvalidCount,
      expectedInvalidRejectionRate: report.expectedInvalidRejectionRate,
      evidenceVerificationAccuracy: report.evidenceVerificationAccuracy,
      scoringCorrectnessRate: report.scoringCorrectnessRate,
      answerKeyIsolationPassed: report.answerKeyIsolationPassed,
      knownHeuristicLimitations: report.knownHeuristicLimitations,
      cases: report.cases,
      medicallyValidated: false,
      clinicallyValidated: false,
    },
    null,
    2,
  ),
);
