/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AssessmentAttempt,
  AssessmentAttemptSchema,
  AssessmentItem,
  AssessmentResponse,
  AssessmentResponseSchema,
  DEFAULT_EDUCATIONAL_DISCLAIMER,
  LearnerVisibleAssessmentItem,
  LearnerVisibleAssessmentItemSchema,
  ManualEvaluationInput,
  ManualEvaluationInputSchema,
  NegativeMarkingPolicy,
} from '@medforge/schemas';
import {scoreAssessmentAttempt} from './scoring.js';

export interface CreateAttemptInput {
  id: string;
  title: string;
  items: readonly AssessmentItem[];
  negativeMarking?: NegativeMarkingPolicy;
  releaseExplanationsOnSubmit?: boolean;
  releaseCorrectnessOnSubmit?: boolean;
  releaseAggregateScoreWhenCorrectnessWithheld?: boolean;
  allowOsceGlobalRatingOverride?: boolean;
  now?: () => Date;
}

export interface LearnerProjectionOptions {
  /**
   * 'administered' (default) strips OSCE checklist previews so expected actions are never revealed.
   * 'practice' permits showing checklist descriptions for self-study drills.
   */
  mode?: 'administered' | 'practice';
}

export interface LearnerAttemptSnapshot {
  id: string;
  title: string;
  status: AssessmentAttempt['status'];
  items: LearnerVisibleAssessmentItem[];
  responses: AssessmentResponse[];
  createdAt: string;
  startedAt?: string;
  submittedAt?: string;
  evaluatedAt?: string;
  cancelledAt?: string;
  elapsedSeconds?: number;
  medicallyReviewed: false;
  clinicallyValidated: false;
  disclaimer: string;
}

/**
 * Strips all answer keys, hidden marking criteria, examiner instructions,
 * model answers, and unreleased explanations from any AssessmentItem.
 * Server-administered learner attempts must pass every item through this projection.
 */
export function toLearnerVisibleItem(
  item: AssessmentItem,
  options: LearnerProjectionOptions = {},
): LearnerVisibleAssessmentItem {
  const mode = options.mode ?? 'administered';
  if (item.itemType === 'mcq') {
    return LearnerVisibleAssessmentItemSchema.parse({
      id: item.id,
      schemaVersion: item.schemaVersion,
      itemType: 'mcq',
      specialty: item.specialty,
      topicId: item.topicId,
      conceptIds: item.conceptIds,
      learningObjective: item.learningObjective,
      objectiveIds: item.objectiveIds,
      intendedDifficulty: item.intendedDifficulty,
      cognitiveLevel: item.cognitiveLevel,
      maxMarks: item.maxMarks,
      estimatedMinutes: item.estimatedMinutes,
      contentOrigin: item.contentOrigin,
      reviewStatus: item.reviewStatus,
      medicallyReviewed: false,
      clinicallyValidated: false,
      disclaimer: item.disclaimer,
      stem: item.stem,
      ...(item.syntheticVignette ? {syntheticVignette: item.syntheticVignette} : {}),
      options: item.options,
    });
  }

  if (item.itemType === 'seq') {
    return LearnerVisibleAssessmentItemSchema.parse({
      id: item.id,
      schemaVersion: item.schemaVersion,
      itemType: 'seq',
      specialty: item.specialty,
      topicId: item.topicId,
      conceptIds: item.conceptIds,
      learningObjective: item.learningObjective,
      objectiveIds: item.objectiveIds,
      intendedDifficulty: item.intendedDifficulty,
      cognitiveLevel: item.cognitiveLevel,
      maxMarks: item.maxMarks,
      estimatedMinutes: item.estimatedMinutes,
      contentOrigin: item.contentOrigin,
      reviewStatus: item.reviewStatus,
      medicallyReviewed: false,
      clinicallyValidated: false,
      disclaimer: item.disclaimer,
      prompt: item.prompt,
      subquestions: item.subquestions.map((sub) => ({
        id: sub.id,
        label: sub.label,
        prompt: sub.prompt,
        maxMarks: sub.maxMarks,
      })),
    });
  }

  return LearnerVisibleAssessmentItemSchema.parse({
    id: item.id,
    schemaVersion: item.schemaVersion,
    itemType: 'osce',
    stationType: item.stationType,
    specialty: item.specialty,
    topicId: item.topicId,
    conceptIds: item.conceptIds,
    learningObjective: item.learningObjective,
    objectiveIds: item.objectiveIds,
    intendedDifficulty: item.intendedDifficulty,
    cognitiveLevel: item.cognitiveLevel,
    maxMarks: item.maxMarks,
    estimatedMinutes: item.estimatedMinutes,
    contentOrigin: item.contentOrigin,
    reviewStatus: item.reviewStatus,
    medicallyReviewed: false,
    clinicallyValidated: false,
    disclaimer: item.disclaimer,
    title: item.title,
    candidateInstructions: item.candidateInstructions,
    syntheticScenario: item.syntheticScenario,
    durationMinutes: item.durationMinutes,
    ...(mode === 'practice'
      ? {
          checklistPreview: item.checklist.map((c) => ({
            id: c.id,
            description: c.description,
          })),
        }
      : {}),
  });
}

