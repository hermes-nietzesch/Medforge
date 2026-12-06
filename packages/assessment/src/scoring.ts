/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {calculateAssessmentScore} from '@medforge/core';
import {
  AssessmentItem,
  AssessmentItemScore,
  AssessmentQuestion,
  AssessmentResponse,
  AssessmentScore,
  AssessmentScoreSchema,
  CriterionScore,
  DEFAULT_EDUCATIONAL_DISCLAIMER,
  LearnerResponse,
  ManualEvaluationInput,
  MCQItem,
  NegativeMarkingPolicy,
  OSCEStation,
  SEQItem,
} from '@medforge/schemas';
import {approxEqual, normalizeQuestionText, roundToPrecision} from './utils.js';

export interface ScoreAttemptOptions {
  items: readonly AssessmentItem[];
  responses: readonly AssessmentResponse[];
  manualEvaluations?: readonly ManualEvaluationInput[];
  negativeMarking?: NegativeMarkingPolicy;
  roundingPrecision?: number;
  /**
   * Authoritative server-side policy permitting examiners to override weighted OSCE
   * global-rating formulas (still requires explicit overrideReason and respects bounds).
   */
  allowOsceGlobalRatingOverride?: boolean;
}

export function scoreMcqItem(
  item: MCQItem,
  response: Extract<AssessmentResponse, {itemType: 'mcq'}> | undefined,
  negativeMarking?: NegativeMarkingPolicy,
): AssessmentItemScore {
  if (!response) {
    return {
      itemId: item.id,
      itemType: 'mcq',
      gradingStatus: 'auto-graded',
      marksAvailable: item.maxMarks,
      marksAwarded: 0,
      isCorrect: false,
      selectedOptionId: null,
      criterionBreakdown: [],
      criticalActionOmissions: [],
    };
  }

  const validOpt = item.options.some((opt) => opt.id === response.selectedOptionId);
  if (!validOpt) {
    throw new Error(
      `Invalid option "${response.selectedOptionId}" selected for MCQ "${item.id}".`,
    );
  }

  const isCorrect = response.selectedOptionId === item.correctOptionId;
  let marksAwarded = isCorrect ? item.maxMarks : 0;

  if (!isCorrect && negativeMarking?.enabled) {
    const rawPenalty = -(item.maxMarks * negativeMarking.incorrectPenaltyRatio);
    marksAwarded = negativeMarking.floorItemScoreAtZero ? Math.max(0, rawPenalty) : rawPenalty;
  }

  return {
    itemId: item.id,
    itemType: 'mcq',
    gradingStatus: 'auto-graded',
    marksAvailable: item.maxMarks,
    marksAwarded: roundToPrecision(marksAwarded, 4),
    isCorrect,
    selectedOptionId: response.selectedOptionId,
    criterionBreakdown: [],
    criticalActionOmissions: [],
  };
}

export function scoreSeqItem(
  item: SEQItem,
  evaluation: Extract<ManualEvaluationInput, {itemType: 'seq'}> | undefined,
  roundingPrecision = 2,
): AssessmentItemScore {
  if (!evaluation) {
    return {
      itemId: item.id,
      itemType: 'seq',
      gradingStatus: 'pending-manual-grading',
      marksAvailable: item.maxMarks,
      marksAwarded: null,
      isCorrect: null,
      criterionBreakdown: [],
      criticalActionOmissions: [],
    };
  }

  const criteriaById = new Map(item.markingRubric.criteria.map((c) => [c.id, c]));
  const seen = new Set<string>();
  let sum = 0;
  const breakdown: CriterionScore[] = [];

  for (const score of evaluation.criterionScores) {
    if (seen.has(score.criterionId)) {
      throw new Error(
        `Duplicate criterion score "${score.criterionId}" for SEQ item "${item.id}".`,
      );
    }
    seen.add(score.criterionId);

    const def = criteriaById.get(score.criterionId);
    if (!def) {
      throw new Error(
        `Unknown rubric criterion "${score.criterionId}" for SEQ item "${item.id}".`,
      );
    }

    if (score.awardedPoints < 0 || score.awardedPoints > def.maxPoints + 1e-6) {
      throw new Error(
        `Awarded points (${score.awardedPoints}) for criterion "${score.criterionId}" exceed rubric bounds [0, ${def.maxPoints}].`,
      );
    }
    if (!def.partialCreditAllowed && !approxEqual(score.awardedPoints, 0) && !approxEqual(score.awardedPoints, def.maxPoints)) {
      throw new Error(
        `Partial credit is disallowed on SEQ criterion "${score.criterionId}" (awarded ${score.awardedPoints}, max ${def.maxPoints}).`,
      );
    }

    sum += score.awardedPoints;
    breakdown.push(score);
  }

  // Ensure every rubric criterion was evaluated before releasing final SEQ marks
  if (seen.size !== criteriaById.size) {
    throw new Error(
      `SEQ evaluation for "${item.id}" must score all ${criteriaById.size} rubric criteria (received ${seen.size}).`,
    );
  }

  return {
    itemId: item.id,
    itemType: 'seq',
    gradingStatus: 'manually-evaluated',
    marksAvailable: item.maxMarks,
    marksAwarded: roundToPrecision(sum, roundingPrecision),
    isCorrect: null,
    criterionBreakdown: breakdown,
    criticalActionOmissions: [],
    examinerNote: evaluation.overallNote,
    learnerFeedbackNote: evaluation.learnerFeedbackNote,
  };
}

