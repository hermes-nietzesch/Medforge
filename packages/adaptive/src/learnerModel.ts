/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  ADAPTIVE_ALGORITHM_VERSION,
  ADAPTIVE_EDUCATIONAL_DISCLAIMER,
  AdaptiveLearningPolicy,
  AdaptiveLearningPolicySchema,
  ConceptMasteryState,
  ConceptMasteryStateSchema,
  LearnerKnowledgeState,
  LearnerKnowledgeStateSchema,
  LearnerPreferences,
  LearnerProfile,
  LearnerProfileSchema,
  LearnerProgressSnapshot,
  LearnerProgressSnapshotSchema,
  MasteryStatus,
  TopicMasteryState,
  TopicMasteryStateSchema,
} from '@medforge/schemas';
import {computeBetaUncertainty} from './mastery.js';

export interface CreateLearnerStateInput {
  learnerId: string;
  displayLabel?: string;
  trainingStage?: LearnerProfile['trainingStage'];
  targetSpecialties?: string[];
  preferences?: Partial<LearnerPreferences>;
  policy?: Partial<AdaptiveLearningPolicy>;
  initialTopics?: Array<{topicId: string; specialty: string; status?: 'unknown' | 'not-introduced'}>;
  now?: () => Date;
}

export function createEmptyTopicMasteryState(
  topicId: string,
  specialty: string,
  policy: AdaptiveLearningPolicy,
  initialStatus: 'unknown' | 'not-introduced' = 'unknown',
): TopicMasteryState {
  return TopicMasteryStateSchema.parse({
    topicId,
    specialty,
    status: initialStatus,
    estimatedMastery: null,
    uncertainty: computeBetaUncertainty(policy.priorAlpha, policy.priorBeta),
    alpha: policy.priorAlpha,
    beta: policy.priorBeta,
    observationCount: 0,
    effectiveObservationWeight: 0,
    correctCount: 0,
    incorrectCount: 0,
    partialCreditCount: 0,
    pendingEvaluationCount: 0,
    administeredObservationCount: 0,
    practiceObservationCount: 0,
    evidenceSufficiency: 'none',
    reviewPriority: 0,
    conceptIds: [],
    evidenceIds: [],
    medicallyValidated: false,
    clinicallyValidated: false,
  });
}

export function createEmptyConceptMasteryState(
  conceptId: string,
  topicId: string,
  specialty: string,
  policy: AdaptiveLearningPolicy,
): ConceptMasteryState {
  return ConceptMasteryStateSchema.parse({
    conceptId,
    topicId,
    specialty,
    status: 'unknown',
    estimatedMastery: null,
    uncertainty: computeBetaUncertainty(policy.priorAlpha, policy.priorBeta),
    alpha: policy.priorAlpha,
    beta: policy.priorBeta,
    observationCount: 0,
    effectiveObservationWeight: 0,
    correctCount: 0,
    incorrectCount: 0,
    partialCreditCount: 0,
    pendingEvaluationCount: 0,
    evidenceSufficiency: 'none',
    reviewPriority: 0,
    evidenceIds: [],
    medicallyValidated: false,
    clinicallyValidated: false,
  });
}

/**
 * Initializes an explainable beginner LearnerKnowledgeState with explicit prior
 * uncertainty and zero fabricated mastery scores.
 */
