/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {createHash, timingSafeEqual} from 'node:crypto';
import {StructuredError, StructuredErrorSchema} from '@medforge/schemas';

/**
 * Extracts and canonicalizes a Bearer token from an Authorization header.
 * Returns null if the scheme is not Bearer or the token is empty/malformed.
 */
export function extractCanonicalBearerToken(authorizationHeader: string | undefined): string | null {
  if (!authorizationHeader) {
    return null;
  }
  const match = /^Bearer\s+(.+)$/i.exec(authorizationHeader.trim());
  if (!match) {
    return null;
  }
  const token = match[1].trim();
  if (!token || /\s/.test(token)) {
    return null;
  }
  return token;
}

/**
 * Constant-time Bearer token comparison using SHA-256 digests.
 */
export function verifyBearerToken(
  authorizationHeader: string | undefined,
  expectedToken: string | undefined,
): boolean {
  if (!expectedToken) {
    return false;
  }

  const token = extractCanonicalBearerToken(authorizationHeader);
  if (!token) {
    return false;
  }

  const providedDigest = createHash('sha256').update(token, 'utf8').digest();
  const expectedDigest = createHash('sha256').update(expectedToken, 'utf8').digest();
  return timingSafeEqual(providedDigest, expectedDigest);
}

/**
 * Derives a canonical rate-limit bucket key ONLY from an already-authenticated
 * canonical token. Never accepts raw unverified Authorization headers or spoofable
 * forwarding headers (X-Forwarded-For / Forwarded / X-Real-IP).
 */
export function deriveRateLimitBucketKey(authenticatedToken?: string | null): string {
  if (authenticatedToken && authenticatedToken.length > 0) {
    const digest = createHash('sha256').update(authenticatedToken, 'utf8').digest('hex');
    return `auth:${digest.slice(0, 16)}`;
  }
  return 'anonymous-local';
}

export interface RateLimitCheckResult {
  allowed: boolean;
  retryAfterSeconds: number;
  remaining: number;
}

/**
 * Single-instance in-memory sliding-window rate limiter with bounded bucket count and
 * periodic expired-bucket pruning. Suitable for single-instance prototype use only;
 * distributed deployments require a shared store (e.g. Redis).
 */
export class InMemoryRateLimiter {
  private readonly timestampsByKey = new Map<string, number[]>();
  private lastPruneMs = 0;

  constructor(
    private readonly maxRequests: number,
    private readonly windowMs: number,
    private readonly maxBuckets: number = 256,
    private readonly pruneIntervalMs: number = windowMs,
  ) {}

  pruneExpired(nowMs: number = Date.now()): number {
    const cutoff = nowMs - this.windowMs;
    let removed = 0;
    for (const [key, timestamps] of this.timestampsByKey.entries()) {
      const unexpired = timestamps.filter((ts) => ts > cutoff);
      if (unexpired.length === 0) {
        this.timestampsByKey.delete(key);
        removed += 1;
      } else if (unexpired.length !== timestamps.length) {
        this.timestampsByKey.set(key, unexpired);
      }
    }
    this.lastPruneMs = nowMs;
    return removed;
  }

  consume(key: string, nowMs: number = Date.now()): RateLimitCheckResult {
    if (
      nowMs - this.lastPruneMs >= this.pruneIntervalMs ||
      this.timestampsByKey.size >= this.maxBuckets
    ) {
      this.pruneExpired(nowMs);
    }

    const cutoff = nowMs - this.windowMs;
    const rawExisting = this.timestampsByKey.get(key);
    const existing = rawExisting ? rawExisting.filter((ts) => ts > cutoff) : [];

    if (rawExisting && existing.length === 0) {
      this.timestampsByKey.delete(key);
    }

    if (!this.timestampsByKey.has(key) && this.timestampsByKey.size >= this.maxBuckets) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil(this.windowMs / 1000)),
        remaining: 0,
      };
    }

    if (existing.length >= this.maxRequests) {
      const oldest = existing[0];
      const retryAfterMs = Math.max(1000, oldest + this.windowMs - nowMs);
      this.timestampsByKey.set(key, existing);
      return {
        allowed: false,
        retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
        remaining: 0,
      };
    }

    existing.push(nowMs);
    this.timestampsByKey.set(key, existing);
    return {
      allowed: true,
      retryAfterSeconds: 0,
      remaining: Math.max(0, this.maxRequests - existing.length),
    };
  }

  getBucketCount(): number {
    return this.timestampsByKey.size;
  }
}