export function scoreOsceStation(
  station: OSCEStation,
  evaluation: Extract<ManualEvaluationInput, {itemType: 'osce'}> | undefined,
  roundingPrecision = 2,
  options?: {allowOsceGlobalRatingOverride?: boolean},
): AssessmentItemScore {
  if (!evaluation) {
    return {
      itemId: station.id,
      itemType: 'osce',
      gradingStatus: 'pending-manual-grading',
      marksAvailable: station.maxMarks,
      marksAwarded: null,
      isCorrect: null,
      criterionBreakdown: [],
      criticalActionOmissions: [],
    };
  }

  const checklistById = new Map(station.checklist.map((c) => [c.id, c]));
  const globalById = new Map(station.globalRatingCriteria.map((g) => [g.id, g]));

  // Reject colliding criterion IDs across checklist and global rating namespaces
  for (const gId of globalById.keys()) {
    if (checklistById.has(gId)) {
      throw new Error(
        `OSCE station "${station.id}" has colliding criterion identifier "${gId}" across checklist and globalRatingCriteria.`,
      );
    }
  }

  // Reconcile station marks with scoring components
  const checklistSum = station.checklist.reduce((acc, c) => acc + c.maxMarks, 0);
  const globalWeightSum = station.globalRatingCriteria.reduce((acc, g) => acc + g.weightMarks, 0);
  if (!approxEqual(checklistSum + globalWeightSum, station.maxMarks)) {
    throw new Error(
      `OSCE station "${station.id}" component marks (${checklistSum + globalWeightSum}) do not reconcile with maxMarks (${station.maxMarks}).`,
    );
  }

  const seenChecklist = new Set<string>();
  const criticalSet = new Set(station.criticalActionIds);
  const criticalActionOmissions: string[] = [];
  const breakdown: CriterionScore[] = [];
  let sum = 0;

  for (const entry of evaluation.checklistOutcomes) {
    if (seenChecklist.has(entry.checklistItemId)) {
      throw new Error(
        `Duplicate OSCE checklist outcome "${entry.checklistItemId}" on station "${station.id}".`,
      );
    }
    seenChecklist.add(entry.checklistItemId);

    const def = checklistById.get(entry.checklistItemId);
    if (!def) {
      throw new Error(
        `Unknown OSCE checklist item "${entry.checklistItemId}" on station "${station.id}".`,
      );
    }

    let points: number;
    if (entry.outcome === 'not-performed') {
      if (entry.awardedPoints !== undefined && !approxEqual(entry.awardedPoints, 0)) {
        throw new Error(
          `Contradictory OSCE score for "${def.id}": outcome "not-performed" must receive 0 marks (got ${entry.awardedPoints}).`,
        );
      }
      points = 0;
    } else if (entry.outcome === 'performed-adequately') {
      if (entry.awardedPoints !== undefined && !approxEqual(entry.awardedPoints, def.maxMarks)) {
        throw new Error(
          `Contradictory OSCE score for "${def.id}": outcome "performed-adequately" must receive full marks ${def.maxMarks} (got ${entry.awardedPoints}).`,
        );
      }
      points = def.maxMarks;
    } else {
      const defaultPartial = def.partialCreditMarks ?? roundToPrecision(def.maxMarks / 2, 4);
      if (entry.awardedPoints !== undefined) {
        if (
          def.partialCreditMarks !== undefined &&
          !approxEqual(entry.awardedPoints, def.partialCreditMarks)
        ) {
          throw new Error(
            `Contradictory OSCE partial score for "${def.id}": rubric defines partialCreditMarks=${def.partialCreditMarks} (got ${entry.awardedPoints}).`,
          );
        }
        if (entry.awardedPoints <= 0 || entry.awardedPoints >= def.maxMarks - 1e-6) {
          throw new Error(
            `Contradictory OSCE partial score for "${def.id}": "partially-performed" must be strictly between 0 and ${def.maxMarks} (got ${entry.awardedPoints}).`,
          );
        }
        points = entry.awardedPoints;
      } else {
        points = defaultPartial;
      }
    }

    if (criticalSet.has(def.id) && entry.outcome === 'not-performed') {
      criticalActionOmissions.push(def.id);
    }

    sum += points;
    breakdown.push({
      criterionId: def.id,
      awardedPoints: roundToPrecision(points, roundingPrecision),
      feedbackNote: entry.note,
    });
  }

  if (seenChecklist.size !== checklistById.size) {
    throw new Error(
      `OSCE evaluation for "${station.id}" must cover all ${checklistById.size} checklist items (received ${seenChecklist.size}).`,
    );
  }

  const seenGlobal = new Set<string>();
  for (const gr of evaluation.globalRatings) {
    if (seenGlobal.has(gr.criterionId)) {
      throw new Error(`Duplicate OSCE global rating "${gr.criterionId}" on station "${station.id}".`);
    }
    seenGlobal.add(gr.criterionId);
    const def = globalById.get(gr.criterionId);
    if (!def) {
      throw new Error(`Unknown OSCE global rating "${gr.criterionId}" on station "${station.id}".`);
    }
    if (gr.rating < def.scaleMin || gr.rating > def.scaleMax) {
      throw new Error(
        `Global rating (${gr.rating}) for "${def.id}" falls outside [${def.scaleMin}, ${def.scaleMax}].`,
      );
    }
    if (def.weightMarks > 0) {
      const formulaAwarded =
        ((gr.rating - def.scaleMin) / (def.scaleMax - def.scaleMin)) * def.weightMarks;
      let awarded = formulaAwarded;
      if (gr.awardedMarks !== undefined) {
        if (!approxEqual(gr.awardedMarks, formulaAwarded)) {
          const overridePermitted =
            def.allowScoreOverride === true || options?.allowOsceGlobalRatingOverride === true;
          if (!overridePermitted) {
            throw new Error(
              `OSCE global rating score override for "${def.id}" (${gr.awardedMarks} vs linear formula ${roundToPrecision(formulaAwarded, 4)}) is not permitted by the authoritative rubric or server policy.`,
            );
          }
          if (!gr.overrideReason || gr.overrideReason.trim().length < 5) {
            throw new Error(
              `Explicit overrideReason (minimum 5 characters) is required when overriding the linear global rating formula for "${def.id}".`,
            );
          }
        }
        awarded = gr.awardedMarks;
      }
      if (awarded < 0 || awarded > def.weightMarks + 1e-6) {
        throw new Error(
          `Global rating marks (${awarded}) exceed weightMarks (${def.weightMarks}).`,
        );
      }
      sum += awarded;
      breakdown.push({
        criterionId: def.id,
        awardedPoints: roundToPrecision(awarded, roundingPrecision),
        feedbackNote: gr.note,
      });
    }
  }

  if (seenGlobal.size !== globalById.size) {
    throw new Error(
      `OSCE evaluation for "${station.id}" must include all ${globalById.size} global rating criteria (received ${seenGlobal.size}).`,
    );
  }

  return {
    itemId: station.id,
    itemType: 'osce',
    gradingStatus: 'manually-evaluated',
    marksAvailable: station.maxMarks,
    marksAwarded: roundToPrecision(sum, roundingPrecision),
    isCorrect: null,
    criterionBreakdown: breakdown,
    criticalActionOmissions,
    examinerNote: evaluation.overallNote,
    learnerFeedbackNote: evaluation.learnerFeedbackNote,
  };
}