export function toLearnerAttemptSnapshot(
  attempt: AssessmentAttempt,
  options: LearnerProjectionOptions = {},
): LearnerAttemptSnapshot {
  return {
    id: attempt.id,
    title: attempt.title,
    status: attempt.status,
    items: attempt.itemSnapshots.map((item) => toLearnerVisibleItem(item, options)),
    responses: attempt.responses,
    createdAt: attempt.createdAt,
    startedAt: attempt.startedAt,
    submittedAt: attempt.submittedAt,
    evaluatedAt: attempt.evaluatedAt,
    cancelledAt: attempt.cancelledAt,
    elapsedSeconds: attempt.elapsedSeconds,
    medicallyReviewed: false,
    clinicallyValidated: false,
    disclaimer: attempt.disclaimer,
  };
}

export function createAssessmentAttempt(input: CreateAttemptInput): AssessmentAttempt {
  const now = input.now ?? (() => new Date());
  const seenIds = new Set<string>();
  for (const item of input.items) {
    if (seenIds.has(item.id)) {
      throw new Error(`Duplicate assessment item identifier "${item.id}" in attempt.`);
    }
    seenIds.add(item.id);
  }

  // Deep-clone snapshots so later mutations to an upstream question bank never affect attempt scoring
  const snapshots = input.items.map((item) => structuredClone(item));

  return AssessmentAttemptSchema.parse({
    id: input.id,
    title: input.title,
    status: 'created',
    itemSnapshots: snapshots,
    responses: [],
    manualEvaluations: [],
    negativeMarking: input.negativeMarking,
    releaseExplanationsOnSubmit: input.releaseExplanationsOnSubmit ?? true,
    releaseCorrectnessOnSubmit: input.releaseCorrectnessOnSubmit ?? true,
    releaseAggregateScoreWhenCorrectnessWithheld:
      input.releaseAggregateScoreWhenCorrectnessWithheld ?? false,
    allowOsceGlobalRatingOverride: input.allowOsceGlobalRatingOverride ?? false,
    evaluationRevisions: [],
    scoreOverrides: [],
    createdAt: now().toISOString(),
    medicallyReviewed: false,
    clinicallyValidated: false,
    disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
  });
}

export function startAssessmentAttempt(
  attempt: AssessmentAttempt,
  now: () => Date = () => new Date(),
): AssessmentAttempt {
  if (attempt.status !== 'created') {
    throw new Error(`Cannot start attempt in status "${attempt.status}".`);
  }
  return AssessmentAttemptSchema.parse({
    ...attempt,
    status: 'in-progress',
    startedAt: now().toISOString(),
  });
}

