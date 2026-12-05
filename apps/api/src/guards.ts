/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {createHash, timingSafeEqual} from 'node:crypto';

/**
 * Constant-time Bearer token comparison using SHA-256 digests.
 */
export function verifyBearerToken(
  authorizationHeader: string | undefined,
  expectedToken: string | undefined,
): boolean {
  if (!authorizationHeader || !expectedToken) {
    return false;
  }

  const match = /^Bearer\s+(.+)$/i.exec(authorizationHeader.trim());
  if (!match) {
    return false;
  }

  const providedDigest = createHash('sha256').update(match[1].trim(), 'utf8').digest();
  const expectedDigest = createHash('sha256').update(expectedToken, 'utf8').digest();
  return timingSafeEqual(providedDigest, expectedDigest);
}

/**
 * Derive a deterministic rate-limit bucket key without trusting spoofable
 * forwarding headers (e.g. X-Forwarded-For or X-Real-IP).
 */
export function deriveRateLimitBucketKey(authorizationHeader: string | undefined): string {
  if (authorizationHeader) {
    const digest = createHash('sha256').update(authorizationHeader.trim(), 'utf8').digest('hex');
    return `auth:${digest.slice(0, 16)}`;
  }
  return 'single-instance-local';
}

export interface RateLimitCheckResult {
  allowed: boolean;
  retryAfterSeconds: number;
  remaining: number;
}

/**
 * Single-instance in-memory sliding-window rate limiter suitable for prototype
 * development only. Not a distributed multi-instance rate-control mechanism.
 */
export class InMemoryRateLimiter {
  private readonly timestampsByKey = new Map<string, number[]>();

  constructor(
    private readonly maxRequests: number,
    private readonly windowMs: number,
  ) {}

  consume(key: string, nowMs: number = Date.now()): RateLimitCheckResult {
    const cutoff = nowMs - this.windowMs;
    const existing = (this.timestampsByKey.get(key) ?? []).filter((ts) => ts > cutoff);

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
