/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  createAIOrchestrator,
  createServerProviderRegistry,
  describeProviderAvailability,
  loadProviderConfig,
} from '@medforge/providers-server';

const config = loadProviderConfig();
const availability = describeProviderAvailability(config);

if (!config.enableLiveAi || config.defaultProvider === 'mock') {
  console.log(
    JSON.stringify(
      {
        example: 'provider-live-server-execution',
        executed: false,
        reason:
          'Live AI execution requires explicit opt-in: set ENABLE_LIVE_AI=true, AI_PROVIDER=<anthropic|gemini|openai>, plus the corresponding server-side API key and model.',
        availability,
      },
      null,
      2,
    ),
  );
  process.exit(0);
}

const registry = createServerProviderRegistry(config);
const orchestrator = createAIOrchestrator({registry, config});

const response = await orchestrator.execute({
  requestId: `example-live-${Date.now()}`,
  providerId: config.defaultProvider,
  task: 'mentor-guidance',
  prompt: 'Provide 2 concise educational study questions on acute cholecystitis anatomy.',
  topicIds: [],
  maxTokens: 300,
});

console.log(
  JSON.stringify(
    {
      example: 'provider-live-server-execution',
      executed: true,
      providerId: response.providerId,
      modelId: response.modelId,
      executionMode: response.executionMode,
      usage: response.usage ?? null,
      durationMs: response.durationMs,
      structuredContent: response.structuredContent,
    },
    null,
    2,
  ),
);
