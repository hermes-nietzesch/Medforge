/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {createHash, randomBytes, timingSafeEqual} from 'node:crypto';
import {
  cancelAssessmentAttempt,
  createAssessmentAttempt,
  evaluateAssessmentAttempt,
  LearnerAttemptSnapshot,
  projectAttemptResults,
  ProjectedAttemptResults,
  startAssessmentAttempt,
  submitAssessmentAttempt,
  toLearnerAttemptSnapshot,
} from '@medforge/assessment';
import {ProviderError} from '@medforge/providers';
import {
  AssessmentAttempt,
  AssessmentItem,
  AssessmentResponse,
  ManualEvaluationInput,
  NegativeMarkingPolicy,
} from '@medforge/schemas';
import {assertAssessmentServerRuntime} from './runtimeGuard.js';

export interface AssessmentAttemptStoreOptions {
  maxAttempts?: number;
  ttlMs?: number;
  /**
   * Administrative examiner secret configured strictly on the server (e.g. ASSESSMENT_EXAMINER_TOKEN).
   * When omitted, examiner evaluation and examiner result projections fail closed.
   */
  examinerAuthToken?: string;
  now?: () => number;
}

export interface CreateServerAttemptInput {
  attemptId?: string;
  title?: string;
  items: readonly AssessmentItem[];
  mode?: 'administered' | 'practice';
  releaseExplanationsOnSubmit?: boolean;
  releaseCorrectnessOnSubmit?: boolean;
  releaseAggregateScoreWhenCorrectnessWithheld?: boolean;
  allowOsceGlobalRatingOverride?: boolean;
  negativeMarking?: NegativeMarkingPolicy;
}

/**
 * Learner-facing response when creating a server-administered attempt.
 * Deliberately NEVER includes examiner credentials or answer keys.
 */
export interface CreatedServerAttempt {
  attemptId: string;
  mode: 'administered' | 'practice';
  snapshot: LearnerAttemptSnapshot;
  learnerAccessToken: string;
  expiresAt: string;
}

export type LearnerAttemptResultsView = ProjectedAttemptResults;

interface StoredAttemptRecord {
  attempt: AssessmentAttempt;
  mode: 'administered' | 'practice';
  ownerLearnerId?: string;
  learnerTokenHash: string;
  createdAtMs: number;
  expiresAtMs: number;
}

function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

function constantTimeTokenMatch(
  candidate: string | undefined,
  expectedHash: string | undefined,
): boolean {
  if (!candidate || !expectedHash) {
    return false;
  }
  const actualBuf = Buffer.from(hashToken(candidate), 'utf8');
  const expectedBuf = Buffer.from(expectedHash, 'utf8');
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(actualBuf, expectedBuf);
}

/**
 * Server-side attempt store maintaining full answer keys, examiner rubrics,
 * TTL pruning, bounded capacity, and strict privilege separation between
 * ordinary learners (`learnerAccessToken`) and server-configured examiners (`examinerAuthToken`).
 *
 * Single-instance local-development trust boundary: in-memory state resets on restart
 * and does not coordinate across replicas.
 */
export class InMemoryAssessmentAttemptStore {
  private readonly records = new Map<string, StoredAttemptRecord>();
  private readonly maxAttempts: number;
  private readonly ttlMs: number;
  private readonly serverExaminerTokenHash?: string;
  private readonly now: () => number;

  constructor(options: AssessmentAttemptStoreOptions = {}) {
    assertAssessmentServerRuntime('InMemoryAssessmentAttemptStore');
    this.maxAttempts = Math.max(1, options.maxAttempts ?? 100);
    this.ttlMs = Math.max(1_000, options.ttlMs ?? 30 * 60 * 1000);
    this.serverExaminerTokenHash = options.examinerAuthToken
      ? hashToken(options.examinerAuthToken)
      : undefined;
    this.now = options.now ?? (() => Date.now());
  }

  get activeCount(): number {
    this.pruneExpired();
    return this.records.size;
  }

  get examinerConfigured(): boolean {
    return this.serverExaminerTokenHash !== undefined;
  }

