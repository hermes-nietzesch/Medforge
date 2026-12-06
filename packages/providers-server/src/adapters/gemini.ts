/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {GoogleGenAI} from '@google/genai';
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

export interface GeminiClientLike {
  models: {
    generateContent(params: {
      model: string;
      contents: string;
      config?: {
        systemInstruction?: string;
        maxOutputTokens?: number;
        temperature?: number;
        responseMimeType?: string;
        abortSignal?: AbortSignal;
      };
    }): Promise<{
      text?: string;
      usageMetadata?: {
        promptTokenCount?: number;
        candidatesTokenCount?: number;
        totalTokenCount?: number;
      };
    }>;
  };
}

function createGeminiClientAdapter(sdk: GoogleGenAI): GeminiClientLike {
  return {
    models: {
      async generateContent(params) {
        const res = await sdk.models.generateContent({
          model: params.model,
          contents: params.contents,
          config: params.config,
        });
        return {
          text: res.text,
          usageMetadata: res.usageMetadata
            ? {
                promptTokenCount: res.usageMetadata.promptTokenCount,
                candidatesTokenCount: res.usageMetadata.candidatesTokenCount,
                totalTokenCount: res.usageMetadata.totalTokenCount,
              }
            : undefined,
        };
      },
    },
  };
}

export interface GeminiProviderOptions {
  apiKey?: string;
  model?: string;
  defaultMaxTokens?: number;
  client?: GeminiClientLike;
}

/**
 * Server-only adapter for Google Gemini API via `@google/genai`.
 */
export class GeminiProvider implements AIProvider {
  readonly identity: ProviderIdentity = {
    id: 'gemini',
    displayName: 'Google Gemini (@google/genai)',
    vendor: 'google',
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
    credentialEnvVar: 'GOOGLE_API_KEY',
    allowsClientExecution: false,
  };

  private readonly model: string;
  private readonly defaultMaxTokens: number;
  private readonly client: GeminiClientLike;

  constructor(options: GeminiProviderOptions) {
    assertServerRuntime('GeminiProvider');

    const model = options.model?.trim();
    if (!model) {
      throw new ProviderError({
        code: 'MISSING_PROVIDER_MODEL',
        message: 'GeminiProvider requires an explicit GOOGLE_MODEL configuration.',
        category: 'configuration',
        retryable: false,
      });
    }

    if (!options.client) {
      const apiKey = options.apiKey?.trim();
      if (!apiKey) {
        throw new ProviderError({
          code: 'MISSING_PROVIDER_CREDENTIALS',
          message: 'GeminiProvider requires a server-side GOOGLE_API_KEY.',
          category: 'configuration',
          retryable: false,
        });
      }
      // Disable `@google/genai` default 5-attempt SDK retry policy so AIOrchestrator
      // retains single ownership of total deadlines and retry limits.
      this.client = createGeminiClientAdapter(
        new GoogleGenAI({
          vertexai: false,
          apiKey,
          httpOptions: {retryOptions: {attempts: 1}},
        }),
      );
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
    assertServerRuntime('GeminiProvider.execute');

    if (options?.signal?.aborted) {
      throw new ProviderError({
        code: 'REQUEST_CANCELLED',
        message: 'Provider "gemini" request was cancelled.',
        category: 'cancelled',
        retryable: false,
        details: {providerId: this.identity.id},
      });
    }

    const req = AIProviderRequestSchema.parse(request);
    const startedAt = Date.now();

    let rawResponse: Awaited<ReturnType<GeminiClientLike['models']['generateContent']>>;
    try {
      rawResponse = await this.client.models.generateContent({
        model: this.model,
        contents: buildEducationalUserPrompt(req),
        config: {
          systemInstruction: buildEducationalSystemInstruction(req.task),
          maxOutputTokens: req.maxTokens ?? this.defaultMaxTokens,
          ...(req.temperature !== undefined ? {temperature: req.temperature} : {}),
          responseMimeType: 'application/json',
          ...(options?.signal ? {abortSignal: options.signal} : {}),
        },
      });
    } catch (err) {
      throw normalizeProviderSdkError(this.identity.id, err);
    }

    const parsedOutput = parseTaskStructuredOutput(
      this.identity.id,
      req.task,
      rawResponse.text ?? '',
    );

    const usage: TokenUsage | undefined = rawResponse.usageMetadata
      ? {
          inputTokens: rawResponse.usageMetadata.promptTokenCount,
          outputTokens: rawResponse.usageMetadata.candidatesTokenCount,
          totalTokens: rawResponse.usageMetadata.totalTokenCount,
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
