/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {createHash, randomBytes, timingSafeEqual} from 'node:crypto';
import {
  appendLearningEvent,
  assertLearnerStateWithinCapacity,
  buildReviewSchedule,
  calculateLearningPriorities,
  computeLearnerProgressSnapshot,
  createInitialReviewState,
  createLearnerKnowledgeState,
  detectKnowledgeGaps,
  exportLearningHistory,
  generateAdaptiveStudyPlan,
  generateLearningRecommendations,
  importUntrustedPracticeHistory,
  ingestAssessmentAttemptEvidence,
  recomputeLearnerMasteryStates,
  recordReviewEvent,
  updateLearnerPreferences,
  type AvailableResourceSummary,
  type LearnerStateCapacityBounds,
} from '@medforge/adaptive';
import {ProviderError} from '@medforge/providers';
import {
  AdaptiveLearningPolicy,
  AdaptiveLearningPolicySchema,
  AdaptiveStudyPlan,
  AdaptiveStudySession,
  AssessmentAttempt,
  KnowledgeGap,
  LearnerKnowledgeState,
  LearnerPreferences,
  LearnerProfile,
  LearnerProgressSnapshot,
  LearningEvent,
  LearningGraph,
  LearningHistory,
  LearningPriority,
  LearningRecommendation,
  ReviewCard,
  ReviewCardSchema,
  ReviewEvent,
  ReviewEventSchema,
  ReviewSchedule,
} from '@medforge/schemas';
import {assertAdaptiveServerRuntime} from './runtimeGuard.js';

export interface AdaptiveLearnerStoreOptions {
  maxLearners?: number;
  maxEventsPerLearner?: number;
  maxAttemptBindings?: number;
  /** Optional explicit per-collection cumulative capacity bounds */
  capacityBounds?: LearnerStateCapacityBounds;
  ttlMs?: number;
  /** Server-controlled authoritative adaptive policy (learners cannot override) */
  authoritativePolicy?: Partial<AdaptiveLearningPolicy>;
  /** Optional server-configured admin token enabling explicit attempt reassignment */
  adminAuthToken?: string;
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

interface AttemptBindingRecord {
  attemptId: string;
  learnerId: string;
  boundAtMs: number;
  expiresAtMs: number;
  learnerDeleted: boolean;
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
 * state enforcing:
 * - Ephemeral per-learner ownership tokens (`learnerAccessToken`, SHA-256 + `timingSafeEqual`).
 * - Server-controlled `authoritativePolicy` (ordinary learner requests cannot override weights/thresholds).
 * - Exclusive atomic assessment-to-learner ownership binding (`attemptBindings`) so one assessment
 *   attempt can NEVER contribute evidence to multiple learners; tombstoned on learner deletion until TTL.
 * - Strict review provenance enforcement (ordinary learner reviews accept `self-reported-recall` only,
 *   reject future-dated timestamps, enforce cross-card duplicate eventId protection, and commit atomically).
 * - Quarantined untrusted practice history imports via `importUntrustedPracticeHistory`.
 */
export class InMemoryAdaptiveLearnerStore {
  private readonly records = new Map<string, StoredLearnerRecord>();
  private readonly attemptBindings = new Map<string, AttemptBindingRecord>();
  private readonly maxLearners: number;
  private readonly maxEventsPerLearner: number;
  private readonly maxAttemptBindings: number;
  private readonly capacityBounds: Required<Omit<LearnerStateCapacityBounds, 'maxEvidenceRecords'>>;
  private readonly ttlMs: number;
  private readonly authoritativePolicy: AdaptiveLearningPolicy;
  private readonly adminTokenHash?: string;
  private readonly now: () => number;

