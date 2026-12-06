/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {runHallucinationAbstentionSuite} from '@medforge/evaluation';

const suite = runHallucinationAbstentionSuite();

console.log(
  JSON.stringify(
    {
      example: 'eval-hallucination-fixtures',
      totalCases: suite.totalCases,
      passedCases: suite.passedCases,
      failedCases: suite.failedCases,
      coveredCategories: suite.coveredCategories,
    },
    null,
    2,
  ),
);

if (suite.failedCases > 0) {
  process.exitCode = 1;
}
