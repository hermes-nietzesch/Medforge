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

export type DraftPermittedWorkflow = 'administered' | 'practice';

export interface AssessmentDraftStoreOptions {
  maxDrafts?: number;
  maxAuthorizationsPerDraft?: number;
  ttlMs?: number;
  authorAuthToken?: string;
  now?: () => number;
}

export interface StoredDraftSummary {
  draftId: string;
  title: string;
  permittedWorkflow: DraftPermittedWorkflow;
  itemCount: number;
  policy: AssessmentAdministrationPolicy;
  learnerPreviewItems: LearnerVisibleAssessmentItem[];
  draftAccessToken: string;
  expiresAt: string;
}

export interface IssuedAttemptAuthorization {
  draftId: string;
  permittedWorkflow: DraftPermittedWorkflow;
  draftAccessToken: string;
  attemptReusePolicy: AssessmentAdministrationPolicy['attemptReusePolicy'];
  expiresAt: string;
}

interface LearnerDraftAuthorizationRecord {
  tokenHash: string;
  permittedWorkflow: DraftPermittedWorkflow;
  issuedAtMs: number;
  expiresAtMs: number;
  consumedAtMs?: number;
  attemptId?: string;
}

interface StoredDraftRecord {
  draftId: string;
  title: string;
  permittedWorkflow: DraftPermittedWorkflow;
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
 * Bounded, TTL-expiring server-side store holding immutable complete AssessmentItems,
 * authoritative server-controlled AssessmentAdministrationPolicy snapshots, and
 * workflow-bound (`administered` vs `practice`) learner authorizations.
 *
 * Enforces:
 * - Strict workflow binding: administered draft tokens CANNOT create practice attempts
 *   or retrieve protected items through non-administered workflows.
 * - Single-use learner authorizations by default (atomic consumption on successful
 *   attempt creation, never consuming on failed creation, never reusable once consumed).
 * - Bounded per-draft authorization counts with automatic pruning of expired tokens.
 * - Separate administrative `authorAuthToken` for issuing additional attempt authorizations.
 */
export class InMemoryAssessmentDraftStore {
  private readonly drafts = new Map<string, StoredDraftRecord>();
  private readonly maxDrafts: number;
  private readonly maxAuthorizationsPerDraft: number;
  private readonly ttlMs: number;
  private readonly authorTokenHash?: string;
  private readonly now: () => number;

  constructor(options: AssessmentDraftStoreOptions = {}) {
    assertAssessmentServerRuntime('InMemoryAssessmentDraftStore');
    this.maxDrafts = Math.max(1, options.maxDrafts ?? 100);
    this.maxAuthorizationsPerDraft = Math.max(1, options.maxAuthorizationsPerDraft ?? 25);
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

  private pruneRecordAuthorizations(record: StoredDraftRecord, nowMs: number): number {
    const before = record.authorizations.length;
    // Retain unexpired authorizations (including consumed single-use records until expiry
    // so replayed tokens receive explicit DRAFT_AUTHORIZATION_ALREADY_USED instead of generic 401)
    record.authorizations = record.authorizations.filter((auth) => auth.expiresAtMs > nowMs);
    return before - record.authorizations.length;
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
    permittedWorkflow?: DraftPermittedWorkflow;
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

    const permittedWorkflow: DraftPermittedWorkflow = input.permittedWorkflow ?? 'administered';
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
      permittedWorkflow,
      items: validatedItems,
      policy: validatedPolicy,
      authorizations: [
        {
          tokenHash: hashSecret(draftAccessToken),
          permittedWorkflow,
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
      permittedWorkflow,
      itemCount: validatedItems.length,
      policy: structuredClone(validatedPolicy),
      learnerPreviewItems: validatedItems.map((item) =>
        toLearnerVisibleItem(item, {mode: permittedWorkflow}),
      ),
      draftAccessToken,
      expiresAt: new Date(expiresAtMs).toISOString(),
    };
  }

  /**
   * Issues an additional workflow-bound learner attempt authorization for an existing
   * server-held draft. Strictly requires server-configured `authorAuthToken`; fails closed
   * when unset, prunes expired authorizations, and bounds total active authorizations per draft.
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
    this.pruneRecordAuthorizations(record, nowMs);
    if (record.authorizations.length >= this.maxAuthorizationsPerDraft) {
      throw new ProviderError({
        code: 'DRAFT_AUTHORIZATION_LIMIT_EXCEEDED',
        message: `Maximum active authorizations per draft (${this.maxAuthorizationsPerDraft}) reached.`,
        category: 'rate_limit',
        retryable: true,
        details: {maxAuthorizationsPerDraft: this.maxAuthorizationsPerDraft},
      });
    }

    const requestedExpiry = nowMs + Math.max(1_000, options?.ttlMs ?? this.ttlMs);
    const expiresAtMs = Math.min(record.expiresAtMs, requestedExpiry);
    const draftAccessToken = randomBytes(24).toString('hex');

    record.authorizations.push({
      tokenHash: hashSecret(draftAccessToken),
      permittedWorkflow: record.permittedWorkflow,
      issuedAtMs: nowMs,
      expiresAtMs,
    });

    return {
      draftId,
      permittedWorkflow: record.permittedWorkflow,
      draftAccessToken,
      attemptReusePolicy: record.policy.attemptReusePolicy,
      expiresAt: new Date(expiresAtMs).toISOString(),
    };
  }

  /**
   * Resolves immutable deep-cloned AssessmentItems and policy snapshot strictly server-side
   * after enforcing workflow binding, expiration, and single-use consumption state.
   *
   * Learner-held `administered` tokens CANNOT resolve items for `practice` workflows and
   * CANNOT resolve items once their single-use authorization has been consumed.
   */
  resolveDraftItems(
    draftId: string,
    token: string | undefined,
    options?: {
      requiredWorkflow?: DraftPermittedWorkflow;
      allowAuthorToken?: boolean;
    },
  ): {
    title: string;
    permittedWorkflow: DraftPermittedWorkflow;
    items: AssessmentItem[];
    policy: AssessmentAdministrationPolicy;
  } {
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
        this.pruneRecordAuthorizations(record, nowMs);
        throw new ProviderError({
          code: 'DRAFT_AUTHORIZATION_EXPIRED',
          message: 'Assessment draft authorization token has expired.',
          category: 'authentication',
          retryable: false,
        });
      }
      if (
        options?.requiredWorkflow &&
        (record.permittedWorkflow !== options.requiredWorkflow ||
          matchingAuth.permittedWorkflow !== options.requiredWorkflow)
      ) {
        throw new ProviderError({
          code: 'DRAFT_WORKFLOW_MISMATCH',
          message: `Draft authorization bound to "${matchingAuth.permittedWorkflow}" workflow cannot be used for "${options.requiredWorkflow}" workflow.`,
          category: 'authentication',
          retryable: false,
        });
      }
      if (
        matchingAuth.permittedWorkflow === 'administered' &&
        record.policy.attemptReusePolicy === 'single-use' &&
        matchingAuth.consumedAtMs !== undefined
      ) {
        throw new ProviderError({
          code: 'DRAFT_AUTHORIZATION_ALREADY_USED',
          message:
            'This single-use administered assessment authorization has already been consumed and cannot retrieve protected items.',
          category: 'validation',
          retryable: false,
        });
      }

      return {
        title: record.title,
        permittedWorkflow: record.permittedWorkflow,
        items: record.items.map((item) => structuredClone(item)),
        policy: structuredClone(record.policy),
      };
    }

    if (options?.allowAuthorToken !== false && constantTimeMatch(token, this.authorTokenHash)) {
      if (options?.requiredWorkflow && record.permittedWorkflow !== options.requiredWorkflow) {
        throw new ProviderError({
          code: 'DRAFT_WORKFLOW_MISMATCH',
          message: `Draft "${draftId}" is bound to "${record.permittedWorkflow}" workflow and cannot be resolved for "${options.requiredWorkflow}" workflow.`,
          category: 'authentication',
          retryable: false,
        });
      }
      return {
        title: record.title,
        permittedWorkflow: record.permittedWorkflow,
        items: record.items.map((item) => structuredClone(item)),
        policy: structuredClone(record.policy),
      };
    }

    throw new ProviderError({
      code: 'DRAFT_UNAUTHORIZED',
      message:
        'Valid workflow-matching draft authorization token is required to access this assessment draft.',
      category: 'authentication',
      retryable: false,
    });
  }

