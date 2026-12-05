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
import {buildEducationalUserPrompt} from './prompts.js';
import {assertServerRuntime} from './runtimeGuard.js';

export interface AIOrchestratorOptions {
  registry: ProviderRegistry;
  config: ServerProviderConfig;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

export interface AIOrchestratorExecuteOptions {
  signal?: AbortSignal;
  /**
   * Invoked when `execute()` settles. `alreadySettled` is true when every launched
   * upstream provider promise has already finished; when false (for instance, when a
   * non-cooperative provider ignored its AbortSignal after a local deadline or abort),
   * `settled` resolves once all in-flight upstream promises settle so callers can hold
   * concurrency slots safely until upstream work stops.
   */
  onUpstreamSettlement?: (settled: Promise<void>, alreadySettled: boolean) => void;
}

// Never automatically retry ambiguous timeouts (`timeout`) because the upstream provider
// may already have processed or billed the attempt.
const RETRYABLE_TRANSIENT_CATEGORIES = new Set(['rate_limit', 'unavailable']);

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

function createBackoffSignal(
  callerSignal: AbortSignal | undefined,
  remainingDeadlineMs: number,
): {signal: AbortSignal; didDeadlineExpire: () => boolean; cleanup: () => void} {
  const controller = new AbortController();
  let deadlineExpired = false;

  const timer = setTimeout(() => {
    deadlineExpired = true;
    controller.abort(new Error('Backoff deadline expired'));
  }, Math.max(0, remainingDeadlineMs));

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
    didDeadlineExpire: () => deadlineExpired,
    cleanup: () => {
      clearTimeout(timer);
      callerSignal?.removeEventListener('abort', onCallerAbort);
    },
  };
}

/**
 * Races an upstream provider attempt against a hard deadline and caller AbortSignal.
 * Late resolutions or rejections from non-cooperative providers are ignored cleanly
 * without producing unhandled promise rejections.
 */
async function executeAttemptWithHardDeadline(
  provider: AIProvider,
  request: AIProviderRequest,
  callerSignal: AbortSignal | undefined,
  remainingMs: number,
  onUpstreamLaunched: (trackedPromise: Promise<void>) => void,
): Promise<AIProviderResponse> {
  if (callerSignal?.aborted) {
    throw new ProviderError({
      code: 'REQUEST_CANCELLED',
      message: 'Request was cancelled by caller.',
      category: 'cancelled',
      retryable: false,
      details: {providerId: provider.identity.id},
    });
  }

  if (remainingMs <= 0) {
    throw new ProviderError({
      code: 'PROVIDER_TIMEOUT',
      message: `Provider "${provider.identity.id}" request exceeded total execution deadline.`,
      category: 'timeout',
      retryable: false,
      details: {providerId: provider.identity.id},
    });
  }

  const attemptController = new AbortController();

  return new Promise<AIProviderResponse>((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const cleanup = () => {
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
      callerSignal?.removeEventListener('abort', onCallerAbort);
    };

    const finishResolve = (value: AIProviderResponse) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(value);
    };

    const finishReject = (err: ProviderError) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const onCallerAbort = () => {
      attemptController.abort(callerSignal?.reason);
      finishReject(
        new ProviderError({
          code: 'REQUEST_CANCELLED',
          message: `Provider "${provider.identity.id}" request was cancelled by caller.`,
          category: 'cancelled',
          retryable: false,
          details: {providerId: provider.identity.id},
        }),
      );
    };

    callerSignal?.addEventListener('abort', onCallerAbort, {once: true});

    timer = setTimeout(() => {
      attemptController.abort(new Error('Request deadline exceeded'));
      finishReject(
        new ProviderError({
          code: 'PROVIDER_TIMEOUT',
          message: `Provider "${provider.identity.id}" request timed out before completion; upstream processing may still have occurred.`,
          category: 'timeout',
          retryable: false,
          details: {providerId: provider.identity.id},
        }),
      );
    }, remainingMs);

    const rawAttempt = Promise.resolve().then(() =>
      provider.execute(request, {signal: attemptController.signal}),
    );

    const tracked = rawAttempt.then(
      (res) => {
        if (!settled) {
          finishResolve(res);
        }
      },
      (err) => {
        if (!settled) {
          finishReject(
            normalizeProviderSdkError(provider.identity.id, err, {
              timedOut: false,
            }),
          );
        }
      },
    );

    onUpstreamLaunched(tracked);
  });
}

