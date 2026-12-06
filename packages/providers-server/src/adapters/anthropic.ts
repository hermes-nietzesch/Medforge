/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import Anthropic from '@anthropic-ai/sdk';
import {
  AIProvider,
  ProviderCapabilities,
  ProviderConfigBoundary,
  ProviderError,
  ProviderExecutionOptions,
  ProviderIdentity,
} from '@medforge/providers';
import {
  AIProviderRequest,
  AIProviderRequestSchema,
  AIProviderResponse,
  AIProviderResponseSchema,
  DEFAULT_EDUCATIONAL_DISCLAIMER,
  TokenUsage,
} from '@medforge/schemas';
import {normalizeProviderSdkError} from '../errorMapping.js';
import {
  buildEducationalSystemInstruction,
  buildEducationalUserPrompt,
  parseTaskStructuredOutput,
} from '../prompts.js';
import {assertServerRuntime} from '../runtimeGuard.js';

export interface AnthropicClientLike {
  messages: {
    create(
      params: {
        model: string;
        max_tokens: number;
        system?: string;
        temperature?: number;
        messages: Array<{role: 'user'; content: string}>;
      },
      options?: {signal?: AbortSignal},
    ): Promise<{
      content: Array<{type: string; text?: string}>;
      usage?: {input_tokens?: number; output_tokens?: number};
    }>;
  };
}

function createAnthropicClientAdapter(sdk: Anthropic): AnthropicClientLike {
  return {
    messages: {
      async create(params, options) {
        const res = await sdk.messages.create(
          {
            model: params.model,
            max_tokens: params.max_tokens,
            system: params.system,
            ...(params.temperature !== undefined ? {temperature: params.temperature} : {}),
            messages: params.messages,
            stream: false,
          },
          options,
        );
        return {
          content: res.content.map((block) =>
            block.type === 'text' ? {type: block.type, text: block.text} : {type: block.type},
          ),
          usage: {
            input_tokens: res.usage.input_tokens,
            output_tokens: res.usage.output_tokens,
          },
        };
      },
    },
  };
}

export interface AnthropicProviderOptions {
  apiKey?: string;
  model?: string;
  defaultMaxTokens?: number;
  client?: AnthropicClientLike;
}

/**
 * Server-only adapter for Anthropic's Messages API via `@anthropic-ai/sdk`.
 */
export class AnthropicProvider implements AIProvider {
  readonly identity: ProviderIdentity = {
    id: 'anthropic',
    displayName: 'Anthropic Claude (Messages API)',
    vendor: 'anthropic',
    isMock: false,
  };

  readonly capabilities: ProviderCapabilities = {
    supportedTasks: [
      'study-plan',
      'note-summary',
      'mcq-generation',
      'mentor-guidance',
      'knowledge-extraction',
      'assessment-mcq-generation',
      'assessment-seq-generation',
      'assessment-osce-generation',
    ],
    supportsStreaming: false,
    supportsCancellation: true,
    requiresCredentials: true,
    maxContextTokens: 8192,
  };

  readonly configBoundary: ProviderConfigBoundary = {
    serverSideOnly: true,
    credentialEnvVar: 'ANTHROPIC_API_KEY',
    allowsClientExecution: false,
  };

  private readonly model: string;
  private readonly defaultMaxTokens: number;
  private readonly client: AnthropicClientLike;

  constructor(options: AnthropicProviderOptions) {
    assertServerRuntime('AnthropicProvider');

    const model = options.model?.trim();
    if (!model) {
      throw new ProviderError({
        code: 'MISSING_PROVIDER_MODEL',
        message: 'AnthropicProvider requires an explicit ANTHROPIC_MODEL configuration.',
        category: 'configuration',
        retryable: false,
      });
    }

    if (!options.client) {
      const apiKey = options.apiKey?.trim();
      if (!apiKey) {
        throw new ProviderError({
          code: 'MISSING_PROVIDER_CREDENTIALS',
          message: 'AnthropicProvider requires a server-side ANTHROPIC_API_KEY.',
          category: 'configuration',
          retryable: false,
        });
      }
      // Disable implicit SDK retries so AIOrchestrator owns total deadline and retry safety.
      this.client = createAnthropicClientAdapter(new Anthropic({apiKey, maxRetries: 0}));
    } else {
      this.client = options.client;
    }

    this.model = model;
    this.defaultMaxTokens = options.defaultMaxTokens ?? 1024;
  }

  async execute(
    request: AIProviderRequest,
    options?: ProviderExecutionOptions,
  ): Promise<AIProviderResponse> {
    assertServerRuntime('AnthropicProvider.execute');

    if (options?.signal?.aborted) {
      throw new ProviderError({
        code: 'REQUEST_CANCELLED',
        message: 'Provider "anthropic" request was cancelled.',
        category: 'cancelled',
        retryable: false,
        details: {providerId: this.identity.id},
      });
    }

    const req = AIProviderRequestSchema.parse(request);
    if (req.temperature !== undefined && (req.temperature < 0 || req.temperature > 1)) {
      throw new ProviderError({
        code: 'INVALID_PROVIDER_PARAMETER',
        message: 'Anthropic temperature must be between 0 and 1.',
        category: 'validation',
        retryable: false,
        details: {providerId: this.identity.id, parameter: 'temperature'},
      });
    }

    const startedAt = Date.now();

    let rawResponse: Awaited<ReturnType<AnthropicClientLike['messages']['create']>>;
    try {
      rawResponse = await this.client.messages.create(
        {
          model: this.model,
          max_tokens: req.maxTokens ?? this.defaultMaxTokens,
          system: buildEducationalSystemInstruction(req.task),
          ...(req.temperature !== undefined ? {temperature: req.temperature} : {}),
          messages: [{role: 'user', content: buildEducationalUserPrompt(req)}],
        },
        options?.signal ? {signal: options.signal} : undefined,
      );
    } catch (err) {
      throw normalizeProviderSdkError(this.identity.id, err);
    }

    const rawText = rawResponse.content
      .filter((block) => block.type === 'text' && typeof block.text === 'string')
      .map((block) => block.text ?? '')
      .join('\n')
      .trim();

    const parsedOutput = parseTaskStructuredOutput(this.identity.id, req.task, rawText);
    const usage: TokenUsage | undefined = rawResponse.usage
      ? {
          inputTokens: rawResponse.usage.input_tokens,
          outputTokens: rawResponse.usage.output_tokens,
          totalTokens:
            rawResponse.usage.input_tokens !== undefined &&
            rawResponse.usage.output_tokens !== undefined
              ? rawResponse.usage.input_tokens + rawResponse.usage.output_tokens
              : undefined,
        }
      : undefined;

    return AIProviderResponseSchema.parse({
      requestId: req.requestId,
      providerId: this.identity.id,
      modelId: this.model,
      executionMode: 'live',
      simulated: false,
      outputText: parsedOutput.structuredContent.summary,
      structuredContent: parsedOutput.structuredContent,
      ...(parsedOutput.structuredPayload ? {structuredPayload: parsedOutput.structuredPayload} : {}),
      usage,
      durationMs: Math.max(0, Date.now() - startedAt),
      validationStatus: 'schema-valid',
      provenance: {
        schemaValid: true,
        aiGenerated: true,
        sourceGrounded: false,
        medicallyReviewed: false,
        clinicallyValidated: false,
      },
      sourceReferences: [],
      metadata: {
        educationalUseOnly: true,
        clinicallyValidated: false,
        contentOrigin: 'ai-generated',
        disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
      },
    });
  }
}
