/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {InMemoryQuestionBank} from '@medforge/assessment';
import {
  ADAPTIVE_ALGORITHM_VERSION,
  ADAPTIVE_EDUCATIONAL_DISCLAIMER,
  AssessmentDifficulty,
  AssessmentItem,
  AssessmentItemSchema,
  LearnerKnowledgeState,
  ReassessmentRecommendation,
  ReassessmentRecommendationSchema,
} from '@medforge/schemas';
import {computeExposureGroupKey, computeItemContentVersion} from './itemIdentity.js';

export interface SelectReassessmentOptions {
  purpose: ReassessmentRecommendation['purpose'];
  targetTopicIds: readonly string[];
  targetConceptIds?: readonly string[];
  desiredCount?: number;
  maxPriorExposures?: number;
  allowedItemTypes?: Array<'mcq' | 'seq' | 'osce'>;
}

function chooseHeuristicDifficulty(
  state: LearnerKnowledgeState,
  topicIds: readonly string[],
): AssessmentDifficulty {
  const estimates = topicIds
    .map((id) => state.topicStates[id]?.estimatedMastery)
    .filter((v): v is number => v !== null && v !== undefined);
  if (estimates.length === 0) return 'foundational';
  const avg = estimates.reduce((a, b) => a + b, 0) / estimates.length;
  if (avg >= 0.78) return 'advanced';
  if (avg >= 0.5) return 'intermediate';
  return 'foundational';
}

/**
 * Selects targeted reassessment items from a question bank while:
 * - Validating all candidate items and rejecting conflicting duplicate item IDs.
 * - Tracking actual exposure counts by canonical exposureGroupKey/itemId independently
 *   from effective mastery weights (so zero-weight repeats still count as exposures).
 * - Preferring unseen items and distinct concept coverage over repeated question IDs.
 * - Limiting excessive reuse (`maxPriorExposures`).
 * - Reporting `insufficient` / `partial` question inventory honestly.
 * - Returning ONLY metadata summaries (`selectedItemSummaries`) — NEVER exposing
 *   protected answer keys, explanations, or marking rubrics.
 */
