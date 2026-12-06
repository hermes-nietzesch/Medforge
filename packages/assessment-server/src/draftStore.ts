/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {createHash, randomBytes, timingSafeEqual} from 'node:crypto';
import {toLearnerVisibleItem} from '@medforge/assessment';
import {ProviderError} from '@medforge/providers';
import {
  AssessmentAdministrationPolicy,
  AssessmentAdministrationPolicySchema,
  AssessmentItem,
  AssessmentItemSchema,
  LearnerVisibleAssessmentItem,
} from '@medforge/schemas';
import {assertAssessmentServerRuntime} from './runtimeGuard.js';

export interface AssessmentDraftStoreOptions {
  maxDrafts?: number;
  ttlMs?: number;
  authorAuthToken?: string;
  now?: () => number;
}

export interface StoredDraftSummary {
  draftId: string;
  title: string;
  itemCount: number;
  policy: AssessmentAdministrationPolicy;
  learnerPreviewItems: LearnerVisibleAssessmentItem[];
  draftAccessToken: string;
  expiresAt: string;
}

export interface IssuedAttemptAuthorization {
  draftId: string;
  draftAccessToken: string;
  attemptReusePolicy: AssessmentAdministrationPolicy['attemptReusePolicy'];
  expiresAt: string;
}

interface LearnerDraftAuthorizationRecord {
  tokenHash: string;
  issuedAtMs: number;
  expiresAtMs: number;
  consumedAtMs?: number;
  attemptId?: string;
}

interface StoredDraftRecord {
  draftId: string;
  title: string;
  items: AssessmentItem[];
  policy: AssessmentAdministrationPolicy;
  authorizations: LearnerDraftAuthorizationRecord[];
  createdAtMs: number;
  expiresAtMs: number;
}

