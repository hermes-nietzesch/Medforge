/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {runSyntheticAdaptiveBenchmark} from '@medforge/adaptive';

const report = runSyntheticAdaptiveBenchmark();
console.log(
  JSON.stringify(
    {
      example: 'adaptive-benchmark',
      ...report,
    },
    null,
    2,
  ),
);
