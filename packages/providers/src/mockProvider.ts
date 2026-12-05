/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AIProviderRequest,
  AIProviderRequestSchema,
  AIProviderResponse,
  AIProviderResponseSchema,
  AIProviderTask,
  DEFAULT_EDUCATIONAL_DISCLAIMER,
} from '@medforge/schemas';
import {ProviderError} from './errors.js';
import {
  AIProvider,
  ProviderCapabilities,
  ProviderConfigBoundary,
  ProviderExecutionOptions,
  ProviderIdentity,
} from './types.js';

export interface MockProviderOptions {
  id?: string;
  displayName?: string;
  modelId?: string;
}

const TASK_TEMPLATES: Record<AIProviderTask, string> = {
  'study-plan':
    '[SIMULATED MOCK OUTPUT] Sample study block allocation generated offline without a live AI model.',
  'note-summary':
    '[SIMULATED MOCK OUTPUT] Sample structured surgical note summary generated offline without a live AI model.',
  'mcq-generation':
    '[SIMULATED MOCK OUTPUT] Sample educational MCQ outline generated offline without a live AI model.',
  'mentor-guidance':
    '[SIMULATED MOCK OUTPUT] Sample Socratic study guidance generated offline without a live AI model.',
};

/**
 * Deterministic, credential-free mock provider for local development and automated testing.
 * Performs zero network calls and explicitly marks all outputs as simulated demonstration data.
 */
export class MockAIProvider implements AIProvider {
  readonly identity: ProviderIdentity;
  readonly capabilities: ProviderCapabilities;
  readonly configBoundary: ProviderConfigBoundary;
  private readonly modelId: string;

  constructor(options: MockProviderOptions = {}) {
    this.identity = {
      id: options.id ?? 'mock-provider',
      displayName: options.displayName ?? 'MedForge Deterministic Mock Provider',
      vendor: 'medforge-local',
      isMock: true,
    };
    this.modelId = options.modelId ?? 'medforge-mock-v1';
    this.capabilities = {
      supportedTasks: ['study-plan', 'note-summary', 'mcq-generation', 'mentor-guidance'],
      supportsStreaming: false,
      supportsCancellation: true,
      requiresCredentials: false,
      maxContextTokens: 8192,
    };
    this.configBoundary = {
      serverSideOnly: false,
      credentialEnvVar: null,
      allowsClientExecution: true,
    };
  }

  async execute(
    request: AIProviderRequest,
    options?: ProviderExecutionOptions,
  ): Promise<AIProviderResponse> {
    if (options?.signal?.aborted) {
      throw new ProviderError({
        code: 'REQUEST_CANCELLED',
        message: 'Provider request was cancelled via AbortSignal.',
        category: 'cancelled',
        retryable: true,
        details: {providerId: this.identity.id},
      });
    }

    const parsed = AIProviderRequestSchema.safeParse(request);
    if (!parsed.success) {
      throw new ProviderError({
        code: 'INVALID_PROVIDER_REQUEST',
        message: 'AIProviderRequest failed schema validation.',
        category: 'validation',
        retryable: false,
        details: {issues: parsed.error.issues.length},
      });
    }

    const req = parsed.data;

    return AIProviderResponseSchema.parse({
      requestId: req.requestId,
      providerId: this.identity.id,
      modelId: this.modelId,
      simulated: true,
      outputText: `${TASK_TEMPLATES[req.task]} Prompt echo: "${req.prompt}"`,
      structuredPayload: {
        simulated: true,
        liveAiUsed: false,
        task: req.task,
        topicCount: req.topicIds.length,
      },
      sourceReferences: [],
      metadata: {
        educationalUseOnly: true,
        clinicallyValidated: false,
        contentOrigin: 'synthetic',
        disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
      },
    });
  }
}

export function createMockProvider(options?: MockProviderOptions): AIProvider {
  return new MockAIProvider(options);
}