/**
 * Limited non-authoritative formative keyword overlap helper for SEQ practice feedback only.
 * Never used as final or authoritative SEQ grading.
 */
export function analyzeSeqFormativeKeywords(
  item: SEQItem,
  responseText: string,
): {
  mode: 'limited-formative-heuristic-not-authoritative-grading';
  matchedConcepts: string[];
  missingConcepts: string[];
  disclaimer: string;
} {
  const normResponse = normalizeQuestionText(responseText);
  const matchedConcepts: string[] = [];
  const missingConcepts: string[] = [];
  for (const concept of item.requiredConcepts) {
    if (normResponse.includes(normalizeQuestionText(concept))) {
      matchedConcepts.push(concept);
    } else {
      missingConcepts.push(concept);
    }
  }
  return {
    mode: 'limited-formative-heuristic-not-authoritative-grading',
    matchedConcepts,
    missingConcepts,
    disclaimer:
      'Keyword presence check is a limited formative self-study cue only; human rubric evaluation is required for SEQ grading.',
  };
}

/**
 * Deterministically scores mixed MCQ/SEQ/OSCE attempts.
 * Delegates standard positive-only MCQ consistency verification to `@medforge/core`
 * `calculateAssessmentScore`, while supporting negative marking, strict manual rubric bounds,
 * and setting `finalScorePercent: null` whenever any SEQ/OSCE item remains pending manual grading.
 */
