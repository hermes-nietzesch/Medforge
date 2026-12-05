/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {StructuredErrorSchema} from '@medforge/schemas';
import {describe, expect, it, vi} from 'vitest';
import {createApp, loadServerConfig} from './index.js';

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

  it('returns accurate prototype, mock-only, and non-clinical capabilities from GET /api/v1/capabilities', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    try {
      const app = createApp(loadServerConfig({NODE_ENV: 'test'}));
      const res = await app.request('/api/v1/capabilities');

      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        status: string;
        educationalUseOnly: boolean;
        clinicallyValidated: boolean;
        liveAiEnabled: boolean;
        frameworkComponents: Array<{name: string; status: string}>;
        providers: {
          liveProvidersConfigured: number;
          mockProvider: {available: boolean; identity: {isMock: boolean}};
        };
      };

      expect(body.status).toBe('prototype');
      expect(body.educationalUseOnly).toBe(true);
      expect(body.clinicallyValidated).toBe(false);
      expect(body.liveAiEnabled).toBe(false);
      expect(body.providers.liveProvidersConfigured).toBe(0);
      expect(body.providers.mockProvider.available).toBe(true);
      expect(body.providers.mockProvider.identity.isMock).toBe(true);
      expect(body.frameworkComponents.map((c) => c.name)).toEqual([
        '@medforge/web',
        '@medforge/api',
        '@medforge/schemas',
        '@medforge/core',
        '@medforge/providers',
      ]);
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('returns a StructuredError JSON response on unknown routes', async () => {
    const app = createApp(loadServerConfig({NODE_ENV: 'test'}));
    const res = await app.request('/api/v1/unknown');

    expect(res.status).toBe(404);
    const body = (await res.json()) as {error: unknown};
    const parsed = StructuredErrorSchema.safeParse(body.error);
    expect(parsed.success).toBe(true);
  });

  it('applies restricted CORS policy for allowed vs disallowed origins', async () => {
    const app = createApp(
      loadServerConfig({
        NODE_ENV: 'test',
        CORS_ALLOWED_ORIGINS: 'http://localhost:3000',
      }),
    );

    const allowedRes = await app.request('/health', {
      headers: {Origin: 'http://localhost:3000'},
    });
    expect(allowedRes.headers.get('access-control-allow-origin')).toBe('http://localhost:3000');

    const deniedRes = await app.request('/health', {
      headers: {Origin: 'https://untrusted.example.com'},
    });
    expect(deniedRes.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('rejects invalid environment configs including live AI opt-in or wildcard CORS', () => {
    expect(() => loadServerConfig({ENABLE_LIVE_AI: 'true'})).toThrow();
    expect(() => loadServerConfig({CORS_ALLOWED_ORIGINS: '*'})).toThrow();
    expect(() => loadServerConfig({PORT: '99999'})).toThrow();
  });
});
