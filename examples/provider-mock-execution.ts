/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {createMockProvider} from '@medforge/providers';

const provider = createMockProvider();

const response = await provider.execute({
  requestId: 'example-mock-1',
  task: 'mentor-guidance',
  prompt: 'Outline key revision points for acute cholecystitis.',
  topicIds: ['topic-surgery-acute-cholecystitis'],
});

console.log(
  JSON.stringify(
    {
      example: 'provider-mock-execution',
      providerIdentity: provider.identity,
      executionMode: response.executionMode,
      simulated: response.simulated,
      validationStatus: response.validationStatus,
      provenance: response.provenance,
      structuredContent: response.structuredContent,
    },
    null,
    2,
  ),
);
