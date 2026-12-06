/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {createReferenceEvaluationDataset, runProviderEvaluation} from '@medforge/evaluation';

const dataset = createReferenceEvaluationDataset();
const subset = dataset.cases.slice(0, 6);

const summary = await runProviderEvaluation({
  cases: subset,
  datasetVersion: dataset.datasetVersion,
  dryRun: false,
  maxRequestsBudget: 10,
});

console.log(
  JSON.stringify(
    {
      example: 'eval-mock-provider-comparison',
      liveBillableRequestsMade: summary.liveBillableRequestsMade,
      plannedExecutableRequestsTotal: summary.plannedExecutableRequestsTotal,
      plannedLiveRequestsTotal: summary.plannedLiveRequestsTotal,
      attemptedRequestsTotal: summary.attemptedRequestsTotal,
      succeededRequestsTotal: summary.succeededRequestsTotal,
      failedRequestsTotal: summary.failedRequestsTotal,
      records: summary.records.map((r) => ({
        providerId: r.providerId,
        status: r.status,
        evaluatedCases: r.evaluatedCases,
        validStructuredOutputs: r.validStructuredOutputs,
        evidenceVerifiedCount: r.evidenceVerifiedCount,
        appropriateAbstentions: r.appropriateAbstentions,
        latencyMsMeasured: r.latencyMsMeasured,
        costUsdIncurred: r.costUsdIncurred,
        notRunReason: r.notRunReason,
      })),
    },
    null,
    2,
  ),
);

if (summary.liveBillableRequestsMade !== 0) {
  process.exitCode = 1;
}
