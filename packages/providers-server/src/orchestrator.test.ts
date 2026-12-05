/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {ProviderError} from '@medforge/providers';
import {describe, expect, it, vi} from 'vitest';
import {
  createAIOrchestrator,
  createServerProviderRegistry,
  describeProviderAvailability,
  loadProviderConfig,
} from './index.js';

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
      OPENAI_API_KEY: 'test-placeholder-only',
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
    expect(sleepSpy).toHaveBeenCalledWith(1000, undefined);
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
      GOOGLE_API_KEY: 'test-placeholder-only',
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
  });
});
