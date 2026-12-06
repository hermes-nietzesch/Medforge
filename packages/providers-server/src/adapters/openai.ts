/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import OpenAI from 'openai';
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

export interface OpenAIClientLike {
  responses: {
    create(
      params: {
        model: string;
        instructions?: string;
        input: string;
        max_output_tokens?: number;
        temperature?: number;
      },
      options?: {signal?: AbortSignal},
    ): Promise<{
      output_text?: string;
      usage?: {
        input_tokens?: number;
        output_tokens?: number;
        total_tokens?: number;
      };
    }>;
  };
}

function createOpenAIClientAdapter(sdk: OpenAI): OpenAIClientLike {
  return {
    responses: {
      async create(params, options) {
        const res = await sdk.responses.create(
          {
            model: params.model,
            instructions: params.instructions,
            input: params.input,
            max_output_tokens: params.max_output_tokens,
            ...(params.temperature !== undefined ? {temperature: params.temperature} : {}),
            stream: false,
          },
          options,
        );
        return {
          output_text: res.output_text,
          usage: res.usage
            ? {
                input_tokens: res.usage.input_tokens,
                output_tokens: res.usage.output_tokens,
                total_tokens: res.usage.total_tokens,
              }
            : undefined,
        };
      },
    },
  };
}

export interface OpenAIProviderOptions {
  apiKey?: string;
  model?: string;
  defaultMaxTokens?: number;
  client?: OpenAIClientLike;
}

/**
 * Server-only adapter for OpenAI's Responses API via `openai`.
 */
export class OpenAIProvider implements AIProvider {
  readonly identity: ProviderIdentity = {
    id: 'openai',
    displayName: 'OpenAI (Responses API)',
    vendor: 'openai',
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
    credentialEnvVar: 'OPENAI_API_KEY',
    allowsClientExecution: false,
  };

  private readonly model: string;
  private readonly defaultMaxTokens: number;
  private readonly client: OpenAIClientLike;

  constructor(options: OpenAIProviderOptions) {
    assertServerRuntime('OpenAIProvider');

    const model = options.model?.trim();
    if (!model) {
      throw new ProviderError({
        code: 'MISSING_PROVIDER_MODEL',
        message: 'OpenAIProvider requires an explicit OPENAI_MODEL configuration.',
        category: 'configuration',
        retryable: false,
      });
    }

    if (!options.client) {
      const apiKey = options.apiKey?.trim();
      if (!apiKey) {
        throw new ProviderError({
          code: 'MISSING_PROVIDER_CREDENTIALS',
          message: 'OpenAIProvider requires a server-side OPENAI_API_KEY.',
          category: 'configuration',
          retryable: false,
        });
      }
      // Disable implicit SDK retries so AIOrchestrator owns total deadline and retry safety.
      this.client = createOpenAIClientAdapter(new OpenAI({apiKey, maxRetries: 0}));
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
    assertServerRuntime('OpenAIProvider.execute');

    if (options?.signal?.aborted) {
      throw new ProviderError({
        code: 'REQUEST_CANCELLED',
        message: 'Provider "openai" request was cancelled.',
        category: 'cancelled',
        retryable: false,
        details: {providerId: this.identity.id},
      });
    }

    const req = AIProviderRequestSchema.parse(request);
    const startedAt = Date.now();

    let rawResponse: Awaited<ReturnType<OpenAIClientLike['responses']['create']>>;
    try {
      rawResponse = await this.client.responses.create(
        {
          model: this.model,
          instructions: buildEducationalSystemInstruction(req.task),
          input: buildEducationalUserPrompt(req),
          max_output_tokens: req.maxTokens ?? this.defaultMaxTokens,
          ...(req.temperature !== undefined ? {temperature: req.temperature} : {}),
        },
        options?.signal ? {signal: options.signal} : undefined,
      );
    } catch (err) {
      throw normalizeProviderSdkError(this.identity.id, err);
    }

    const parsedOutput = parseTaskStructuredOutput(
      this.identity.id,
      req.task,
      rawResponse.output_text ?? '',
    );

    const usage: TokenUsage | undefined = rawResponse.usage
      ? {
          inputTokens: rawResponse.usage.input_tokens,
          outputTokens: rawResponse.usage.output_tokens,
          totalTokens: rawResponse.usage.total_tokens,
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
