/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {randomBytes} from 'node:crypto';
import {AIProviderResponseSchema, StructuredErrorSchema} from '@medforge/schemas';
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
});
