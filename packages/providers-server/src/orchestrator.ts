/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {detectPotentialPatientIdentifiers} from '@medforge/core';
import {AIProvider, ProviderError, ProviderRegistry} from '@medforge/providers';
import {
  AIProviderRequest,
  AIProviderRequestSchema,
  AIProviderResponse,
  AIProviderResponseSchema,
} from '@medforge/schemas';
import {ServerProviderConfig} from './config.js';
import {normalizeProviderSdkError} from './errorMapping.js';
import {assertServerRuntime} from './runtimeGuard.js';

export interface AIOrchestratorOptions {
  registry: ProviderRegistry;
  config: ServerProviderConfig;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

const RETRYABLE_TRANSIENT_CATEGORIES = new Set(['rate_limit', 'unavailable', 'timeout']);

async function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return;
  await new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(
        new ProviderError({
          code: 'REQUEST_CANCELLED',
          message: 'Retry backoff was cancelled.',
          category: 'cancelled',
          retryable: false,
        }),
      );
      return;
    }

    const onAbort = () => {
      clearTimeout(timer);
      reject(
        new ProviderError({
          code: 'REQUEST_CANCELLED',
          message: 'Retry backoff was cancelled.',
          category: 'cancelled',
          retryable: false,
        }),
      );
    };

    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);

    signal?.addEventListener('abort', onAbort, {once: true});
  });
}

function combineSignals(
  callerSignal: AbortSignal | undefined,
  timeoutMs: number,
): {signal: AbortSignal; didTimeout: () => boolean; cleanup: () => void} {
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error('Request timeout'));
  }, timeoutMs);

  const onCallerAbort = () => {
    controller.abort(callerSignal?.reason);
  };

  if (callerSignal) {
    if (callerSignal.aborted) {
      clearTimeout(timer);
      controller.abort(callerSignal.reason);
    } else {
      callerSignal.addEventListener('abort', onCallerAbort, {once: true});
    }
  }

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      callerSignal?.removeEventListener('abort', onCallerAbort);
    },
  };
}

/**
 * Server-side AI orchestration service enforcing validation, privacy checks,
 * server output limits, timeout/cancellation, bounded transient retries,
 * and normalized responses.
 */
export class AIOrchestrator {
  private readonly registry: ProviderRegistry;
  private readonly config: ServerProviderConfig;
  private readonly sleep: (ms: number, signal?: AbortSignal) => Promise<void>;

  constructor(options: AIOrchestratorOptions) {
    assertServerRuntime('AIOrchestrator');
    this.registry = options.registry;
    this.config = options.config;
    this.sleep = options.sleep ?? defaultSleep;
  }

  async execute(
    rawRequest: AIProviderRequest,
    options: {signal?: AbortSignal} = {},
  ): Promise<AIProviderResponse> {
    assertServerRuntime('AIOrchestrator.execute');

    const parsed = AIProviderRequestSchema.safeParse(rawRequest);
    if (!parsed.success) {
      throw new ProviderError({
        code: 'INVALID_AI_REQUEST',
        message: 'Request payload failed AIProviderRequest schema validation.',
        category: 'validation',
        retryable: false,
        details: {issueCount: parsed.error.issues.length},
      });
    }

    const request = parsed.data;
    const inputBytes =
      Buffer.byteLength(request.prompt, 'utf8') +
      Buffer.byteLength(request.contextText ?? '', 'utf8');

    if (inputBytes > this.config.maxInputBytes) {
      throw new ProviderError({
        code: 'INPUT_TOO_LARGE',
        message: `Input exceeds server limit of ${this.config.maxInputBytes} bytes.`,
        category: 'validation',
        retryable: false,
        details: {maxInputBytes: this.config.maxInputBytes, inputBytes},
      });
    }

    const phiCheck = detectPotentialPatientIdentifiers(
      `${request.prompt}\n${request.contextText ?? ''}`,
    );
    if (phiCheck.hasPotentialIdentifiers) {
      throw new ProviderError({
        code: 'POTENTIAL_PHI_DETECTED',
        message:
          'Input appears to contain potential patient identifiers and was rejected. Submit de-identified educational content only.',
        category: 'validation',
        retryable: false,
        details: {matchedCategories: phiCheck.matchedCategories},
      });
    }

    const requestedProviderId = request.providerId ?? this.config.defaultProvider;
    if (requestedProviderId !== 'mock' && !this.config.enableLiveAi) {
      throw new ProviderError({
        code: 'LIVE_AI_DISABLED',
        message: `Live AI provider "${requestedProviderId}" cannot execute while ENABLE_LIVE_AI is false.`,
        category: 'configuration',
        retryable: false,
        details: {providerId: requestedProviderId},
      });
    }

    const provider: AIProvider = this.registry.resolve(requestedProviderId);

    if (!provider.identity.isMock && !this.config.enableLiveAi) {
      throw new ProviderError({
        code: 'LIVE_AI_DISABLED',
        message: `Live AI provider "${provider.identity.id}" is disabled.`,
        category: 'configuration',
        retryable: false,
        details: {providerId: provider.identity.id},
      });
    }

    if (!provider.capabilities.supportedTasks.includes(request.task)) {
      throw new ProviderError({
        code: 'UNSUPPORTED_PROVIDER_TASK',
        message: `Provider "${provider.identity.id}" does not support task "${request.task}".`,
        category: 'validation',
        retryable: false,
        details: {providerId: provider.identity.id, task: request.task},
      });
    }

    const clampedMaxTokens =
      request.maxTokens !== undefined
        ? Math.min(request.maxTokens, this.config.maxOutputTokens)
        : this.config.maxOutputTokens;

    const effectiveRequest: AIProviderRequest = {
      ...request,
      maxTokens: clampedMaxTokens,
    };

    const startedAt = Date.now();
    const maxAttempts = provider.identity.isMock ? 1 : this.config.maxRetries + 1;
    let lastError: ProviderError | undefined;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      if (options.signal?.aborted) {
        throw new ProviderError({
          code: 'REQUEST_CANCELLED',
          message: 'Request was cancelled by caller.',
          category: 'cancelled',
          retryable: false,
        });
      }

      const combined = combineSignals(options.signal, this.config.requestTimeoutMs);
      try {
        const response = await provider.execute(effectiveRequest, {signal: combined.signal});
        const validatedResponse = AIProviderResponseSchema.parse({
          ...response,
          durationMs: Math.max(0, Date.now() - startedAt),
        });
        return validatedResponse;
      } catch (err) {
        const normalized = normalizeProviderSdkError(provider.identity.id, err, {
          timedOut: combined.didTimeout(),
        });
        lastError = normalized;

        const canRetry =
          attempt < maxAttempts &&
          normalized.structured.retryable &&
          RETRYABLE_TRANSIENT_CATEGORIES.has(normalized.structured.category);

        if (!canRetry) {
          throw normalized;
        }

        const retryAfterMs =
          normalized.structured.retryAfterSeconds !== undefined
            ? Math.min(normalized.structured.retryAfterSeconds * 1000, 10000)
            : Math.min(250 * 2 ** (attempt - 1), 2000);

        await this.sleep(retryAfterMs, options.signal);
      } finally {
        combined.cleanup();
      }
    }

    throw (
      lastError ??
      new ProviderError({
        code: 'ORCHESTRATION_FAILED',
        message: 'AI orchestration failed without a specific provider error.',
        category: 'internal',
        retryable: false,
      })
    );
  }
}

export function createAIOrchestrator(options: AIOrchestratorOptions): AIOrchestrator {
  return new AIOrchestrator(options);
}