  /**
   * Atomically validates workflow binding and authorization, runs `createAttemptFn` with
   * immutable deep-cloned items and server-controlled policy, and marks a `single-use`
   * learner authorization as consumed ONLY if `createAttemptFn` succeeds (failed creation
   * never consumes the token).
   */
  consumeAuthorizationForAttempt<T extends {attemptId: string}>(
    draftId: string,
    token: string | undefined,
    createAttemptFn: (resolved: {
      title: string;
      permittedWorkflow: DraftPermittedWorkflow;
      items: AssessmentItem[];
      policy: AssessmentAdministrationPolicy;
    }) => T,
    options?: {
      requiredWorkflow?: DraftPermittedWorkflow;
      allowAuthorToken?: boolean;
    },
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

    const requiredWorkflow = options?.requiredWorkflow ?? 'administered';
    const nowMs = this.now();
    const matchingAuth = record.authorizations.find((a) => constantTimeMatch(token, a.tokenHash));
    if (matchingAuth) {
      if (matchingAuth.expiresAtMs <= nowMs) {
        this.pruneRecordAuthorizations(record, nowMs);
        throw new ProviderError({
          code: 'DRAFT_AUTHORIZATION_EXPIRED',
          message: 'Assessment draft authorization token has expired.',
          category: 'authentication',
          retryable: false,
        });
      }
      if (
        record.permittedWorkflow !== requiredWorkflow ||
        matchingAuth.permittedWorkflow !== requiredWorkflow
      ) {
        throw new ProviderError({
          code: 'DRAFT_WORKFLOW_MISMATCH',
          message: `Draft authorization bound to "${matchingAuth.permittedWorkflow}" workflow cannot create a "${requiredWorkflow}" attempt.`,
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
        permittedWorkflow: record.permittedWorkflow,
        items: record.items.map((item) => structuredClone(item)),
        policy: structuredClone(record.policy),
      });

      if (record.policy.attemptReusePolicy === 'single-use') {
        matchingAuth.consumedAtMs = nowMs;
        matchingAuth.attemptId = created.attemptId;
      }
      return created;
    }

    if (options?.allowAuthorToken === true && constantTimeMatch(token, this.authorTokenHash)) {
      if (record.permittedWorkflow !== requiredWorkflow) {
        throw new ProviderError({
          code: 'DRAFT_WORKFLOW_MISMATCH',
          message: `Draft "${draftId}" is bound to "${record.permittedWorkflow}" workflow and cannot create a "${requiredWorkflow}" attempt.`,
          category: 'authentication',
          retryable: false,
        });
      }
      return createAttemptFn({
        title: record.title,
        permittedWorkflow: record.permittedWorkflow,
        items: record.items.map((item) => structuredClone(item)),
        policy: structuredClone(record.policy),
      });
    }

    throw new ProviderError({
      code: 'DRAFT_UNAUTHORIZED',
      message:
        'Valid workflow-matching learner draft authorization token is required to start an administered attempt.',
      category: 'authentication',
      retryable: false,
    });
  }
}
