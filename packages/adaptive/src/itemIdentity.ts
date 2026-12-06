/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {sha256Hex} from '@medforge/knowledge';
import {AssessmentItem} from '@medforge/schemas';

function normalizeCanonicalText(text: string): string {
  return text.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Computes a deterministic, browser-safe canonical content version fingerprint for an
 * AssessmentItem. Distinct from `item.schemaVersion` (which identifies the data contract).
 *
 * Includes prompt/stem text, topic/concept alignment, answer key semantics, and
 * scoring-relevant rubric/checklist semantics so changes to a question or its answer key
 * produce a distinct `itemContentVersion`.
 */
export function computeItemContentVersion(item: AssessmentItem): string {
  const base = {
    itemType: item.itemType,
    topicId: item.topicId,
    conceptIds: [...item.conceptIds].sort(),
    specialty: normalizeCanonicalText(item.specialty),
    maxMarks: item.maxMarks,
  };

  let semantics: Record<string, unknown>;
  if (item.itemType === 'mcq') {
    const correctOpt = item.options.find((o) => o.id === item.correctOptionId);
    semantics = {
      stem: normalizeCanonicalText(item.stem),
      syntheticVignette: item.syntheticVignette
        ? normalizeCanonicalText(item.syntheticVignette)
        : '',
      options: [...item.options]
        .map((o) => ({
          id: o.id,
          label: normalizeCanonicalText(o.label),
          text: normalizeCanonicalText(o.text),
        }))
        .sort((a, b) => a.id.localeCompare(b.id)),
      correctOptionId: item.correctOptionId,
      correctOptionText: correctOpt ? normalizeCanonicalText(correctOpt.text) : '',
    };
  } else if (item.itemType === 'seq') {
    semantics = {
      prompt: normalizeCanonicalText(item.prompt),
      expectedAnswerOutline: normalizeCanonicalText(item.expectedAnswerOutline),
      rubric: item.markingRubric.criteria
        .map((c) => ({
          id: c.id,
          description: normalizeCanonicalText(c.description),
          maxPoints: c.maxPoints,
        }))
        .sort((a, b) => a.id.localeCompare(b.id)),
    };
  } else {
    semantics = {
      stationType: item.stationType,
      candidateInstructions: normalizeCanonicalText(item.candidateInstructions),
      checklist: item.checklist
        .map((c) => ({
          id: c.id,
          description: normalizeCanonicalText(c.description),
          maxMarks: c.maxMarks,
          required: c.required,
        }))
        .sort((a, b) => a.id.localeCompare(b.id)),
      globalRatingCriteria: item.globalRatingCriteria
        .map((g) => ({
          id: g.id,
          label: normalizeCanonicalText(g.label),
          scaleMin: g.scaleMin,
          scaleMax: g.scaleMax,
          weightMarks: g.weightMarks,
        }))
        .sort((a, b) => a.id.localeCompare(b.id)),
    };
  }

  const canonicalJson = JSON.stringify({v: 1, base, semantics});
  return `cv-${sha256Hex(canonicalJson).slice(0, 16)}`;
}

/**
 * Computes a conservative repeated-exposure identity key independent of `item.id` and
 * superficial metadata (e.g. tags, reviewStatus, option IDs). Prevents trivially resetting
 * repeated-item exposure counts by renaming an item ID or editing superficial metadata.
 */
export function computeExposureGroupKey(item: AssessmentItem): string {
  let core: Record<string, unknown>;
  if (item.itemType === 'mcq') {
    const correctOpt = item.options.find((o) => o.id === item.correctOptionId);
    core = {
      stem: normalizeCanonicalText(item.stem),
      syntheticVignette: item.syntheticVignette
        ? normalizeCanonicalText(item.syntheticVignette)
        : '',
      correctOptionText: correctOpt ? normalizeCanonicalText(correctOpt.text) : '',
    };
  } else if (item.itemType === 'seq') {
    core = {
      prompt: normalizeCanonicalText(item.prompt),
      expectedAnswerOutline: normalizeCanonicalText(item.expectedAnswerOutline),
    };
  } else {
    core = {
      stationType: item.stationType,
      candidateInstructions: normalizeCanonicalText(item.candidateInstructions),
    };
  }

  const payload = JSON.stringify({
    v: 1,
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
