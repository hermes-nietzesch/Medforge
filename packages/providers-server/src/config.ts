/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {ProviderError} from '@medforge/providers';
import {z} from 'zod';
import {assertServerRuntime} from './runtimeGuard.js';

export type ServerProviderId = 'mock' | 'anthropic' | 'gemini' | 'openai';

const BooleanFlagSchema = z
  .enum(['true', 'false', '1', '0', ''])
  .optional()
  .default('false')
  .transform((val) => val === 'true' || val === '1');

const OptionalTrimmedStringSchema = z
  .string()
  .optional()
  .transform((val) => {
    const trimmed = val?.trim();
    return trimmed && trimmed.length > 0 ? trimmed : undefined;
  });

const ModelIdSchema = z
  .string()
  .trim()
  .min(1)
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9._:/-]*$/, 'Model identifier contains invalid characters');

const RawProviderEnvSchema = z.object({
  AI_PROVIDER: z.enum(['mock', 'anthropic', 'gemini', 'openai']).default('mock'),
  ENABLE_LIVE_AI: BooleanFlagSchema,
  ANTHROPIC_API_KEY: OptionalTrimmedStringSchema,
  ANTHROPIC_MODEL: OptionalTrimmedStringSchema,
  GOOGLE_API_KEY: OptionalTrimmedStringSchema,
  GOOGLE_MODEL: OptionalTrimmedStringSchema,
  OPENAI_API_KEY: OptionalTrimmedStringSchema,
  OPENAI_MODEL: OptionalTrimmedStringSchema,
  AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(15000),
  AI_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(64).max(4096).default(1024),
  AI_MAX_INPUT_BYTES: z.coerce.number().int().min(512).max(65536).default(16384),
  AI_MAX_RETRIES: z.coerce.number().int().min(0).max(3).default(0),
});

export interface LiveProviderSettings {
  apiKey?: string;
  model?: string;
}

export interface ServerProviderConfig {
  defaultProvider: ServerProviderId;
  enableLiveAi: boolean;
  requestTimeoutMs: number;
  maxOutputTokens: number;
  maxInputBytes: number;
  maxRetries: number;
  providers: {
    anthropic: LiveProviderSettings;
    gemini: LiveProviderSettings;
    openai: LiveProviderSettings;
  };
}

function validateModelIfPresent(
  providerId: Exclude<ServerProviderId, 'mock'>,
  model: string | undefined,
): void {
  if (model !== undefined && !ModelIdSchema.safeParse(model).success) {
    throw new ProviderError({
      code: 'INVALID_MODEL_CONFIGURATION',
      message: `Configured model identifier for "${providerId}" is invalid.`,
      category: 'configuration',
      retryable: false,
      details: {providerId},
    });
  }
}

/**
 * Parses and validates server-side AI provider environment configuration.
 * Never logs or reflects secret values in error messages.
 */
export function loadProviderConfig(
  env: Record<string, string | undefined> = process.env,
): ServerProviderConfig {
  assertServerRuntime('loadProviderConfig');

  const parsed = RawProviderEnvSchema.safeParse({
    AI_PROVIDER: env.AI_PROVIDER || undefined,
    ENABLE_LIVE_AI: env.ENABLE_LIVE_AI,
    ANTHROPIC_API_KEY: env.ANTHROPIC_API_KEY,
    ANTHROPIC_MODEL: env.ANTHROPIC_MODEL,
    GOOGLE_API_KEY: env.GOOGLE_API_KEY,
    GOOGLE_MODEL: env.GOOGLE_MODEL,
    OPENAI_API_KEY: env.OPENAI_API_KEY,
    OPENAI_MODEL: env.OPENAI_MODEL,
    AI_REQUEST_TIMEOUT_MS: env.AI_REQUEST_TIMEOUT_MS || undefined,
    AI_MAX_OUTPUT_TOKENS: env.AI_MAX_OUTPUT_TOKENS || undefined,
    AI_MAX_INPUT_BYTES: env.AI_MAX_INPUT_BYTES || undefined,
    AI_MAX_RETRIES: env.AI_MAX_RETRIES || undefined,
  });

  if (!parsed.success) {
    const invalidFields = parsed.error.issues
      .map((issue) => issue.path.join('.') || 'env')
      .filter((value, index, arr) => arr.indexOf(value) === index);
    throw new ProviderError({
      code: 'INVALID_PROVIDER_CONFIGURATION',
      message: `Invalid provider configuration for fields: ${invalidFields.join(', ')}`,
      category: 'configuration',
      retryable: false,
      details: {fields: invalidFields},
    });
  }

  const data = parsed.data;
  validateModelIfPresent('anthropic', data.ANTHROPIC_MODEL);
  validateModelIfPresent('gemini', data.GOOGLE_MODEL);
  validateModelIfPresent('openai', data.OPENAI_MODEL);

  const config: ServerProviderConfig = {
    defaultProvider: data.AI_PROVIDER,
    enableLiveAi: data.ENABLE_LIVE_AI,
    requestTimeoutMs: data.AI_REQUEST_TIMEOUT_MS,
    maxOutputTokens: data.AI_MAX_OUTPUT_TOKENS,
    maxInputBytes: data.AI_MAX_INPUT_BYTES,
    maxRetries: data.AI_MAX_RETRIES,
    providers: {
      anthropic: {
        apiKey: data.ANTHROPIC_API_KEY,
        model: data.ANTHROPIC_MODEL,
      },
      gemini: {
        apiKey: data.GOOGLE_API_KEY,
        model: data.GOOGLE_MODEL,
      },
      openai: {
        apiKey: data.OPENAI_API_KEY,
        model: data.OPENAI_MODEL,
      },
    },
  };

  if (config.enableLiveAi && config.defaultProvider !== 'mock') {
    const selected = config.providers[config.defaultProvider];
    if (!selected.apiKey || !selected.model) {
      throw new ProviderError({
        code: 'MISSING_PROVIDER_CREDENTIALS_OR_MODEL',
        message: `Live AI is enabled for "${config.defaultProvider}" without both API key and model configured.`,
        category: 'configuration',
        retryable: false,
        details: {
          providerId: config.defaultProvider,
          hasApiKey: Boolean(selected.apiKey),
          hasModel: Boolean(selected.model),
        },
      });
    }
  }

  return config;
}
