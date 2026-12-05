/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {createMockProvider, ProviderError} from '@medforge/providers';

const provider = createMockProvider();
const controller = new AbortController();
controller.abort();

let cancelledError: unknown = null;
try {
  await provider.execute(
    {
      requestId: 'example-cancel-1',
      task: 'study-plan',
      prompt: 'Build surgical study blocks.',
      topicIds: [],
    },
    {signal: controller.signal},
  );
} catch (err) {
  if (err instanceof ProviderError) {
    cancelledError = err.structured;
  }
}

let validationError: unknown = null;
try {
  await provider.execute({
    requestId: 'bad id',
    task: 'study-plan',
    prompt: '',
    topicIds: [],
  });
} catch (err) {
  if (err instanceof ProviderError) {
    validationError = err.structured;
  }
}

console.log(
  JSON.stringify(
    {
      example: 'provider-errors-and-cancellation',
      cancelledError,
      validationError,
    },
    null,
    2,
  ),
);