  pruneExpired(): number {
    const nowMs = this.now();
    let removed = 0;
    for (const [id, record] of this.records.entries()) {
      if (record.expiresAtMs <= nowMs) {
        this.records.delete(id);
        removed += 1;
      }
    }
    return removed;
  }

  createAttempt(input: CreateServerAttemptInput): CreatedServerAttempt {
    assertAssessmentServerRuntime('createAttempt');
    this.pruneExpired();

    if (this.records.size >= this.maxAttempts) {
      throw new ProviderError({
        code: 'ATTEMPT_CAPACITY_EXCEEDED',
        message: `Maximum active assessment attempt capacity (${this.maxAttempts}) reached.`,
        category: 'rate_limit',
        retryable: true,
        details: {maxAttempts: this.maxAttempts},
      });
    }

    const attemptId = input.attemptId ?? `attempt-${randomBytes(8).toString('hex')}`;
    if (this.records.has(attemptId)) {
      throw new ProviderError({
        code: 'DUPLICATE_ATTEMPT_ID',
        message: `Assessment attempt "${attemptId}" already exists.`,
        category: 'validation',
        retryable: false,
      });
    }

    const createdAtMs = this.now();
    const expiresAtMs = createdAtMs + this.ttlMs;
    const learnerAccessToken = randomBytes(24).toString('hex');
    const mode = input.mode ?? 'administered';

    const nowDateFn = () => new Date(createdAtMs);
    const created = createAssessmentAttempt({
      id: attemptId,
      title: input.title ?? 'Source-Grounded Educational Assessment',
      items: input.items,
      negativeMarking: input.negativeMarking,
      releaseExplanationsOnSubmit: input.releaseExplanationsOnSubmit ?? true,
      releaseCorrectnessOnSubmit: input.releaseCorrectnessOnSubmit ?? true,
      releaseAggregateScoreWhenCorrectnessWithheld:
        input.releaseAggregateScoreWhenCorrectnessWithheld ?? false,
      allowOsceGlobalRatingOverride: input.allowOsceGlobalRatingOverride ?? false,
      now: nowDateFn,
    });
    const started = startAssessmentAttempt(created, nowDateFn);

    this.records.set(attemptId, {
      attempt: started,
      mode,
      ownerLearnerId: (input as CreateServerAttemptInput & {ownerLearnerId?: string}).ownerLearnerId,
      learnerTokenHash: hashToken(learnerAccessToken),
      createdAtMs,
      expiresAtMs,
    });

    return {
      attemptId,
      mode,
      snapshot: toLearnerAttemptSnapshot(started, {mode}),
      learnerAccessToken,
      expiresAt: new Date(expiresAtMs).toISOString(),
    };
  }

  getLearnerSnapshot(attemptId: string, learnerToken: string | undefined): LearnerAttemptSnapshot {
    const record = this.requireAuthorizedRecord(attemptId, learnerToken, 'learner');
    return toLearnerAttemptSnapshot(record.attempt, {mode: record.mode});
  }

  submitAttempt(
    attemptId: string,
    learnerToken: string | undefined,
    responses: readonly AssessmentResponse[],
  ): LearnerAttemptResultsView {
    const record = this.requireAuthorizedRecord(attemptId, learnerToken, 'learner');
    try {
      const next = submitAssessmentAttempt(record.attempt, responses, () => new Date(this.now()));
      record.attempt = next;
      return this.projectRecordResults(record, 'learner');
    } catch (err) {
      throw new ProviderError({
        code: 'INVALID_ATTEMPT_SUBMISSION',
        message: err instanceof Error ? err.message : 'Invalid assessment submission.',
        category: 'validation',
        retryable: false,
      });
    }
  }

  cancelAttempt(attemptId: string, learnerToken: string | undefined): LearnerAttemptSnapshot {
    const record = this.requireAuthorizedRecord(attemptId, learnerToken, 'learner');
    record.attempt = cancelAssessmentAttempt(record.attempt, () => new Date(this.now()));
    return toLearnerAttemptSnapshot(record.attempt, {mode: record.mode});
  }