export class ConcurrencyLimiter {
  private active = 0;

  constructor(private readonly maxConcurrent: number) {}

  tryAcquire(): boolean {
    if (this.active >= this.maxConcurrent) {
      return false;
    }
    this.active += 1;
    return true;
  }

  release(): void {
    if (this.active > 0) {
      this.active -= 1;
    }
  }

  getActiveCount(): number {
    return this.active;
  }
}

/**
 * Validates Content-Type for JSON endpoints (`application/json` with optional utf-8 charset).
 */
export function isSupportedJsonContentType(contentTypeHeader: string | undefined): boolean {
  if (!contentTypeHeader) {
    return false;
  }
  const parts = contentTypeHeader.split(';').map((part) => part.trim());
  if (parts[0].toLowerCase() !== 'application/json') {
    return false;
  }
  for (const param of parts.slice(1)) {
    const [rawKey, rawVal] = param.split('=').map((p) => p?.trim());
    if (rawKey?.toLowerCase() === 'charset' && rawVal !== undefined) {
      const charset = rawVal.replace(/^"|"$/g, '').toLowerCase();
      if (charset !== 'utf-8' && charset !== 'utf8') {
        return false;
      }
    }
  }
  return true;
}

export type BoundedBodyReadResult =
  | {ok: true; text: string; byteLength: number}
  | {ok: false; status: 400 | 413; error: StructuredError};

/**
 * Reads a request body via ReadableStream with hard byte limits BEFORE buffering
 * an oversized payload in memory. Rejects malformed or oversized Content-Length
 * headers immediately and cancels oversized chunked/misleading-length streams early.
 */
export async function readBoundedJsonBody(
  request: Request,
  maxBytes: number,
): Promise<BoundedBodyReadResult> {
  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader !== null) {
    const trimmed = contentLengthHeader.trim();
    if (!/^\d+$/.test(trimmed)) {
      return {
        ok: false,
        status: 400,
        error: StructuredErrorSchema.parse({
          code: 'INVALID_CONTENT_LENGTH',
          message: 'Content-Length header must be a non-negative integer.',
          category: 'validation',
          retryable: false,
        }),
      };
    }
    const declaredLength = Number(trimmed);
    if (!Number.isSafeInteger(declaredLength) || declaredLength > maxBytes) {
      return {
        ok: false,
        status: 413,
        error: StructuredErrorSchema.parse({
          code: 'PAYLOAD_TOO_LARGE',
          message: `Request body exceeds maximum allowed ${maxBytes} bytes.`,
          category: 'validation',
          retryable: false,
        }),
      };
    }
  }

  if (!request.body) {
    return {ok: true, text: '', byteLength: 0};
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) {
        break;
      }
      if (!value || value.byteLength === 0) {
        continue;
      }
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        chunks.length = 0;
        await reader.cancel().catch(() => undefined);
        return {
          ok: false,
          status: 413,
          error: StructuredErrorSchema.parse({
            code: 'PAYLOAD_TOO_LARGE',
            message: `Request body exceeds maximum allowed ${maxBytes} bytes.`,
            category: 'validation',
            retryable: false,
          }),
        };
      }
      chunks.push(value);
    }
  } catch {
    return {
      ok: false,
      status: 400,
      error: StructuredErrorSchema.parse({
        code: 'INVALID_REQUEST_BODY',
        message: 'Unable to read request body stream.',
        category: 'validation',
        retryable: false,
      }),
    };
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Ignore if stream already released or errored
    }
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    const decoder = new TextDecoder('utf-8', {fatal: true});
    return {ok: true, text: decoder.decode(combined), byteLength: totalBytes};
  } catch {
    return {
      ok: false,
      status: 400,
      error: StructuredErrorSchema.parse({
        code: 'INVALID_ENCODING',
        message: 'Request body must be valid UTF-8 encoded JSON.',
        category: 'validation',
        retryable: false,
      }),
    };
  }
}
