/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {randomBytes} from 'node:crypto';
import {ProviderError} from '@medforge/providers';
import {describe, expect, it, vi} from 'vitest';
import {
  createAIOrchestrator,
  createServerProviderRegistry,
  describeProviderAvailability,
  loadProviderConfig,
} from './index.js';

function createEphemeralTestKey(): string {
  return randomBytes(24).toString('hex');
}

const validJsonOutput = JSON.stringify({
  summary: 'Structured educational study plan generated via mocked live adapter.',
  keyPoints: ['Prioritize acute abdomen differentials.'],
  studyQuestions: ['What are the signs of mesenteric ischemia?'],
  cautions: ['Not clinically validated.'],
});

describe('@medforge/providers-server orchestrator & factory', () => {
  it('defaults to mock mode with zero credentials and exposes safe availability metadata', async () => {
    const config = loadProviderConfig({});
    const registry = createServerProviderRegistry(config);
    const orchestrator = createAIOrchestrator({registry, config});

    const availability = describeProviderAvailability(config);
    expect(availability.map((p) => p.id)).toEqual(['mock', 'anthropic', 'gemini', 'openai']);
    expect(availability[0].enabled).toBe(true);
    expect(availability.slice(1).every((p) => p.enabled === false)).toBe(true);

    const res = await orchestrator.execute({
      requestId: 'req-orch-mock-1',
      task: 'mentor-guidance',
      prompt: 'Outline acute cholecystitis revision points.',
      topicIds: [],
    });

    expect(res.executionMode).toBe('mock');
    expect(res.simulated).toBe(true);
    expect(res.providerId).toBe('mock');
  });

  it('rejects live provider requests when ENABLE_LIVE_AI is false without silent fallback', async () => {
    const config = loadProviderConfig({ENABLE_LIVE_AI: 'false'});
    const registry = createServerProviderRegistry(config);
    const orchestrator = createAIOrchestrator({registry, config});

    await expect(
      orchestrator.execute({
        requestId: 'req-disabled-live',
        providerId: 'openai',
        task: 'mentor-guidance',
        prompt: 'Explain acute abdomen.',
        topicIds: [],
      }),
    ).rejects.toMatchObject({
      structured: {code: 'LIVE_AI_DISABLED', category: 'configuration'},
    });
  });

  it('performs bounded retries on transient rate limits respecting Retry-After, and never retries auth errors', async () => {
    const config = loadProviderConfig({
      AI_PROVIDER: 'openai',
      ENABLE_LIVE_AI: 'true',
      OPENAI_API_KEY: createEphemeralTestKey(),
      OPENAI_MODEL: 'gpt-4.1-mini',
      AI_MAX_RETRIES: '2',
    });

    const createMock = vi
      .fn()
      .mockRejectedValueOnce({status: 429, headers: {'retry-after': '1'}})
      .mockResolvedValueOnce({
        output_text: validJsonOutput,
        usage: {input_tokens: 10, output_tokens: 20, total_tokens: 30},
      });

    const sleepSpy = vi.fn().mockResolvedValue(undefined);
    const registry = createServerProviderRegistry(config, {
      openai: {responses: {create: createMock}},
    });
    const orchestrator = createAIOrchestrator({registry, config, sleep: sleepSpy});

    const res = await orchestrator.execute({
      requestId: 'req-retry-1',
      providerId: 'openai',
      task: 'study-plan',
      prompt: 'Plan surgical rotation.',
      topicIds: [],
      maxTokens: 4096,
    });

    expect(createMock).toHaveBeenCalledTimes(2);
    expect(createMock.mock.calls[0][0].max_output_tokens).toBe(config.maxOutputTokens);
    expect(sleepSpy).toHaveBeenCalledWith(1000, expect.any(AbortSignal));
    expect(res.executionMode).toBe('live');

    const authFailMock = vi.fn().mockRejectedValue({status: 401});
    const authRegistry = createServerProviderRegistry(config, {
      openai: {responses: {create: authFailMock}},
    });
    const authOrchestrator = createAIOrchestrator({
      registry: authRegistry,
      config,
      sleep: sleepSpy,
    });

    await expect(
      authOrchestrator.execute({
        requestId: 'req-no-retry-auth',
        providerId: 'openai',
        task: 'study-plan',
        prompt: 'Plan surgical rotation.',
        topicIds: [],
      }),
    ).rejects.toMatchObject({
      structured: {code: 'PROVIDER_AUTHENTICATION_FAILED', category: 'authentication'},
    });
    expect(authFailMock).toHaveBeenCalledTimes(1);
  });

  it('enforces execution timeout and caller AbortSignal cancellation', async () => {
    const config = loadProviderConfig({
      AI_PROVIDER: 'gemini',
      ENABLE_LIVE_AI: 'true',
      GOOGLE_API_KEY: createEphemeralTestKey(),
      GOOGLE_MODEL: 'gemini-2.5-flash',
      AI_REQUEST_TIMEOUT_MS: '1000',
      AI_MAX_RETRIES: '0',
    });

    const slowClient = {
      models: {
        generateContent: vi.fn(
          ({config: reqConfig}: {config?: {abortSignal?: AbortSignal}}) =>
            new Promise<never>((_resolve, reject) => {
              reqConfig?.abortSignal?.addEventListener('abort', () => {
                const abortErr = new Error('Aborted');
                abortErr.name = 'AbortError';
                reject(abortErr);
              });
            }),
        ),
      },
    };

    const registry = createServerProviderRegistry(config, {gemini: slowClient});
    const orchestrator = createAIOrchestrator({registry, config});

    const callerController = new AbortController();
    setTimeout(() => callerController.abort(), 15);

    await expect(
      orchestrator.execute(
        {
          requestId: 'req-cancel-1',
          providerId: 'gemini',
          task: 'mentor-guidance',
          prompt: 'Explain pancreatitis workup.',
          topicIds: [],
        },
        {signal: callerController.signal},
      ),
    ).rejects.toMatchObject({
      structured: {code: 'REQUEST_CANCELLED', category: 'cancelled'},
    });

    vi.useFakeTimers();
    try {
      const timeoutPromise = orchestrator.execute({
        requestId: 'req-timeout-1',
        providerId: 'gemini',
        task: 'mentor-guidance',
        prompt: 'Explain pancreatitis workup.',
        topicIds: [],
      });
      await Promise.all([
        expect(timeoutPromise).rejects.toMatchObject({
          structured: {code: 'PROVIDER_TIMEOUT', category: 'timeout'},
        }),
        vi.advanceTimersByTimeAsync(1050),
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('rejects oversized input and obvious patient identifiers', async () => {
    const config = loadProviderConfig({AI_MAX_INPUT_BYTES: '512'});
    const registry = createServerProviderRegistry(config);
    const orchestrator = createAIOrchestrator({registry, config});

    await expect(
      orchestrator.execute({
        requestId: 'req-big-1',
        task: 'mentor-guidance',
        prompt: 'A'.repeat(600),
        topicIds: [],
      }),
    ).rejects.toMatchObject({
      structured: {code: 'INPUT_TOO_LARGE', category: 'validation'},
    });

    await expect(
      orchestrator.execute({
        requestId: 'req-phi-1',
        task: 'mentor-guidance',
        prompt: 'Patient Name: John Smith DOB: 05/12/1985 MRN: 123456',
        topicIds: [],
      }),
    ).rejects.toBeInstanceOf(ProviderError);

    await expect(
      orchestrator.execute({
        requestId: 'req-phi-topic-1',
        task: 'mentor-guidance',
        prompt: 'Explain acute abdomen management.',
        topicIds: ['mrn-12345678'],
      }),
    ).rejects.toMatchObject({
      structured: {code: 'POTENTIAL_PHI_DETECTED', category: 'validation'},
    });

    await expect(
      orchestrator.execute({
        requestId: 'req-big-context-1',
        task: 'mentor-guidance',
        prompt: 'Explain shock.',
        contextText: 'B'.repeat(500),
        topicIds: [],
      }),
    ).rejects.toMatchObject({
      structured: {code: 'INPUT_TOO_LARGE', category: 'validation'},
    });
  });

  it('enforces a hard deadline on non-cooperative providers, rejects late responses, and tracks upstream settlement', async () => {
    const config = loadProviderConfig({
      AI_PROVIDER: 'openai',
      ENABLE_LIVE_AI: 'true',
      OPENAI_API_KEY: createEphemeralTestKey(),
      OPENAI_MODEL: 'gpt-4.1-mini',
      AI_REQUEST_TIMEOUT_MS: '1000',
    });

    let resolveHung!: (value: {output_text: string}) => void;
    let rejectLate!: (err: unknown) => void;
    let callIdx = 0;

    const nonCooperativeClient = {
      responses: {
        create: vi.fn((_params: unknown) => {
          callIdx += 1;
          if (callIdx === 1) {
            // Deliberately ignores AbortSignal completely and resolves late
            return new Promise<{output_text: string}>((resolve) => {
              resolveHung = resolve;
            });
          }
          // Deliberately ignores AbortSignal and rejects late (must not leak unhandled rejection)
          return new Promise<{output_text: string}>((_resolve, reject) => {
            rejectLate = reject;
          });
        }),
      },
    };

    const registry = createServerProviderRegistry(config, {openai: nonCooperativeClient});
    const orchestrator = createAIOrchestrator({registry, config});

    let settlementPromise: Promise<void> | undefined;
    let wasAlreadySettled: boolean | undefined;

    vi.useFakeTimers();
    try {
      const firstPromise = orchestrator.execute(
        {
          requestId: 'req-noncoop-1',
          providerId: 'openai',
          task: 'mentor-guidance',
          prompt: 'Explain pancreatitis.',
          topicIds: [],
        },
        {
          onUpstreamSettlement: (settled, alreadySettled) => {
            settlementPromise = settled;
            wasAlreadySettled = alreadySettled;
          },
        },
      );

      await Promise.all([
        expect(firstPromise).rejects.toMatchObject({
          structured: {code: 'PROVIDER_TIMEOUT', category: 'timeout', retryable: false},
        }),
        vi.advanceTimersByTimeAsync(1050),
      ]);

      expect(wasAlreadySettled).toBe(false);
      expect(settlementPromise).toBeDefined();

      let finished = false;
      void settlementPromise?.then(() => {
        finished = true;
      });
      await Promise.resolve();
      expect(finished).toBe(false);

      // Late resolution after deadline is discarded cleanly and releases upstream tracking
      resolveHung({output_text: validJsonOutput});
      await settlementPromise;
      expect(finished).toBe(true);

      // Second call starts execution cleanly, then caller aborts; late rejection causes zero unhandled rejections
      const controller = new AbortController();
      const secondPromise = orchestrator.execute(
        {
          requestId: 'req-noncoop-2',
          providerId: 'openai',
          task: 'mentor-guidance',
          prompt: 'Explain biliary colic.',
          topicIds: [],
        },
        {signal: controller.signal},
      );
      await vi.advanceTimersByTimeAsync(10);
      controller.abort();
      await expect(secondPromise).rejects.toMatchObject({
        structured: {code: 'REQUEST_CANCELLED', category: 'cancelled'},
      });
      rejectLate(new Error('Late upstream boom'));
      await vi.advanceTimersByTimeAsync(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('disables live retries by default, never retries timeouts, honors HTTP-date Retry-After, and aborts during backoff', async () => {
    const defaultCfg = loadProviderConfig({
      AI_PROVIDER: 'openai',
      ENABLE_LIVE_AI: 'true',
      OPENAI_API_KEY: createEphemeralTestKey(),
      OPENAI_MODEL: 'gpt-4.1-mini',
    });
    expect(defaultCfg.maxRetries).toBe(0);

    const rateLimitMock = vi.fn().mockRejectedValue({status: 429, headers: {'retry-after': '1'}});
    const defaultRegistry = createServerProviderRegistry(defaultCfg, {
      openai: {responses: {create: rateLimitMock}},
    });
    const defaultOrch = createAIOrchestrator({registry: defaultRegistry, config: defaultCfg});

    await expect(
      defaultOrch.execute({
        requestId: 'req-default-no-retry',
        providerId: 'openai',
        task: 'study-plan',
        prompt: 'Outline surgery rounds.',
        topicIds: [],
      }),
    ).rejects.toMatchObject({
      structured: {code: 'PROVIDER_RATE_LIMITED', retryable: true},
    });
    expect(rateLimitMock).toHaveBeenCalledTimes(1);

    // Timeout (504) is never retried even when AI_MAX_RETRIES=2
    const retryCfg = loadProviderConfig({
      AI_PROVIDER: 'openai',
      ENABLE_LIVE_AI: 'true',
      OPENAI_API_KEY: createEphemeralTestKey(),
      OPENAI_MODEL: 'gpt-4.1-mini',
      AI_REQUEST_TIMEOUT_MS: '1500',
      AI_MAX_RETRIES: '2',
    });
    const timeoutMock = vi.fn().mockRejectedValue({status: 504});
    const timeoutOrch = createAIOrchestrator({
      registry: createServerProviderRegistry(retryCfg, {openai: {responses: {create: timeoutMock}}}),
      config: retryCfg,
    });
    await expect(
      timeoutOrch.execute({
        requestId: 'req-no-retry-timeout',
        providerId: 'openai',
        task: 'study-plan',
        prompt: 'Outline surgery rounds.',
        topicIds: [],
      }),
    ).rejects.toMatchObject({
      structured: {code: 'PROVIDER_TIMEOUT', retryable: false},
    });
    expect(timeoutMock).toHaveBeenCalledTimes(1);

    // Retry-After exceeding remaining deadline stops immediately without premature retry
    const longRetryAfterMock = vi
      .fn()
      .mockRejectedValue({status: 429, headers: {'Retry-After': '5'}});
    const sleepSpy = vi.fn().mockResolvedValue(undefined);
    const deadlineOrch = createAIOrchestrator({
      registry: createServerProviderRegistry(retryCfg, {
        openai: {responses: {create: longRetryAfterMock}},
      }),
      config: retryCfg,
      sleep: sleepSpy,
    });

    await expect(
      deadlineOrch.execute({
        requestId: 'req-retry-exceeds-deadline',
        providerId: 'openai',
        task: 'study-plan',
        prompt: 'Outline surgery rounds.',
        topicIds: [],
      }),
    ).rejects.toMatchObject({
      structured: {
        code: 'PROVIDER_RATE_LIMITED',
        category: 'rate_limit',
        retryable: true,
        retryAfterSeconds: 5,
      },
    });
    expect(longRetryAfterMock).toHaveBeenCalledTimes(1);
    expect(sleepSpy).not.toHaveBeenCalled();

    // HTTP-date Retry-After within deadline + caller cancellation during backoff prevents attempt #2
    const futureDate = new Date(Date.now() + 1000).toUTCString();
    const httpDateMock = vi
      .fn()
      .mockRejectedValueOnce({status: 429, headers: {'Retry-After': futureDate}})
      .mockResolvedValueOnce({output_text: validJsonOutput});
    const cancelDuringBackoff = new AbortController();
    const abortingOrch = createAIOrchestrator({
      registry: createServerProviderRegistry(retryCfg, {
        openai: {responses: {create: httpDateMock}},
      }),
      config: retryCfg,
      sleep: async (_ms, sig) => {
        expect(_ms).toBeGreaterThanOrEqual(0);
        expect(_ms).toBeLessThanOrEqual(1500);
        cancelDuringBackoff.abort();
        if (sig?.aborted) {
          throw new ProviderError({
            code: 'REQUEST_CANCELLED',
            message: 'Cancelled',
            category: 'cancelled',
            retryable: false,
          });
        }
      },
    });

    await expect(
      abortingOrch.execute(
        {
          requestId: 'req-cancel-backoff',
          providerId: 'openai',
          task: 'study-plan',
          prompt: 'Outline surgery rounds.',
          topicIds: [],
        },
        {signal: cancelDuringBackoff.signal},
      ),
    ).rejects.toMatchObject({
      structured: {code: 'REQUEST_CANCELLED', category: 'cancelled'},
    });
    expect(httpDateMock).toHaveBeenCalledTimes(1);
  });

  it('never writes raw educational prompts, context, or provider payloads to console logs', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const config = loadProviderConfig({});
      const orchestrator = createAIOrchestrator({
        registry: createServerProviderRegistry(config),
        config,
      });

      const sensitivePrompt = 'UNIQUE_PROMPT_MARKER_DO_NOT_LOG_98213';
      await orchestrator.execute({
        requestId: 'req-no-log-1',
        task: 'mentor-guidance',
        prompt: sensitivePrompt,
        contextText: 'UNIQUE_CONTEXT_MARKER_77412',
        topicIds: ['topic-cholecystitis'],
      });

      const allLogs = [
        ...logSpy.mock.calls.flat(),
        ...warnSpy.mock.calls.flat(),
        ...errSpy.mock.calls.flat(),
      ].join(' ');
      expect(allLogs).not.toContain(sensitivePrompt);
      expect(allLogs).not.toContain('UNIQUE_CONTEXT_MARKER_77412');
    } finally {
      logSpy.mockRestore();
      warnSpy.mockRestore();
      errSpy.mockRestore();
    }
  });
});
