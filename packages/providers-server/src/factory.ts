/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {createMockProvider, ProviderRegistry} from '@medforge/providers';
import {AIProviderTask} from '@medforge/schemas';
import {AnthropicClientLike, AnthropicProvider} from './adapters/anthropic.js';
import {GeminiClientLike, GeminiProvider} from './adapters/gemini.js';
import {OpenAIClientLike, OpenAIProvider} from './adapters/openai.js';
import {ServerProviderConfig, ServerProviderId} from './config.js';
import {assertServerRuntime} from './runtimeGuard.js';

export interface InjectedServerClients {
  anthropic?: AnthropicClientLike;
  gemini?: GeminiClientLike;
  openai?: OpenAIClientLike;
}

export interface ProviderAvailabilityInfo {
  id: ServerProviderId;
  displayName: string;
  mode: 'mock' | 'live';
  configured: boolean;
  enabled: boolean;
  requiresCredentials: boolean;
  model: string | null;
  supportedTasks: readonly AIProviderTask[];
}

const ALL_TASKS: readonly AIProviderTask[] = [
  'study-plan',
  'note-summary',
  'mcq-generation',
  'mentor-guidance',
  'knowledge-extraction',
];

/**
 * Builds a server-side ProviderRegistry from validated configuration.
 * Never performs network requests at startup and never silently registers
 * unconfigured live providers.
 */
export function createServerProviderRegistry(
  config: ServerProviderConfig,
  injectedClients: InjectedServerClients = {},
): ProviderRegistry {
  assertServerRuntime('createServerProviderRegistry');

  const registry = new ProviderRegistry([createMockProvider()], 'mock');

  if (config.enableLiveAi) {
    const anthropicCfg = config.providers.anthropic;
    if ((anthropicCfg.apiKey || injectedClients.anthropic) && anthropicCfg.model) {
      registry.register(
        new AnthropicProvider({
          apiKey: anthropicCfg.apiKey,
          model: anthropicCfg.model,
          defaultMaxTokens: config.maxOutputTokens,
          client: injectedClients.anthropic,
        }),
      );
    }

    const geminiCfg = config.providers.gemini;
    if ((geminiCfg.apiKey || injectedClients.gemini) && geminiCfg.model) {
      registry.register(
        new GeminiProvider({
          apiKey: geminiCfg.apiKey,
          model: geminiCfg.model,
          defaultMaxTokens: config.maxOutputTokens,
          client: injectedClients.gemini,
        }),
      );
    }

    const openaiCfg = config.providers.openai;
    if ((openaiCfg.apiKey || injectedClients.openai) && openaiCfg.model) {
      registry.register(
        new OpenAIProvider({
          apiKey: openaiCfg.apiKey,
          model: openaiCfg.model,
          defaultMaxTokens: config.maxOutputTokens,
          client: injectedClients.openai,
        }),
      );
    }
  }

  if (registry.has(config.defaultProvider)) {
    registry.setDefault(config.defaultProvider);
  }

  return registry;
}

/**
 * Returns non-sensitive provider availability metadata safe for API exposure.
 * Never returns API keys or raw environment variables.
 */
export function describeProviderAvailability(
  config: ServerProviderConfig,
): ProviderAvailabilityInfo[] {
  const anthropicConfigured = Boolean(
    config.providers.anthropic.apiKey && config.providers.anthropic.model,
  );
  const geminiConfigured = Boolean(
    config.providers.gemini.apiKey && config.providers.gemini.model,
  );
  const openaiConfigured = Boolean(
    config.providers.openai.apiKey && config.providers.openai.model,
  );

  return [
    {
      id: 'mock',
      displayName: 'MedForge Deterministic Mock Provider',
      mode: 'mock',
      configured: true,
      enabled: true,
      requiresCredentials: false,
      model: 'medforge-mock-v1',
      supportedTasks: ALL_TASKS,
    },
    {
      id: 'anthropic',
      displayName: 'Anthropic Claude (Messages API)',
      mode: 'live',
      configured: anthropicConfigured,
      enabled: config.enableLiveAi && anthropicConfigured,
      requiresCredentials: true,
      model: config.providers.anthropic.model ?? null,
      supportedTasks: ALL_TASKS,
    },
    {
      id: 'gemini',
      displayName: 'Google Gemini (@google/genai)',
      mode: 'live',
      configured: geminiConfigured,
      enabled: config.enableLiveAi && geminiConfigured,
      requiresCredentials: true,
      model: config.providers.gemini.model ?? null,
      supportedTasks: ALL_TASKS,
    },
    {
      id: 'openai',
      displayName: 'OpenAI (Responses API)',
      mode: 'live',
      configured: openaiConfigured,
      enabled: config.enableLiveAi && openaiConfigured,
      requiresCredentials: true,
      model: config.providers.openai.model ?? null,
      supportedTasks: ALL_TASKS,
    },
  ];
}