function hashSecret(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

function constantTimeMatch(candidate: string | undefined, expectedHash: string | undefined): boolean {
  if (!candidate || !expectedHash) return false;
  const a = Buffer.from(hashSecret(candidate), 'utf8');
  const b = Buffer.from(expectedHash, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Bounded, TTL-expiring server-side store holding immutable complete AssessmentItems
 * AND authoritative server-controlled AssessmentAdministrationPolicy snapshots.
 *
 * Enforces single-use learner draft authorizations by default (atomic consumption on
 * successful attempt creation, never consuming on failed creation), supports separately
 * authorized issuance of additional attempts via `issueAttemptAuthorization`, and never
 * transmits answer keys, rationales, rubrics, or OSCE checklists to browser clients.
 */
export class InMemoryAssessmentDraftStore {
  private readonly drafts = new Map<string, StoredDraftRecord>();
  private readonly maxDrafts: number;
  private readonly ttlMs: number;
  private readonly authorTokenHash?: string;
  private readonly now: () => number;

  constructor(options: AssessmentDraftStoreOptions = {}) {
    assertAssessmentServerRuntime('InMemoryAssessmentDraftStore');
    this.maxDrafts = Math.max(1, options.maxDrafts ?? 100);
    this.ttlMs = Math.max(1_000, options.ttlMs ?? 30 * 60 * 1000);
    this.authorTokenHash = options.authorAuthToken
      ? hashSecret(options.authorAuthToken)
      : undefined;
    this.now = options.now ?? (() => Date.now());
  }

  get activeCount(): number {
    this.pruneExpired();
    return this.drafts.size;
  }

  get authorConfigured(): boolean {
    return this.authorTokenHash !== undefined;
  }

  pruneExpired(): number {
    const nowMs = this.now();
    let removed = 0;
    for (const [id, rec] of this.drafts.entries()) {
      if (rec.expiresAtMs <= nowMs) {
        this.drafts.delete(id);
        removed += 1;
      }
    }
    return removed;
  }

  storeDraft(input: {
    title?: string;
    items: readonly AssessmentItem[];
    policy?: Partial<AssessmentAdministrationPolicy>;
  }): StoredDraftSummary {
    assertAssessmentServerRuntime('storeDraft');
    this.pruneExpired();

    if (this.drafts.size >= this.maxDrafts) {
      throw new ProviderError({
        code: 'DRAFT_CAPACITY_EXCEEDED',
        message: `Maximum server-held assessment draft capacity (${this.maxDrafts}) reached.`,
        category: 'rate_limit',
        retryable: true,
        details: {maxDrafts: this.maxDrafts},
      });
    }

    if (input.items.length === 0) {
      throw new ProviderError({
        code: 'EMPTY_ASSESSMENT_DRAFT',
        message: 'At least one validated assessment item is required to store an administered draft.',
        category: 'validation',
        retryable: false,
      });
    }

    const validatedPolicy = structuredClone(
      AssessmentAdministrationPolicySchema.parse(input.policy ?? {}),
    );
    const validatedItems = input.items.map((item) =>
      structuredClone(AssessmentItemSchema.parse(item)),
    );
    const seenIds = new Set<string>();
    for (const item of validatedItems) {
      if (seenIds.has(item.id)) {
        throw new ProviderError({
          code: 'DUPLICATE_ITEM_ID',
          message: `Duplicate assessment item identifier "${item.id}" in draft.`,
          category: 'validation',
          retryable: false,
        });
      }
      seenIds.add(item.id);
    }

    const draftId = `draft-${randomBytes(8).toString('hex')}`;
    const draftAccessToken = randomBytes(24).toString('hex');
    const createdAtMs = this.now();
    const expiresAtMs = createdAtMs + this.ttlMs;
    const title = input.title?.trim() || 'Server-Administered Educational Assessment';

    this.drafts.set(draftId, {
      draftId,
      title,
      items: validatedItems,
      policy: validatedPolicy,
      authorizations: [
        {
          tokenHash: hashSecret(draftAccessToken),
          issuedAtMs: createdAtMs,
          expiresAtMs,
        },
      ],
      createdAtMs,
      expiresAtMs,
    });

    return {
      draftId,
      title,
      itemCount: validatedItems.length,
      policy: structuredClone(validatedPolicy),
      learnerPreviewItems: validatedItems.map((item) =>
        toLearnerVisibleItem(item, {mode: 'administered'}),
      ),
      draftAccessToken,
      expiresAt: new Date(expiresAtMs).toISOString(),
    };
  }

  /**
   * Issues an additional learner attempt authorization for an existing server-held draft.
   * Strictly requires server-configured `authorAuthToken`; fails closed when unset.
   */
  issueAttemptAuthorization(
    draftId: string,
    authorToken: string | undefined,
    options?: {ttlMs?: number},
  ): IssuedAttemptAuthorization {
    assertAssessmentServerRuntime('issueAttemptAuthorization');
    this.pruneExpired();

    if (!this.authorTokenHash) {
      throw new ProviderError({
        code: 'AUTHOR_AUTHORIZATION_NOT_CONFIGURED',
        message:
          'Author authorization is not configured on this server (set ASSESSMENT_AUTHOR_TOKEN).',
        category: 'configuration',
        retryable: false,
      });
    }
    if (!constantTimeMatch(authorToken, this.authorTokenHash)) {
      throw new ProviderError({
        code: 'AUTHOR_AUTHORIZATION_REQUIRED',
        message: 'Valid X-Author-Token is required to issue additional attempt authorizations.',
        category: 'authentication',
        retryable: false,
      });
    }

    const record = this.drafts.get(draftId);
    if (!record) {
      throw new ProviderError({
        code: 'DRAFT_NOT_FOUND',
        message: `Server-held assessment draft "${draftId}" was not found or has expired.`,
        category: 'validation',
        retryable: false,
      });
    }

    const nowMs = this.now();
    const requestedExpiry = nowMs + Math.max(1_000, options?.ttlMs ?? this.ttlMs);
    const expiresAtMs = Math.min(record.expiresAtMs, requestedExpiry);
    const draftAccessToken = randomBytes(24).toString('hex');

    record.authorizations.push({
      tokenHash: hashSecret(draftAccessToken),
      issuedAtMs: nowMs,
      expiresAtMs,
    });

    return {
      draftId,
      draftAccessToken,
      attemptReusePolicy: record.policy.attemptReusePolicy,
      expiresAt: new Date(expiresAtMs).toISOString(),
    };
  }

  /**
   * Resolves immutable deep-cloned AssessmentItems and policy snapshot strictly server-side
   * after verifying learner authorization or configured `authorAuthToken` (non-consuming).
   */
  resolveDraftItems(
    draftId: string,
    token: string | undefined,
  ): {title: string; items: AssessmentItem[]; policy: AssessmentAdministrationPolicy} {
    this.pruneExpired();
    const record = this.drafts.get(draftId);
    if (!record) {
      throw new ProviderError({
        code: 'DRAFT_NOT_FOUND',
        message: `Server-held assessment draft "${draftId}" was not found or has expired.`,
        category: 'validation',
        retryable: false,
      });
    }

    const nowMs = this.now();
    const matchingAuth = record.authorizations.find((a) => constantTimeMatch(token, a.tokenHash));
    if (matchingAuth) {
      if (matchingAuth.expiresAtMs <= nowMs) {
        throw new ProviderError({
          code: 'DRAFT_AUTHORIZATION_EXPIRED',
          message: 'Assessment draft authorization token has expired.',
          category: 'authentication',
          retryable: false,
        });
      }
      return {
        title: record.title,
        items: record.items.map((item) => structuredClone(item)),
        policy: structuredClone(record.policy),
      };
    }

    if (constantTimeMatch(token, this.authorTokenHash)) {
      return {
        title: record.title,
        items: record.items.map((item) => structuredClone(item)),
        policy: structuredClone(record.policy),
      };
    }

    throw new ProviderError({
      code: 'DRAFT_UNAUTHORIZED',
      message:
        'Valid draft ownership token or author authorization is required to access this assessment draft.',
      category: 'authentication',
      retryable: false,
    });
  }

  /**
   * Atomically validates authorization, runs `createAttemptFn` with immutable deep-cloned
   * items and server-controlled policy, and marks a `single-use` learner authorization as
   * consumed ONLY if `createAttemptFn` succeeds (failed creation never consumes the token).
   */
  consumeAuthorizationForAttempt<T extends {attemptId: string}>(
    draftId: string,
    token: string | undefined,
    createAttemptFn: (resolved: {
      title: string;
      items: AssessmentItem[];
      policy: AssessmentAdministrationPolicy;
    }) => T,
  ): T {
    this.pruneExpired();
    const record = this.drafts.get(draftId);
    if (!record) {
      throw new ProviderError({
        code: 'DRAFT_NOT_FOUND',
        message: `Server-held assessment draft "${draftId}" was not found or has expired.`,
        category: 'validation',
        retryable: false,
      });
    }

    const nowMs = this.now();
    const matchingAuth = record.authorizations.find((a) => constantTimeMatch(token, a.tokenHash));
    if (matchingAuth) {
      if (matchingAuth.expiresAtMs <= nowMs) {
        throw new ProviderError({
          code: 'DRAFT_AUTHORIZATION_EXPIRED',
          message: 'Assessment draft authorization token has expired.',
          category: 'authentication',
          retryable: false,
        });
      }
      if (
        record.policy.attemptReusePolicy === 'single-use' &&
        matchingAuth.consumedAtMs !== undefined
      ) {
        throw new ProviderError({
          code: 'DRAFT_AUTHORIZATION_ALREADY_USED',
          message:
            'This single-use administered assessment authorization has already been consumed. An authorized administrator must issue a new attempt authorization.',
          category: 'validation',
          retryable: false,
        });
      }

      // Run attempt creation synchronously; if it throws, matchingAuth remains unconsumed.
      const created = createAttemptFn({
        title: record.title,
        items: record.items.map((item) => structuredClone(item)),
        policy: structuredClone(record.policy),
      });

      if (record.policy.attemptReusePolicy === 'single-use') {
        matchingAuth.consumedAtMs = nowMs;
        matchingAuth.attemptId = created.attemptId;
      }
      return created;
    }

    if (constantTimeMatch(token, this.authorTokenHash)) {
      return createAttemptFn({
        title: record.title,
        items: record.items.map((item) => structuredClone(item)),
        policy: structuredClone(record.policy),
      });
    }

    throw new ProviderError({
      code: 'DRAFT_UNAUTHORIZED',
      message:
        'Valid draft ownership token or author authorization is required to start an administered attempt.',
      category: 'authentication',
      retryable: false,
    });
  }
}