  constructor(options: AdaptiveLearnerStoreOptions = {}) {
    assertAdaptiveServerRuntime('InMemoryAdaptiveLearnerStore');
    this.maxLearners = Math.max(1, options.maxLearners ?? 100);
    this.maxEventsPerLearner = Math.max(10, options.maxEventsPerLearner ?? 1_000);
    this.maxAttemptBindings = Math.max(
      this.maxLearners * 10,
      options.maxAttemptBindings ?? this.maxLearners * 20,
    );
    const cb = options.capacityBounds ?? {};
    this.capacityBounds = {
      maxEvents: cb.maxEvents ?? this.maxEventsPerLearner,
      maxAuthoritativeEvidence: cb.maxAuthoritativeEvidence ?? this.maxEventsPerLearner,
      maxImportedEvidence:
        cb.maxImportedEvidence ?? cb.maxEvidenceRecords ?? this.maxEventsPerLearner,
      maxReviewCards: cb.maxReviewCards ?? Math.min(500, this.maxEventsPerLearner),
      maxReviewEvents: cb.maxReviewEvents ?? this.maxEventsPerLearner * 2,
      maxMasteryUpdates: cb.maxMasteryUpdates ?? this.maxEventsPerLearner * 2,
      maxPendingEvaluations: cb.maxPendingEvaluations ?? Math.min(500, this.maxEventsPerLearner),
    };
    this.ttlMs = Math.max(1_000, options.ttlMs ?? 60 * 60 * 1000);
    this.authoritativePolicy = AdaptiveLearningPolicySchema.parse(
      options.authoritativePolicy ?? {},
    );
    this.adminTokenHash = options.adminAuthToken ? hashToken(options.adminAuthToken) : undefined;
    this.now = options.now ?? (() => Date.now());
  }

  get activeCount(): number {
    this.pruneExpired();
    return this.records.size;
  }

  get activeBindingCount(): number {
    this.pruneExpired();
    return this.attemptBindings.size;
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
    for (const [attemptId, binding] of this.attemptBindings.entries()) {
      if (binding.expiresAtMs <= nowMs) {
        this.attemptBindings.delete(attemptId);
      }
    }
    return removed;
  }

