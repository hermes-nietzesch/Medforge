/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {z} from 'zod';

const DEFAULT_CORS_ORIGINS = ['http://localhost:3000', 'http://127.0.0.1:3000'];

const RawServerEnvSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  CORS_ALLOWED_ORIGINS: z.string().optional(),
  ENABLE_LIVE_AI: z
    .enum(['false', '0', ''])
    .optional()
    .default('false'),
});

export interface ServerConfig {
  port: number;
  nodeEnv: 'development' | 'test' | 'production';
  corsAllowedOrigins: string[];
  liveAiEnabled: false;
}

/**
 * Validates server-side environment variables at startup without logging secrets.
 */
export function loadServerConfig(
  env: Record<string, string | undefined> = process.env,
): ServerConfig {
  const parsed = RawServerEnvSchema.safeParse({
    PORT: env.PORT,
    NODE_ENV: env.NODE_ENV,
    CORS_ALLOWED_ORIGINS: env.CORS_ALLOWED_ORIGINS,
    ENABLE_LIVE_AI: env.ENABLE_LIVE_AI,
  });

  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => issue.path.join('.') || 'env').join(', ');
    throw new Error(`Invalid server configuration for fields: ${fields}`);
  }

  const origins = parsed.data.CORS_ALLOWED_ORIGINS
    ? parsed.data.CORS_ALLOWED_ORIGINS.split(',')
        .map((origin) => origin.trim())
        .filter(Boolean)
    : DEFAULT_CORS_ORIGINS;

  if (origins.includes('*')) {
    throw new Error('Wildcard CORS origin "*" is not permitted');
  }

  for (const origin of origins) {
    let url: URL;
    try {
      url = new URL(origin);
    } catch {
      throw new Error(`Invalid CORS origin URL: ${origin}`);
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error(`Unsupported CORS origin protocol: ${origin}`);
    }
  }

  return {
    port: parsed.data.PORT,
    nodeEnv: parsed.data.NODE_ENV,
    corsAllowedOrigins: origins,
    liveAiEnabled: false,
  };
}
