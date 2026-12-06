/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {createHash, randomBytes, timingSafeEqual} from 'node:crypto';
import {
  cancelAssessmentAttempt,
  createAssessmentAttempt,
  evaluateAssessmentAttempt,
  generateAssessmentFeedback,
  LearnerAttemptSnapshot,
  scoreAssessmentAttempt,
  startAssessmentAttempt,
  submitAssessmentAttempt,
  toLearnerAttemptSnapshot,
} from '@medforge/assessment';
import {ProviderError} from '@medforge/providers';
import {
  AssessmentAttempt,
  AssessmentFeedback,
  AssessmentItem,
  AssessmentResponse,
  AssessmentScore,
  ManualEvaluationInput,
  NegativeMarkingPolicy,
} from '@medforge/schemas';
import {assertAssessmentServerRuntime} from './runtimeGuard.js';

export interface AssessmentAttemptStoreOptions {
  maxAttempts?: number;
  ttlMs?: number;
  examinerAuthToken?: string;
  now?: () => number;
}

export interface CreateServerAttemptInput {
  attemptId?: string;
  title?: string;
  items: readonly AssessmentItem[];
  releaseExplanationsOnSubmit?: boolean;
  negativeMarking?: NegativeMarkingPolicy;
}

export interface CreatedServerAttempt {
  attemptId: string;
  snapshot: LearnerAttemptSnapshot;
  learnerAccessToken: string;
  examinerAccessToken: string;
  expiresAt: string;
}

export interface LearnerAttemptResultsView {
  attemptId: string;
  status: AssessmentAttempt['status'];
  score: AssessmentScore;
  feedback: AssessmentFeedback;
  explanationsReleased: boolean;
  releasedExplanations: ReadonlyArray<{
    itemId: string;
    itemType: 'mcq' | 'seq' | 'osce';
    correctOptionId?: string;
    correctExplanation?: string;
    distractorExplanations?: Record<string, string>;
    expectedAnswerOutline?: string;
    examinerInstructions?: string;
  }>;
}

interface StoredAttemptRecord {
  attempt: AssessmentAttempt;
  learnerTokenHash: string;
  examinerTokenHash: string;
  createdAtMs: number;
  expiresAtMs: number;
}

function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

function constantTimeTokenMatch(candidate: string | undefined, expectedHash: string | undefined): boolean {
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
 * TTL pruning, bounded capacity, and separate learner vs examiner authorization tokens.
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
    const examinerAccessToken = randomBytes(24).toString('hex');

    const nowDateFn = () => new Date(createdAtMs);
    const created = createAssessmentAttempt({
      id: attemptId,
      title: input.title ?? 'Source-Grounded Educational Assessment',
      items: input.items,
      negativeMarking: input.negativeMarking,
      releaseExplanationsOnSubmit: input.releaseExplanationsOnSubmit ?? true,
      now: nowDateFn,
    });
    const started = startAssessmentAttempt(created, nowDateFn);

    this.records.set(attemptId, {
      attempt: started,
      learnerTokenHash: hashToken(learnerAccessToken),
      examinerTokenHash: hashToken(examinerAccessToken),
      createdAtMs,
      expiresAtMs,
    });

    return {
      attemptId,
      snapshot: toLearnerAttemptSnapshot(started),
      learnerAccessToken,
      examinerAccessToken,
      expiresAt: new Date(expiresAtMs).toISOString(),
    };
  }

  getLearnerSnapshot(attemptId: string, learnerToken: string | undefined): LearnerAttemptSnapshot {
    const record = this.requireAuthorizedRecord(attemptId, learnerToken, 'learner');
    return toLearnerAttemptSnapshot(record.attempt);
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
      return this.buildResultsView(record, false);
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
    return toLearnerAttemptSnapshot(record.attempt);
  }

  evaluateAttempt(
    attemptId: string,
    examinerToken: string | undefined,
    evaluations: readonly ManualEvaluationInput[],
  ): LearnerAttemptResultsView {
    const record = this.requireAuthorizedRecord(attemptId, examinerToken, 'examiner');
    try {
      const next = evaluateAssessmentAttempt(record.attempt, evaluations, () => new Date(this.now()));
      record.attempt = next;
      return this.buildResultsView(record, true);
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
    return this.buildResultsView(record, role === 'examiner');
  }

  private requireAuthorizedRecord(
    attemptId: string,
    token: string | undefined,
    role: 'learner' | 'examiner',
  ): StoredAttemptRecord {
    this.pruneExpired();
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
      const authorized =
        constantTimeTokenMatch(token, record.examinerTokenHash) ||
        constantTimeTokenMatch(token, this.serverExaminerTokenHash);
      if (!authorized) {
        throw new ProviderError({
          code: 'EXAMINER_AUTHORIZATION_REQUIRED',
          message: 'Valid examiner authorization token is required to evaluate assessment attempts.',
          category: 'authentication',
          retryable: false,
        });
      }
      return record;
    }

    const authorized =
      constantTimeTokenMatch(token, record.learnerTokenHash) ||
      constantTimeTokenMatch(token, record.examinerTokenHash) ||
      constantTimeTokenMatch(token, this.serverExaminerTokenHash);

    if (!authorized) {
      throw new ProviderError({
        code: 'ATTEMPT_UNAUTHORIZED',
        message: 'Valid learner attempt token is required for this operation.',
        category: 'authentication',
        retryable: false,
      });
    }
    return record;
  }

  private buildResultsView(
    record: StoredAttemptRecord,
    isExaminer: boolean,
  ): LearnerAttemptResultsView {
    const {attempt} = record;
    const isSubmittedOrLater = attempt.status === 'submitted' || attempt.status === 'evaluated';
    if (!isSubmittedOrLater && !isExaminer) {
      throw new ProviderError({
        code: 'ATTEMPT_NOT_SUBMITTED',
        message: 'Attempt results and explanations are not released until submission.',
        category: 'validation',
        retryable: false,
      });
    }

    const score =
      attempt.score ??
      scoreAssessmentAttempt({
        items: attempt.itemSnapshots,
        responses: attempt.responses,
        manualEvaluations: attempt.manualEvaluations,
        negativeMarking: attempt.negativeMarking,
      });

    const explanationsReleased =
      isExaminer || (isSubmittedOrLater && attempt.releaseExplanationsOnSubmit);

    const feedback = generateAssessmentFeedback(attempt, {
      releaseExplanations: explanationsReleased,
    });

    const releasedExplanations = explanationsReleased
      ? attempt.itemSnapshots.map((item) => {
          if (item.itemType === 'mcq') {
            return {
              itemId: item.id,
              itemType: 'mcq' as const,
              correctOptionId: item.correctOptionId,
              correctExplanation: item.correctExplanation,
              distractorExplanations: item.distractorExplanations,
            };
          }
          if (item.itemType === 'seq') {
            return {
              itemId: item.id,
              itemType: 'seq' as const,
              expectedAnswerOutline: item.expectedAnswerOutline,
            };
          }
          return {
            itemId: item.id,
            itemType: 'osce' as const,
            examinerInstructions: item.examinerInstructions,
          };
        })
      : [];

    return {
      attemptId: attempt.id,
      status: attempt.status,
      score,
      feedback,
      explanationsReleased,
      releasedExplanations,
    };
  }
}