export function recordAssessmentResponse(
  attempt: AssessmentAttempt,
  rawResponse: AssessmentResponse,
): AssessmentAttempt {
  if (attempt.status !== 'created' && attempt.status !== 'in-progress') {
    throw new Error(`Cannot record response while attempt is "${attempt.status}".`);
  }

  const response = AssessmentResponseSchema.parse(rawResponse);
  const item = attempt.itemSnapshots.find((i) => i.id === response.itemId);
  if (!item) {
    throw new Error(`Response "${response.id}" references unknown itemId "${response.itemId}".`);
  }
  if (item.itemType !== response.itemType) {
    throw new Error(
      `Response "${response.id}" itemType "${response.itemType}" does not match item "${item.id}" type "${item.itemType}".`,
    );
  }
  if (item.itemType === 'mcq' && response.itemType === 'mcq') {
    const validOpt = item.options.some((opt) => opt.id === response.selectedOptionId);
    if (!validOpt) {
      throw new Error(
        `Response "${response.id}" selected invalid optionId "${response.selectedOptionId}" for item "${item.id}".`,
      );
    }
  }

  // Latest-response-wins per itemId (replaces prior draft response for the same item cleanly)
  const filtered = attempt.responses.filter((r) => r.itemId !== response.itemId);
  filtered.push(response);

  return AssessmentAttemptSchema.parse({
    ...attempt,
    status: 'in-progress',
    startedAt: attempt.startedAt ?? new Date(attempt.createdAt).toISOString(),
    responses: filtered,
  });
}

export function submitAssessmentAttempt(
  attempt: AssessmentAttempt,
  responses?: readonly AssessmentResponse[],
  now: () => Date = () => new Date(),
): AssessmentAttempt {
  if (attempt.status === 'submitted' || attempt.status === 'evaluated') {
    throw new Error(`Attempt "${attempt.id}" has already been submitted.`);
  }
  if (attempt.status === 'cancelled') {
    throw new Error(`Cancelled attempt "${attempt.id}" cannot be submitted.`);
  }

  let updated = attempt;
  if (responses) {
    for (const r of responses) {
      updated = recordAssessmentResponse(updated, r);
    }
  }

  const submittedDate = now();
  const refStart = updated.startedAt ? Date.parse(updated.startedAt) : Date.parse(updated.createdAt);
  const elapsedSeconds = Math.max(0, Math.round((submittedDate.getTime() - refStart) / 1000));

  const score = scoreAssessmentAttempt({
    items: updated.itemSnapshots,
    responses: updated.responses,
    manualEvaluations: updated.manualEvaluations,
    negativeMarking: updated.negativeMarking,
  });

  const nextStatus =
    score.pendingManualGradingCount === 0 ? ('evaluated' as const) : ('submitted' as const);

  return AssessmentAttemptSchema.parse({
    ...updated,
    status: nextStatus,
    startedAt: updated.startedAt ?? updated.createdAt,
    submittedAt: submittedDate.toISOString(),
    evaluatedAt: nextStatus === 'evaluated' ? submittedDate.toISOString() : undefined,
    elapsedSeconds,
    score,
  });
}

