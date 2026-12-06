/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {randomBytes} from 'node:crypto';
import {createSyntheticPdfBytes} from '@medforge/knowledge-server';
import {
  AIProviderResponseSchema,
  KnowledgeEnrichmentOutputSchema,
  KnowledgeValidationResultSchema,
  RetrievalResultSchema,
  StructuredErrorSchema,
} from '@medforge/schemas';
import {describe, expect, it, vi} from 'vitest';
import {createApp, InMemoryRateLimiter, loadServerConfig} from './index.js';

function createEphemeralTestToken(): string {
  return randomBytes(24).toString('hex');
}

const validLiveJson = JSON.stringify({
  summary: 'Mocked live educational output.',
  keyPoints: ['Key educational point.'],
  studyQuestions: ['Sample recall question?'],
  cautions: ['Educational only.'],
});

describe('@medforge/api integration tests', () => {
  it('returns prototype health status from GET /health', async () => {
    const app = createApp(loadServerConfig({NODE_ENV: 'test'}));
    const res = await app.request('/health');

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      status: string;
      service: string;
      mode: string;
      timestamp: string;
    };
    expect(body.status).toBe('ok');
    expect(body.service).toBe('@medforge/api');
    expect(body.mode).toBe('prototype');
    expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false);
  });

  it('returns accurate capabilities and safe provider metadata without secrets', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    try {
      const secretKey = createEphemeralTestToken();
      const app = createApp(
        loadServerConfig({
          NODE_ENV: 'test',
          OPENAI_API_KEY: secretKey,
          OPENAI_MODEL: 'gpt-4.1-mini',
        }),
      );

      const capRes = await app.request('/api/v1/capabilities');
      expect(capRes.status).toBe(200);
      const capText = await capRes.text();
      expect(capText).not.toContain(secretKey);
      const capBody = JSON.parse(capText) as {
        status: string;
        educationalUseOnly: boolean;
        clinicallyValidated: boolean;
        liveAiEnabled: boolean;
        frameworkComponents: Array<{name: string}>;
        providers: {liveProvidersConfigured: number; mockProvider: {available: boolean}};
      };
      expect(capBody.status).toBe('prototype');
      expect(capBody.educationalUseOnly).toBe(true);
      expect(capBody.clinicallyValidated).toBe(false);
      expect(capBody.liveAiEnabled).toBe(false);
      expect(capBody.providers.mockProvider.available).toBe(true);
      expect(capBody.frameworkComponents.map((c) => c.name)).toContain(
        '@medforge/providers-server',
      );

      const provRes = await app.request('/api/v1/providers');
      expect(provRes.status).toBe(200);
      const provText = await provRes.text();
      expect(provText).not.toContain(secretKey);
      const provBody = JSON.parse(provText) as {
        providers: Array<{id: string; configured: boolean; enabled: boolean; model: string | null}>;
      };
      expect(provBody.providers.map((p) => p.id)).toEqual([
        'mock',
        'anthropic',
        'gemini',
        'openai',
      ]);
      const openaiInfo = provBody.providers.find((p) => p.id === 'openai');
      expect(openaiInfo).toMatchObject({
        configured: true,
        enabled: false,
        model: 'gpt-4.1-mini',
      });
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('executes mock requests cleanly via POST /api/v1/ai/execute', async () => {
    const app = createApp(loadServerConfig({NODE_ENV: 'test'}));
    const res = await app.request('/api/v1/ai/execute', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        requestId: 'api-mock-1',
        task: 'mentor-guidance',
        prompt: 'Explain the critical view of safety in laparoscopic cholecystectomy.',
        topicIds: [],
      }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    const parsed = AIProviderResponseSchema.parse(body);
    expect(parsed.executionMode).toBe('mock');
    expect(parsed.simulated).toBe(true);
    expect(parsed.providerId).toBe('mock');
  });

  it('rejects live execution when disabled, when server auth is unconfigured, or when unauthorized', async () => {
    const disabledApp = createApp(loadServerConfig({NODE_ENV: 'test', ENABLE_LIVE_AI: 'false'}));
    const disabledRes = await disabledApp.request('/api/v1/ai/execute', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        requestId: 'api-live-disabled',
        providerId: 'openai',
        task: 'mentor-guidance',
        prompt: 'Explain acute appendicitis.',
      }),
    });
    expect(disabledRes.status).toBe(403);

    const noAuthApp = createApp(
      loadServerConfig({
        NODE_ENV: 'test',
        ENABLE_LIVE_AI: 'true',
        OPENAI_API_KEY: createEphemeralTestToken(),
        OPENAI_MODEL: 'gpt-4.1-mini',
      }),
      {
        injectedClients: {
          openai: {responses: {create: vi.fn()}},
        },
      },
    );
    const noAuthRes = await noAuthApp.request('/api/v1/ai/execute', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        requestId: 'api-live-no-auth-cfg',
        providerId: 'openai',
        task: 'mentor-guidance',
        prompt: 'Explain acute appendicitis.',
      }),
    });
    expect(noAuthRes.status).toBe(403);

    const configuredAuthToken = createEphemeralTestToken();
    const wrongAuthToken = createEphemeralTestToken();
    const authApp = createApp(
      loadServerConfig({
        NODE_ENV: 'test',
        ENABLE_LIVE_AI: 'true',
        AI_API_AUTH_TOKEN: configuredAuthToken,
        OPENAI_API_KEY: createEphemeralTestToken(),
        OPENAI_MODEL: 'gpt-4.1-mini',
      }),
      {
        injectedClients: {
          openai: {responses: {create: vi.fn()}},
        },
      },
    );

    const unauthRes = await authApp.request('/api/v1/ai/execute', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${wrongAuthToken}`,
      },
      body: JSON.stringify({
        requestId: 'api-live-unauth',
        providerId: 'openai',
        task: 'mentor-guidance',
        prompt: 'Explain acute appendicitis.',
      }),
    });
    expect(unauthRes.status).toBe(401);
  });

  it('rejects invalid provider, disallowed task, oversized request, and PHI input', async () => {
    const app = createApp(
      loadServerConfig({
        NODE_ENV: 'test',
        AI_ALLOWED_TASKS: 'mentor-guidance',
        AI_MAX_REQUEST_BODY_BYTES: '1024',
      }),
    );

    const badProvider = await app.request('/api/v1/ai/execute', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        requestId: 'bad-prov',
        providerId: 'unknown-vendor',
        task: 'mentor-guidance',
        prompt: 'Explain shock.',
      }),
    });
    expect(badProvider.status).toBe(400);

    const disallowedTask = await app.request('/api/v1/ai/execute', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        requestId: 'bad-task',
        task: 'mcq-generation',
        prompt: 'Generate MCQs.',
      }),
    });
    expect(disallowedTask.status).toBe(403);

    const oversized = await app.request('/api/v1/ai/execute', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        requestId: 'oversized-1',
        task: 'mentor-guidance',
        prompt: 'X'.repeat(1200),
      }),
    });
    expect(oversized.status).toBe(413);

    const phiRes = await app.request('/api/v1/ai/execute', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        requestId: 'phi-1',
        task: 'mentor-guidance',
        prompt: 'Patient Name: Jane Doe MRN: 998877',
      }),
    });
    expect(phiRes.status).toBe(400);
  });

  it('clamps client maxTokens to server ceiling and sanitizes provider errors', async () => {
    const secret = createEphemeralTestToken();
    const authToken = createEphemeralTestToken();
    const createMock = vi.fn().mockResolvedValueOnce({
      content: [{type: 'text', text: validLiveJson}],
      usage: {input_tokens: 15, output_tokens: 25},
    });
    const failMock = vi.fn().mockRejectedValueOnce({
      status: 401,
      message: `Bad credential ${secret}`,
    });

    const app = createApp(
      loadServerConfig({
        NODE_ENV: 'test',
        ENABLE_LIVE_AI: 'true',
        AI_API_AUTH_TOKEN: authToken,
        ANTHROPIC_API_KEY: secret,
        ANTHROPIC_MODEL: 'claude-sonnet-4-5',
        AI_MAX_OUTPUT_TOKENS: '300',
        AI_MAX_RETRIES: '0',
      }),
      {
        injectedClients: {
          anthropic: {
            messages: {
              create: async (...args) => {
                if (createMock.mock.calls.length === 0) {
                  return createMock(...args);
                }
                return failMock(...args);
              },
            },
          },
        },
      },
    );

    const okRes = await app.request('/api/v1/ai/execute', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        requestId: 'clamp-1',
        providerId: 'anthropic',
        task: 'mentor-guidance',
        prompt: 'Review shock classifications.',
        maxTokens: 4000,
      }),
    });
    expect(okRes.status).toBe(200);
    expect(createMock.mock.calls[0][0].max_tokens).toBe(300);

    const errRes = await app.request('/api/v1/ai/execute', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        requestId: 'sanitized-err-1',
        providerId: 'anthropic',
        task: 'mentor-guidance',
        prompt: 'Review shock classifications.',
      }),
    });
    expect(errRes.status).toBe(502);
    const errText = await errRes.text();
    expect(errText).not.toContain(secret);
    const errJson = JSON.parse(errText) as {error: unknown};
    expect(StructuredErrorSchema.safeParse(errJson.error).success).toBe(true);
  });

  it('enforces rate limit regardless of spoofed X-Forwarded-For and enforces live concurrency limit', async () => {
    const rateApp = createApp(
      loadServerConfig({
        NODE_ENV: 'test',
        AI_RATE_LIMIT_MAX_REQUESTS: '2',
        AI_RATE_LIMIT_WINDOW_MS: '60000',
      }),
    );

    const r1 = await rateApp.request('/api/v1/ai/execute', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'X-Forwarded-For': '1.1.1.1'},
      body: JSON.stringify({requestId: 'rl-1', task: 'mentor-guidance', prompt: 'Topic A'}),
    });
    const r2 = await rateApp.request('/api/v1/ai/execute', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'X-Forwarded-For': '2.2.2.2'},
      body: JSON.stringify({requestId: 'rl-2', task: 'mentor-guidance', prompt: 'Topic B'}),
    });
    const r3 = await rateApp.request('/api/v1/ai/execute', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'X-Forwarded-For': '3.3.3.3'},
      body: JSON.stringify({requestId: 'rl-3', task: 'mentor-guidance', prompt: 'Topic C'}),
    });

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(429);

    let releaseFirst!: () => void;
    const firstPending = new Promise<{output_text: string}>((resolve) => {
      releaseFirst = () => resolve({output_text: validLiveJson});
    });

    const concAuthToken = createEphemeralTestToken();
    const concApp = createApp(
      loadServerConfig({
        NODE_ENV: 'test',
        ENABLE_LIVE_AI: 'true',
        AI_API_AUTH_TOKEN: concAuthToken,
        OPENAI_API_KEY: createEphemeralTestToken(),
        OPENAI_MODEL: 'gpt-4.1-mini',
        AI_MAX_CONCURRENT_LIVE_REQUESTS: '1',
      }),
      {
        injectedClients: {
          openai: {
            responses: {
              create: () => firstPending,
            },
          },
        },
      },
    );

    const firstReqPromise = concApp.request('/api/v1/ai/execute', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${concAuthToken}`,
      },
      body: JSON.stringify({
        requestId: 'conc-1',
        providerId: 'openai',
        task: 'mentor-guidance',
        prompt: 'First concurrent request.',
      }),
    });

    await new Promise((r) => setTimeout(r, 15));

    const secondRes = await concApp.request('/api/v1/ai/execute', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${concAuthToken}`,
      },
      body: JSON.stringify({
        requestId: 'conc-2',
        providerId: 'openai',
        task: 'mentor-guidance',
        prompt: 'Second concurrent request.',
      }),
    });
    expect(secondRes.status).toBe(429);

    releaseFirst();
    const firstRes = await firstReqPromise;
    expect(firstRes.status).toBe(200);
  });

  it('returns StructuredError on unknown routes and applies restricted CORS', async () => {
    const app = createApp(
      loadServerConfig({
        NODE_ENV: 'test',
        CORS_ALLOWED_ORIGINS: 'http://localhost:3000',
      }),
    );

    const notFoundRes = await app.request('/api/v1/unknown');
    expect(notFoundRes.status).toBe(404);
    const body = (await notFoundRes.json()) as {error: unknown};
    expect(StructuredErrorSchema.safeParse(body.error).success).toBe(true);

    const allowedRes = await app.request('/health', {
      headers: {Origin: 'http://localhost:3000'},
    });
    expect(allowedRes.headers.get('access-control-allow-origin')).toBe('http://localhost:3000');

    const deniedRes = await app.request('/health', {
      headers: {Origin: 'https://untrusted.example.com'},
    });
    expect(deniedRes.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('rejects invalid server configurations', () => {
    expect(() => loadServerConfig({CORS_ALLOWED_ORIGINS: '*'})).toThrow();
    expect(() => loadServerConfig({PORT: '99999'})).toThrow();
    expect(() => loadServerConfig({AI_API_AUTH_TOKEN: 'short'})).toThrow();
  });

  it('canonicalizes authenticated rate-limit buckets, prevents arbitrary Authorization bucket spoofing, enforces global cap, and prunes expired buckets', async () => {
    // 1. Equivalent Bearer header formatting shares the exact same bucket
    const token = createEphemeralTestToken();
    const providerKey = createEphemeralTestToken();
    let currentTime = 1_000_000;
    const authApp = createApp(
      loadServerConfig({
        NODE_ENV: 'test',
        ENABLE_LIVE_AI: 'true',
        AI_API_AUTH_TOKEN: token,
        OPENAI_API_KEY: providerKey,
        OPENAI_MODEL: 'gpt-4.1-mini',
        AI_RATE_LIMIT_MAX_REQUESTS: '2',
        AI_GLOBAL_RATE_LIMIT_MAX_REQUESTS: '10',
        AI_RATE_LIMIT_WINDOW_MS: '60000',
      }),
      {
        now: () => currentTime,
        injectedClients: {
          openai: {
            responses: {
              create: vi.fn().mockResolvedValue({output_text: validLiveJson}),
            },
          },
        },
      },
    );

    const a1 = await authApp.request('/api/v1/ai/execute', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        Forwarded: 'for=9.9.9.9',
      },
      body: JSON.stringify({requestId: 'canon-1', providerId: 'openai', task: 'mentor-guidance', prompt: 'Q1'}),
    });
    const a2 = await authApp.request('/api/v1/ai/execute', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `bearer   ${token}  `,
        'X-Real-IP': '8.8.8.8',
      },
      body: JSON.stringify({requestId: 'canon-2', providerId: 'openai', task: 'mentor-guidance', prompt: 'Q2'}),
    });
    const a3 = await authApp.request('/api/v1/ai/execute', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `BEARER ${token}`,
      },
      body: JSON.stringify({requestId: 'canon-3', providerId: 'openai', task: 'mentor-guidance', prompt: 'Q3'}),
    });
    expect(a1.status).toBe(200);
    expect(a2.status).toBe(200);
    expect(a3.status).toBe(429);

    // 2. Arbitrary unverified Authorization headers on mock requests NEVER bypass anonymous rate limit
    const mockApp = createApp(
      loadServerConfig({
        NODE_ENV: 'test',
        AI_RATE_LIMIT_MAX_REQUESTS: '2',
        AI_GLOBAL_RATE_LIMIT_MAX_REQUESTS: '20',
      }),
    );
    const m1 = await mockApp.request('/api/v1/ai/execute', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${createEphemeralTestToken()}`},
      body: JSON.stringify({requestId: 'm-1', task: 'mentor-guidance', prompt: 'Topic 1'}),
    });
    const m2 = await mockApp.request('/api/v1/ai/execute', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${createEphemeralTestToken()}`},
      body: JSON.stringify({requestId: 'm-2', task: 'mentor-guidance', prompt: 'Topic 2'}),
    });
    const m3 = await mockApp.request('/api/v1/ai/execute', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${createEphemeralTestToken()}`},
      body: JSON.stringify({requestId: 'm-3', task: 'mentor-guidance', prompt: 'Topic 3'}),
    });
    expect(m1.status).toBe(200);
    expect(m2.status).toBe(200);
    expect(m3.status).toBe(429);

    // 3. Global rate limit ceiling stops requests across separate identities
    const globalApp = createApp(
      loadServerConfig({
        NODE_ENV: 'test',
        ENABLE_LIVE_AI: 'true',
        AI_API_AUTH_TOKEN: token,
        OPENAI_API_KEY: providerKey,
        OPENAI_MODEL: 'gpt-4.1-mini',
        AI_RATE_LIMIT_MAX_REQUESTS: '5',
        AI_GLOBAL_RATE_LIMIT_MAX_REQUESTS: '2',
      }),
      {
        injectedClients: {
          openai: {responses: {create: vi.fn().mockResolvedValue({output_text: validLiveJson})}},
        },
      },
    );
    const g1 = await globalApp.request('/api/v1/ai/execute', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({requestId: 'g-1', task: 'mentor-guidance', prompt: 'Global mock 1'}),
    });
    const g2 = await globalApp.request('/api/v1/ai/execute', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${token}`},
      body: JSON.stringify({requestId: 'g-2', providerId: 'openai', task: 'mentor-guidance', prompt: 'Global live 2'}),
    });
    const g3 = await globalApp.request('/api/v1/ai/execute', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: `Bearer ${token}`},
      body: JSON.stringify({requestId: 'g-3', providerId: 'openai', task: 'mentor-guidance', prompt: 'Global live 3'}),
    });
    expect(g1.status).toBe(200);
    expect(g2.status).toBe(200);
    expect(g3.status).toBe(429);

    // 4. Direct InMemoryRateLimiter bounded buckets & expired bucket pruning
    const boundedLimiter = new InMemoryRateLimiter(5, 1000, 2, 1000);
    expect(boundedLimiter.consume('bucket-a', 0).allowed).toBe(true);
    expect(boundedLimiter.consume('bucket-b', 100).allowed).toBe(true);
    expect(boundedLimiter.getBucketCount()).toBe(2);
    // Rejects new distinct bucket fail-closed when maxBuckets reached with active entries
    expect(boundedLimiter.consume('bucket-c', 200).allowed).toBe(false);
    expect(boundedLimiter.getBucketCount()).toBe(2);
    // After window elapses, expired buckets are pruned automatically
    expect(boundedLimiter.consume('bucket-c', 2000).allowed).toBe(true);
    expect(boundedLimiter.getBucketCount()).toBe(1);
  });

  it('enforces streaming body-size limits, validates Content-Type and Content-Length, and cancels oversized chunked streams early', async () => {
    const app = createApp(
      loadServerConfig({
        NODE_ENV: 'test',
        AI_MAX_REQUEST_BODY_BYTES: '1024',
      }),
    );

    // Missing / wrong Content-Type
    const wrongType = await app.request('/api/v1/ai/execute', {
      method: 'POST',
      headers: {'Content-Type': 'text/plain'},
      body: JSON.stringify({requestId: 'ct-1', task: 'mentor-guidance', prompt: 'Topic'}),
    });
    expect(wrongType.status).toBe(415);

    // Malformed Content-Length
    const badLength = await app.request(
      new Request('http://localhost/api/v1/ai/execute', {
        method: 'POST',
        headers: {'Content-Type': 'application/json', 'Content-Length': 'not-a-number'},
        body: JSON.stringify({requestId: 'cl-1', task: 'mentor-guidance', prompt: 'Topic'}),
      }),
    );
    expect(badLength.status).toBe(400);

    // Oversized declared Content-Length rejects immediately
    const bigDeclared = await app.request(
      new Request('http://localhost/api/v1/ai/execute', {
        method: 'POST',
        headers: {'Content-Type': 'application/json', 'Content-Length': '50000'},
        body: JSON.stringify({requestId: 'cl-2', task: 'mentor-guidance', prompt: 'Topic'}),
      }),
    );
    expect(bigDeclared.status).toBe(413);

    // Misleading small Content-Length header on larger payload is still caught by streaming reader
    const misleadingBody = JSON.stringify({
      requestId: 'cl-mislead',
      task: 'mentor-guidance',
      prompt: 'X'.repeat(1500),
    });
    const misleadingReq = new Request('http://localhost/api/v1/ai/execute', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'Content-Length': '10'},
      body: misleadingBody,
    });
    const misleadingRes = await app.request(misleadingReq);
    expect(misleadingRes.status).toBe(413);

    // Chunked stream without Content-Length is aborted early without reading all 50 chunks
    let pulledChunks = 0;
    const encoder = new TextEncoder();
    const chunkedStream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (pulledChunks >= 50) {
          controller.close();
          return;
        }
        pulledChunks += 1;
        controller.enqueue(encoder.encode('A'.repeat(512)));
      },
    });
    const streamReq = new Request('http://localhost/api/v1/ai/execute', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: chunkedStream,
      duplex: 'half',
    } as RequestInit & {duplex: 'half'});
    const streamRes = await app.request(streamReq);
    expect(streamRes.status).toBe(413);
    expect(pulledChunks).toBeLessThanOrEqual(4);
  });

  it('holds live concurrency slot across non-cooperative timeout until upstream settles and logs zero payloads', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    let resolveHung!: (value: {output_text: string}) => void;
    let callCount = 0;
    const authToken = createEphemeralTestToken();
    const providerKey = createEphemeralTestToken();

    const app = createApp(
      loadServerConfig({
        NODE_ENV: 'test',
        ENABLE_LIVE_AI: 'true',
        AI_API_AUTH_TOKEN: authToken,
        OPENAI_API_KEY: providerKey,
        OPENAI_MODEL: 'gpt-4.1-mini',
        AI_REQUEST_TIMEOUT_MS: '1000',
        AI_MAX_CONCURRENT_LIVE_REQUESTS: '1',
      }),
      {
        injectedClients: {
          openai: {
            responses: {
              create: vi.fn(() => {
                callCount += 1;
                if (callCount === 1) {
                  // Ignores AbortSignal cleanly
                  return new Promise<{output_text: string}>((resolve) => {
                    resolveHung = resolve;
                  });
                }
                return Promise.resolve({output_text: validLiveJson});
              }),
            },
          },
        },
      },
    );

    vi.useFakeTimers();
    try {
      const hungPromise = app.request('/api/v1/ai/execute', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          requestId: 'noncoop-api-1',
          providerId: 'openai',
          task: 'mentor-guidance',
          prompt: 'SECRET_EDUCATIONAL_PROMPT_MARKER',
        }),
      });

      const [, hungRes] = await Promise.all([vi.advanceTimersByTimeAsync(1050), hungPromise]);
      expect(hungRes.status).toBe(504);

      // Concurrency slot must remain held while upstream promise 1 is still unresolved
      const blockedRes = await app.request('/api/v1/ai/execute', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          requestId: 'noncoop-api-2',
          providerId: 'openai',
          task: 'mentor-guidance',
          prompt: 'Explain acute cholangitis.',
        }),
      });
      expect(blockedRes.status).toBe(429);

      // Once hung upstream promise resolves, slot releases and next request succeeds
      resolveHung({output_text: validLiveJson});
      await vi.advanceTimersByTimeAsync(0);

      const recoveredRes = await app.request('/api/v1/ai/execute', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          requestId: 'noncoop-api-3',
          providerId: 'openai',
          task: 'mentor-guidance',
          prompt: 'Explain acute cholangitis.',
        }),
      });
      expect(recoveredRes.status).toBe(200);

      const logOutput = [...logSpy.mock.calls.flat(), ...errSpy.mock.calls.flat()].join(' ');
      expect(logOutput).not.toContain('SECRET_EDUCATIONAL_PROMPT_MARKER');
    } finally {
      vi.useRealTimers();
      logSpy.mockRestore();
      errSpy.mockRestore();
    }
  });

  it('ingests Markdown and synthetic PDFs, retrieves BM25 chunks, validates vs rejects fabricated evidence, and enforces knowledge limits', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const app = createApp(
        loadServerConfig({
          NODE_ENV: 'test',
          AI_MAX_KNOWLEDGE_BODY_BYTES: '65536',
          AI_RATE_LIMIT_MAX_REQUESTS: '30',
          AI_GLOBAL_RATE_LIMIT_MAX_REQUESTS: '60',
        }),
      );

      // 1. Ingest Markdown cleanly
      const mdRes = await app.request('/api/v1/knowledge/ingest', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          fileName: 'cholecystitis.md',
          mimeType: 'text/markdown',
          specialty: 'Surgery',
          contentText:
            '# Acute Cholecystitis\nUNIQUE_SECRET_DOC_MARKER Murphy sign presents with right upper quadrant pain.',
        }),
      });
      expect(mdRes.status).toBe(200);
      const mdJson = (await mdRes.json()) as {
        ingestion: {status: string; document: {id: string}; chunks: Array<{id: string}>};
        knowledgeObject: {claims: Array<{evidenceReferences: Array<{excerpt: string}>}>};
        validation: {valid: boolean; medicallyValidated: boolean};
      };
      expect(mdJson.ingestion.status).toBe('ok');
      expect(mdJson.validation.valid).toBe(true);
      expect(mdJson.validation.medicallyValidated).toBe(false);

      // 2. Ingest base64 synthetic PDF cleanly
      const pdfBytes = createSyntheticPdfBytes([
        'Page one: Gallbladder ultrasound shows wall thickening.',
        'Page two: Cystic duct obstruction triggers biliary inflammation.',
      ]);
      const pdfRes = await app.request('/api/v1/knowledge/ingest', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          fileName: 'biliary.pdf',
          mimeType: 'application/pdf',
          specialty: 'Surgery',
          contentBase64: Buffer.from(pdfBytes).toString('base64'),
          chunkOptions: {maxChunkChars: 100, overlapChars: 0},
        }),
      });
      expect(pdfRes.status).toBe(200);
      const pdfJson = (await pdfRes.json()) as {
        ingestion: {document: {metadata: {pageCount: number}}; chunks: Array<{pageStart: number}>};
      };
      expect(pdfJson.ingestion.document.metadata.pageCount).toBe(2);
      expect(pdfJson.ingestion.chunks.length).toBeGreaterThanOrEqual(2);

      // 3. Reject OCR_REQUIRED scanned PDF and encrypted PDF with 422 structured results
      const ocrBytes = createSyntheticPdfBytes(['ignored'], {imageOnly: true});
      const ocrRes = await app.request('/api/v1/knowledge/ingest', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          fileName: 'scanned.pdf',
          mimeType: 'application/pdf',
          contentBase64: Buffer.from(ocrBytes).toString('base64'),
        }),
      });
      expect(ocrRes.status).toBe(422);
      const ocrJson = (await ocrRes.json()) as {ingestion: {status: string; code: string}};
      expect(ocrJson.ingestion.status).toBe('ocr_required');
      expect(ocrJson.ingestion.code).toBe('OCR_REQUIRED');

      // 4. Reject oversized payload (413) & bad Content-Type (415)
      const wrongTypeRes = await app.request('/api/v1/knowledge/ingest', {
        method: 'POST',
        headers: {'Content-Type': 'text/plain'},
        body: 'raw text',
      });
      expect(wrongTypeRes.status).toBe(415);

      const bigRes = await app.request('/api/v1/knowledge/ingest', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          fileName: 'huge.md',
          contentText: 'X'.repeat(70000),
        }),
      });
      expect(bigRes.status).toBe(413);

      // 5. Retrieve via BM25
      const doc = (mdJson.ingestion as {document: unknown}).document;
      const chunks = (mdJson.ingestion as {chunks: unknown[]}).chunks;
      const retrieveRes = await app.request('/api/v1/knowledge/retrieve', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          documents: [doc],
          chunks,
          query: 'Murphy sign quadrant',
          limit: 3,
        }),
      });
      expect(retrieveRes.status).toBe(200);
      const retrieval = RetrievalResultSchema.parse(await retrieveRes.json());
      expect(retrieval.returnedCount).toBe(1);

      // 6. Validate detects fabricated excerpt cleanly
      const ko = mdJson.knowledgeObject as {
        claims: Array<Record<string, unknown> & {evidenceReferences: Array<Record<string, unknown>>}>;
      };
      const tamperedKo = {
        ...ko,
        claims: [
          {
            ...ko.claims[0],
            evidenceReferences: [
              {
                ...ko.claims[0].evidenceReferences[0],
                excerpt: 'FABRICATED_NONEXISTENT_EXCERPT',
              },
            ],
          },
        ],
      };
      const valRes = await app.request('/api/v1/knowledge/validate', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          knowledgeObject: tamperedKo,
          documents: [doc],
          chunks,
        }),
      });
      expect(valRes.status).toBe(200);
      const valReport = KnowledgeValidationResultSchema.parse(await valRes.json());
      expect(valReport.valid).toBe(false);
      expect(valReport.evidenceVerified).toBe(false);
      expect(valReport.findings.some((f) => f.code === 'EXCERPT_MISMATCH')).toBe(true);

      const logOutput = [...logSpy.mock.calls.flat(), ...errSpy.mock.calls.flat()].join(' ');
      expect(logOutput).not.toContain('UNIQUE_SECRET_DOC_MARKER');
    } finally {
      logSpy.mockRestore();
      errSpy.mockRestore();
    }
  });

  it('supports POST /api/v1/knowledge/enrich (mock & mocked live), enforces source integrity, concurrency limits, and production trust boundary', async () => {
    const authToken = createEphemeralTestToken();
    const providerKey = createEphemeralTestToken();

    const baseApp = createApp(
      loadServerConfig({
        NODE_ENV: 'test',
        ENABLE_LIVE_AI: 'true',
        AI_API_AUTH_TOKEN: authToken,
        OPENAI_API_KEY: providerKey,
        OPENAI_MODEL: 'gpt-4.1-mini',
        AI_RATE_LIMIT_MAX_REQUESTS: '30',
        AI_GLOBAL_RATE_LIMIT_MAX_REQUESTS: '60',
      }),
      {
        injectedClients: {
          openai: {
            responses: {
              create: vi.fn().mockImplementation(async (params) => {
                if (params.input.includes('TRIGGER_MALFORMED_PROPOSAL')) {
                  return {
                    output_text: JSON.stringify({
                      summary: 'Wrong generic object',
                      keyPoints: ['Nope'],
                      studyQuestions: [],
                      cautions: [],
                    }),
                  };
                }
                const ingestedMatch = /chunkId=([^\s]+)/.exec(params.input);
                const docMatch = /documentId=([^\s]+)/.exec(params.input);
                const spanMatch = /span=(\d+)\.\.(\d+)/.exec(params.input);
                const excerpt = 'Murphy sign indicates focal RUQ tenderness.';
                return {
                  output_text: JSON.stringify({
                    summary: 'Mocked live cholecystitis enrichment.',
                    studyObjectives: ['Verify Murphy sign against source document.'],
                    concepts: [
                      {
                        canonicalName: 'Clinical Presentation',
                        category: 'clinical-presentation',
                        aliases: [],
                      },
                    ],
                    claims: [
                      {
                        conceptName: 'Clinical Presentation',
                        category: 'clinical-presentation',
                        claimText: 'Murphy sign causes RUQ tenderness.',
                        proposedEvidence:
                          docMatch && ingestedMatch && spanMatch
                            ? [
                                {
                                  documentId: docMatch[1],
                                  chunkId: ingestedMatch[1],
                                  pageNumber: 1,
                                  pageStart: 1,
                                  pageEnd: 1,
                                  span: {
                                    startOffset: Number(spanMatch[1]) + params.input.split(excerpt)[0].endsWith('## Clinical Presentation\n') ? 24 : 0,
                                    endOffset: Number(spanMatch[2]),
                                    coordinateSystem: 'utf16-document-normalized',
                                  },
                                  excerpt,
                                },
                              ]
                            : [],
                      },
                    ],
                    cautions: ['Educational only.'],
                  }),
                };
              }),
            },
          },
        },
      },
    );

    const ingestRes = await baseApp.request('/api/v1/knowledge/ingest', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        fileName: 'murphy.md',
        specialty: 'Surgery',
        contentText: 'Murphy sign indicates focal RUQ tenderness.',
      }),
    });
    expect(ingestRes.status).toBe(200);
    const {ingestion} = (await ingestRes.json()) as {
      ingestion: {document: Record<string, unknown>; chunks: Array<Record<string, unknown>>};
    };

    // 1. Mock knowledge enrichment endpoint succeeds cleanly without auth
    const mockEnrichRes = await baseApp.request('/api/v1/knowledge/enrich', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        document: ingestion.document,
        chunks: ingestion.chunks,
        providerId: 'mock',
      }),
    });
    expect(mockEnrichRes.status).toBe(200);
    const mockEnriched = KnowledgeEnrichmentOutputSchema.parse(await mockEnrichRes.json());
    expect(mockEnriched.executionMode).toBe('mock');
    expect(mockEnriched.simulated).toBe(true);
    expect(mockEnriched.knowledgeObject.provenance.sourceExtracted).toBe(false);
    expect(mockEnriched.validation.allClaimsEvidenceVerified).toBe(true);

    // 2. Live knowledge enrichment rejects missing auth (401)
    const unauthEnrich = await baseApp.request('/api/v1/knowledge/enrich', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        document: ingestion.document,
        chunks: ingestion.chunks,
        providerId: 'openai',
      }),
    });
    expect(unauthEnrich.status).toBe(401);

    // 3. Authenticated live knowledge enrichment succeeds with verified citation
    const liveEnrichRes = await baseApp.request('/api/v1/knowledge/enrich', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        document: ingestion.document,
        chunks: ingestion.chunks,
        providerId: 'openai',
      }),
    });
    expect(liveEnrichRes.status).toBe(200);
    const liveEnriched = KnowledgeEnrichmentOutputSchema.parse(await liveEnrichRes.json());
    expect(liveEnriched.executionMode).toBe('live');
    expect(liveEnriched.simulated).toBe(false);
    expect(liveEnriched.knowledgeObject.provenance.aiGenerated).toBe(true);
    expect(liveEnriched.knowledgeObject.provenance.sourceExtracted).toBe(false);

    // 4. Malformed live proposal fails loudly with 502 INVALID_KNOWLEDGE_PROPOSAL
    const malformedIngest = await baseApp.request('/api/v1/knowledge/ingest', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        fileName: 'malformed.md',
        contentText: 'TRIGGER_MALFORMED_PROPOSAL note text.',
      }),
    });
    const malformedPayload = (await malformedIngest.json()) as {
      ingestion: {document: Record<string, unknown>; chunks: Array<Record<string, unknown>>};
    };
    const badLiveEnrich = await baseApp.request('/api/v1/knowledge/enrich', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        document: malformedPayload.ingestion.document,
        chunks: malformedPayload.ingestion.chunks,
        providerId: 'openai',
      }),
    });
    expect(badLiveEnrich.status).toBe(502);
    const badLiveBody = (await badLiveEnrich.json()) as {error: {code: string}};
    expect(badLiveBody.error.code).toBe('INVALID_KNOWLEDGE_PROPOSAL');

    // 5. Tampered chunks fail SOURCE_INTEGRITY_ERROR in /retrieve and /enrich
    const tamperedChunk = {...ingestion.chunks[0], text: 'Altered diagnostic fact.'};
    const tamperedRetrieve = await baseApp.request('/api/v1/knowledge/retrieve', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        documents: [ingestion.document],
        chunks: [tamperedChunk],
        query: 'Murphy',
      }),
    });
    expect(tamperedRetrieve.status).toBe(400);
    expect(((await tamperedRetrieve.json()) as {error: {code: string}}).error.code).toBe(
      'SOURCE_INTEGRITY_ERROR',
    );

    const tamperedEnrich = await baseApp.request('/api/v1/knowledge/enrich', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        document: ingestion.document,
        chunks: [tamperedChunk],
        providerId: 'mock',
      }),
    });
    expect(tamperedEnrich.status).toBe(400);
    expect(((await tamperedEnrich.json()) as {error: {code: string}}).error.code).toBe(
      'SOURCE_INTEGRITY_ERROR',
    );

    // 6. Production trust boundary restricts knowledge endpoints without Bearer auth
    const prodApp = createApp(
      loadServerConfig({
        NODE_ENV: 'production',
        AI_API_AUTH_TOKEN: authToken,
      }),
    );
    const blockedProd = await prodApp.request('/api/v1/knowledge/ingest', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({contentText: 'Blocked unauthenticated ingestion.'}),
    });
    expect(blockedProd.status).toBe(403);
    expect(((await blockedProd.json()) as {error: {code: string}}).error.code).toBe(
      'KNOWLEDGE_ENDPOINT_RESTRICTED',
    );

    const allowedProd = await prodApp.request('/api/v1/knowledge/ingest', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({contentText: 'Authenticated educational ingestion note.'}),
    });
    expect(allowedProd.status).toBe(200);

    // 7. Enforces extraction concurrency limit (429 EXTRACTION_CONCURRENCY_LIMIT_EXCEEDED)
    const concIngestApp = createApp(
      loadServerConfig({
        NODE_ENV: 'test',
        KNOWLEDGE_MAX_CONCURRENT_EXTRACTIONS: '1',
        AI_RATE_LIMIT_MAX_REQUESTS: '20',
      }),
    );
    const fivePagePdf = createSyntheticPdfBytes(
      Array.from({length: 5}, (_, idx) => `Page ${idx + 1}: Cholecystitis educational outline.`),
    );
    const pdfPayload = JSON.stringify({
      fileName: 'concurrent.pdf',
      mimeType: 'application/pdf',
      contentBase64: Buffer.from(fivePagePdf).toString('base64'),
    });
    const firstIngestPromise = concIngestApp.request('/api/v1/knowledge/ingest', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: pdfPayload,
    });
    await new Promise((r) => setTimeout(r, 15));
    const secondIngestRes = await concIngestApp.request('/api/v1/knowledge/ingest', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({contentText: 'Overlapping ingestion request.'}),
    });
    expect(secondIngestRes.status).toBe(429);
    expect(secondIngestRes.headers.get('retry-after')).toBe('1');
    const secondIngestBody = (await secondIngestRes.json()) as {ingestion: {code: string}};
    expect(secondIngestBody.ingestion.code).toBe('EXTRACTION_CONCURRENCY_LIMIT_EXCEEDED');

    const firstIngestDone = await firstIngestPromise;
    expect(firstIngestDone.status).toBe(200);
  });

  it('supports Sprint 3 assessment validate, blueprint, generate, attempt key isolation, submit, and examiner evaluation endpoints', async () => {
    const authToken = createEphemeralTestToken();
    const serverExaminerToken = createEphemeralTestToken();
    const serverAuthorToken = createEphemeralTestToken();
    const app = createApp(
      loadServerConfig({
        NODE_ENV: 'test',
        AI_API_AUTH_TOKEN: authToken,
        ASSESSMENT_EXAMINER_TOKEN: serverExaminerToken,
        ASSESSMENT_AUTHOR_TOKEN: serverAuthorToken,
        ENABLE_LIVE_AI: 'true',
        AI_PROVIDER: 'mock',
        OPENAI_API_KEY: createEphemeralTestToken(),
        OPENAI_MODEL: 'gpt-4.1-mini',
        ASSESSMENT_MAX_ACTIVE_ATTEMPTS: '2',
        AI_RATE_LIMIT_MAX_REQUESTS: '50',
        AI_GLOBAL_RATE_LIMIT_MAX_REQUESTS: '100',
      }),
      {
        injectedClients: {
          openai: {
            responses: {
              create: vi.fn().mockImplementation(async (params: {input?: string}) => {
                const text = params.input ?? '';
                const chunkBlockMatch =
                  /\[documentId=([^\s\]]+)\s+documentHash=([a-f0-9]{64})\s+chunkId=([^\s\]]+)[^\]]*span=(\d+)\.\.(\d+)\]\n([\s\S]*?)(?=\n\n\[documentId=|\n<\/UNTRUSTED_SOURCE_DOCUMENT>)/.exec(
                    text,
                  );
                if (text.includes('TRIGGER_BAD_ASSESSMENT')) {
                  return {output_text: JSON.stringify({invalid: true})};
                }
                const excerpt = chunkBlockMatch
                  ? chunkBlockMatch[6]!
                  : 'Murphy sign indicates focal RUQ tenderness.';
                return {
                  output_text: JSON.stringify({
                    items: [
                      {
                        specialty: 'Surgery',
                        topicId: 'biliary',
                        learningObjective: 'Recognize Murphy sign.',
                        intendedDifficulty: 'foundational',
                        cognitiveLevel: 'understand',
                        stem: 'Which bedside sign indicates acute gallbladder tenderness?',
                        options: [
                          {id: 'opt-a', label: 'A', text: 'Murphy sign'},
                          {id: 'opt-b', label: 'B', text: 'Psoas sign'},
                          {id: 'opt-c', label: 'C', text: 'Rovsing sign'},
                        ],
                        correctOptionId: 'opt-a',
                        correctExplanation: 'Grounded in document text.',
                        distractorExplanations: {},
                        evidenceReferences: chunkBlockMatch
                          ? [
                              {
                                documentId: chunkBlockMatch[1],
                                documentHash: chunkBlockMatch[2],
                                chunkId: chunkBlockMatch[3],
                                span: {
                                  startOffset: Number(chunkBlockMatch[4]),
                                  endOffset: Number(chunkBlockMatch[5]),
                                  coordinateSystem: 'utf16-document-normalized',
                                },
                                excerpt,
                              },
                            ]
                          : [],
                      },
                    ],
                    cautions: ['Requires educational review.'],
                  }),
                };
              }),
            },
          },
        },
      },
    );

    // 1. Capabilities include all 7 Sprint 3 assessment routes and metadata
    const capRes = await app.request('/api/v1/capabilities');
    expect(capRes.status).toBe(200);
    const capJson = (await capRes.json()) as {
      endpoints: string[];
      assessment: {supportedItemTypes: string[]; answerKeyIsolation: boolean};
    };
    expect(capJson.endpoints).toContain('POST /api/v1/assessment/attempts');
    expect(capJson.endpoints).toContain('POST /api/v1/assessment/attempts/:id/evaluate');
    expect(capJson.assessment.answerKeyIsolation).toBe(true);

    // 2. Ingest multi-chunk source document for mock + live generation
    const ingestRes = await app.request('/api/v1/knowledge/ingest', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        fileName: 'biliary-assessment.md',
        specialty: 'Surgery',
        chunkOptions: {maxChunkChars: 110, overlapChars: 0},
        contentText: [
          '## Murphy Sign\nMurphy sign indicates focal RUQ tenderness.',
          '## Ultrasound Findings\nGallbladder wall thickening > 3 mm supports acute cholecystitis.',
          '## Critical View\nClearing the hepatocystic triangle reduces bile duct injury risk.',
          '## Operative Timing\nEarly cholecystectomy shortens hospital length of stay.',
        ].join('\n\n'),
      }),
    });
    expect(ingestRes.status).toBe(200);
    const {ingestion} = (await ingestRes.json()) as {
      ingestion: {document: Record<string, unknown>; chunks: Array<Record<string, unknown>>};
    };

    // 3. Mock assessment generation defaults to administered mode with zero answer-key disclosure
    const mockGenRes = await app.request('/api/v1/assessment/generate', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        document: ingestion.document,
        chunks: ingestion.chunks,
        request: {
          itemType: 'mcq',
          count: 1,
          specialty: 'Surgery',
          topicId: 'biliary',
          intendedDifficulty: 'foundational',
          cognitiveLevel: 'understand',
          seed: 'api-test-seed',
          providerId: 'mock',
        },
      }),
    });
    expect(mockGenRes.status).toBe(200);
    const mockGenRaw = await mockGenRes.text();
    expect(mockGenRaw).not.toContain('correctOptionId');
    expect(mockGenRaw).not.toContain('correctExplanation');
    expect(mockGenRaw).not.toContain('distractorExplanations');
    const mockGenBody = JSON.parse(mockGenRaw) as {
      status: string;
      mode: string;
      executionMode: string;
      simulated: boolean;
      draftId: string;
      draftAccessToken: string;
      learnerPreviewItems: Array<Record<string, unknown>>;
    };
    expect(mockGenBody.status).toBe('ok');
    expect(mockGenBody.mode).toBe('administered');
    expect(mockGenBody.executionMode).toBe('mock');
    expect(mockGenBody.simulated).toBe(true);
    expect(mockGenBody.draftId).toMatch(/^draft-/);
    expect(mockGenBody.draftAccessToken).toBeTruthy();
    expect(mockGenBody.learnerPreviewItems).toHaveLength(1);

    // 4. Live assessment generation rejects unauthenticated request (401) and accepts Bearer auth in authoring mode
    const unauthGen = await app.request('/api/v1/assessment/generate', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        mode: 'authoring',
        document: ingestion.document,
        chunks: ingestion.chunks,
        request: {
          itemType: 'mcq',
          count: 1,
          specialty: 'Surgery',
          topicId: 'biliary',
          providerId: 'openai',
        },
      }),
    });
    expect(unauthGen.status).toBe(401);

    const liveGen = await app.request('/api/v1/assessment/generate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
        'X-Author-Token': serverAuthorToken,
      },
      body: JSON.stringify({
        mode: 'authoring',
        document: ingestion.document,
        chunks: ingestion.chunks,
        request: {
          itemType: 'mcq',
          count: 1,
          specialty: 'Surgery',
          topicId: 'biliary',
          providerId: 'openai',
        },
      }),
    });
    expect(liveGen.status).toBe(200);
    const liveBody = (await liveGen.json()) as {
      status: string;
      mode: string;
      executionMode: string;
      securityDisclosure: string;
      items: Array<Record<string, unknown>>;
    };
    expect(liveBody.status).toBe('ok');
    expect(liveBody.mode).toBe('authoring');
    expect(liveBody.executionMode).toBe('live');
    expect(liveBody.securityDisclosure).toMatch(/authoring/i);
    expect(liveBody.items).toHaveLength(1);

    // 5. Validate & blueprint endpoints work deterministically
    const valRes = await app.request('/api/v1/assessment/validate', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        item: liveBody.items[0],
        documents: [ingestion.document],
        chunks: ingestion.chunks,
        requireVerifiedEvidence: true,
      }),
    });
    expect(valRes.status).toBe(200);
    const valBody = (await valRes.json()) as {valid: boolean; evidenceVerified: boolean};
    expect(valBody.valid).toBe(true);
    expect(valBody.evidenceVerified).toBe(true);

    const seqItem = {
      id: 'api-seq-1',
      schemaVersion: '1.0.0',
      itemType: 'seq',
      specialty: 'Surgery',
      topicId: 'biliary',
      learningObjective: 'Describe RUQ ultrasound signs.',
      intendedDifficulty: 'intermediate',
      cognitiveLevel: 'apply',
      maxMarks: 2,
      estimatedMinutes: 4,
      contentOrigin: 'synthetic',
      evidenceVerificationStatus: 'unverified',
      reviewStatus: 'review-required',
      medicallyReviewed: false,
      clinicallyValidated: false,
      prompt: 'List one ultrasound criterion of acute cholecystitis.',
      subquestions: [],
      expectedAnswerOutline: 'Gallbladder wall thickening > 3 mm.',
      markingRubric: {
        id: 'api-rubric-1',
        totalMaxPoints: 2,
        criteria: [{id: 'crit-1', description: 'Wall thickening', maxPoints: 2}],
      },
      evidenceReferences: [],
    };

    const bpRes = await app.request('/api/v1/assessment/blueprint', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        blueprint: {
          id: 'bp-api-1',
          title: 'Mixed Block',
          questionTypeQuotas: {mcq: 1, seq: 1},
          totalItems: 2,
        },
        items: [liveBody.items[0], seqItem],
      }),
    });
    expect(bpRes.status).toBe(200);
    const bpBody = (await bpRes.json()) as {satisfied: boolean; selectedItems: unknown[]};
    expect(bpBody.satisfied).toBe(true);
    expect(bpBody.selectedItems).toHaveLength(2);

    // 6. Server-administered attempt rejects client-supplied items, requires server draft + X-Draft-Token,
    //    never returns examinerAccessToken, isolates answer keys, and enforces examiner-only evaluation
    const clientSuppliedBlocked = await app.request('/api/v1/assessment/attempts', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        mode: 'administered',
        title: 'Client-Supplied Rejected',
        items: [liveBody.items[0], seqItem],
      }),
    });
    expect(clientSuppliedBlocked.status).toBe(400);

    // Create a server-side draft via POST /api/v1/assessment/drafts (requires X-Author-Token)
    const draftCreateRes = await app.request('/api/v1/assessment/drafts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Author-Token': serverAuthorToken,
      },
      body: JSON.stringify({
        title: 'API Isolated Practice Draft',
        items: [liveBody.items[0], seqItem],
        policy: {
          releaseCorrectnessOnSubmit: true,
          releaseExplanationsOnSubmit: true,
          attemptReusePolicy: 'single-use',
        },
      }),
    });
    expect(draftCreateRes.status).toBe(201);
    const draftCreateRaw = await draftCreateRes.text();
    expect(draftCreateRaw).not.toContain('correctOptionId');
    expect(draftCreateRaw).not.toContain('markingRubric');
    const createdDraft = JSON.parse(draftCreateRaw) as {
      draftId: string;
      draftAccessToken: string;
      learnerPreviewItems: Array<Record<string, unknown>>;
    };
    expect(createdDraft.learnerPreviewItems).toHaveLength(2);

    const attemptCreateRes = await app.request('/api/v1/assessment/attempts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Draft-Token': createdDraft.draftAccessToken,
      },
      body: JSON.stringify({
        mode: 'administered',
        draftId: createdDraft.draftId,
        title: 'API Isolated Practice',
      }),
    });
    expect(attemptCreateRes.status).toBe(201);
    const createdText = await attemptCreateRes.text();
    expect(createdText).not.toContain('examinerAccessToken');
    expect(createdText).not.toContain(serverExaminerToken);
    const created = JSON.parse(createdText) as {
      attemptId: string;
      learnerAccessToken: string;
      snapshot: {items: Array<Record<string, unknown>>};
    };
    expect(JSON.stringify(created.snapshot)).not.toContain('correctOptionId');
    expect(JSON.stringify(created.snapshot)).not.toContain('correctExplanation');
    expect(JSON.stringify(created.snapshot)).not.toContain('markingRubric');

    // Pre-submission results blocked for learner, and learner token blocked from ?view=examiner
    const preResults = await app.request(
      `/api/v1/assessment/attempts/${created.attemptId}/results`,
      {headers: {'X-Attempt-Token': created.learnerAccessToken}},
    );
    expect(preResults.status).toBe(400);

    const learnerExaminerViewBlocked = await app.request(
      `/api/v1/assessment/attempts/${created.attemptId}/results?view=examiner`,
      {headers: {'X-Examiner-Token': created.learnerAccessToken}},
    );
    expect(learnerExaminerViewBlocked.status).toBe(403);

    // Submit learner responses
    const submitRes = await app.request(
      `/api/v1/assessment/attempts/${created.attemptId}/submit`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Attempt-Token': created.learnerAccessToken,
        },
        body: JSON.stringify({
          responses: [
            {
              id: 'resp-mcq-1',
              itemType: 'mcq',
              itemId: String(liveBody.items[0]!.id),
              selectedOptionId: 'opt-a',
            },
          ],
        }),
      },
    );
    expect(submitRes.status).toBe(200);
    const submitBody = (await submitRes.json()) as {
      score: {gradingStatus: string; pendingManualGradingCount: number};
      explanationsReleased: boolean;
    };
    expect(submitBody.score.gradingStatus).toBe('partially-graded');
    expect(submitBody.score.pendingManualGradingCount).toBe(1);
    expect(submitBody.explanationsReleased).toBe(true);

    // Learner token rejected on manual evaluation (403 EXAMINER_AUTHORIZATION_REQUIRED)
    const learnerEvalBlocked = await app.request(
      `/api/v1/assessment/attempts/${created.attemptId}/evaluate`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Examiner-Token': created.learnerAccessToken,
        },
        body: JSON.stringify({
          evaluations: [
            {
              itemId: 'api-seq-1',
              itemType: 'seq',
              evaluatorId: 'bad-learner',
              criterionScores: [{criterionId: 'crit-1', awardedPoints: 2}],
            },
          ],
        }),
      },
    );
    expect(learnerEvalBlocked.status).toBe(403);

    // Examiner token accepted on manual evaluation (200)
    const examinerEvalRes = await app.request(
      `/api/v1/assessment/attempts/${created.attemptId}/evaluate`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Examiner-Token': serverExaminerToken,
        },
        body: JSON.stringify({
          evaluations: [
            {
              itemId: 'api-seq-1',
              itemType: 'seq',
              evaluatorId: 'faculty-examiner',
              criterionScores: [{criterionId: 'crit-1', awardedPoints: 2}],
            },
          ],
        }),
      },
    );
    expect(examinerEvalRes.status).toBe(200);
    const evalBody = (await examinerEvalRes.json()) as {
      score: {gradingStatus: string; marksAwarded: number; totalMarksAvailable: number};
    };
    expect(evalBody.score.gradingStatus).toBe('complete');
    expect(evalBody.score.marksAwarded).toBe(3);

    // Overwriting an existing evaluation without revision metadata fails closed (400),
    // and succeeds with explicit revision.reason
    const silentOverwriteRes = await app.request(
      `/api/v1/assessment/attempts/${created.attemptId}/evaluate`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Examiner-Token': serverExaminerToken,
        },
        body: JSON.stringify({
          evaluations: [
            {
              itemId: 'api-seq-1',
              itemType: 'seq',
              evaluatorId: 'faculty-examiner',
              criterionScores: [{criterionId: 'crit-1', awardedPoints: 1}],
            },
          ],
        }),
      },
    );
    expect(silentOverwriteRes.status).toBe(400);

    const revisedEvalRes = await app.request(
      `/api/v1/assessment/attempts/${created.attemptId}/evaluate`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Examiner-Token': serverExaminerToken,
        },
        body: JSON.stringify({
          evaluations: [
            {
              itemId: 'api-seq-1',
              itemType: 'seq',
              evaluatorId: 'faculty-examiner',
              criterionScores: [{criterionId: 'crit-1', awardedPoints: 1}],
              revision: {reason: 'Re-graded after rubric calibration review.'},
            },
          ],
        }),
      },
    );
    expect(revisedEvalRes.status).toBe(200);

    // Reusing the already-consumed single-use draft token fails with 409 DRAFT_AUTHORIZATION_ALREADY_USED
    const reuseBlocked = await app.request('/api/v1/assessment/attempts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Draft-Token': createdDraft.draftAccessToken,
      },
      body: JSON.stringify({mode: 'administered', draftId: createdDraft.draftId}),
    });
    expect(reuseBlocked.status).toBe(409);

    // Issue additional single-use attempt authorizations via X-Author-Token
    const auth2Res = await app.request(
      `/api/v1/assessment/drafts/${createdDraft.draftId}/authorizations`,
      {
        method: 'POST',
        headers: {'Content-Type': 'application/json', 'X-Author-Token': serverAuthorToken},
        body: JSON.stringify({}),
      },
    );
    expect(auth2Res.status).toBe(201);
    const auth2 = (await auth2Res.json()) as {draftAccessToken: string};

    const secondAttempt = await app.request('/api/v1/assessment/attempts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Draft-Token': auth2.draftAccessToken,
      },
      body: JSON.stringify({mode: 'administered', draftId: createdDraft.draftId}),
    });
    expect(secondAttempt.status).toBe(201);

    // Capacity exceeded (429) once active limit (2) reached
    const auth3Res = await app.request(
      `/api/v1/assessment/drafts/${createdDraft.draftId}/authorizations`,
      {
        method: 'POST',
        headers: {'Content-Type': 'application/json', 'X-Author-Token': serverAuthorToken},
        body: JSON.stringify({}),
      },
    );
    expect(auth3Res.status).toBe(201);
    const auth3 = (await auth3Res.json()) as {draftAccessToken: string};

    const thirdAttempt = await app.request('/api/v1/assessment/attempts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Draft-Token': auth3.draftAccessToken,
      },
      body: JSON.stringify({mode: 'administered', draftId: createdDraft.draftId}),
    });
    expect(thirdAttempt.status).toBe(429);
  });

  it('enforces server-controlled draft policies, fail-closed authoring auth before AI calls, and practice mode separation', async () => {
    const authToken = createEphemeralTestToken();
    const authorToken = createEphemeralTestToken();
    const openaiCreateSpy = vi.fn();

    // 1. Unconfigured ASSESSMENT_AUTHOR_TOKEN fails closed on privileged draft registration and privileged live generation
    const unconfiguredApp = createApp(
      loadServerConfig({
        NODE_ENV: 'test',
        AI_API_AUTH_TOKEN: authToken,
        ENABLE_LIVE_AI: 'true',
        OPENAI_API_KEY: createEphemeralTestToken(),
      }),
      {injectedClients: {openai: {responses: {create: openaiCreateSpy}}}},
    );

    const sampleMcq = {
      id: 'mcq-policy-1',
      schemaVersion: '1.0.0',
      itemType: 'mcq',
      specialty: 'Surgery',
      topicId: 'biliary',
      learningObjective: 'Identify Murphy sign.',
      intendedDifficulty: 'foundational',
      cognitiveLevel: 'remember',
      maxMarks: 1,
      estimatedMinutes: 1.5,
      contentOrigin: 'synthetic',
      evidenceVerificationStatus: 'unverified',
      reviewStatus: 'review-required',
      medicallyReviewed: false,
      clinicallyValidated: false,
      stem: 'Which sign indicates focal RUQ tenderness?',
      options: [
        {id: 'opt-a', label: 'A', text: 'Murphy sign'},
        {id: 'opt-b', label: 'B', text: 'Psoas sign'},
        {id: 'opt-c', label: 'C', text: 'Rovsing sign'},
      ],
      correctOptionId: 'opt-a',
      correctExplanation: 'Murphy sign indicates focal RUQ tenderness.',
      distractorExplanations: {},
      evidenceReferences: [],
    };

    const unconfiguredDraftRes = await unconfiguredApp.request('/api/v1/assessment/drafts', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({items: [sampleMcq]}),
    });
    expect(unconfiguredDraftRes.status).toBe(403);
    expect(((await unconfiguredDraftRes.json()) as {error: {code: string}}).error.code).toBe(
      'AUTHOR_AUTHORIZATION_NOT_CONFIGURED',
    );

    // Author check runs BEFORE expensive/billable AI orchestrator execution (0 calls to openaiCreateSpy)
    const ingestRes = await unconfiguredApp.request('/api/v1/knowledge/ingest', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        fileName: 'policy-hardening.md',
        specialty: 'Surgery',
        chunkOptions: {maxChunkChars: 110, overlapChars: 0},
        contentText: [
          '## Concept 1\nMurphy sign indicates focal RUQ tenderness.',
          '## Concept 2\nGallbladder wall thickening > 3 mm supports acute cholecystitis.',
          '## Concept 3\nClearing the hepatocystic triangle reduces bile duct injury risk.',
          '## Concept 4\nEarly cholecystectomy shortens hospital length of stay.',
        ].join('\n\n'),
      }),
    });
    const {ingestion} = (await ingestRes.json()) as {
      ingestion: {document: Record<string, unknown>; chunks: Array<Record<string, unknown>>};
    };

    const blockedLiveGen = await unconfiguredApp.request('/api/v1/assessment/generate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        mode: 'administered',
        document: ingestion.document,
        chunks: ingestion.chunks,
        request: {
          itemType: 'mcq',
          count: 1,
          specialty: 'Surgery',
          topicId: 'biliary',
          providerId: 'openai',
        },
      }),
    });
    expect(blockedLiveGen.status).toBe(403);
    expect(((await blockedLiveGen.json()) as {error: {code: string}}).error.code).toBe(
      'AUTHOR_AUTHORIZATION_NOT_CONFIGURED',
    );
    expect(openaiCreateSpy).not.toHaveBeenCalled();

    // Open local mock self-study authoring remains credential-free when ASSESSMENT_AUTHOR_TOKEN is unset
    const localSelfStudyGen = await unconfiguredApp.request('/api/v1/assessment/generate', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        mode: 'authoring',
        document: ingestion.document,
        chunks: ingestion.chunks,
        request: {
          itemType: 'mcq',
          count: 1,
          specialty: 'Surgery',
          topicId: 'biliary',
          providerId: 'mock',
        },
      }),
    });
    expect(localSelfStudyGen.status).toBe(200);
    const selfStudyBody = (await localSelfStudyGen.json()) as {authorizationScope: string};
    expect(selfStudyBody.authorizationScope).toBe('open-local-self-study');

    // 2. Configured ASSESSMENT_AUTHOR_TOKEN enforces policy immutability & blocks learner tampering
    const configuredApp = createApp(
      loadServerConfig({
        NODE_ENV: 'test',
        ASSESSMENT_AUTHOR_TOKEN: authorToken,
        ASSESSMENT_MAX_ACTIVE_ATTEMPTS: '10',
      }),
    );

    const draftRes = await configuredApp.request('/api/v1/assessment/drafts', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'X-Author-Token': authorToken},
      body: JSON.stringify({
        title: 'Strict Policy Assessment',
        items: [sampleMcq],
        policy: {
          releaseCorrectnessOnSubmit: false,
          releaseExplanationsOnSubmit: false,
          releaseAggregateScoreWhenCorrectnessWithheld: false,
          attemptReusePolicy: 'single-use',
        },
      }),
    });
    expect(draftRes.status).toBe(201);
    const strictDraft = (await draftRes.json()) as {draftId: string; draftAccessToken: string};

    // Learner attempting to tamper with releaseExplanationsOnSubmit or negativeMarking is rejected (400)
    const tamperRes = await configuredApp.request('/api/v1/assessment/attempts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Draft-Token': strictDraft.draftAccessToken,
      },
      body: JSON.stringify({
        mode: 'administered',
        draftId: strictDraft.draftId,
        releaseExplanationsOnSubmit: true,
        negativeMarking: {enabled: false, incorrectPenaltyRatio: 0, floorItemScoreAtZero: true},
      }),
    });
    expect(tamperRes.status).toBe(400);

    // Practice mode permits configurable policies and unrestricted repetition
    const practice1 = await configuredApp.request('/api/v1/assessment/attempts', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        mode: 'practice',
        items: [sampleMcq],
        releaseCorrectnessOnSubmit: true,
        releaseExplanationsOnSubmit: true,
      }),
    });
    expect(practice1.status).toBe(201);

    const practice2 = await configuredApp.request('/api/v1/assessment/attempts', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        mode: 'practice',
        items: [sampleMcq],
        releaseCorrectnessOnSubmit: false,
        releaseExplanationsOnSubmit: false,
      }),
    });
    expect(practice2.status).toBe(201);
  });

  it('blocks cross-mode draft authorization bypass, preserves atomic consumption, and supports practice drafts + authorized re-issuance', async () => {
    let clockMs = 1_765_003_000_000;
    const authorToken = createEphemeralTestToken();
    const app = createApp(
      loadServerConfig({
        NODE_ENV: 'test',
        ASSESSMENT_AUTHOR_TOKEN: authorToken,
        ASSESSMENT_MAX_ACTIVE_ATTEMPTS: '1',
        ASSESSMENT_ATTEMPT_TTL_MS: '10000',
        ASSESSMENT_DRAFT_TTL_MS: '60000',
      }),
      {now: () => clockMs},
    );

    const protectedMcq = {
      id: 'mcq-xmode-api-1',
      schemaVersion: '1.0.0',
      itemType: 'mcq',
      specialty: 'Surgery',
      topicId: 'biliary',
      learningObjective: 'Identify Murphy sign.',
      intendedDifficulty: 'foundational',
      cognitiveLevel: 'remember',
      maxMarks: 1,
      estimatedMinutes: 1.5,
      contentOrigin: 'synthetic',
      evidenceVerificationStatus: 'unverified',
      reviewStatus: 'review-required',
      medicallyReviewed: false,
      clinicallyValidated: false,
      stem: 'Which sign indicates focal RUQ tenderness?',
      options: [
        {id: 'opt-a', label: 'A', text: 'Murphy sign'},
        {id: 'opt-b', label: 'B', text: 'Psoas sign'},
        {id: 'opt-c', label: 'C', text: 'Rovsing sign'},
      ],
      correctOptionId: 'opt-a',
      correctExplanation: 'SECRET_CROSS_MODE_ANSWER_KEY_TEXT',
      distractorExplanations: {},
      evidenceReferences: [],
    };

    const adminDraftRes = await app.request('/api/v1/assessment/drafts', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'X-Author-Token': authorToken},
      body: JSON.stringify({
        title: 'Protected Administered Exam',
        items: [protectedMcq],
        permittedWorkflow: 'administered',
        policy: {
          releaseCorrectnessOnSubmit: false,
          releaseExplanationsOnSubmit: false,
          releaseAggregateScoreWhenCorrectnessWithheld: false,
          attemptReusePolicy: 'single-use',
        },
      }),
    });
    expect(adminDraftRes.status).toBe(201);
    const adminDraft = (await adminDraftRes.json()) as {
      draftId: string;
      draftAccessToken: string;
    };

    // Regression 1 & 6: Administered draft token CANNOT create a practice attempt; zero answer keys leaked
    const crossModeAttemptRes = await app.request('/api/v1/assessment/attempts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Draft-Token': adminDraft.draftAccessToken,
      },
      body: JSON.stringify({
        mode: 'practice',
        draftId: adminDraft.draftId,
        releaseCorrectnessOnSubmit: true,
        releaseExplanationsOnSubmit: true,
      }),
    });
    expect(crossModeAttemptRes.status).toBe(403);
    const crossModeRaw = await crossModeAttemptRes.text();
    expect(crossModeRaw).not.toContain('correctOptionId');
    expect(crossModeRaw).not.toContain('SECRET_CROSS_MODE_ANSWER_KEY_TEXT');
    expect((JSON.parse(crossModeRaw) as {error: {code: string}}).error.code).toBe(
      'DRAFT_WORKFLOW_MISMATCH',
    );

    // Start the single permitted administered attempt (consumes adminDraft.draftAccessToken)
    const adminAttemptRes = await app.request('/api/v1/assessment/attempts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Draft-Token': adminDraft.draftAccessToken,
      },
      body: JSON.stringify({mode: 'administered', draftId: adminDraft.draftId}),
    });
    expect(adminAttemptRes.status).toBe(201);

    // Regression 2 & 6: Consumed administered token CANNOT be reused via practice OR administered workflows
    const consumedCrossModeRes = await app.request('/api/v1/assessment/attempts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Draft-Token': adminDraft.draftAccessToken,
      },
      body: JSON.stringify({mode: 'practice', draftId: adminDraft.draftId}),
    });
    expect(consumedCrossModeRes.status).toBe(403);
    const consumedCrossRaw = await consumedCrossModeRes.text();
    expect(consumedCrossRaw).not.toContain('SECRET_CROSS_MODE_ANSWER_KEY_TEXT');

    const consumedAdminRes = await app.request('/api/v1/assessment/attempts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Draft-Token': adminDraft.draftAccessToken,
      },
      body: JSON.stringify({mode: 'administered', draftId: adminDraft.draftId}),
    });
    expect(consumedAdminRes.status).toBe(409);

    // Regression 3 & 5: Authorized re-issuance works, and failed creation (429 capacity=1) does NOT consume the token
    const reissuedRes = await app.request(
      `/api/v1/assessment/drafts/${adminDraft.draftId}/authorizations`,
      {
        method: 'POST',
        headers: {'Content-Type': 'application/json', 'X-Author-Token': authorToken},
        body: JSON.stringify({}),
      },
    );
    expect(reissuedRes.status).toBe(201);
    const reissued = (await reissuedRes.json()) as {draftAccessToken: string};

    const capacityBlockedRes = await app.request('/api/v1/assessment/attempts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Draft-Token': reissued.draftAccessToken,
      },
      body: JSON.stringify({mode: 'administered', draftId: adminDraft.draftId}),
    });
    expect(capacityBlockedRes.status).toBe(429);

    // Advance clock past attempt TTL (10s) to free capacity; previously-failed token MUST still succeed
    clockMs += 11_000;
    const retriedAfterCapacityRes = await app.request('/api/v1/assessment/attempts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Draft-Token': reissued.draftAccessToken,
      },
      body: JSON.stringify({mode: 'administered', draftId: adminDraft.draftId}),
    });
    expect(retriedAfterCapacityRes.status).toBe(201);

    // Regression 4: Practice-specific drafts and ordinary practice repetition remain functional
    clockMs += 11_000;
    const practiceDraftRes = await app.request('/api/v1/assessment/drafts', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'X-Author-Token': authorToken},
      body: JSON.stringify({
        title: 'Practice-Specific Draft',
        items: [protectedMcq],
        permittedWorkflow: 'practice',
      }),
    });
    expect(practiceDraftRes.status).toBe(201);
    const practiceDraft = (await practiceDraftRes.json()) as {
      draftId: string;
      draftAccessToken: string;
    };

    const pAttempt1 = await app.request('/api/v1/assessment/attempts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Draft-Token': practiceDraft.draftAccessToken,
      },
      body: JSON.stringify({mode: 'practice', draftId: practiceDraft.draftId}),
    });
    expect(pAttempt1.status).toBe(201);

    clockMs += 11_000;
    const pAttempt2 = await app.request('/api/v1/assessment/attempts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Draft-Token': practiceDraft.draftAccessToken,
      },
      body: JSON.stringify({mode: 'practice', draftId: practiceDraft.draftId}),
    });
    expect(pAttempt2.status).toBe(201);
  });

  it('fails closed on examiner endpoints when ASSESSMENT_EXAMINER_TOKEN is unconfigured', async () => {
    const app = createApp(loadServerConfig({NODE_ENV: 'test'}));
    const ingestRes = await app.request('/api/v1/knowledge/ingest', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        fileName: 'fail-closed-examiner.md',
        specialty: 'Surgery',
        chunkOptions: {maxChunkChars: 110, overlapChars: 0},
        contentText: [
          '## Concept 1\nMurphy sign indicates focal RUQ tenderness.',
          '## Concept 2\nGallbladder wall thickening > 3 mm supports acute cholecystitis.',
          '## Concept 3\nClearing the hepatocystic triangle reduces bile duct injury risk.',
          '## Concept 4\nEarly cholecystectomy shortens hospital length of stay.',
        ].join('\n\n'),
      }),
    });
    const {ingestion} = (await ingestRes.json()) as {
      ingestion: {document: Record<string, unknown>; chunks: Array<Record<string, unknown>>};
    };
    const genRes = await app.request('/api/v1/assessment/generate', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        document: ingestion.document,
        chunks: ingestion.chunks,
        request: {
          itemType: 'mcq',
          count: 1,
          specialty: 'Surgery',
          topicId: 'biliary',
          providerId: 'mock',
        },
      }),
    });
    const genBody = (await genRes.json()) as {draftId: string; draftAccessToken: string};
    const attemptRes = await app.request('/api/v1/assessment/attempts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Draft-Token': genBody.draftAccessToken,
      },
      body: JSON.stringify({mode: 'administered', draftId: genBody.draftId}),
    });
    const created = (await attemptRes.json()) as {attemptId: string; learnerAccessToken: string};

    const randomAttemptToken = randomBytes(24).toString('hex');
    const unconfiguredExaminerView = await app.request(
      `/api/v1/assessment/attempts/${created.attemptId}/results?view=examiner`,
      {headers: {'X-Examiner-Token': randomAttemptToken}},
    );
    expect(unconfiguredExaminerView.status).toBe(403);
    const unconfViewBody = (await unconfiguredExaminerView.json()) as {error: {code: string}};
    expect(unconfViewBody.error.code).toBe('EXAMINER_AUTHORIZATION_NOT_CONFIGURED');

    const unconfiguredEval = await app.request(
      `/api/v1/assessment/attempts/${created.attemptId}/evaluate`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Examiner-Token': randomAttemptToken,
        },
        body: JSON.stringify({evaluations: []}),
      },
    );
    expect(unconfiguredEval.status).toBe(403);
    const unconfEvalBody = (await unconfiguredEval.json()) as {error: {code: string}};
    expect(unconfEvalBody.error.code).toBe('EXAMINER_AUTHORIZATION_NOT_CONFIGURED');
  });

  it('supports Sprint 4 adaptive learner lifecycle, trusted server-side evidence ingestion, forged score rejection, cross-learner isolation, reviews, recommendations, study plans, and deletion', async () => {
    const authorToken = createEphemeralTestToken();
    const app = createApp(
      loadServerConfig({
        NODE_ENV: 'test',
        ASSESSMENT_AUTHOR_TOKEN: authorToken,
        ADAPTIVE_MAX_ACTIVE_LEARNERS: '2',
      }),
    );

    const createL1 = await app.request('/api/v1/adaptive/learners', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        displayLabel: 'Learner Alpha',
        targetSpecialties: ['Cardiology'],
        preferences: {dailyAvailableMinutes: 60},
        initialTopics: [
          {topicId: 'cardiac-anatomy', specialty: 'Cardiology'},
          {topicId: 'hf-management', specialty: 'Cardiology'},
        ],
      }),
    });
    expect(createL1.status).toBe(201);
    const l1 = (await createL1.json()) as {
      learnerId: string;
      learnerAccessToken: string;
      state: {topicStates: Record<string, {estimatedMastery: number | null}>};
    };
    expect(l1.state.topicStates['hf-management']!.estimatedMastery).toBeNull();

    const createL2 = await app.request('/api/v1/adaptive/learners', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({displayLabel: 'Learner Beta'}),
    });
    expect(createL2.status).toBe(201);
    const l2 = (await createL2.json()) as {learnerId: string; learnerAccessToken: string};

    const createL3 = await app.request('/api/v1/adaptive/learners', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({displayLabel: 'Learner Gamma'}),
    });
    expect(createL3.status).toBe(429);

    const crossRead = await app.request(`/api/v1/adaptive/learners/${l1.learnerId}/state`, {
      headers: {'X-Learner-Token': l2.learnerAccessToken},
    });
    expect(crossRead.status).toBe(401);

    const forgedReq = await app.request(
      `/api/v1/adaptive/learners/${l1.learnerId}/assessment-evidence`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Learner-Token': l1.learnerAccessToken,
        },
        body: JSON.stringify({attemptId: 'att-fake', forgedScore: 100}),
      },
    );
    expect(forgedReq.status).toBe(400);

    const mcq = {
      id: 'mcq-adapt-api-1',
      schemaVersion: '1.0.0',
      itemType: 'mcq',
      specialty: 'Cardiology',
      topicId: 'cardiac-anatomy',
      conceptIds: ['concept-valves'],
      learningObjective: 'Identify mitral valve.',
      intendedDifficulty: 'foundational',
      cognitiveLevel: 'remember',
      maxMarks: 1,
      estimatedMinutes: 2,
      contentOrigin: 'synthetic',
      evidenceVerificationStatus: 'unverified',
      reviewStatus: 'review-required',
      medicallyReviewed: false,
      clinicallyValidated: false,
      stem: 'Which valve separates LA and LV?',
      options: [
        {id: 'opt-a', label: 'A', text: 'Mitral valve'},
        {id: 'opt-b', label: 'B', text: 'Tricuspid valve'},
        {id: 'opt-c', label: 'C', text: 'Aortic valve'},
      ],
      correctOptionId: 'opt-a',
      correctExplanation: 'SECRET_ADAPTIVE_EXPLANATION',
      distractorExplanations: {},
      evidenceReferences: [],
    };
    const draftRes = await app.request('/api/v1/assessment/drafts', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'X-Author-Token': authorToken},
      body: JSON.stringify({items: [mcq]}),
    });
    const draft = (await draftRes.json()) as {draftId: string; draftAccessToken: string};
    const attRes = await app.request('/api/v1/assessment/attempts', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'X-Draft-Token': draft.draftAccessToken},
      body: JSON.stringify({mode: 'administered', draftId: draft.draftId}),
    });
    const att = (await attRes.json()) as {attemptId: string; learnerAccessToken: string};
    await app.request(`/api/v1/assessment/attempts/${att.attemptId}/submit`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'X-Attempt-Token': att.learnerAccessToken},
      body: JSON.stringify({
        responses: [{id: 'r-1', itemType: 'mcq', itemId: mcq.id, selectedOptionId: 'opt-a'}],
      }),
    });

    const evRes = await app.request(
      `/api/v1/adaptive/learners/${l1.learnerId}/assessment-evidence`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Learner-Token': l1.learnerAccessToken,
          'X-Attempt-Token': att.learnerAccessToken,
        },
        body: JSON.stringify({attemptId: att.attemptId}),
      },
    );
    expect(evRes.status).toBe(200);
    const evRaw = await evRes.text();
    expect(evRaw).not.toContain('correctOptionId');
    expect(evRaw).not.toContain('SECRET_ADAPTIVE_EXPLANATION');
    const evBody = JSON.parse(evRaw) as {acceptedEvidenceIds: string[]};
    expect(evBody.acceptedEvidenceIds).toHaveLength(1);

    const revRes = await app.request(`/api/v1/adaptive/learners/${l1.learnerId}/reviews`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'X-Learner-Token': l1.learnerAccessToken},
      body: JSON.stringify({
        card: {
          id: 'card-api-1',
          topicId: 'cardiac-anatomy',
          specialty: 'Cardiology',
          promptSummary: 'Recall mitral valve.',
          createdAt: '2026-12-06T12:00:00.000Z',
        },
        event: {
          eventId: 'rev-api-1',
          cardId: 'card-api-1',
          quality: 4,
          outcomeOrigin: 'self-reported-recall',
          reviewedAt: '2026-12-06T12:05:00.000Z',
        },
      }),
    });
    expect(revRes.status).toBe(200);

    const recsRes = await app.request(`/api/v1/adaptive/learners/${l1.learnerId}/recommendations`, {
      headers: {'X-Learner-Token': l1.learnerAccessToken},
    });
    expect(recsRes.status).toBe(200);
    const recsBody = (await recsRes.json()) as {recommendations: unknown[]};
    expect(recsBody.recommendations.length).toBeGreaterThan(0);

    const planRes = await app.request(`/api/v1/adaptive/learners/${l1.learnerId}/study-plan`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'X-Learner-Token': l1.learnerAccessToken},
      body: JSON.stringify({planDate: '2026-12-06'}),
    });
    expect(planRes.status).toBe(200);

    const histRes = await app.request(`/api/v1/adaptive/learners/${l1.learnerId}/history`, {
      headers: {'X-Learner-Token': l1.learnerAccessToken},
    });
    expect(histRes.status).toBe(200);

    const delRes = await app.request(`/api/v1/adaptive/learners/${l1.learnerId}`, {
      method: 'DELETE',
      headers: {'X-Learner-Token': l1.learnerAccessToken},
    });
    expect(delRes.status).toBe(200);

    const afterDel = await app.request(`/api/v1/adaptive/learners/${l1.learnerId}/state`, {
      headers: {'X-Learner-Token': l1.learnerAccessToken},
    });
    expect(afterDel.status).toBe(404);
  });

  it('enforces Sprint 4 closeout policy tampering, exclusive ownership, review provenance, passive study events, and quarantined import', async () => {
    const app = createApp(loadServerConfig({NODE_ENV: 'test'}));

    // 1. Policy tampering on learner creation is rejected (400)
    const tamperRes = await app.request('/api/v1/adaptive/learners', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        displayLabel: 'Policy Tamper Attempt',
        policy: {itemTypeWeights: {mcq: 5, seq: 5, osce: 5}},
      }),
    });
    expect(tamperRes.status).toBe(400);

    // 2. Create two isolated learners
    const createA = await app.request('/api/v1/adaptive/learners', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        displayLabel: 'Learner A',
        initialTopics: [{topicId: 'cardiac-anatomy', specialty: 'Cardiology'}],
      }),
    });
    expect(createA.status).toBe(201);
    const learnerA = (await createA.json()) as {learnerId: string; learnerAccessToken: string};

    const createB = await app.request('/api/v1/adaptive/learners', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({displayLabel: 'Learner B'}),
    });
    expect(createB.status).toBe(201);
    const learnerB = (await createB.json()) as {learnerId: string; learnerAccessToken: string};

    // 3. Passive study event records completion WITHOUT increasing mastery
    const studyEvRes = await app.request(
      `/api/v1/adaptive/learners/${learnerA.learnerId}/events`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Learner-Token': learnerA.learnerAccessToken,
        },
        body: JSON.stringify({
          eventType: 'study-session-completed',
          topicId: 'cardiac-anatomy',
          specialty: 'Cardiology',
        }),
      },
    );
    expect(studyEvRes.status).toBe(200);
    const studyBody = (await studyEvRes.json()) as {
      state: {topicStates: Record<string, {estimatedMastery: number | null; status: string}>};
    };
    expect(studyBody.state.topicStates['cardiac-anatomy']!.estimatedMastery).toBeNull();
    expect(studyBody.state.topicStates['cardiac-anatomy']!.status).toBe('introduced');

    // 4. Create & submit a practice attempt, ingest into Learner A, and verify Learner B is blocked (409)
    const practiceAttemptRes = await app.request('/api/v1/assessment/attempts', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        mode: 'practice',
        title: 'Exclusive Ownership Check',
        items: [
          {
            id: 'mcq-own-1',
            schemaVersion: '1.0.0',
            itemType: 'mcq',
            specialty: 'Cardiology',
            topicId: 'cardiac-anatomy',
            conceptIds: ['concept-mitral'],
            learningObjective: 'Identify mitral valve.',
            objectiveIds: ['obj-1'],
            intendedDifficulty: 'foundational',
            cognitiveLevel: 'understand',
            maxMarks: 1,
            estimatedMinutes: 2,
            evidenceReferences: [],
            sourceReferences: [],
            contentOrigin: 'synthetic',
            evidenceVerificationStatus: 'unverified',
            reviewStatus: 'review-required',
            medicallyReviewed: false,
            clinicallyValidated: false,
            stem: 'Which valve lies between left atrium and left ventricle?',
            options: [
              {id: 'opt-a', label: 'A', text: 'Mitral valve'},
              {id: 'opt-b', label: 'B', text: 'Tricuspid valve'},
              {id: 'opt-c', label: 'C', text: 'Pulmonary valve'},
            ],
            correctOptionId: 'opt-a',
            correctExplanation: 'Mitral valve separates LA and LV.',
            distractorExplanations: {},
          },
        ],
      }),
    });
    expect(practiceAttemptRes.status).toBe(201);
    const att = (await practiceAttemptRes.json()) as {
      attemptId: string;
      learnerAccessToken: string;
    };

    const submitRes = await app.request(`/api/v1/assessment/attempts/${att.attemptId}/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Attempt-Token': att.learnerAccessToken,
      },
      body: JSON.stringify({
        responses: [{id: 'r-own-1', itemType: 'mcq', itemId: 'mcq-own-1', selectedOptionId: 'opt-a'}],
      }),
    });
    expect(submitRes.status).toBe(200);

    const ingestA = await app.request(
      `/api/v1/adaptive/learners/${learnerA.learnerId}/assessment-evidence`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Learner-Token': learnerA.learnerAccessToken,
          'X-Attempt-Token': att.learnerAccessToken,
        },
        body: JSON.stringify({attemptId: att.attemptId}),
      },
    );
    expect(ingestA.status).toBe(200);

    // Cross-learner attempt reuse must fail with 409 ATTEMPT_OWNERSHIP_CONFLICT
    const ingestB = await app.request(
      `/api/v1/adaptive/learners/${learnerB.learnerId}/assessment-evidence`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Learner-Token': learnerB.learnerAccessToken,
          'X-Attempt-Token': att.learnerAccessToken,
        },
        body: JSON.stringify({attemptId: att.attemptId}),
      },
    );
    expect(ingestB.status).toBe(409);

    // 5. Fabricated review provenance is rejected (400)
    const fabRevRes = await app.request(
      `/api/v1/adaptive/learners/${learnerA.learnerId}/reviews`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Learner-Token': learnerA.learnerAccessToken,
        },
        body: JSON.stringify({
          card: {
            id: 'card-fab-api',
            topicId: 'cardiac-anatomy',
            specialty: 'Cardiology',
            promptSummary: 'Recall mitral valve.',
            createdAt: new Date().toISOString(),
          },
          event: {
            eventId: 'rev-fab-api',
            cardId: 'card-fab-api',
            quality: 5,
            outcomeOrigin: 'assessment-derived',
            reviewedAt: new Date().toISOString(),
          },
        }),
      },
    );
    expect(fabRevRes.status).toBe(400);

    // 6. Export from A & import into B quarantines evidence without authoritative promotion
    const histA = (await (
      await app.request(`/api/v1/adaptive/learners/${learnerA.learnerId}/history`, {
        headers: {'X-Learner-Token': learnerA.learnerAccessToken},
      })
    ).json()) as {history: {learnerId: string; events: Array<Record<string, unknown>>}};
    const importB = await app.request(`/api/v1/adaptive/learners/${learnerB.learnerId}/import`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Learner-Token': learnerB.learnerAccessToken,
      },
      body: JSON.stringify({
        history: {
          ...histA.history,
          learnerId: learnerB.learnerId,
          events: histA.history.events.map((e) => ({...e, learnerId: learnerB.learnerId})),
        },
      }),
    });
    expect(importB.status).toBe(200);
    const importBBody = (await importB.json()) as {
      state: {evidenceRecords: unknown[]; importedPracticeEvidenceRecords: unknown[]};
    };
    expect(importBBody.state.evidenceRecords).toHaveLength(0);
    expect(importBBody.state.importedPracticeEvidenceRecords.length).toBeGreaterThan(0);
  });
});