export function scoreAssessmentAttempt(options: ScoreAttemptOptions): AssessmentScore {
  const roundingPrecision = options.roundingPrecision ?? 2;
  const itemsById = new Map<string, AssessmentItem>();
  for (const item of options.items) {
    if (itemsById.has(item.id)) {
      throw new Error(`Duplicate assessment item identifier "${item.id}".`);
    }
    itemsById.set(item.id, item);
  }

  const latestResponseByItemId = new Map<string, AssessmentResponse>();
  for (const r of options.responses) {
    const targetItem = itemsById.get(r.itemId);
    if (!targetItem) {
      throw new Error(`Response "${r.id}" references unknown item "${r.itemId}".`);
    }
    if (targetItem.itemType !== r.itemType) {
      throw new Error(
        `Response "${r.id}" itemType "${r.itemType}" mismatches item "${targetItem.id}" (${targetItem.itemType}).`,
      );
    }
    latestResponseByItemId.set(r.itemId, r);
  }

  const evalByItemId = new Map<string, ManualEvaluationInput>();
  for (const ev of options.manualEvaluations ?? []) {
    const targetItem = itemsById.get(ev.itemId);
    if (!targetItem) {
      throw new Error(`Manual evaluation references unknown item "${ev.itemId}".`);
    }
    if (targetItem.itemType !== ev.itemType) {
      throw new Error(
        `Manual evaluation itemType "${ev.itemType}" mismatches item "${targetItem.id}" (${targetItem.itemType}).`,
      );
    }
    evalByItemId.set(ev.itemId, ev);
  }

  // Reuse @medforge/core calculateAssessmentScore to cross-check core MCQ scoring invariants
  const mcqItems = options.items.filter((i): i is MCQItem => i.itemType === 'mcq');
  if (mcqItems.length > 0) {
    const coreQuestions: AssessmentQuestion[] = mcqItems.map((m) => ({
      id: m.id,
      topicId: m.topicId,
      stem: m.stem,
      options: m.options,
      correctOptionId: m.correctOptionId,
      explanation: m.correctExplanation,
      difficulty: m.intendedDifficulty,
      sourceReferences: m.sourceReferences,
      metadata: {
        educationalUseOnly: true,
        clinicallyValidated: false,
        contentOrigin: m.contentOrigin === 'ai-generated' ? 'ai-generated' : 'synthetic',
        disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
      },
    }));
    const coreResponses: LearnerResponse[] = Array.from(latestResponseByItemId.values())
      .filter((r): r is Extract<AssessmentResponse, {itemType: 'mcq'}> => r.itemType === 'mcq')
      .map((r) => ({
        id: r.id,
        questionId: r.itemId,
        selectedOptionId: r.selectedOptionId,
        submittedAt: r.submittedAt,
        timeSpentSeconds: r.timeSpentSeconds,
      }));
    calculateAssessmentScore(coreQuestions, coreResponses);
  }

  const itemScores: AssessmentItemScore[] = [];
  let autoGradedCorrectCount = 0;
  let autoGradedIncorrectCount = 0;
  let pendingManualGradingCount = 0;
  let totalMarksAvailable = 0;
  let gradedMarksAvailable = 0;
  let marksAwarded = 0;

  for (const item of options.items) {
    totalMarksAvailable += item.maxMarks;
    if (item.itemType === 'mcq') {
      const resp = latestResponseByItemId.get(item.id) as
        | Extract<AssessmentResponse, {itemType: 'mcq'}>
        | undefined;
      const scored = scoreMcqItem(item, resp, options.negativeMarking);
      itemScores.push(scored);
      gradedMarksAvailable += item.maxMarks;
      marksAwarded += scored.marksAwarded ?? 0;
      if (resp) {
        if (scored.isCorrect) autoGradedCorrectCount += 1;
        else autoGradedIncorrectCount += 1;
      }
    } else if (item.itemType === 'seq') {
      const ev = evalByItemId.get(item.id) as
        | Extract<ManualEvaluationInput, {itemType: 'seq'}>
        | undefined;
      const scored = scoreSeqItem(item, ev, roundingPrecision);
      itemScores.push(scored);
      if (scored.gradingStatus === 'pending-manual-grading') {
        pendingManualGradingCount += 1;
      } else {
        gradedMarksAvailable += item.maxMarks;
        marksAwarded += scored.marksAwarded ?? 0;
      }
    } else {
      const ev = evalByItemId.get(item.id) as
        | Extract<ManualEvaluationInput, {itemType: 'osce'}>
        | undefined;
      const scored = scoreOsceStation(item, ev, roundingPrecision, {
        allowOsceGlobalRatingOverride: options.allowOsceGlobalRatingOverride,
      });
      itemScores.push(scored);
      if (scored.gradingStatus === 'pending-manual-grading') {
        pendingManualGradingCount += 1;
      } else {
        gradedMarksAvailable += item.maxMarks;
        marksAwarded += scored.marksAwarded ?? 0;
      }
    }
  }

  const answeredCount = latestResponseByItemId.size;
  const totalItems = options.items.length;
  const unansweredCount = totalItems - answeredCount;
  const roundedAwarded = roundToPrecision(marksAwarded, roundingPrecision);
  const roundedTotalAvailable = roundToPrecision(totalMarksAvailable, roundingPrecision);
  const roundedGradedAvailable = roundToPrecision(gradedMarksAvailable, roundingPrecision);

  const gradedItemsPercent =
    roundedGradedAvailable === 0
      ? 0
      : Math.max(0, roundToPrecision((roundedAwarded / roundedGradedAvailable) * 100, roundingPrecision));

  const gradingStatus =
    pendingManualGradingCount === 0
      ? ('complete' as const)
      : gradedMarksAvailable > 0
        ? ('partially-graded' as const)
        : ('pending-manual-grading' as const);

  const finalScorePercent =
    pendingManualGradingCount === 0
      ? roundedTotalAvailable === 0
        ? 0
        : Math.max(0, roundToPrecision((roundedAwarded / roundedTotalAvailable) * 100, roundingPrecision))
      : null;

  return AssessmentScoreSchema.parse({
    gradingStatus,
    totalItems,
    answeredCount,
    unansweredCount,
    autoGradedCorrectCount,
    autoGradedIncorrectCount,
    pendingManualGradingCount,
    totalMarksAvailable: roundedTotalAvailable,
    gradedMarksAvailable: roundedGradedAvailable,
    marksAwarded: roundedAwarded,
    gradedItemsPercent,
    finalScorePercent,
    roundingPrecision,
    itemScores,
    negativeMarkingApplied: options.negativeMarking?.enabled === true,
  });
}