  /**
   * Creates a learner profile strictly governed by server-controlled `authoritativePolicy`.
   * Rejects any caller attempt to supply custom algorithm policy overrides.
   */
  createLearner(input: {
    learnerId?: string;
    displayLabel?: string;
    trainingStage?: LearnerProfile['trainingStage'];
    targetSpecialties?: string[];
    preferences?: Partial<LearnerPreferences>;
    initialTopics?: Array<{topicId: string; specialty: string; status?: 'unknown' | 'not-introduced'}>;
    policy?: unknown;
  }): CreatedLearnerSession {
    assertAdaptiveServerRuntime('createLearner');
    this.pruneExpired();

    if (input.policy !== undefined) {
      throw new ProviderError({
        code: 'POLICY_OVERRIDE_FORBIDDEN',
        message:
          'Ordinary learner creation cannot override server-controlled authoritative adaptive policy weights or thresholds.',
        category: 'validation',
        retryable: false,
      });
    }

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
      policy: this.authoritativePolicy,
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
   * Explicitly records a passive non-assessment learning event (e.g., `study-session-completed`,
   * `material-viewed`, `learning-objective-introduced`). Always enforces
   * `demonstratesAssessmentPerformance: false` so passive study never inflates mastery.
   */
  recordStudyEvent(
    learnerId: string,
    learnerToken: string | undefined,
    input: {
      eventId?: string;
      eventType:
        | 'material-viewed'
        | 'learning-objective-introduced'
        | 'study-session-completed'
        | 'recommendation-accepted'
        | 'recommendation-dismissed';
      topicId?: string;
      specialty?: string;
      sourceDocumentId?: string;
      recommendationId?: string;
      metadata?: Record<string, string | number | boolean>;
    },
  ): {state: LearnerKnowledgeState; snapshot: LearnerProgressSnapshot} {
    const rec = this.requireAuthorizedRecord(learnerId, learnerToken);
    this.assertEventCapacity(rec.state, 1);
    const nowDateFn = () => new Date(this.now());
    const event: LearningEvent = {
      eventId: input.eventId ?? `evt-study-${randomBytes(8).toString('hex')}`,
      schemaVersion: '1.0.0',
      learnerId: rec.learnerId,
      eventType: input.eventType,
      occurredAt: nowDateFn().toISOString(),
      topicId: input.topicId,
      conceptIds: [],
      specialty: input.specialty,
      sourceDocumentId: input.sourceDocumentId,
      recommendationId: input.recommendationId,
      demonstratesAssessmentPerformance: false,
      metadata: input.metadata ?? {},
    };
    const candidate = appendLearningEvent(rec.state, event, {
      onDuplicate: 'reject',
      now: nowDateFn,
    }).state;
    this.assertCumulativeCapacity(candidate);
    rec.state = candidate;
    return {
      state: structuredClone(rec.state),
      snapshot: computeLearnerProgressSnapshot(rec.state, nowDateFn),
    };
  }

  /**
   * Authoritatively binds an assessment attempt to a single learner profile (atomic
   * first-assignment) and prevents cross-learner reuse or unauthorized reassignment.
   */
  getAttemptOwner(attemptId: string): string | undefined {
    this.pruneExpired();
    return this.attemptBindings.get(attemptId)?.learnerId;
  }

  /**
   * Administrative-only attempt reassignment. Fails closed when `adminAuthToken` is unset.
   */
  adminReassignAttempt(
    attemptId: string,
    newLearnerId: string,
    adminToken: string | undefined,
  ): {attemptId: string; previousLearnerId?: string; newLearnerId: string} {
    assertAdaptiveServerRuntime('adminReassignAttempt');
    this.pruneExpired();
    if (!this.adminTokenHash) {
      throw new ProviderError({
        code: 'ADMIN_AUTHORIZATION_NOT_CONFIGURED',
        message: 'Administrative attempt reassignment is disabled on this server.',
        category: 'configuration',
        retryable: false,
      });
    }
    if (!constantTimeMatch(adminToken, this.adminTokenHash)) {
      throw new ProviderError({
        code: 'ADMIN_AUTHORIZATION_REQUIRED',
        message: 'Valid administrative authorization token is required to reassign attempt ownership.',
        category: 'authentication',
        retryable: false,
      });
    }
    if (!this.records.has(newLearnerId)) {
      throw new ProviderError({
        code: 'LEARNER_NOT_FOUND',
        message: `Target learner "${newLearnerId}" was not found or has expired.`,
        category: 'validation',
        retryable: false,
      });
    }
    const existing = this.attemptBindings.get(attemptId);
    const previousLearnerId = existing?.learnerId;
    const nowMs = this.now();
    this.attemptBindings.set(attemptId, {
      attemptId,
      learnerId: newLearnerId,
      boundAtMs: nowMs,
      expiresAtMs: nowMs + this.ttlMs,
      learnerDeleted: false,
    });
    return {attemptId, previousLearnerId, newLearnerId};
  }

  /**
   * Ingests a trusted server-resolved AssessmentAttempt into the learner's state.
   * Enforces exclusive learner-to-attempt ownership binding:
   * - If `ownerLearnerId` was pre-bound at attempt creation and differs from `learnerId`, rejects.
   * - Atomically binds `attempt.id -> learnerId` on first ingestion; subsequent attempts to
   *   ingest the same `attempt.id` into a different learner record fail with `ATTEMPT_OWNERSHIP_CONFLICT`.
   */
  ingestTrustedAssessmentAttempt(
    learnerId: string,
    learnerToken: string | undefined,
    input: {
      attempt: AssessmentAttempt;
      assessmentMode: 'administered' | 'practice';
      ownerLearnerId?: string;
      attemptExpiresAtMs?: number;
    },
  ) {
    const rec = this.requireAuthorizedRecord(learnerId, learnerToken);

    // 1. Check pre-bound ownerLearnerId from attemptStore if present
    if (input.ownerLearnerId && input.ownerLearnerId !== learnerId) {
      throw new ProviderError({
        code: 'ATTEMPT_OWNERSHIP_CONFLICT',
        message: `Assessment attempt "${input.attempt.id}" is exclusively bound to a different learner profile.`,
        category: 'authentication',
        retryable: false,
      });
    }

    // 2. Atomic exclusive binding check in attemptBindings
    const existingBinding = this.attemptBindings.get(input.attempt.id);
    if (existingBinding) {
      if (existingBinding.learnerId !== learnerId || existingBinding.learnerDeleted) {
        throw new ProviderError({
          code: 'ATTEMPT_OWNERSHIP_CONFLICT',
          message: `Assessment attempt "${input.attempt.id}" is already bound to another learner profile and cannot be reassigned without administrative authorization.`,
          category: 'authentication',
          retryable: false,
        });
      }
    } else {
      if (this.attemptBindings.size >= this.maxAttemptBindings) {
        throw new ProviderError({
          code: 'ATTEMPT_BINDING_CAPACITY_EXCEEDED',
          message: `Maximum active attempt ownership bindings (${this.maxAttemptBindings}) reached.`,
          category: 'rate_limit',
          retryable: true,
        });
      }
    }

    try {
      const res = ingestAssessmentAttemptEvidence(rec.state, {
        attempt: input.attempt,
        assessmentMode: input.assessmentMode,
        now: () => new Date(this.now()),
      });

      // Enforce cumulative capacity across all collections BEFORE committing state or binding
      this.assertCumulativeCapacity(res.state);

      // Commit binding atomically alongside state update, honoring full attempt lifetime
      const nowMs = this.now();
      const targetExpiry = Math.max(
        rec.expiresAtMs,
        nowMs + this.ttlMs,
        input.attemptExpiresAtMs ?? 0,
      );
      if (!existingBinding) {
        this.attemptBindings.set(input.attempt.id, {
          attemptId: input.attempt.id,
          learnerId,
          boundAtMs: nowMs,
          expiresAtMs: targetExpiry,
          learnerDeleted: false,
        });
      } else if (targetExpiry > existingBinding.expiresAtMs) {
        existingBinding.expiresAtMs = targetExpiry;
      }
      rec.state = res.state;
      return {
        ...res,
        state: structuredClone(res.state),
        snapshot: computeLearnerProgressSnapshot(res.state, () => new Date(this.now())),
      };
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError({
        code: 'INVALID_ASSESSMENT_EVIDENCE',
        message: err instanceof Error ? err.message : 'Invalid assessment evidence.',
        category: 'validation',
        retryable: false,
      });
    }
  }

  /**
   * Records a learner spaced-repetition review event with strict integrity controls:
   * - Ordinary learner requests MUST use `outcomeOrigin: 'self-reported-recall'` and
   *   cannot fabricate `assessment-derived` or `manually-evaluated` provenance.
   * - Validates card ID/metadata consistency and stores card definitions in `reviewCards`.
   * - Rejects future-dated review timestamps and cross-card duplicate event IDs.
   * - Commits review state and learning event atomically.
   */
  recordReview(
    learnerId: string,
    learnerToken: string | undefined,
    input: {card?: ReviewCard; event: ReviewEvent},
  ): {state: LearnerKnowledgeState; schedule: ReviewSchedule} {
    const rec = this.requireAuthorizedRecord(learnerId, learnerToken);
    this.assertEventCapacity(rec.state, 1);

    const event = ReviewEventSchema.parse(input.event);

    // Reject fabricated objective/manual provenance on ordinary learner review endpoint
    if (
      event.outcomeOrigin !== 'self-reported-recall' ||
      event.assessmentAttemptId !== undefined ||
      event.assessmentItemId !== undefined
    ) {
      throw new ProviderError({
        code: 'FABRICATED_REVIEW_PROVENANCE',
        message:
          'Ordinary learner review requests may report "self-reported-recall" only; assessment-derived and manually-evaluated outcomes must be resolved server-side.',
        category: 'validation',
        retryable: false,
      });
    }

    const nowDateFn = () => new Date(this.now());
    const next = structuredClone(rec.state);

    if (input.card) {
      const parsedCard = ReviewCardSchema.parse(input.card);
      if (parsedCard.id !== event.cardId) {
        throw new ProviderError({
          code: 'REVIEW_CARD_MISMATCH',
          message: `Supplied card.id "${parsedCard.id}" does not match event.cardId "${event.cardId}".`,
          category: 'validation',
          retryable: false,
        });
      }
      const existingCard = next.reviewCards[parsedCard.id];
      if (
        existingCard &&
        (existingCard.topicId !== parsedCard.topicId ||
          existingCard.specialty !== parsedCard.specialty)
      ) {
        throw new ProviderError({
          code: 'REVIEW_CARD_CONFLICT',
          message: `Supplied card metadata for "${parsedCard.id}" conflicts with existing card topic/specialty.`,
          category: 'validation',
          retryable: false,
        });
      }
      next.reviewCards[parsedCard.id] = parsedCard;
    }

    let cardState = next.reviewStates[event.cardId];
    if (!cardState) {
      const storedCard = next.reviewCards[event.cardId];
      if (!storedCard) {
        throw new ProviderError({
          code: 'REVIEW_CARD_NOT_FOUND',
          message: `Review card "${event.cardId}" not found; supply card metadata when recording its first review.`,
          category: 'validation',
          retryable: false,
        });
      }
      cardState = createInitialReviewState(storedCard, () => new Date(storedCard.createdAt));
    }

    // Collect all processed review event IDs across ALL cards to prevent cross-card bypass
    const globalProcessedEventIds = new Set<string>();
    for (const [cid, st] of Object.entries(next.reviewStates)) {
      if (cid === event.cardId) continue;
      for (const eid of st.processedEventIds) {
        globalProcessedEventIds.add(eid);
      }
    }

    try {
      const {state: updatedCardState} = recordReviewEvent(cardState, event, {
        policy: next.policy,
        onDuplicate: 'reject',
        now: nowDateFn,
        globalProcessedEventIds,
      });
      next.reviewStates[updatedCardState.cardId] = updatedCardState;
      const withEvent = appendLearningEvent(
        next,
        {
          eventId: `evt-review-${event.eventId}`,
          schemaVersion: '1.0.0',
          learnerId: next.learnerId,
          eventType: 'review-completed',
          occurredAt: event.reviewedAt,
          topicId: updatedCardState.topicId,
          conceptIds: updatedCardState.conceptId ? [updatedCardState.conceptId] : [],
          reviewCardId: updatedCardState.cardId,
          demonstratesAssessmentPerformance: false,
          metadata: {
            quality: event.quality,
            outcomeOrigin: event.outcomeOrigin,
          },
        },
        {onDuplicate: 'reject', now: nowDateFn},
      ).state;

      const recomputed = recomputeLearnerMasteryStates(withEvent, nowDateFn().toISOString());
      this.assertCumulativeCapacity(recomputed);
      // Commit atomically only after review state, learning event, and cumulative capacity checks succeed
      rec.state = recomputed;
      return {
        state: structuredClone(rec.state),
        schedule: buildReviewSchedule(rec.state.reviewStates, nowDateFn),
      };
    } catch (err) {
      if (err instanceof ProviderError) throw err;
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
      availableResources?: readonly AvailableResourceSummary[];
      availableAssessmentTypesByTopic?: Record<string, Array<'mcq' | 'seq' | 'osce'>>;
      maxRecommendations?: number;
      includeBlockedTopics?: boolean;
    } = {},
  ): {
    recommendations: LearningRecommendation[];
    gaps: KnowledgeGap[];
    priorities: LearningPriority[];
    reviewSchedule: ReviewSchedule;
  } {
    const rec = this.requireAuthorizedRecord(learnerId, learnerToken);
    const nowDateFn = () => new Date(this.now());
    const availableResourceTopicIds = options.availableResources
      ? Array.from(new Set(options.availableResources.map((r) => r.topicId)))
      : undefined;
    const gaps = detectKnowledgeGaps(rec.state, {
      graph: options.graph,
      availableResourceTopicIds,
      now: nowDateFn,
    });
    const priorities = calculateLearningPriorities(rec.state, {
      graph: options.graph,
      gaps,
      availableResourceTopicIds,
      now: nowDateFn,
    });
    const recommendations = generateLearningRecommendations(rec.state, {
      graph: options.graph,
      availableResources: options.availableResources,
      availableAssessmentTypesByTopic: options.availableAssessmentTypesByTopic,
      maxRecommendations: options.maxRecommendations,
      includeBlockedTopics: options.includeBlockedTopics,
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
    let plan: AdaptiveStudyPlan;
    try {
      plan = generateAdaptiveStudyPlan(rec.state, {
        planDate: options.planDate,
        graph: options.graph,
        lockedSessions: options.lockedSessions,
        now: nowDateFn,
      });
    } catch (err) {
      throw new ProviderError({
        code: 'INVALID_STUDY_PLAN_CONSTRAINTS',
        message: err instanceof Error ? err.message : 'Invalid study plan constraints.',
        category: 'validation',
        retryable: false,
      });
    }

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
          metadata: {scheduledStudyMinutes: plan.scheduledStudyMinutes, feasible: plan.feasible},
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
   * Untrusted external practice-history import:
   * - Enforces independent bounds across events, evidenceRecords, reviewCards, reviewEvents, and masteryUpdates.
   * - Quarantines imported evidence in `importedPracticeEvidenceRecords` (`isImportedUnverified: true`)
   *   so it NEVER promotes to authoritative provenance or inflates authoritative mastery.
   * - Preserves existing authoritative evidence unless explicitly confirmed.
   */
  importPracticeHistory(
    learnerId: string,
    learnerToken: string | undefined,
    history: LearningHistory,
    options: {confirmOverwriteAuthoritative?: boolean} = {},
  ): LearnerKnowledgeState {
    const rec = this.requireAuthorizedRecord(learnerId, learnerToken);
    try {
      const res = importUntrustedPracticeHistory(rec.state, history, {
        bounds: this.capacityBounds,
        confirmOverwriteAuthoritative: options.confirmOverwriteAuthoritative,
        now: () => new Date(this.now()),
      });
      this.assertCumulativeCapacity(res.state);
      rec.state = res.state;
      return structuredClone(rec.state);
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      const msg = err instanceof Error ? err.message : 'Invalid learning history import.';
      throw new ProviderError({
        code:
          msg.includes('exceeds maximum') || msg.includes('capacity')
            ? 'LEARNER_HISTORY_LIMIT_EXCEEDED'
            : 'INVALID_LEARNING_HISTORY',
        message: msg,
        category: msg.includes('exceeds maximum') || msg.includes('capacity') ? 'rate_limit' : 'validation',
        retryable: false,
      });
    }
  }

  /**
   * Deletes the learner profile and tombstones any attempt bindings owned by this learner
   * until their TTL expires so deleted learners' attempts cannot be reassigned to another learner.
   */
  deleteLearner(learnerId: string, learnerToken: string | undefined): {deleted: true; learnerId: string} {
    this.requireAuthorizedRecord(learnerId, learnerToken);
    this.records.delete(learnerId);
    for (const binding of this.attemptBindings.values()) {
      if (binding.learnerId === learnerId) {
        binding.learnerDeleted = true;
      }
    }
    return {deleted: true, learnerId};
  }

  private assertCumulativeCapacity(state: LearnerKnowledgeState): void {
    try {
      assertLearnerStateWithinCapacity(state, this.capacityBounds);
    } catch (err) {
      throw new ProviderError({
        code: 'LEARNER_HISTORY_LIMIT_EXCEEDED',
        message: err instanceof Error ? err.message : 'Learner state capacity limit reached.',
        category: 'rate_limit',
        retryable: false,
      });
    }
  }

  private assertEventCapacity(state: LearnerKnowledgeState, incomingCount: number): void {
    if (state.events.length + incomingCount > this.capacityBounds.maxEvents) {
      throw new ProviderError({
        code: 'LEARNER_HISTORY_LIMIT_EXCEEDED',
        message: `Maximum event history capacity per learner (${this.capacityBounds.maxEvents}) reached.`,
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
