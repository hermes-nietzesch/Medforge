/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {ProviderError} from '@medforge/providers';
import {describe, expect, it, vi} from 'vitest';
import {
  AnthropicProvider,
  GeminiProvider,
  loadProviderConfig,
  OpenAIProvider,
} from './index.js';

const validJsonOutput = JSON.stringify({
  summary: 'Calot triangle is bounded by cystic duct, common hepatic duct, and liver.',
  keyPoints: ['Critical View of Safety reduces bile duct injury risk.'],
  studyQuestions: ['What structures form Calot triangle?'],
  cautions: ['Educational summary only.'],
});

const sampleRequest = {
  requestId: 'req-adapter-1',
  task: 'note-summary' as const,
  prompt: 'Summarize Calot triangle anatomy.',
  contextText: 'Surgical ward round notes.',
  topicIds: ['topic-surgery-calot'],
  maxTokens: 512,
};

describe('@medforge/providers-server adapters', () => {
  it('maps Anthropic request and normalizes response + usage', async () => {
    const createMock = vi.fn().mockResolvedValue({
      content: [{type: 'text', text: validJsonOutput}],
      usage: {input_tokens: 45, output_tokens: 60},
    });

    const provider = new AnthropicProvider({
      model: 'claude-sonnet-4-5',
      client: {messages: {create: createMock}},
    });

    const res = await provider.execute(sampleRequest);

    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'claude-sonnet-4-5',
        max_tokens: 512,
        messages: [{role: 'user', content: expect.stringContaining('Summarize Calot triangle')}],
      }),
      undefined,
    );
    expect(res.providerId).toBe('anthropic');
    expect(res.executionMode).toBe('live');
    expect(res.simulated).toBe(false);
    expect(res.usage).toEqual({inputTokens: 45, outputTokens: 60, totalTokens: 105});
    expect(res.provenance).toEqual({
      schemaValid: true,
      aiGenerated: true,
      sourceGrounded: false,
      medicallyReviewed: false,
      clinicallyValidated: false,
    });
  });

  it('maps Gemini request and normalizes response + missing usageMetadata safely', async () => {
    const generateContentMock = vi.fn().mockResolvedValue({
      text: `\`\`\`json\n${validJsonOutput}\n\`\`\``,
    });

    const provider = new GeminiProvider({
      model: 'gemini-2.5-flash',
      client: {models: {generateContent: generateContentMock}},
    });

    const res = await provider.execute(sampleRequest);

    expect(generateContentMock).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'gemini-2.5-flash',
        config: expect.objectContaining({
          maxOutputTokens: 512,
          responseMimeType: 'application/json',
        }),
      }),
    );
    expect(res.providerId).toBe('gemini');
    expect(res.executionMode).toBe('live');
    expect(res.usage).toBeUndefined();
    expect(res.structuredContent.keyPoints).toHaveLength(1);
  });

  it('maps OpenAI Responses API request and normalizes response + usage', async () => {
    const responsesCreateMock = vi.fn().mockResolvedValue({
      output_text: validJsonOutput,
      usage: {input_tokens: 30, output_tokens: 50, total_tokens: 80},
    });

    const provider = new OpenAIProvider({
      model: 'gpt-4.1-mini',
      client: {responses: {create: responsesCreateMock}},
    });

    const res = await provider.execute(sampleRequest);

    expect(responsesCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'gpt-4.1-mini',
        max_output_tokens: 512,
        input: expect.stringContaining('Summarize Calot triangle'),
      }),
      undefined,
    );
    expect(res.providerId).toBe('openai');
    expect(res.executionMode).toBe('live');
    expect(res.usage).toEqual({inputTokens: 30, outputTokens: 50, totalTokens: 80});
  });

  it('sanitizes authentication, rate-limit, and unavailability errors without leaking SDK internals', async () => {
    const secretLikeToken = 'sk-test-should-never-appear-in-error';
    const authFailProvider = new AnthropicProvider({
      model: 'claude-sonnet-4-5',
      client: {
        messages: {
          create: vi.fn().mockRejectedValue({
            status: 401,
            message: `Invalid key ${secretLikeToken}`,
          }),
        },
      },
    });

    await expect(authFailProvider.execute(sampleRequest)).rejects.toMatchObject({
      name: 'ProviderError',
      structured: {
        code: 'PROVIDER_AUTHENTICATION_FAILED',
        category: 'authentication',
        retryable: false,
      },
    });

    try {
      await authFailProvider.execute(sampleRequest);
    } catch (err) {
      expect((err as Error).message).not.toContain(secretLikeToken);
    }

    const rateLimitProvider = new OpenAIProvider({
      model: 'gpt-4.1-mini',
      client: {
        responses: {
          create: vi.fn().mockRejectedValue({
            status: 429,
            headers: {'retry-after': '3'},
          }),
        },
      },
    });

    await expect(rateLimitProvider.execute(sampleRequest)).rejects.toMatchObject({
      structured: {
        code: 'PROVIDER_RATE_LIMITED',
        category: 'rate_limit',
        retryable: true,
        retryAfterSeconds: 3,
      },
    });

    const unavailableProvider = new GeminiProvider({
      model: 'gemini-2.5-flash',
      client: {
        models: {
          generateContent: vi.fn().mockRejectedValue({status: 503}),
        },
      },
    });

    await expect(unavailableProvider.execute(sampleRequest)).rejects.toMatchObject({
      structured: {
        code: 'PROVIDER_UNAVAILABLE',
        category: 'unavailable',
        retryable: true,
      },
    });
  });

  it('rejects malformed non-JSON or schema-invalid responses', async () => {
    const badJsonProvider = new OpenAIProvider({
      model: 'gpt-4.1-mini',
      client: {
        responses: {
          create: vi.fn().mockResolvedValue({output_text: 'not valid json'}),
        },
      },
    });

    await expect(badJsonProvider.execute(sampleRequest)).rejects.toMatchObject({
      structured: {code: 'MALFORMED_PROVIDER_RESPONSE', category: 'provider', retryable: false},
    });

    const wrongShapeProvider = new AnthropicProvider({
      model: 'claude-sonnet-4-5',
      client: {
        messages: {
          create: vi.fn().mockResolvedValue({
            content: [{type: 'text', text: JSON.stringify({wrongField: 123})}],
          }),
        },
      },
    });

    await expect(wrongShapeProvider.execute(sampleRequest)).rejects.toMatchObject({
      structured: {
        code: 'INVALID_PROVIDER_OUTPUT_SCHEMA',
        category: 'provider',
        retryable: false,
      },
    });
  });

  it('blocks server-only adapter construction and execution in browser environments', () => {
    const g = globalThis as Record<string, unknown>;
    const hadWindow = Object.prototype.hasOwnProperty.call(g, 'window');
    const prevWindow = g.window;
    g.window = {};
    try {
      expect(
        () =>
          new OpenAIProvider({
            model: 'gpt-4.1-mini',
            client: {responses: {create: vi.fn()}},
          }),
      ).toThrowError(ProviderError);

      expect(() => loadProviderConfig({})).toThrowError(/browser environment/i);
    } finally {
      if (hadWindow) {
        g.window = prevWindow;
      } else {
        delete g.window;
      }
    }
  });

  it('validates config safely when live AI is enabled without credentials or model', () => {
    expect(() =>
      loadProviderConfig({
        AI_PROVIDER: 'anthropic',
        ENABLE_LIVE_AI: 'true',
      }),
    ).toThrowError(ProviderError);

    expect(() =>
      loadProviderConfig({
        ANTHROPIC_MODEL: 'invalid model with spaces',
      }),
    ).toThrowError(/INVALID_MODEL_CONFIGURATION|invalid/i);
  });
});
