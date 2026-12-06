/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {sha256Hex} from '@medforge/knowledge';
import {AssessmentItem, MarkingRubric} from '@medforge/schemas';

/**
 * Case-preserving, NFC-normalized whitespace canonicalization for content fingerprints.
 * Deliberately preserves case and unit/symbol distinctions (e.g., mM vs MM, mEq vs MEq,
 * μg vs mg, pH, HbA1c, Ca2+) so medically meaningful differences are NEVER collapsed.
 */
function normalizeCasePreservingText(text: string): string {
  return text.normalize('NFC').trim().replace(/\s+/g, ' ');
}

/**
 * Conservative lowercased normalization used ONLY for repeated-exposure grouping so
 * superficial capitalization/spacing edits do not trivially reset exposure counts.
 */
function normalizeExposureText(text: string): string {
  return text.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
}

function serializeMarkingRubric(rubric: MarkingRubric): Record<string, unknown> {
  return {
    totalMaxPoints: rubric.totalMaxPoints,
    criteria: [...rubric.criteria]
      .map((c) => ({
        id: c.id,
        description: normalizeCasePreservingText(c.description),
        maxPoints: c.maxPoints,
        partialCreditAllowed: c.partialCreditAllowed,
        partialCreditRules: c.partialCreditRules
          ? normalizeCasePreservingText(c.partialCreditRules)
          : '',
        requiredConcepts: [...c.requiredConcepts].map(normalizeCasePreservingText).sort(),
        scoringConstraints: c.scoringConstraints
          ? normalizeCasePreservingText(c.scoringConstraints)
          : '',
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
  };
}

/**
 * Computes a deterministic, browser-safe canonical content version fingerprint for an
 * AssessmentItem. Distinct from `item.schemaVersion` (which identifies the data contract).
 *
 * Includes EVERY field that materially affects question meaning, scoring, or interpretation:
 * - Case-sensitive medical units, symbols, stems, scenarios, and prompts.
 * - MCQ options and answer key semantics.
 * - SEQ subquestions, mark allocations, required concepts, and complete markingRubric
 *   (including partialCreditAllowed, partialCreditRules, scoringConstraints).
 * - OSCE syntheticScenario, instructions, checklist (including partialCreditMarks, required),
 *   globalRatingCriteria (including allowScoreOverride, scale bounds, weights),
 *   criticalActionIds, and complete markingRubric.
 */
export function computeItemContentVersion(item: AssessmentItem): string {
  const base = {
    itemType: item.itemType,
    topicId: item.topicId,
    conceptIds: [...item.conceptIds].sort(),
    specialty: normalizeCasePreservingText(item.specialty),
    intendedDifficulty: item.intendedDifficulty,
    cognitiveLevel: item.cognitiveLevel,
    learningObjective: normalizeCasePreservingText(item.learningObjective),
    maxMarks: item.maxMarks,
  };

  let semantics: Record<string, unknown>;
  if (item.itemType === 'mcq') {
    const correctOpt = item.options.find((o) => o.id === item.correctOptionId);
    semantics = {
      stem: normalizeCasePreservingText(item.stem),
      syntheticVignette: item.syntheticVignette
        ? normalizeCasePreservingText(item.syntheticVignette)
        : '',
      options: [...item.options]
        .map((o) => ({
          id: o.id,
          label: normalizeCasePreservingText(o.label),
          text: normalizeCasePreservingText(o.text),
        }))
        .sort((a, b) => a.id.localeCompare(b.id)),
      correctOptionId: item.correctOptionId,
      correctOptionText: correctOpt ? normalizeCasePreservingText(correctOpt.text) : '',
    };
  } else if (item.itemType === 'seq') {
    semantics = {
      prompt: normalizeCasePreservingText(item.prompt),
      expectedAnswerOutline: normalizeCasePreservingText(item.expectedAnswerOutline),
      requiredConcepts: [...item.requiredConcepts].map(normalizeCasePreservingText).sort(),
      subquestions: [...item.subquestions]
        .map((s) => ({
          id: s.id,
          label: normalizeCasePreservingText(s.label),
          prompt: normalizeCasePreservingText(s.prompt),
          maxMarks: s.maxMarks,
          requiredConcepts: [...s.requiredConcepts].map(normalizeCasePreservingText).sort(),
          expectedAnswerOutline: s.expectedAnswerOutline
            ? normalizeCasePreservingText(s.expectedAnswerOutline)
            : '',
        }))
        .sort((a, b) => a.id.localeCompare(b.id)),
      markingRubric: serializeMarkingRubric(item.markingRubric),
    };
  } else {
    semantics = {
      stationType: item.stationType,
      title: normalizeCasePreservingText(item.title),
      candidateInstructions: normalizeCasePreservingText(item.candidateInstructions),
      syntheticScenario: normalizeCasePreservingText(item.syntheticScenario),
      examinerInstructions: normalizeCasePreservingText(item.examinerInstructions),
      durationMinutes: item.durationMinutes,
      criticalActionIds: [...item.criticalActionIds].sort(),
      checklist: [...item.checklist]
        .map((c) => ({
          id: c.id,
          description: normalizeCasePreservingText(c.description),
          maxMarks: c.maxMarks,
          partialCreditMarks: c.partialCreditMarks ?? null,
          required: c.required,
        }))
        .sort((a, b) => a.id.localeCompare(b.id)),
      globalRatingCriteria: [...item.globalRatingCriteria]
        .map((g) => ({
          id: g.id,
          label: normalizeCasePreservingText(g.label),
          description: normalizeCasePreservingText(g.description),
          scaleMin: g.scaleMin,
          scaleMax: g.scaleMax,
          weightMarks: g.weightMarks,
          allowScoreOverride: Boolean(g.allowScoreOverride),
        }))
        .sort((a, b) => a.id.localeCompare(b.id)),
      markingRubric: serializeMarkingRubric(item.markingRubric),
    };
  }

  const canonicalJson = JSON.stringify({v: 2, base, semantics});
  return `cv-${sha256Hex(canonicalJson).slice(0, 16)}`;
}

/**
 * Computes a conservative repeated-exposure identity key independent of `item.id` and
 * superficial metadata (e.g. tags, reviewStatus, option IDs, minor wording tweaks).
 * Prevents trivially resetting repeated-item exposure counts by renaming an item ID or
 * editing superficial metadata.
 */
export function computeExposureGroupKey(item: AssessmentItem): string {
  let core: Record<string, unknown>;
  if (item.itemType === 'mcq') {
    const correctOpt = item.options.find((o) => o.id === item.correctOptionId);
    core = {
      stem: normalizeExposureText(item.stem),
      syntheticVignette: item.syntheticVignette
        ? normalizeExposureText(item.syntheticVignette)
        : '',
      correctOptionText: correctOpt ? normalizeExposureText(correctOpt.text) : '',
    };
  } else if (item.itemType === 'seq') {
    core = {
      prompt: normalizeExposureText(item.prompt),
      expectedAnswerOutline: normalizeExposureText(item.expectedAnswerOutline),
    };
  } else {
    core = {
      stationType: item.stationType,
      candidateInstructions: normalizeExposureText(item.candidateInstructions),
      syntheticScenario: normalizeExposureText(item.syntheticScenario),
    };
  }

  const payload = JSON.stringify({
    v: 2,
    itemType: item.itemType,
    topicId: item.topicId,
    core,
  });
  return `eg-${sha256Hex(payload).slice(0, 16)}`;
}

/**
 * Unambiguous structured distractor identity namespacing `(itemContentVersion, optionId)`
 * via JSON serialization + SHA-256 so two unrelated questions using `opt-b` never collide.
 */
export function buildDistractorIdentityKey(itemContentVersion: string, optionId: string): string {
  const payload = JSON.stringify({v: 1, itemContentVersion, optionId});
  return `dist-${sha256Hex(payload).slice(0, 16)}`;
}

/**
 * Unambiguous structured evidence ID derived from `(attemptId, itemId, revisionSequence)`
 * using JSON serialization + SHA-256 (avoids delimiter collisions between arbitrary IDs).
 */
export function buildStructuredEvidenceId(
  attemptId: string,
  itemId: string,
  revisionSequence: number,
): string {
  const payload = JSON.stringify({v: 1, attemptId, itemId, revisionSequence});
  return `ev-${sha256Hex(payload).slice(0, 16)}-r${revisionSequence}`;
}

/**
 * Unambiguous structured composite key for attempt-item tracking (pending/unanswered).
 */
export function buildAttemptItemKey(attemptId: string, itemId: string, topicId: string): string {
  return JSON.stringify([attemptId, itemId, topicId]);
}

export function parseAttemptItemKey(key: string): {
  attemptId: string;
  itemId: string;
  topicId: string;
} | null {
  try {
    const parsed = JSON.parse(key) as unknown;
    if (
      Array.isArray(parsed) &&
      parsed.length >= 3 &&
      typeof parsed[0] === 'string' &&
      typeof parsed[1] === 'string' &&
      typeof parsed[2] === 'string'
    ) {
      return {attemptId: parsed[0], itemId: parsed[1], topicId: parsed[2]};
    }
  } catch {
    // Legacy `attemptId::itemId::topicId` fallback
    const parts = key.split('::');
    if (parts.length >= 3 && parts[0] && parts[1] && parts[2]) {
      return {attemptId: parts[0], itemId: parts[1], topicId: parts[2]};
    }
  }
  return null;
}