export function selectTargetedReassessmentItems(
  state: LearnerKnowledgeState,
  bankOrItems: InMemoryQuestionBank | readonly AssessmentItem[],
  options: SelectReassessmentOptions,
): ReassessmentRecommendation {
  const desiredCount = Math.max(1, options.desiredCount ?? 3);
  const maxPriorExposures = Math.max(0, options.maxPriorExposures ?? 1);
  const targetTopicSet = new Set(options.targetTopicIds);
  const targetConceptSet = new Set(options.targetConceptIds ?? []);
  const allowedTypes = options.allowedItemTypes ? new Set(options.allowedItemTypes) : undefined;

  const rawItems =
    bankOrItems instanceof InMemoryQuestionBank ? bankOrItems.listItems() : [...bankOrItems];

  // Validate candidate items and reject conflicting duplicate item IDs
  const seenItemVersions = new Map<string, string>();
  const allItems: AssessmentItem[] = [];
  for (const raw of rawItems) {
    const item = AssessmentItemSchema.parse(raw);
    const cv = computeItemContentVersion(item);
    const existingCv = seenItemVersions.get(item.id);
    if (existingCv !== undefined) {
      if (existingCv !== cv) {
        throw new Error(
          `Conflicting duplicate candidate assessment item identifier "${item.id}" with mismatched content version.`,
        );
      }
      continue;
    }
    seenItemVersions.set(item.id, cv);
    allItems.push(item);
  }

  // Count actual prior exposures by both itemId and canonical exposureGroupKey
  // independently of effectiveWeight (zero-weight repeats still count as actual exposures)
  const exposureByItemId = new Map<string, number>();
  const exposureByGroup = new Map<string, number>();
  for (const ev of state.evidenceRecords) {
    if (ev.supersededByEvidenceId || ev.isImportedUnverified) continue;
    exposureByItemId.set(ev.itemId, (exposureByItemId.get(ev.itemId) ?? 0) + 1);
    if (ev.exposureGroupKey) {
      exposureByGroup.set(ev.exposureGroupKey, (exposureByGroup.get(ev.exposureGroupKey) ?? 0) + 1);
    }
  }

  const getActualPriorExposures = (item: AssessmentItem): number => {
    const groupKey = computeExposureGroupKey(item);
    return Math.max(exposureByItemId.get(item.id) ?? 0, exposureByGroup.get(groupKey) ?? 0);
  };

  const suggestedDifficulty = chooseHeuristicDifficulty(state, options.targetTopicIds);

  // Filter eligible items
  const candidates = allItems.filter((item) => {
    if (!targetTopicSet.has(item.topicId)) return false;
    if (allowedTypes && !allowedTypes.has(item.itemType)) return false;
    const prior = getActualPriorExposures(item);
    if (prior > maxPriorExposures) return false;
    return true;
  });

  // Rank deterministically:
  // 1. Lower prior exposure count first (unseen items preferred)
  // 2. Matches targetConceptIds
  // 3. Matches suggestedDifficulty
  // 4. Educator-reviewed before unreviewed
  // 5. Lexical itemId tie-break
  const ranked = [...candidates].sort((a, b) => {
    const expA = getActualPriorExposures(a);
    const expB = getActualPriorExposures(b);
    if (expA !== expB) return expA - expB;

    const concA = a.conceptIds.some((c) => targetConceptSet.has(c)) ? 0 : 1;
    const concB = b.conceptIds.some((c) => targetConceptSet.has(c)) ? 0 : 1;
    if (concA !== concB) return concA - concB;

    const diffA = a.intendedDifficulty === suggestedDifficulty ? 0 : 1;
    const diffB = b.intendedDifficulty === suggestedDifficulty ? 0 : 1;
    if (diffA !== diffB) return diffA - diffB;

    const revA = a.reviewStatus === 'educator-reviewed-prototype' ? 0 : 1;
    const revB = b.reviewStatus === 'educator-reviewed-prototype' ? 0 : 1;
    if (revA !== revB) return revA - revB;

    return a.id.localeCompare(b.id);
  });

  // Prefer distinct concept coverage before picking multiple items covering the same concept
  const selected: AssessmentItem[] = [];
  const coveredConcepts = new Set<string>();
  const deferred: AssessmentItem[] = [];

  for (const item of ranked) {
    if (selected.length >= desiredCount) break;
    const introducesNewConcept =
      item.conceptIds.length === 0 || item.conceptIds.some((c) => !coveredConcepts.has(c));
    if (introducesNewConcept) {
      selected.push(item);
      for (const c of item.conceptIds) coveredConcepts.add(c);
    } else {
      deferred.push(item);
    }
  }
  for (const item of deferred) {
    if (selected.length >= desiredCount) break;
    selected.push(item);
  }

  const inventoryStatus: ReassessmentRecommendation['inventoryStatus'] =
    selected.length >= desiredCount
      ? 'sufficient'
      : selected.length > 0
        ? 'partial'
        : 'insufficient';

  const insufficientInventoryNote =
    inventoryStatus !== 'sufficient'
      ? `Requested ${desiredCount} eligible reassessment item(s) (max prior exposures: ${maxPriorExposures}) for topic(s) ${options.targetTopicIds.join(', ')}, but only ${selected.length} eligible item(s) were available.`
      : undefined;

  return ReassessmentRecommendationSchema.parse({
    id: `reassess-${options.purpose}-${options.targetTopicIds.join('-')}`,
    purpose: options.purpose,
    targetTopicIds: [...options.targetTopicIds],
    targetConceptIds: [...(options.targetConceptIds ?? [])],
    suggestedDifficulty,
    selectedItemIds: selected.map((i) => i.id),
    selectedItemSummaries: selected.map((item) => ({
      itemId: item.id,
      itemContentVersion: computeItemContentVersion(item),
      itemType: item.itemType,
      topicId: item.topicId,
      conceptIds: [...item.conceptIds],
      intendedDifficulty: item.intendedDifficulty,
      contentOrigin: item.contentOrigin,
      reviewStatus: item.reviewStatus,
      priorExposureCount: getActualPriorExposures(item),
    })),
    inventoryStatus,
    insufficientInventoryNote,
    explanation:
      selected.length > 0
        ? `Selected ${selected.length} reassessment item(s) prioritizing unseen items and distinct concept coverage at heuristic difficulty "${suggestedDifficulty}". Answer keys remain isolated server-side.`
        : `No eligible unseen/low-exposure items found for targeted reassessment; add or review additional source-grounded items.`,
    algorithmVersion: ADAPTIVE_ALGORITHM_VERSION,
    clinicallyValidated: false,
    disclaimer: ADAPTIVE_EDUCATIONAL_DISCLAIMER,
  });
}
