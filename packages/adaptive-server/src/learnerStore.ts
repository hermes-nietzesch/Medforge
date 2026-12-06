/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {createHash, randomBytes, timingSafeEqual} from 'node:crypto';
import {
  appendLearningEvent,
  buildReviewSchedule,
  calculateLearningPriorities,
  computeLearnerProgressSnapshot,
  createInitialReviewState,
  createLearnerKnowledgeState,
  detectKnowledgeGaps,
  exportLearningHistory,
  generateAdaptiveStudyPlan,
  generateLearningRecommendations,
  ingestAssessmentAttemptEvidence,
  recomputeLearnerMasteryStates,
  recordReviewEvent,
  replayLearningHistory,
  updateLearnerPreferences,
} from '@medforge/adaptive';
import {ProviderError} from '@medforge/providers';
import {
  AdaptiveLearningPolicy,
  AdaptiveStudyPlan,
  AdaptiveStudySession,
  AssessmentAttempt,
  KnowledgeGap,
  LearnerKnowledgeState,
  LearnerPreferences,
  LearnerProfile,
  LearnerProgressSnapshot,
  LearningGraph,
  LearningHistory,
  LearningPriority,
  LearningRecommendation,
  ReviewCard,
  ReviewEvent,
  ReviewSchedule,
} from '@medforge/schemas';
import {assertAdaptiveServerRuntime} from './runtimeGuard.js';

export interface AdaptiveLearnerStoreOptions {
  maxLearners?: number;
  maxEventsPerLearner?: number;
  ttlMs?: number;
  now?: () => number;
}

export interface CreatedLearnerSession {
  learnerId: string;
  learnerAccessToken: string;
  state: LearnerKnowledgeState;
  snapshot: LearnerProgressSnapshot;
  expiresAt: string;
}

interface StoredLearnerRecord {
  learnerId: string;
  tokenHash: string;
  state: LearnerKnowledgeState;
  createdAtMs: number;
  expiresAtMs: number;
}

function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