  evaluateAttempt(
    attemptId: string,
    examinerToken: string | undefined,
    evaluations: readonly ManualEvaluationInput[],
  ): LearnerAttemptResultsView {
    const record = this.requireAuthorizedRecord(attemptId, examinerToken, 'examiner');
    try {
      const next = evaluateAssessmentAttempt(
        record.attempt,
        evaluations,
        () => new Date(this.now()),
      );
      record.attempt = next;
      return this.projectRecordResults(record, 'examiner');
    } catch (err) {
      throw new ProviderError({
        code: 'INVALID_MANUAL_EVALUATION',
        message: err instanceof Error ? err.message : 'Invalid manual evaluation.',
        category: 'validation',
        retryable: false,
      });
    }
  }

  getResults(
    attemptId: string,
    token: string | undefined,
    role: 'learner' | 'examiner' = 'learner',
  ): LearnerAttemptResultsView {
    const record = this.requireAuthorizedRecord(attemptId, token, role);
    return this.projectRecordResults(record, role);
  }

  /**
   * Server-only trusted resolution of a learner's own AssessmentAttempt for adaptive
   * learning evidence ingestion. Verifies learner ownership token (`learnerAccessToken`)
   * and returns a deep-cloned attempt + mode strictly inside server memory (never
   * serialized directly to browsers).
   */
  getTrustedAttemptForLearner(
    attemptId: string,
    learnerToken: string | undefined,
  ): {
    attempt: AssessmentAttempt;
    mode: 'administered' | 'practice';
    ownerLearnerId?: string;
    expiresAtMs: number;
  } {
    assertAssessmentServerRuntime('getTrustedAttemptForLearner');
    const record = this.requireAuthorizedRecord(attemptId, learnerToken, 'learner');
    return {
      attempt: structuredClone(record.attempt),
      mode: record.mode,
      ownerLearnerId: record.ownerLearnerId,
      expiresAtMs: record.expiresAtMs,
    };
  }

  private requireAuthorizedRecord(
    attemptId: string,
    token: string | undefined,
    role: 'learner' | 'examiner',
  ): StoredAttemptRecord {
    this.pruneExpired();

    if (role === 'examiner') {
      if (!this.serverExaminerTokenHash) {
        throw new ProviderError({
          code: 'EXAMINER_AUTHORIZATION_NOT_CONFIGURED',
          message:
            'Examiner operations are disabled because ASSESSMENT_EXAMINER_TOKEN is not configured on the server.',
          category: 'configuration',
          retryable: false,
        });
      }
      if (!constantTimeTokenMatch(token, this.serverExaminerTokenHash)) {
        throw new ProviderError({
          code: 'EXAMINER_AUTHORIZATION_REQUIRED',
          message:
            'Valid administrative examiner authorization token is required; learner credentials cannot authorize examiner actions.',
          category: 'authentication',
          retryable: false,
        });
      }
    }

    const record = this.records.get(attemptId);
    if (!record) {
      throw new ProviderError({
        code: 'ATTEMPT_NOT_FOUND',
        message: `Assessment attempt "${attemptId}" was not found or has expired.`,
        category: 'validation',
        retryable: false,
      });
    }

    if (role === 'examiner') {
      return record;
    }

    const learnerAuthorized = constantTimeTokenMatch(token, record.learnerTokenHash);
    if (!learnerAuthorized) {
      throw new ProviderError({
        code: 'ATTEMPT_UNAUTHORIZED',
        message: 'Valid learner attempt token is required for this operation.',
        category: 'authentication',
        retryable: false,
      });
    }
    return record;
  }

  private projectRecordResults(
    record: StoredAttemptRecord,
    role: 'learner' | 'examiner',
  ): LearnerAttemptResultsView {
    try {
      return projectAttemptResults(record.attempt, {role});
    } catch (err) {
      throw new ProviderError({
        code:
          record.attempt.status === 'cancelled'
            ? 'ATTEMPT_CANCELLED'
            : 'ATTEMPT_NOT_SUBMITTED',
        message:
          err instanceof Error
            ? err.message
            : 'Attempt results and explanations are not released until submission.',
        category: 'validation',
        retryable: false,
      });
    }
  }
}
