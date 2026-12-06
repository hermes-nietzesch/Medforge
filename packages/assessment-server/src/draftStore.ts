/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {createHash, randomBytes, timingSafeEqual} from 'node:crypto';
import {toLearnerVisibleItem} from '@medforge/assessment';
import {ProviderError} from '@medforge/providers';
import {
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
  learnerPreviewItems: LearnerVisibleAssessmentItem[];
  draftAccessToken: string;
  expiresAt: string;
}

interface StoredDraftRecord {
  draftId: string;
  title: string;
  items: AssessmentItem[];
  ownerTokenHash: string;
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
 * so administered learner workflows never transmit answer keys, rationales, rubrics,
 * or OSCE examiner checklists to browser clients prior to submission.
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

  storeDraft(input: {title?: string; items: readonly AssessmentItem[]}): StoredDraftSummary {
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
      ownerTokenHash: hashSecret(draftAccessToken),
      createdAtMs,
      expiresAtMs,
    });

    return {
      draftId,
      title,
      itemCount: validatedItems.length,
      learnerPreviewItems: validatedItems.map((item) =>
        toLearnerVisibleItem(item, {mode: 'administered'}),
      ),
      draftAccessToken,
      expiresAt: new Date(expiresAtMs).toISOString(),
    };
  }

  /**
   * Resolves immutable deep-cloned AssessmentItems strictly server-side after verifying
   * ownership (`draftAccessToken`) or configured `authorAuthToken`.
   */
  resolveDraftItems(
    draftId: string,
    token: string | undefined,
  ): {title: string; items: AssessmentItem[]} {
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

    const authorized =
      constantTimeMatch(token, record.ownerTokenHash) ||
      constantTimeMatch(token, this.authorTokenHash);
    if (!authorized) {
      throw new ProviderError({
        code: 'DRAFT_UNAUTHORIZED',
        message: 'Valid draft ownership token or author authorization is required to access this assessment draft.',
        category: 'authentication',
        retryable: false,
      });
    }

    return {
      title: record.title,
      items: record.items.map((item) => structuredClone(item)),
    };
  }
}