function constantTimeMatch(candidate: string | undefined, expectedHash: string | undefined): boolean {
  if (!candidate || !expectedHash) return false;
  const a = Buffer.from(hashToken(candidate), 'utf8');
  const b = Buffer.from(expectedHash, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Bounded, TTL-expiring single-instance server store for authoritative learner knowledge
 * state, enforcing ephemeral per-learner ownership tokens (`learnerAccessToken`, SHA-256
 * + constant-time verified), bounded learner/event capacity, trusted server-side
 * assessment evidence ingestion, and explicit deletion.
 *
 * Single-instance local-development trust boundary: in-memory state resets on restart
 * and is NOT a public multi-tenant database.
 */
export class InMemoryAdaptiveLearnerStore {
  private readonly records = new Map<string, StoredLearnerRecord>();
  private readonly maxLearners: number;
  private readonly maxEventsPerLearner: number;
  private readonly ttlMs: number;
  private readonly now: () => number;

  constructor(options: AdaptiveLearnerStoreOptions = {}) {
    assertAdaptiveServerRuntime('InMemoryAdaptiveLearnerStore');
    this.maxLearners = Math.max(1, options.maxLearners ?? 100);
    this.maxEventsPerLearner = Math.max(10, options.maxEventsPerLearner ?? 1_000);
    this.ttlMs = Math.max(1_000, options.ttlMs ?? 60 * 60 * 1000);
    this.now = options.now ?? (() => Date.now());
  }

  get activeCount(): number {
    this.pruneExpired();
    return this.records.size;
  }

  pruneExpired(): number {
    const nowMs = this.now();
    let removed = 0;
    for (const [id, rec] of this.records.entries()) {
      if (rec.expiresAtMs <= nowMs) {
        this.records.delete(id);
        removed += 1;
      }
    }
    return removed;
  }

  createLearner(input: {
    learnerId?: string;
    displayLabel?: string;
    trainingStage?: LearnerProfile['trainingStage'];
    targetSpecialties?: string[];
    preferences?: Partial<LearnerPreferences>;
    policy?: Partial<AdaptiveLearningPolicy>;
    initialTopics?: Array<{topicId: string; specialty: string; status?: 'unknown' | 'not-introduced'}>;
  }): CreatedLearnerSession {
    assertAdaptiveServerRuntime('createLearner');
    this.pruneExpired();

    if (this.records.size >= this.maxLearners) {
      throw new ProviderError({
        code: 'LEARNER_CAPACITY_EXCEEDED',
        message: `Maximum active adaptive learner capacity (${this.maxLearners}) reached.`,
        category: 'rate_limit',
        retryable: true,
        details: {maxLearners: this.maxLearners},
      });
    }

    const learnerId = input.learnerId ?? `learner-${randomBytes(8).toString('hex')}`;
    if (this.records.has(learnerId)) {
      throw new ProviderError({
        code: 'DUPLICATE_LEARNER_ID',
        message: `Learner "${learnerId}" already exists.`,
        category: 'validation',
        retryable: false,
      });
    }

    const createdAtMs = this.now();
    const expiresAtMs = createdAtMs + this.ttlMs;
    const learnerAccessToken = randomBytes(24).toString('hex');
    const nowDateFn = () => new Date(createdAtMs);

    const state = createLearnerKnowledgeState({
      learnerId,
      displayLabel: input.displayLabel,
      trainingStage: input.trainingStage,
      targetSpecialties: input.targetSpecialties,
      preferences: input.preferences,
      policy: input.policy,
      initialTopics: input.initialTopics,
      now: nowDateFn,
    });

    this.records.set(learnerId, {
      learnerId,
      tokenHash: hashToken(learnerAccessToken),
      state,
      createdAtMs,
      expiresAtMs,
    });

    return {
      learnerId,
      learnerAccessToken,
      state: structuredClone(state),
      snapshot: computeLearnerProgressSnapshot(state, nowDateFn),
      expiresAt: new Date(expiresAtMs).toISOString(),
    };
  }

  getState(
    learnerId: string,
    learnerToken: string | undefined,
  ): {state: LearnerKnowledgeState; snapshot: LearnerProgressSnapshot} {
    const rec = this.requireAuthorizedRecord(learnerId, learnerToken);
    const nowDateFn = () => new Date(this.now());
    return {
      state: structuredClone(rec.state),
      snapshot: computeLearnerProgressSnapshot(rec.state, nowDateFn),
    };
  }

  updatePreferences(
    learnerId: string,
    learnerToken: string | undefined,
    updates: Partial<LearnerPreferences>,
  ): LearnerKnowledgeState {
    const rec = this.requireAuthorizedRecord(learnerId, learnerToken);
    rec.state = updateLearnerPreferences(rec.state, updates, () => new Date(this.now()));
    return structuredClone(rec.state);
  }

  /**
   * Ingests a trusted server-resolved AssessmentAttempt into the learner's state.
   * Never accepts untrusted client-computed scores.
   */
  ingestTrustedAssessmentAttempt(
    learnerId: string,
    learnerToken: string | undefined,
    input: {attempt: AssessmentAttempt; assessmentMode: 'administered' | 'practice'},
  ) {
    const rec = this.requireAuthorizedRecord(learnerId, learnerToken);
    this.assertEventCapacity(rec.state, input.attempt.itemSnapshots.length);
    try {
      const res = ingestAssessmentAttemptEvidence(rec.state, {
        attempt: input.attempt,
        assessmentMode: input.assessmentMode,
        now: () => new Date(this.now()),
      });
      rec.state = res.state;
      return {
        ...res,
        state: structuredClone(res.state),
        snapshot: computeLearnerProgressSnapshot(res.state, () => new Date(this.now())),
      };
    } catch (err) {
      throw new ProviderError({
        code: 'INVALID_ASSESSMENT_EVIDENCE',
        message: err instanceof Error ? err.message : 'Invalid assessment evidence.',
        category: 'validation',
        retryable: false,
      });
    }
  }

  recordReview(
    learnerId: string,
    learnerToken: string | undefined,
    input: {card?: ReviewCard; event: ReviewEvent},
  ): {state: LearnerKnowledgeState; schedule: ReviewSchedule} {
    const rec = this.requireAuthorizedRecord(learnerId, learnerToken);
    this.assertEventCapacity(rec.state, 1);

    const nowDateFn = () => new Date(this.now());
    const next = structuredClone(rec.state);
    let cardState = next.reviewStates[input.event.cardId];
    if (!cardState) {
      if (!input.card) {
        throw new ProviderError({
          code: 'REVIEW_CARD_NOT_FOUND',
          message: `Review card "${input.event.cardId}" not found; supply card metadata when recording its first review.`,
          category: 'validation',
          retryable: false,
        });
      }
      cardState = createInitialReviewState(input.card, nowDateFn);
    }

    try {
      const {state: updatedCardState} = recordReviewEvent(cardState, input.event, {
        policy: next.policy,
        onDuplicate: 'reject',
      });
      next.reviewStates[updatedCardState.cardId] = updatedCardState;
      const withEvent = appendLearningEvent(
        next,
        {
          eventId: `evt-review-${input.event.eventId}`,
          schemaVersion: '1.0.0',
          learnerId: next.learnerId,
          eventType: 'review-completed',
          occurredAt: input.event.reviewedAt,
          topicId: updatedCardState.topicId,
          conceptIds: updatedCardState.conceptId ? [updatedCardState.conceptId] : [],
          reviewCardId: updatedCardState.cardId,
          demonstratesAssessmentPerformance: input.event.outcomeOrigin !== 'self-reported-recall',
          metadata: {
            quality: input.event.quality,
            outcomeOrigin: input.event.outcomeOrigin,
          },
        },
        {onDuplicate: 'ignore', now: nowDateFn},
      ).state;

      rec.state = recomputeLearnerMasteryStates(withEvent, nowDateFn().toISOString());
      return {
        state: structuredClone(rec.state),
        schedule: buildReviewSchedule(rec.state.reviewStates, nowDateFn),
      };
    } catch (err) {
      throw new ProviderError({
        code: 'INVALID_REVIEW_EVENT',
        message: err instanceof Error ? err.message : 'Invalid review event.',
        category: 'validation',
        retryable: false,
      });
    }
  }

  getRecommendations(
    learnerId: string,
    learnerToken: string | undefined,
    options: {
      graph?: LearningGraph;
      maxRecommendations?: number;
    } = {},
  ): {
    recommendations: LearningRecommendation[];
    gaps: KnowledgeGap[];
    priorities: LearningPriority[];
    reviewSchedule: ReviewSchedule;
  } {
    const rec = this.requireAuthorizedRecord(learnerId, learnerToken);
    const nowDateFn = () => new Date(this.now());
    const gaps = detectKnowledgeGaps(rec.state, {graph: options.graph, now: nowDateFn});
    const priorities = calculateLearningPriorities(rec.state, {
      graph: options.graph,
      gaps,
      now: nowDateFn,
    });
    const recommendations = generateLearningRecommendations(rec.state, {
      graph: options.graph,
      maxRecommendations: options.maxRecommendations,
      now: nowDateFn,
    });
    const reviewSchedule = buildReviewSchedule(rec.state.reviewStates, nowDateFn);
    return {recommendations, gaps, priorities, reviewSchedule};
  }

  generateStudyPlan(
    learnerId: string,
    learnerToken: string | undefined,
    options: {
      planDate: string;
      graph?: LearningGraph;
      lockedSessions?: readonly AdaptiveStudySession[];
    },
  ): AdaptiveStudyPlan {
    const rec = this.requireAuthorizedRecord(learnerId, learnerToken);
    const nowDateFn = () => new Date(this.now());
    const plan = generateAdaptiveStudyPlan(rec.state, {
      planDate: options.planDate,
      graph: options.graph,
      lockedSessions: options.lockedSessions,
      now: nowDateFn,
    });

    if (rec.state.events.length < this.maxEventsPerLearner) {
      rec.state = appendLearningEvent(
        rec.state,
        {
          eventId: `evt-plan-${plan.id}-${this.now()}`,
          schemaVersion: '1.0.0',
          learnerId: rec.learnerId,
          eventType: 'study-plan-regenerated',
          occurredAt: nowDateFn().toISOString(),
          conceptIds: [],
          studyPlanId: plan.id,
          demonstratesAssessmentPerformance: false,
          metadata: {scheduledStudyMinutes: plan.scheduledStudyMinutes},
        },
        {onDuplicate: 'ignore', now: nowDateFn},
      ).state;
    }

    return plan;
  }

  getHistory(learnerId: string, learnerToken: string | undefined): LearningHistory {
    const rec = this.requireAuthorizedRecord(learnerId, learnerToken);
    return exportLearningHistory(rec.state, {
      provenanceClass: 'server-authoritative',
      now: () => new Date(this.now()),
    });
  }

  /**
   * Safely imports a validated local practice history by replaying events/evidence
   * from scratch and tagging all imported evidence as `imported-practice-only` so
   * external imports cannot forge authoritative administered evidence.
   */
  importPracticeHistory(
    learnerId: string,
    learnerToken: string | undefined,
    history: LearningHistory,
  ): LearnerKnowledgeState {
    const rec = this.requireAuthorizedRecord(learnerId, learnerToken);
    if (history.events.length > this.maxEventsPerLearner) {
      throw new ProviderError({
        code: 'LEARNER_HISTORY_LIMIT_EXCEEDED',
        message: `Imported history exceeds maximum event capacity (${this.maxEventsPerLearner}).`,
        category: 'validation',
        retryable: false,
      });
    }
    try {
      rec.state = replayLearningHistory(rec.state.profile, rec.state.policy, history, {
        treatImportedAsPracticeOnly: true,
        now: () => new Date(this.now()),
      });
      return structuredClone(rec.state);
    } catch (err) {
      throw new ProviderError({
        code: 'INVALID_LEARNING_HISTORY',
        message: err instanceof Error ? err.message : 'Invalid learning history import.',
        category: 'validation',
        retryable: false,
      });
    }
  }

  deleteLearner(learnerId: string, learnerToken: string | undefined): {deleted: true; learnerId: string} {
    this.requireAuthorizedRecord(learnerId, learnerToken);
    this.records.delete(learnerId);
    return {deleted: true, learnerId};
  }

  private assertEventCapacity(state: LearnerKnowledgeState, incomingCount: number): void {
    if (state.events.length + incomingCount > this.maxEventsPerLearner) {
      throw new ProviderError({
        code: 'LEARNER_HISTORY_LIMIT_EXCEEDED',
        message: `Maximum event history capacity per learner (${this.maxEventsPerLearner}) reached.`,
        category: 'rate_limit',
        retryable: false,
      });
    }
  }

  private requireAuthorizedRecord(
    learnerId: string,
    token: string | undefined,
  ): StoredLearnerRecord {
    this.pruneExpired();
    const record = this.records.get(learnerId);
    if (!record) {
      throw new ProviderError({
        code: 'LEARNER_NOT_FOUND',
        message: `Adaptive learner "${learnerId}" was not found or has expired.`,
        category: 'validation',
        retryable: false,
      });
    }
    if (!constantTimeMatch(token, record.tokenHash)) {
      throw new ProviderError({
        code: 'LEARNER_UNAUTHORIZED',
        message: 'Valid X-Learner-Token authorization is required to access this learner record.',
        category: 'authentication',
        retryable: false,
      });
    }
    return record;
  }
}