export function createLearnerKnowledgeState(
  input: CreateLearnerStateInput,
): LearnerKnowledgeState {
  const nowIso = (input.now ?? (() => new Date()))().toISOString();
  const policy = AdaptiveLearningPolicySchema.parse(input.policy ?? {});
  const profile = LearnerProfileSchema.parse({
    id: input.learnerId,
    displayLabel: input.displayLabel ?? 'Medical Learner',
    trainingStage: input.trainingStage ?? 'pre-clinical',
    targetSpecialties: input.targetSpecialties ?? [],
    preferences: input.preferences ?? {},
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  const topicStates: Record<string, TopicMasteryState> = {};
  for (const t of input.initialTopics ?? []) {
    topicStates[t.topicId] = createEmptyTopicMasteryState(
      t.topicId,
      t.specialty,
      policy,
      t.status ?? 'not-introduced',
    );
  }

  return LearnerKnowledgeStateSchema.parse({
    learnerId: profile.id,
    algorithmVersion: policy.algorithmVersion,
    profile,
    policy,
    topicStates,
    conceptStates: {},
    reviewStates: {},
    evidenceRecords: [],
    masteryUpdates: [],
    events: [],
    pendingManualEvaluationKeys: [],
    prerequisiteOverrideNodeIds: [],
    updatedAt: nowIso,
    educationalUseOnly: true,
    clinicallyValidated: false,
    disclaimer: ADAPTIVE_EDUCATIONAL_DISCLAIMER,
  });
}

export function updateLearnerPreferences(
  state: LearnerKnowledgeState,
  updates: Partial<LearnerPreferences>,
  now: () => Date = () => new Date(),
): LearnerKnowledgeState {
  const next = structuredClone(state);
  const nowIso = now().toISOString();
  next.profile = LearnerProfileSchema.parse({
    ...next.profile,
    preferences: {
      ...next.profile.preferences,
      ...updates,
    },
    updatedAt: nowIso,
  });
  next.updatedAt = nowIso;
  return LearnerKnowledgeStateSchema.parse(next);
}

export function grantPrerequisiteOverride(
  state: LearnerKnowledgeState,
  nodeId: string,
  now: () => Date = () => new Date(),
): LearnerKnowledgeState {
  const next = structuredClone(state);
  if (!next.prerequisiteOverrideNodeIds.includes(nodeId)) {
    next.prerequisiteOverrideNodeIds.push(nodeId);
  }
  next.updatedAt = now().toISOString();
  return LearnerKnowledgeStateSchema.parse(next);
}

export function computeLearnerProgressSnapshot(
  state: LearnerKnowledgeState,
  now: () => Date = () => new Date(),
): LearnerProgressSnapshot {
  const nowIso = now().toISOString();
  const nowMs = Date.parse(nowIso);
  const topics = Object.values(state.topicStates);
  const statusCounts: Record<MasteryStatus, number> = {
    unknown: 0,
    'not-introduced': 0,
    introduced: 0,
    developing: 0,
    strengthening: 0,
    'review-recommended': 0,
    'strong-observed-performance': 0,
  };

  let assessedTopicsCount = 0;
  let sufficientEvidenceTopicsCount = 0;
  for (const t of topics) {
    statusCounts[t.status] += 1;
    if (t.observationCount > 0) assessedTopicsCount += 1;
    if (t.evidenceSufficiency === 'sufficient') sufficientEvidenceTopicsCount += 1;
  }

  let dueReviewsCount = 0;
  let overdueReviewsCount = 0;
  for (const rev of Object.values(state.reviewStates)) {
    const dueMs = Date.parse(rev.nextReviewAt);
    if (dueMs <= nowMs) {
      dueReviewsCount += 1;
      if (nowMs - dueMs > 24 * 60 * 60 * 1000) {
        overdueReviewsCount += 1;
      }
    }
  }

  const activeEvidence = state.evidenceRecords.filter((e) => !e.supersededByEvidenceId);
  const administeredCount = activeEvidence.filter((e) => e.assessmentMode === 'administered').length;
  const practiceCount = activeEvidence.filter((e) => e.assessmentMode === 'practice').length;

  return LearnerProgressSnapshotSchema.parse({
    learnerId: state.learnerId,
    capturedAt: nowIso,
    algorithmVersion: ADAPTIVE_ALGORITHM_VERSION,
    totalTrackedTopics: topics.length,
    assessedTopicsCount,
    unassessedTopicsCount: topics.length - assessedTopicsCount,
    sufficientEvidenceTopicsCount,
    pendingManualEvaluationsCount: state.pendingManualEvaluationKeys.length,
    dueReviewsCount,
    overdueReviewsCount,
    totalValidEvidenceCount: activeEvidence.length,
    administeredEvidenceCount: administeredCount,
    practiceEvidenceCount: practiceCount,
    topicStatusCounts: statusCounts,
    clinicallyValidated: false,
    disclaimer: ADAPTIVE_EDUCATIONAL_DISCLAIMER,
  });
}
