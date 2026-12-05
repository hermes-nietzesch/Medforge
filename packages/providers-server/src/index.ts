/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export {assertServerRuntime} from './runtimeGuard.js';
export {
  loadProviderConfig,
  type LiveProviderSettings,
  type ServerProviderConfig,
  type ServerProviderId,
} from './config.js';
export {
  buildEducationalSystemInstruction,
  buildEducationalUserPrompt,
  parseStructuredEducationalOutput,
  parseTaskStructuredOutput,
} from './prompts.js';
export {normalizeProviderSdkError, parseRetryAfterSeconds} from './errorMapping.js';
export {AnthropicProvider, type AnthropicClientLike, type AnthropicProviderOptions} from './adapters/anthropic.js';
export {GeminiProvider, type GeminiClientLike, type GeminiProviderOptions} from './adapters/gemini.js';
export {OpenAIProvider, type OpenAIClientLike, type OpenAIProviderOptions} from './adapters/openai.js';
export {
  createServerProviderRegistry,
  describeProviderAvailability,
  type InjectedServerClients,
  type ProviderAvailabilityInfo,
} from './factory.js';
export {
  AIOrchestrator,
  createAIOrchestrator,
  type AIOrchestratorExecuteOptions,
  type AIOrchestratorOptions,
} from './orchestrator.js';
