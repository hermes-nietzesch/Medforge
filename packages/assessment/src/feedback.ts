/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AssessmentAttempt,
  AssessmentFeedback,
  AssessmentFeedbackSchema,
  AssessmentScore,
  AssessmentScoreSchema,
  DEFAULT_EDUCATIONAL_DISCLAIMER,
} from '@medforge/schemas';
import {scoreAssessmentAttempt} from './scoring.js';
import {roundToPrecision} from './utils.js';

export interface GenerateFeedbackOptions {
  releaseExplanations?: boolean;
  releaseCorrectness?: boolean;
  role?: 'learner' | 'examiner';
}

export interface ResultProjectionPolicyOptions {
  role: 'learner' | 'examiner';
  releaseExplanations?: boolean;
  releaseCorrectness?: boolean;
}

export interface ReleasedExplanationProjection {
  itemId: string;
  itemType: 'mcq' | 'seq' | 'osce';
  correctOptionId?: string;
  correctExplanation?: string;
  distractorExplanations?: Record<string, string>;
  expectedAnswerOutline?: string;
  examinerInstructions?: string;
}

export interface ProjectedAttemptResults {
  attemptId: string;
  role: 'learner' | 'examiner';
  status: AssessmentAttempt['status'];
  policy: {
    correctnessReleased: boolean;
    explanationsReleased: boolean;
    examinerNotesVisible: boolean;
    rubricDetailsReleased: boolean;
  };
  score: AssessmentScore;
  feedback: AssessmentFeedback;
  explanationsReleased: boolean;
  releasedExplanations: ReleasedExplanationProjection[];
}

/**
 * Produces structured educational feedback from an AssessmentAttempt while keeping
 * factual scored outcomes strictly separated from heuristic study recommendations.
 * Never releases answer keys, explanations, or evidence excerpts before submission,
 * and respects separate correctness vs explanation release flags.
 */
export function generateAssessmentFeedback(
  attempt: AssessmentAttempt,
  options: GenerateFeedbackOptions = {},
): AssessmentFeedback {
  const role = options.role ?? 'learner';
  const isPostSubmission = attempt.status === 'submitted' || attempt.status === 'evaluated';
  const releaseExplanations =
    role === 'examiner'
      ? (options.releaseExplanations ?? true)
      : isPostSubmission && (options.releaseExplanations ?? attempt.releaseExplanationsOnSubmit);
  const releaseCorrectness =
    role === 'examiner'
      ? true
      : isPostSubmission &&
        (options.releaseCorrectness ?? attempt.releaseCorrectnessOnSubmit ?? true);

  const score = scoreAssessmentAttempt({
    items: attempt.itemSnapshots,
    responses: attempt.responses,
    manualEvaluations: attempt.manualEvaluations,
    negativeMarking: attempt.negativeMarking,
  });

  const scoreByItemId = new Map(score.itemScores.map((s) => [s.itemId, s]));
  const missedObjectiveSet = new Set<string>();
  const specialtyStats = new Map<
    string,
    {gradedItems: number; pendingManualItems: number; marksAwarded: number; gradedMarksAvailable: number}
  >();

  const itemFeedback = attempt.itemSnapshots.map((item) => {
    const itemScore = scoreByItemId.get(item.id)!;
    const specEntry = specialtyStats.get(item.specialty) ?? {
      gradedItems: 0,
      pendingManualItems: 0,
      marksAwarded: 0,
      gradedMarksAvailable: 0,
    };

    if (itemScore.gradingStatus === 'pending-manual-grading') {
      specEntry.pendingManualItems += 1;
    } else {
      specEntry.gradedItems += 1;
      specEntry.marksAwarded += itemScore.marksAwarded ?? 0;
      specEntry.gradedMarksAvailable += itemScore.marksAvailable;
    }
    specialtyStats.set(item.specialty, specEntry);

    const missedItem =
      itemScore.isCorrect === false ||
      (itemScore.marksAwarded !== null && itemScore.marksAwarded < itemScore.marksAvailable);
    if (missedItem && (releaseCorrectness || releaseExplanations)) {
      for (const objId of item.objectiveIds) {
        missedObjectiveSet.add(objId);
      }
      if (item.objectiveIds.length === 0) {
        missedObjectiveSet.add(item.topicId);
      }
    }

    let correctAnswerId: string | undefined;
    let correctExplanation: string | undefined;
    let selectedDistractorExplanation: string | undefined;

    if (releaseExplanations && item.itemType === 'mcq') {
      correctAnswerId = item.correctOptionId;
      correctExplanation = item.correctExplanation;
      if (
        itemScore.selectedOptionId &&
        itemScore.selectedOptionId !== item.correctOptionId
      ) {
        selectedDistractorExplanation =
          item.distractorExplanations[itemScore.selectedOptionId];
      }
    }

    return {
      itemId: item.id,
      itemType: item.itemType,
      specialty: item.specialty,
      topicId: item.topicId,
      gradingStatus: itemScore.gradingStatus,
      marksAwarded: releaseCorrectness ? itemScore.marksAwarded : null,
      marksAvailable: itemScore.marksAvailable,
      explanationReleased: releaseExplanations,
      correctAnswerId,
      correctExplanation,
      selectedDistractorExplanation,
      evidenceExcerpts: releaseExplanations ? item.evidenceReferences : [],
      criterionFeedback: releaseExplanations ? itemScore.criterionBreakdown : [],
      criticalActionOmissions: releaseExplanations ? itemScore.criticalActionOmissions : [],
    };
  });

  const specialtySummaries = Array.from(specialtyStats.entries()).map(([specialty, st]) => ({
    specialty,
    gradedItems: st.gradedItems,
    pendingManualItems: st.pendingManualItems,
    marksAwarded: roundToPrecision(st.marksAwarded, 2),
    gradedMarksAvailable: roundToPrecision(st.gradedMarksAvailable, 2),
  }));

  const heuristicStudyRecommendations: string[] = [];
  if (missedObjectiveSet.size > 0) {
    heuristicStudyRecommendations.push(
      `Heuristic study cue (non-diagnostic): revisit source excerpts linked to topic/objective identifier(s) ${Array.from(missedObjectiveSet).join(', ')}.`,
    );
  }
  if (score.pendingManualGradingCount > 0) {
    heuristicStudyRecommendations.push(
      `Manual rubric evaluation remains pending for ${score.pendingManualGradingCount} item(s); review expected answer outlines with an educator once released.`,
    );
  }

  const warnings = [
    'Factual scores reflect recorded rubric/key rules on this prototype attempt only. A single incorrect item does not establish lack of mastery or clinical competence.',
    'Not patient-specific medical advice; exact quotation excerpts do not prove logical entailment or medical accuracy.',
  ];
  if (!isPostSubmission) {
    warnings.unshift('Explanations and answer keys remain withheld until the attempt is submitted.');
  } else if (!releaseExplanations) {
    warnings.unshift('Detailed explanations, answer keys, and hidden rubric breakdowns are withheld by attempt release policy.');
  }

  return AssessmentFeedbackSchema.parse({
    attemptId: attempt.id,
    factualResults: {
      gradingStatus: score.gradingStatus,
      marksAwarded: score.marksAwarded,
      totalMarksAvailable: score.totalMarksAvailable,
      finalScorePercent: score.finalScorePercent,
      itemFeedback,
      missedObjectiveIds: Array.from(missedObjectiveSet),
      specialtySummaries,
    },
    heuristicStudyRecommendations,
    warnings,
    medicallyReviewed: false,
    clinicallyValidated: false,
    disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
  });
}