export function evaluateAssessmentAttempt(
  attempt: AssessmentAttempt,
  rawEvaluations: readonly ManualEvaluationInput[],
  now: () => Date = () => new Date(),
): AssessmentAttempt {
  if (attempt.status !== 'submitted' && attempt.status !== 'evaluated') {
    throw new Error(
      `Manual evaluations can only be recorded after submission (current status: "${attempt.status}").`,
    );
  }
  if (rawEvaluations.length === 0) {
    throw new Error('At least one manual evaluation entry is required.');
  }

  const validated = rawEvaluations.map((e) => ManualEvaluationInputSchema.parse(e));
  const itemById = new Map(attempt.itemSnapshots.map((i) => [i.id, i]));
  const existingById = new Map(attempt.manualEvaluations.map((e) => [e.itemId, e]));
  const seenInRequest = new Set<string>();
  const newRevisions = [...attempt.evaluationRevisions];
  const nowIso = now().toISOString();

  // Validate EVERY submitted evaluation upfront (duplicates, item type, revision policy)
  for (const nextEval of validated) {
    if (seenInRequest.has(nextEval.itemId)) {
      throw new Error(
        `Duplicate manual evaluation submitted for item "${nextEval.itemId}" within a single request.`,
      );
    }
    seenInRequest.add(nextEval.itemId);

    const targetItem = itemById.get(nextEval.itemId);
    if (!targetItem) {
      throw new Error(
        `Manual evaluation references unknown itemId "${nextEval.itemId}" in attempt "${attempt.id}".`,
      );
    }
    if (targetItem.itemType !== nextEval.itemType) {
      throw new Error(
        `Manual evaluation type "${nextEval.itemType}" does not match item "${targetItem.id}" type "${targetItem.itemType}".`,
      );
    }

    const prior = existingById.get(nextEval.itemId);
    if (prior) {
      if (!nextEval.revision?.reason) {
        throw new Error(
          `Cannot overwrite existing manual evaluation for item "${nextEval.itemId}" without explicit revision metadata and reason.`,
        );
      }
      newRevisions.push({
        itemId: nextEval.itemId,
        evaluatorId: nextEval.evaluatorId,
        previousEvaluatorId: prior.evaluatorId,
        reason: nextEval.revision.reason,
        revisedAt: nextEval.revision.revisedAt ?? nowIso,
      });
    }
  }

  const mergedMap = new Map<string, ManualEvaluationInput>(existingById);
  for (const nextEval of validated) {
    mergedMap.set(nextEval.itemId, nextEval);
  }

  const mergedEvaluations = Array.from(mergedMap.values());
  // Score all merged evaluations before returning so invalid criteria never mutate state
  const score = scoreAssessmentAttempt({
    items: attempt.itemSnapshots,
    responses: attempt.responses,
    manualEvaluations: mergedEvaluations,
    negativeMarking: attempt.negativeMarking,
    allowOsceGlobalRatingOverride: attempt.allowOsceGlobalRatingOverride,
  });

  // Record server-timestamped audit metadata for any authorized OSCE global-rating overrides
  const nextOverrides = [...(attempt.scoreOverrides ?? [])];
  for (const nextEval of validated) {
    if (nextEval.itemType !== 'osce') continue;
    const station = itemById.get(nextEval.itemId);
    if (!station || station.itemType !== 'osce') continue;
    const globalById = new Map(station.globalRatingCriteria.map((g) => [g.id, g]));
    for (const gr of nextEval.globalRatings) {
      const def = globalById.get(gr.criterionId);
      if (!def || def.weightMarks <= 0 || gr.awardedMarks === undefined) continue;
      const formulaMarks =
        ((gr.rating - def.scaleMin) / (def.scaleMax - def.scaleMin)) * def.weightMarks;
      if (Math.abs(gr.awardedMarks - formulaMarks) > 1e-6 && gr.overrideReason) {
        nextOverrides.push({
          itemId: station.id,
          criterionId: def.id,
          evaluatorId: nextEval.evaluatorId,
          formulaMarks: Math.round(formulaMarks * 10000) / 10000,
          overriddenMarks: gr.awardedMarks,
          reason: gr.overrideReason.trim(),
          recordedAt: nowIso,
        });
      }
    }
  }

  const allGraded = score.pendingManualGradingCount === 0;
  return AssessmentAttemptSchema.parse({
    ...attempt,
    manualEvaluations: mergedEvaluations,
    evaluationRevisions: newRevisions,
    scoreOverrides: nextOverrides,
    status: allGraded ? 'evaluated' : 'submitted',
    evaluatedAt: allGraded ? nowIso : attempt.evaluatedAt,
    score,
  });
}

export function cancelAssessmentAttempt(
  attempt: AssessmentAttempt,
  now: () => Date = () => new Date(),
): AssessmentAttempt {
  if (attempt.status === 'submitted' || attempt.status === 'evaluated') {
    throw new Error(`Cannot cancel attempt in terminal status "${attempt.status}".`);
  }
  if (attempt.status === 'cancelled') {
    return attempt;
  }
  return AssessmentAttemptSchema.parse({
    ...attempt,
    status: 'cancelled',
    cancelledAt: now().toISOString(),
  });
}
