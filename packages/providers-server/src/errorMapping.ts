/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {ProviderError} from '@medforge/providers';

interface SdkLikeError {
  status?: number;
  code?: string;
  name?: string;
  headers?: {get?: (name: string) => string | null} | Record<string, string | undefined>;
}

function readRetryAfterHeader(headers: SdkLikeError['headers']): string | undefined {
  if (!headers) return undefined;
  if (typeof (headers as {get?: unknown}).get === 'function') {
    const val = (headers as {get: (name: string) => string | null}).get('retry-after');
    return val ?? undefined;
  }
  const rec = headers as Record<string, string | undefined>;
  for (const [key, value] of Object.entries(rec)) {
    if (key.toLowerCase() === 'retry-after' && typeof value === 'string') {
      return value;
    }
  }
  return undefined;
}

/**
 * Parses HTTP Retry-After headers supporting both non-negative delta-seconds
 * and RFC 7231 HTTP-date timestamps.
 */
export function parseRetryAfterSeconds(
  headers: SdkLikeError['headers'],
  nowMs: number = Date.now(),
): number | undefined {
  const raw = readRetryAfterHeader(headers)?.trim();
  if (!raw) return undefined;

  if (/^\d+(?:\.\d+)?$/.test(raw)) {
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
  }

  const parsedDateMs = Date.parse(raw);
  if (Number.isFinite(parsedDateMs)) {
    return Math.max(0, Math.ceil((parsedDateMs - nowMs) / 1000));
  }

  return undefined;
}

/**
 * Normalizes raw provider SDK errors into safe, non-sensitive ProviderError instances.
 * Raw SDK messages, response headers, and API credentials are never forwarded.
 * Ambiguous timeout errors mark `retryable: false` so upstream calls that may already
 * have incurred billing are never automatically retried.
 */
export function normalizeProviderSdkError(
  providerId: string,
  err: unknown,
  options: {timedOut?: boolean; nowMs?: number} = {},
): ProviderError {
  if (options.timedOut) {
    return new ProviderError({
      code: 'PROVIDER_TIMEOUT',
      message: `Provider "${providerId}" request timed out before completion; upstream processing may still have occurred.`,
      category: 'timeout',
      retryable: false,
      details: {providerId},
    });
  }

  if (err instanceof ProviderError) {
    return err;
  }

  const sdkErr = (typeof err === 'object' && err !== null ? err : {}) as SdkLikeError;

  if (sdkErr.name === 'AbortError' || sdkErr.name === 'APIUserAbortError') {
    return new ProviderError({
      code: 'REQUEST_CANCELLED',
      message: `Provider "${providerId}" request was cancelled.`,
      category: 'cancelled',
      retryable: false,
      details: {providerId},
    });
  }

  const status = typeof sdkErr.status === 'number' ? sdkErr.status : undefined;
  const nowMs = options.nowMs ?? Date.now();

  if (status === 401 || status === 403) {
    return new ProviderError({
      code: 'PROVIDER_AUTHENTICATION_FAILED',
      message: `Authentication with provider "${providerId}" failed. Verify server credentials.`,
      category: 'authentication',
      retryable: false,
      details: {providerId, status},
    });
  }

  if (status === 429) {
    return new ProviderError({
      code: 'PROVIDER_RATE_LIMITED',
      message: `Provider "${providerId}" rate limit reached.`,
      category: 'rate_limit',
      retryable: true,
      retryAfterSeconds: parseRetryAfterSeconds(sdkErr.headers, nowMs),
      details: {providerId, status},
    });
  }

  if (status === 408 || status === 504) {
    return new ProviderError({
      code: 'PROVIDER_TIMEOUT',
      message: `Provider "${providerId}" request timed out; upstream processing may still have occurred.`,
      category: 'timeout',
      retryable: false,
      details: {providerId, status},
    });
  }

  if (status === 500 || status === 502 || status === 503 || status === 529) {
    return new ProviderError({
      code: 'PROVIDER_UNAVAILABLE',
      message: `Provider "${providerId}" is temporarily unavailable.`,
      category: 'unavailable',
      retryable: true,
      retryAfterSeconds: parseRetryAfterSeconds(sdkErr.headers, nowMs),
      details: {providerId, status},
    });
  }

  if (status !== undefined && status >= 400 && status < 500) {
    return new ProviderError({
      code: 'PROVIDER_REQUEST_REJECTED',
      message: `Provider "${providerId}" rejected the request.`,
      category: 'validation',
      retryable: false,
      details: {providerId, status},
    });
  }

  return new ProviderError({
    code: 'PROVIDER_EXECUTION_FAILED',
    message: `Provider "${providerId}" failed to complete the request.`,
    category: 'provider',
    retryable: false,
    details: {providerId},
  });
}