/**
 * Centralized, explicit result projection policy separating learner vs examiner views,
 * pre-submission vs post-submission states, correctness release vs explanation release,
 * internal examiner notes vs explicit learner-facing feedback, and hidden rubric protection.
 */
export function projectAttemptResults(
  attempt: AssessmentAttempt,
  options: ResultProjectionPolicyOptions,
): ProjectedAttemptResults {
  const isExaminer = options.role === 'examiner';
  const isSubmittedOrEvaluated =
    attempt.status === 'submitted' || attempt.status === 'evaluated';

  if (!isExaminer && !isSubmittedOrEvaluated) {
    throw new Error(
      `Learner results are unavailable while attempt "${attempt.id}" is in status "${attempt.status}".`,
    );
  }

  const rawScore = scoreAssessmentAttempt({
    items: attempt.itemSnapshots,
    responses: attempt.responses,
    manualEvaluations: attempt.manualEvaluations,
    negativeMarking: attempt.negativeMarking,
  });

  const correctnessReleased = isExaminer
    ? true
    : (options.releaseCorrectness ?? attempt.releaseCorrectnessOnSubmit ?? true);
  const explanationsReleased = isExaminer
    ? (options.releaseExplanations ?? true)
    : (options.releaseExplanations ?? attempt.releaseExplanationsOnSubmit);
  const rubricDetailsReleased = isExaminer || explanationsReleased;
  const examinerNotesVisible = isExaminer;

  // Sanitize AssessmentScore for learners so hidden rubric breakdowns, internal examiner notes,
  // and withheld per-item correctness never leak through raw score objects.
  const projectedScore: AssessmentScore = isExaminer
    ? rawScore
    : AssessmentScoreSchema.parse({
        ...rawScore,
        itemScores: rawScore.itemScores.map((itemScore) => ({
          itemId: itemScore.itemId,
          itemType: itemScore.itemType,
          gradingStatus: itemScore.gradingStatus,
          marksAvailable: itemScore.marksAvailable,
          marksAwarded: correctnessReleased ? itemScore.marksAwarded : null,
          isCorrect: correctnessReleased ? itemScore.isCorrect : null,
          selectedOptionId: itemScore.selectedOptionId,
          criterionBreakdown: rubricDetailsReleased
            ? itemScore.criterionBreakdown.map((c) => ({
                criterionId: c.criterionId,
                awardedPoints: c.awardedPoints,
              }))
            : [],
          criticalActionOmissions: rubricDetailsReleased ? itemScore.criticalActionOmissions : [],
          // Internal examinerNote is NEVER returned to learners; only explicit learnerFeedbackNote
          ...(itemScore.learnerFeedbackNote
            ? {learnerFeedbackNote: itemScore.learnerFeedbackNote}
            : {}),
        })),
      });

  const feedback = generateAssessmentFeedback(attempt, {
    role: options.role,
    releaseExplanations: explanationsReleased,
    releaseCorrectness: correctnessReleased,
  });

  const releasedExplanations: ReleasedExplanationProjection[] = explanationsReleased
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
          // Examiner instructions are restricted exclusively to examiners
          ...(isExaminer ? {examinerInstructions: item.examinerInstructions} : {}),
        };
      })
    : [];

  return {
    attemptId: attempt.id,
    role: options.role,
    status: attempt.status,
    policy: {
      correctnessReleased,
      explanationsReleased,
      examinerNotesVisible,
      rubricDetailsReleased,
    },
    score: projectedScore,
    feedback,
    explanationsReleased,
    releasedExplanations,
  };
}
