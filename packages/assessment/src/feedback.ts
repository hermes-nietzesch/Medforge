/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AssessmentAttempt,
  AssessmentFeedback,
  AssessmentFeedbackSchema,
  DEFAULT_EDUCATIONAL_DISCLAIMER,
} from '@medforge/schemas';
import {scoreAssessmentAttempt} from './scoring.js';
import {roundToPrecision} from './utils.js';

export interface GenerateFeedbackOptions {
  releaseExplanations?: boolean;
}

/**
 * Produces structured educational feedback from an AssessmentAttempt while keeping
 * factual scored outcomes strictly separated from heuristic study recommendations.
 * Never releases answer keys/explanations before submission and never claims that
 * a single incorrect answer establishes lack of competence or mastery.
 */
export function generateAssessmentFeedback(
  attempt: AssessmentAttempt,
  options: GenerateFeedbackOptions = {},
): AssessmentFeedback {
  const isPostSubmission = attempt.status === 'submitted' || attempt.status === 'evaluated';
  const releaseExplanations =
    isPostSubmission && (options.releaseExplanations ?? attempt.releaseExplanationsOnSubmit);

  const score =
    attempt.score ??
    scoreAssessmentAttempt({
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
    if (missedItem) {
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
      marksAwarded: itemScore.marksAwarded,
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
