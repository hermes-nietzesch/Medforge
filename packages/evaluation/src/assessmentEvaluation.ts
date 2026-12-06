/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {validateAssessmentItem} from '@medforge/assessment';
import {
  AssessmentItem,
  DocumentChunk,
  SourceDocument,
  VALIDATION_BOUNDARY_NOTE,
} from '@medforge/schemas';

export interface AssessmentQualityEvaluationResult {
  itemId: string;
  itemType: AssessmentItem['itemType'];
  structuralValid: boolean;
  rubricConsistent: boolean;
  evidenceVerified: boolean;
  structuralErrors: string[];
  heuristicWarnings: string[];
  requiresHumanMedicalReview: true;
  establishesSingleMedicallyCorrectAnswer: false;
  establishesClinicalCompetency: false;
  limitations: string[];
}

const ABSOLUTE_CLUE_REGEX = /\b(always|never|all of the above|none of the above|exclusively)\b/i;

/**
 * Evaluates MCQ, SEQ, and OSCE items by reusing `@medforge/assessment` `validateAssessmentItem`
 * plus additional educational quality heuristics (length-clue imbalance, absolute wording,
 * rubric mark alignment, critical-action alignment).
 *
 * Explicitly NEVER claims that an MCQ has exactly one medically correct answer or that an
 * OSCE station establishes real clinical competency without human educator review.
 */
export function evaluateAssessmentQuality(
  item: AssessmentItem,
  sourceContext?: {documents: readonly SourceDocument[]; chunks: readonly DocumentChunk[]},
): AssessmentQualityEvaluationResult {
  const baseValidation = validateAssessmentItem(item, sourceContext);
  const structuralErrors = baseValidation.findings
    .filter((f) => f.severity === 'error')
    .map((f) => f.message);
  const heuristicWarnings = baseValidation.findings
    .filter((f) => f.severity === 'warning')
    .map((f) => f.message);
  let rubricConsistent = true;

  if (item.itemType === 'mcq') {
    if (item.stem.trim().length < 20) {
      heuristicWarnings.push('MCQ stem is very short (< 20 chars) and may lack sufficient context.');
    }
    const lengths = item.options.map((o) => o.text.trim().length);
    const correctOpt = item.options.find((o) => o.id === item.correctOptionId);
    const otherLengths = item.options
      .filter((o) => o.id !== item.correctOptionId)
      .map((o) => o.text.trim().length);
    const avgOther =
      otherLengths.length > 0
        ? otherLengths.reduce((a, b) => a + b, 0) / otherLengths.length
        : 0;
    if (correctOpt && avgOther > 0 && correctOpt.text.trim().length > avgOther * 2.2) {
      heuristicWarnings.push(
        'Potential unintended length clue: keyed option is >2.2x longer than average distractor.',
      );
    }
    if (lengths.some((l) => l < 3)) {
      heuristicWarnings.push('One or more MCQ options are extremely terse (< 3 chars).');
    }
    for (const opt of item.options) {
      if (ABSOLUTE_CLUE_REGEX.test(opt.text)) {
        heuristicWarnings.push(
          `Option "${opt.id}" contains absolute/giveaway wording ("${opt.text.slice(0, 40)}").`,
        );
      }
    }
    if (!item.correctExplanation || item.correctExplanation.trim().length < 15) {
      heuristicWarnings.push('MCQ correctExplanation is brief and may need richer educational rationale.');
    }
  } else if (item.itemType === 'seq') {
    const critSum = item.markingRubric.criteria.reduce((s, c) => s + c.maxPoints, 0);
    if (Math.abs(critSum - item.maxMarks) > 1e-6) {
      rubricConsistent = false;
      structuralErrors.push(
        `SEQ rubric criteria sum (${critSum}) does not match item maxMarks (${item.maxMarks}).`,
      );
    }
    if (item.expectedAnswerOutline.trim().length < 15) {
      heuristicWarnings.push('SEQ expectedAnswerOutline is brief and may limit consistent marking.');
    }
    if (
      item.markingRubric.criteria.some(
        (c) => c.partialCreditAllowed && !c.partialCreditRules,
      )
    ) {
      heuristicWarnings.push(
        'One or more SEQ criteria allow partial credit without explicit partialCreditRules guidance.',
      );
    }
  } else {
    const checklistSum = item.checklist.reduce((s, c) => s + c.maxMarks, 0);
    const globalSum = item.globalRatingCriteria.reduce((s, g) => s + g.weightMarks, 0);
    if (Math.abs(checklistSum + globalSum - item.maxMarks) > 1e-6) {
      rubricConsistent = false;
      structuralErrors.push(
        `OSCE checklist (${checklistSum}) + global rating weights (${globalSum}) does not equal maxMarks (${item.maxMarks}).`,
      );
    }
    const checklistIds = new Set(item.checklist.map((c) => c.id));
    for (const critId of item.criticalActionIds) {
      if (!checklistIds.has(critId)) {
        rubricConsistent = false;
        structuralErrors.push(`OSCE criticalActionId "${critId}" does not match any checklist item.`);
      }
    }
    if (item.syntheticScenario.trim().length < 25) {
      heuristicWarnings.push('OSCE syntheticScenario is brief; verify clinical context clarity.');
    }
  }

  return {
    itemId: item.id,
    itemType: item.itemType,
    structuralValid: structuralErrors.length === 0,
    rubricConsistent,
    evidenceVerified: baseValidation.evidenceVerified,
    structuralErrors,
    heuristicWarnings,
    requiresHumanMedicalReview: true,
    establishesSingleMedicallyCorrectAnswer: false,
    establishesClinicalCompetency: false,
    limitations: [
      VALIDATION_BOUNDARY_NOTE,
      item.itemType === 'mcq'
        ? 'Automated checks cannot establish that an MCQ has exactly one medically correct answer without independent medical educator review.'
        : item.itemType === 'osce'
          ? 'Synthetic OSCE stations are educational exercises only and never establish real clinical competency.'
          : 'Automated rubric checks verify mark arithmetic and structure only, not clinical grading validity.',
    ],
  };
}
