/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {describe, expect, it, vi} from 'vitest';
import {createMockProvider, ProviderError} from './index.js';

describe('@medforge/providers', () => {
  it('exposes deterministic mock identity, capabilities, and credential-free boundaries', () => {
    const provider = createMockProvider();

    expect(provider.identity.isMock).toBe(true);
    expect(provider.capabilities.requiresCredentials).toBe(false);
    expect(provider.capabilities.supportsCancellation).toBe(true);
    expect(provider.configBoundary.credentialEnvVar).toBeNull();
  });

  it('produces deterministic simulated outputs without network requests', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    try {
      const provider = createMockProvider();
      const request = {
        requestId: 'req-demo-1',
        task: 'note-summary' as const,
        prompt: 'Summarize Calot triangle landmarks.',
        topicIds: ['topic-surgery-calot'],
      };

      const res1 = await provider.execute(request);
      const res2 = await provider.execute(request);

      expect(res1).toEqual(res2);
      expect(res1.simulated).toBe(true);
      expect(res1.metadata.educationalUseOnly).toBe(true);
      expect(res1.metadata.clinicallyValidated).toBe(false);
      expect(res1.metadata.contentOrigin).toBe('synthetic');
      expect(res1.outputText).toMatch(/\[SIMULATED MOCK OUTPUT\]/);
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('honors AbortSignal cancellation with a structured ProviderError', async () => {
    const provider = createMockProvider();
    const controller = new AbortController();
    controller.abort();

    await expect(
      provider.execute(
        {
          requestId: 'req-abort-1',
          task: 'study-plan',
          prompt: 'Build sample schedule.',
          topicIds: [],
        },
        {signal: controller.signal},
      ),
    ).rejects.toMatchObject({
      name: 'ProviderError',
      structured: {
        code: 'REQUEST_CANCELLED',
        category: 'cancelled',
        retryable: true,
      },
    });
  });

  it('rejects invalid requests with a validation ProviderError', async () => {
    const provider = createMockProvider();

    await expect(
      provider.execute({
        requestId: '',
        task: 'mentor-guidance',
        prompt: '',
        topicIds: [],
      }),
    ).rejects.toBeInstanceOf(ProviderError);
  });
});
