/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {createMockProvider} from '@medforge/providers';
import {DEFAULT_EDUCATIONAL_DISCLAIMER, StructuredErrorSchema} from '@medforge/schemas';
import {Hono} from 'hono';
import {cors} from 'hono/cors';
import {loadServerConfig, ServerConfig} from './config.js';

export function createApp(config: ServerConfig = loadServerConfig()): Hono {
  const app = new Hono();
  const mockProvider = createMockProvider();

  app.use(
    '*',
    cors({
      origin: (origin) => {
        if (!origin) return null;
        return config.corsAllowedOrigins.includes(origin) ? origin : null;
      },
      allowMethods: ['GET', 'OPTIONS'],
      allowHeaders: ['Content-Type'],
      maxAge: 600,
    }),
  );

  app.get('/health', (c) => {
    return c.json({
      status: 'ok',
      service: '@medforge/api',
      version: '0.2.0-dev',
      mode: 'prototype',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/v1/capabilities', (c) => {
    return c.json({
      service: '@medforge/api',
      version: '0.2.0-dev',
      status: 'prototype',
      educationalUseOnly: true,
      clinicallyValidated: false,
      disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
      liveAiEnabled: false,
      frameworkComponents: [
        {name: '@medforge/web', role: 'frontend-reference-app', status: 'prototype'},
        {name: '@medforge/api', role: 'http-service', status: 'minimal-foundation'},
        {name: '@medforge/schemas', role: 'runtime-contracts', status: 'implemented'},
        {name: '@medforge/core', role: 'deterministic-utilities', status: 'implemented'},
        {name: '@medforge/providers', role: 'provider-abstraction', status: 'mock-only'},
      ],
      providers: {
        liveProvidersConfigured: 0,
        mockProvider: {
          available: true,
          identity: mockProvider.identity,
          capabilities: mockProvider.capabilities,
        },
      },
    });
  });

  app.notFound((c) => {
    const error = StructuredErrorSchema.parse({
      code: 'ROUTE_NOT_FOUND',
      message: `No handler registered for ${c.req.method} ${c.req.path}`,
      category: 'validation',
      retryable: false,
    });
    return c.json({error}, 404);
  });

  app.onError((_err, c) => {
    const error = StructuredErrorSchema.parse({
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected internal server error occurred.',
      category: 'internal',
      retryable: false,
    });
    return c.json({error}, 500);
  });

  return app;
}