/**
 * Server-side AI orchestration service enforcing validation, privacy checks,
 * server output limits, hard total execution deadlines, bounded transient retries,
 * non-cooperative provider isolation, and normalized responses.
 *
 * Note: Local deadline expiration or caller AbortSignal cancellation cannot guarantee
 * termination of remote billable provider processing once an upstream request starts.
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
    options: AIOrchestratorExecuteOptions = {},
  ): Promise<AIProviderResponse> {
    assertServerRuntime('AIOrchestrator.execute');

    const activeUpstreamPromises: Promise<void>[] = [];
    let inFlightUpstreamCount = 0;

    try {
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
      const transmittedUserPrompt = buildEducationalUserPrompt(request);
      const inputBytes = Buffer.byteLength(transmittedUserPrompt, 'utf8');

      if (inputBytes > this.config.maxInputBytes) {
        throw new ProviderError({
          code: 'INPUT_TOO_LARGE',
          message: `Transmitted input exceeds server limit of ${this.config.maxInputBytes} bytes.`,
          category: 'validation',
          retryable: false,
          details: {maxInputBytes: this.config.maxInputBytes, inputBytes},
        });
      }

      const phiCheck = detectPotentialPatientIdentifiers(transmittedUserPrompt);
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
      const deadlineAt = startedAt + this.config.requestTimeoutMs;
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

        const remainingMs = deadlineAt - Date.now();
        if (remainingMs <= 0) {
          throw (
            lastError ??
            new ProviderError({
              code: 'PROVIDER_TIMEOUT',
              message: `Provider "${provider.identity.id}" request exceeded total execution deadline.`,
              category: 'timeout',
              retryable: false,
              details: {providerId: provider.identity.id},
            })
          );
        }

        try {
          const response = await executeAttemptWithHardDeadline(
            provider,
            effectiveRequest,
            options.signal,
            remainingMs,
            (trackedPromise) => {
              inFlightUpstreamCount += 1;
              const accounted = trackedPromise.finally(() => {
                inFlightUpstreamCount = Math.max(0, inFlightUpstreamCount - 1);
              });
              activeUpstreamPromises.push(accounted);
            },
          );

          if (options.signal?.aborted) {
            throw new ProviderError({
              code: 'REQUEST_CANCELLED',
              message: 'Request was cancelled by caller.',
              category: 'cancelled',
              retryable: false,
            });
          }

          return AIProviderResponseSchema.parse({
            ...response,
            durationMs: Math.max(0, Date.now() - startedAt),
          });
        } catch (err) {
          const normalized = normalizeProviderSdkError(provider.identity.id, err);
          lastError = normalized;

          if (options.signal?.aborted || normalized.structured.category === 'cancelled') {
            throw normalized;
          }

          const canRetry =
            attempt < maxAttempts &&
            normalized.structured.retryable &&
            RETRYABLE_TRANSIENT_CATEGORIES.has(normalized.structured.category);

          if (!canRetry) {
            throw normalized;
          }

          const desiredBackoffMs =
            normalized.structured.retryAfterSeconds !== undefined
              ? normalized.structured.retryAfterSeconds * 1000
              : Math.min(250 * 2 ** (attempt - 1), 2000);

          const remainingAfterFailureMs = deadlineAt - Date.now();
          if (desiredBackoffMs >= remainingAfterFailureMs || remainingAfterFailureMs <= 0) {
            throw normalized;
          }

          const backoffSignal = createBackoffSignal(options.signal, remainingAfterFailureMs);
          try {
            await this.sleep(desiredBackoffMs, backoffSignal.signal);
          } catch (sleepErr) {
            if (options.signal?.aborted) {
              throw new ProviderError({
                code: 'REQUEST_CANCELLED',
                message: 'Retry backoff was cancelled by caller.',
                category: 'cancelled',
                retryable: false,
                details: {providerId: provider.identity.id},
              });
            }
            if (backoffSignal.didDeadlineExpire()) {
              throw normalized;
            }
            throw sleepErr;
          } finally {
            backoffSignal.cleanup();
          }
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
    } finally {
      if (options.onUpstreamSettlement) {
        if (inFlightUpstreamCount === 0) {
          options.onUpstreamSettlement(Promise.resolve(), true);
        } else {
          const allSettled = Promise.allSettled(activeUpstreamPromises).then(() => undefined);
          options.onUpstreamSettlement(allSettled, false);
        }
      }
    }
  }
}

export function createAIOrchestrator(options: AIOrchestratorOptions): AIOrchestrator {
  return new AIOrchestrator(options);
}
