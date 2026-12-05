/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AssessmentQuestion,
  AssessmentQuestionSchema,
  LearnerResponse,
  LearnerResponseSchema,
} from '@medforge/schemas';

export interface QuestionScoreDetail {
  questionId: string;
  selectedOptionId: string | null;
  correctOptionId: string;
  isCorrect: boolean;
}

export interface AssessmentScoreResult {
  totalQuestions: number;
  answeredCount: number;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  scorePercent: number;
  breakdown: QuestionScoreDetail[];
}

/**
 * Evaluates learner responses against validated AssessmentQuestion contracts.
 * If duplicate responses exist for a questionId, the latest response in the array wins.
 */
export function calculateAssessmentScore(
  questions: readonly AssessmentQuestion[],
  responses: readonly LearnerResponse[],
): AssessmentScoreResult {
  const validatedQuestions = questions.map((q) => AssessmentQuestionSchema.parse(q));
  const validatedResponses = responses.map((r) => LearnerResponseSchema.parse(r));

  const responseByQuestionId = new Map<string, LearnerResponse>();
  for (const response of validatedResponses) {
    responseByQuestionId.set(response.questionId, response);
  }

  let answeredCount = 0;
  let correctCount = 0;

  const breakdown: QuestionScoreDetail[] = validatedQuestions.map((question) => {
    const response = responseByQuestionId.get(question.id);
    if (!response) {
      return {
        questionId: question.id,
        selectedOptionId: null,
        correctOptionId: question.correctOptionId,
        isCorrect: false,
      };
    }

    answeredCount += 1;
    const isCorrect = response.selectedOptionId === question.correctOptionId;
    if (isCorrect) {
      correctCount += 1;
    }

    return {
      questionId: question.id,
      selectedOptionId: response.selectedOptionId,
      correctOptionId: question.correctOptionId,
      isCorrect,
    };
  });

  const totalQuestions = validatedQuestions.length;
  const incorrectCount = answeredCount - correctCount;
  const unansweredCount = totalQuestions - answeredCount;
  const scorePercent =
    totalQuestions === 0 ? 0 : Math.round((correctCount / totalQuestions) * 10000) / 100;

  return {
    totalQuestions,
    answeredCount,
    correctCount,
    incorrectCount,
    unansweredCount,
    scorePercent,
    breakdown,
  };
}
