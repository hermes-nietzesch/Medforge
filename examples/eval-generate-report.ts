/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  formatEvaluationReportCsv,
  formatEvaluationReportMarkdown,
  runFullOfflineEvaluationSuite,
} from '@medforge/evaluation';

const report = await runFullOfflineEvaluationSuite({
  reportId: 'medforge-offline-eval-cli',
  commitSha: process.env.GITHUB_SHA ?? 'local-working-tree',
  generatedAt: '2026-04-12T00:00:00Z',
});

const markdown = formatEvaluationReportMarkdown(report);
const csv = formatEvaluationReportCsv(report);

console.log(
  JSON.stringify(
    {
      example: 'eval-generate-report',
      reportId: report.reportId,
      datasetVersion: report.datasetVersion,
      evaluatedCaseCount: report.evaluatedCaseCount,
      passedCount: report.passedCount,
      failedCount: report.failedCount,
      notRunCount: report.notRunCount,
      outstandingHumanReviewsCount: report.outstandingHumanReviewsCount,
      medicallyReviewed: report.medicallyReviewed,
      clinicallyValidated: report.clinicallyValidated,
      humanLearningEfficacyProven: report.humanLearningEfficacyProven,
      markdownChars: markdown.length,
      csvLines: csv.split('\n').length,
    },
    null,
    2,
  ),
);

if (report.failedCount > 0) {
  process.exitCode = 1;
}
