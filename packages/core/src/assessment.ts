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
 *
 * Integrity rules enforced:
 * - Duplicate question IDs in `questions` are rejected with an Error.
 * - Responses referencing an unknown `questionId` (not present in `questions`) are rejected
 *   with an Error rather than silently ignored, preventing mismatched banks or typos from skewing results.
 * - Every response's `selectedOptionId` must match a valid option ID on its referenced question;
 *   invalid option selections throw an Error even if a later response overrides the same question.
 * - For multiple valid responses referencing the same `questionId`, the latest response in `responses` wins.
 */
export function calculateAssessmentScore(
  questions: readonly AssessmentQuestion[],
  responses: readonly LearnerResponse[],
): AssessmentScoreResult {
  const validatedQuestions = questions.map((q) => AssessmentQuestionSchema.parse(q));
  const validatedResponses = responses.map((r) => LearnerResponseSchema.parse(r));

  const questionEntries = new Map<
    string,
    {question: AssessmentQuestion; validOptionIds: Set<string>}
  >();

  for (const question of validatedQuestions) {
    if (questionEntries.has(question.id)) {
      throw new Error(`Duplicate question identifier "${question.id}" in questions`);
    }
    questionEntries.set(question.id, {
      question,
      validOptionIds: new Set(question.options.map((option) => option.id)),
    });
  }

  const responseByQuestionId = new Map<string, LearnerResponse>();
  for (const response of validatedResponses) {
    const entry = questionEntries.get(response.questionId);
    if (!entry) {
      throw new Error(
        `Response "${response.id}" references unknown questionId "${response.questionId}"`,
      );
    }
    if (!entry.validOptionIds.has(response.selectedOptionId)) {
      throw new Error(
        `Response "${response.id}" selected invalid optionId "${response.selectedOptionId}" for question "${response.questionId}"`,
      );
    }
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
