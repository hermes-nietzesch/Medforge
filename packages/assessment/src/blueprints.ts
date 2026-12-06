/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AssessmentBlueprint,
  AssessmentBlueprintSchema,
  AssessmentDifficulty,
  AssessmentItem,
  AssessmentItemSchema,
  CognitiveLevel,
} from '@medforge/schemas';
import {approxEqual, seededShuffle} from './utils.js';

export interface BlueprintAssemblyResult {
  status: 'satisfied' | 'impossible' | 'search-budget-exhausted' | 'invalid-input';
  satisfied: boolean;
  searchBudgetExhausted: boolean;
  blueprintId: string;
  selectedItems: AssessmentItem[];
  totalMarks: number;
  estimatedMinutes: number;
  unmetConstraints: string[];
  resolutionNotes: string[];
}

export interface BlueprintAssemblyOptions {
  seed?: string;
  maxSearchSteps?: number;
}

function sumRecordValues(record: Record<string, number | undefined>): number {
  let total = 0;
  for (const val of Object.values(record)) {
    if (typeof val === 'number') {
      total += val;
    }
  }
  return total;
}

/**
 * Deterministically assembles an AssessmentItem list from `bankItems` satisfying all
 * specialty, topic, itemType, intendedDifficulty, cognitiveLevel, requiredObjectiveIds,
 * totalItems, totalMarks, and durationMinutes blueprint constraints.
 *
 * Never silently substitutes unrelated items on insufficient or contradictory inventory;
 * returns `satisfied: false` with explicit `unmetConstraints` instead.
 */
export function assembleAssessmentFromBlueprint(
  bankItems: readonly AssessmentItem[],
  rawBlueprint: AssessmentBlueprint,
  options: BlueprintAssemblyOptions = {},
): BlueprintAssemblyResult {
  const blueprint = AssessmentBlueprintSchema.parse(rawBlueprint);
  const seed = options.seed ?? blueprint.id;
  const maxSearchSteps = Math.max(1, options.maxSearchSteps ?? 20_000);
  const resolutionNotes: string[] = [];
  const unmetConstraints: string[] = [];

  // Validate candidate items and reject conflicting/duplicate item identifiers explicitly
  const seenMap = new Map<string, AssessmentItem>();
  for (let idx = 0; idx < bankItems.length; idx += 1) {
    const parsedCandidate = AssessmentItemSchema.safeParse(bankItems[idx]);
    if (!parsedCandidate.success) {
      unmetConstraints.push(
        `Invalid candidate item at index ${idx}: ${parsedCandidate.error.issues[0]?.message ?? 'schema validation failed'}.`,
      );
      continue;
    }
    const candidate = parsedCandidate.data;
    if (seenMap.has(candidate.id)) {
      unmetConstraints.push(
        `Conflicting duplicate item identifier "${candidate.id}" supplied in blueprint candidate pool.`,
      );
      continue;
    }
    seenMap.set(candidate.id, structuredClone(candidate));
  }

  if (unmetConstraints.length > 0) {
    return {
      status: 'invalid-input',
      satisfied: false,
      searchBudgetExhausted: false,
      blueprintId: blueprint.id,
      selectedItems: [],
      totalMarks: 0,
      estimatedMinutes: 0,
      unmetConstraints,
      resolutionNotes,
    };
  }

  const pool = seededShuffle(Array.from(seenMap.values()), seed);

  // Check contradictory internal quota sums up front
  const checkQuotaSum = (name: string, rec: Record<string, number | undefined>) => {
    const sum = sumRecordValues(rec);
    if (sum > blueprint.totalItems) {
      unmetConstraints.push(
        `Contradictory blueprint: ${name} sum (${sum}) exceeds totalItems (${blueprint.totalItems}).`,
      );
    }
    return sum;
  };

  const specSum = checkQuotaSum('specialtyQuotas', blueprint.specialtyQuotas);
  const topicSum = checkQuotaSum('topicQuotas', blueprint.topicQuotas);
  const typeSum = checkQuotaSum('questionTypeQuotas', blueprint.questionTypeQuotas);
  const diffSum = checkQuotaSum('difficultyQuotas', blueprint.difficultyQuotas);
  const cogSum = checkQuotaSum('cognitiveLevelQuotas', blueprint.cognitiveLevelQuotas);

  if (specSum < blueprint.totalItems && specSum > 0) {
    resolutionNotes.push(
      `specialtyQuotas sum (${specSum}) leaves ${blueprint.totalItems - specSum} flexible slot(s) governed by remaining constraints (roundingPolicy=${blueprint.roundingPolicy}).`,
    );
  }
  if (topicSum > 0 && topicSum < blueprint.totalItems) {
    resolutionNotes.push(
      `topicQuotas sum (${topicSum}) leaves ${blueprint.totalItems - topicSum} flexible topic slot(s).`,
    );
  }
  if (typeSum > 0 && typeSum < blueprint.totalItems) {
    resolutionNotes.push(
      `questionTypeQuotas sum (${typeSum}) leaves ${blueprint.totalItems - typeSum} flexible itemType slot(s).`,
    );
  }
  if (diffSum > 0 && diffSum < blueprint.totalItems) {
    resolutionNotes.push(
      `difficultyQuotas sum (${diffSum}) leaves ${blueprint.totalItems - diffSum} flexible intendedDifficulty slot(s).`,
    );
  }
  if (cogSum > 0 && cogSum < blueprint.totalItems) {
    resolutionNotes.push(
      `cognitiveLevelQuotas sum (${cogSum}) leaves ${blueprint.totalItems - cogSum} flexible cognitiveLevel slot(s).`,
    );
  }

  if (pool.length < blueprint.totalItems) {
    unmetConstraints.push(
      `Insufficient inventory: bank provides ${pool.length} unique item(s), blueprint requires ${blueprint.totalItems}.`,
    );
  }

  if (unmetConstraints.length > 0) {
    return {
      status: 'impossible',
      satisfied: false,
      searchBudgetExhausted: false,
      blueprintId: blueprint.id,
      selectedItems: [],
      totalMarks: 0,
      estimatedMinutes: 0,
      unmetConstraints,
      resolutionNotes,
    };
  }

  // Filter pool by strict exact-matching caps: if a quota map sums to totalItems,
  // zero-quota keys must never be selected.
  const specExact = specSum === blueprint.totalItems;
  const topicExact = topicSum === blueprint.totalItems;
  const typeExact = typeSum === blueprint.totalItems;
  const diffExact = diffSum === blueprint.totalItems;
  const cogExact = cogSum === blueprint.totalItems;

  const eligible = pool.filter((item) => {
    if (specExact && (blueprint.specialtyQuotas[item.specialty] ?? 0) === 0) return false;
    if (topicExact && (blueprint.topicQuotas[item.topicId] ?? 0) === 0) return false;
    if (typeExact && (blueprint.questionTypeQuotas[item.itemType] ?? 0) === 0) return false;
    if (diffExact && (blueprint.difficultyQuotas[item.intendedDifficulty] ?? 0) === 0) return false;
    if (cogExact && (blueprint.cognitiveLevelQuotas[item.cognitiveLevel] ?? 0) === 0) return false;
    return true;
  });

  // Backtracking search bounded cleanly over ordered eligible pool
  const selected: AssessmentItem[] = [];
  const specCounts = new Map<string, number>();
  const topicCounts = new Map<string, number>();
  const typeCounts = new Map<'mcq' | 'seq' | 'osce', number>();
  const diffCounts = new Map<AssessmentDifficulty, number>();
  const cogCounts = new Map<CognitiveLevel, number>();
  const coveredObjectives = new Set<string>();

  const inc = <K>(map: Map<K, number>, key: K, delta: number) => {
    map.set(key, (map.get(key) ?? 0) + delta);
  };

  const canStillSatisfy = (remainingSlots: number): boolean => {
    let neededSpec = 0;
    for (const [k, q] of Object.entries(blueprint.specialtyQuotas)) {
      const rem = q - (specCounts.get(k) ?? 0);
      if (rem < 0 && specExact) return false;
      if (rem > 0) neededSpec += rem;
    }
    if (neededSpec > remainingSlots) return false;

    let neededTopic = 0;
    for (const [k, q] of Object.entries(blueprint.topicQuotas)) {
      const rem = q - (topicCounts.get(k) ?? 0);
      if (rem < 0 && topicExact) return false;
      if (rem > 0) neededTopic += rem;
    }
    if (neededTopic > remainingSlots) return false;

    let neededType = 0;
    for (const [k, q] of Object.entries(blueprint.questionTypeQuotas)) {
      if (q === undefined) continue;
      const rem = q - (typeCounts.get(k as 'mcq' | 'seq' | 'osce') ?? 0);
      if (rem < 0 && typeExact) return false;
      if (rem > 0) neededType += rem;
    }
    if (neededType > remainingSlots) return false;

    let neededDiff = 0;
    for (const [k, q] of Object.entries(blueprint.difficultyQuotas)) {
      if (q === undefined) continue;
      const rem = q - (diffCounts.get(k as AssessmentDifficulty) ?? 0);
      if (rem < 0 && diffExact) return false;
      if (rem > 0) neededDiff += rem;
    }
    if (neededDiff > remainingSlots) return false;

    let neededCog = 0;
    for (const [k, q] of Object.entries(blueprint.cognitiveLevelQuotas)) {
      if (q === undefined) continue;
      const rem = q - (cogCounts.get(k as CognitiveLevel) ?? 0);
      if (rem < 0 && cogExact) return false;
      if (rem > 0) neededCog += rem;
    }
    if (neededCog > remainingSlots) return false;

    const missingObjCount = blueprint.requiredObjectiveIds.filter(
      (id) => !coveredObjectives.has(id),
    ).length;
    if (missingObjCount > remainingSlots && eligible.length > 0) {
      // One item might satisfy multiple objectiveIds, so check cautiously only if remainingSlots === 0
      if (remainingSlots === 0 && missingObjCount > 0) return false;
    }

    return true;
  };

  let searchSteps = 0;
  let searchBudgetExhausted = false;

  const backtrack = (startIndex: number, currentMarks: number, currentDuration: number): boolean => {
    searchSteps += 1;
    if (searchSteps > maxSearchSteps) {
      searchBudgetExhausted = true;
      return false;
    }

    const remainingSlots = blueprint.totalItems - selected.length;
    if (remainingSlots === 0) {
      if (
        blueprint.totalMarks !== undefined &&
        !approxEqual(currentMarks, blueprint.totalMarks)
      ) {
        return false;
      }
      if (
        blueprint.durationMinutes !== undefined &&
        currentDuration > blueprint.durationMinutes + 1e-6
      ) {
        return false;
      }
      for (const reqObj of blueprint.requiredObjectiveIds) {
        if (!coveredObjectives.has(reqObj)) {
          return false;
        }
      }
      return canStillSatisfy(0);
    }

    if (eligible.length - startIndex < remainingSlots) {
      return false;
    }

    if (
      blueprint.durationMinutes !== undefined &&
      currentDuration > blueprint.durationMinutes + 1e-6
    ) {
      return false;
    }

    if (blueprint.totalMarks !== undefined && currentMarks > blueprint.totalMarks + 1e-6) {
      return false;
    }

    for (let i = startIndex; i <= eligible.length - remainingSlots; i += 1) {
      const candidate = eligible[i];
      selected.push(candidate);
      inc(specCounts, candidate.specialty, 1);
      inc(topicCounts, candidate.topicId, 1);
      inc(typeCounts, candidate.itemType, 1);
      inc(diffCounts, candidate.intendedDifficulty, 1);
      inc(cogCounts, candidate.cognitiveLevel, 1);

      const newlyAddedObjectives: string[] = [];
      for (const objId of candidate.objectiveIds) {
        if (!coveredObjectives.has(objId)) {
          coveredObjectives.add(objId);
          newlyAddedObjectives.push(objId);
        }
      }

      if (canStillSatisfy(remainingSlots - 1)) {
        if (
          backtrack(
            i + 1,
            currentMarks + candidate.maxMarks,
            currentDuration + candidate.estimatedMinutes,
          )
        ) {
          return true;
        }
      }

      for (const objId of newlyAddedObjectives) {
        coveredObjectives.delete(objId);
      }
      inc(cogCounts, candidate.cognitiveLevel, -1);
      inc(diffCounts, candidate.intendedDifficulty, -1);
      inc(typeCounts, candidate.itemType, -1);
      inc(topicCounts, candidate.topicId, -1);
      inc(specCounts, candidate.specialty, -1);
      selected.pop();
    }

    return false;
  };

  const found = backtrack(0, 0, 0);
  if (found) {
    const totalMarks = selected.reduce((sum, item) => sum + item.maxMarks, 0);
    const estimatedMinutes = selected.reduce((sum, item) => sum + item.estimatedMinutes, 0);
    return {
      status: 'satisfied',
      satisfied: true,
      searchBudgetExhausted: false,
      blueprintId: blueprint.id,
      selectedItems: selected.map((item) => structuredClone(item)),
      totalMarks,
      estimatedMinutes,
      unmetConstraints: [],
      resolutionNotes,
    };
  }

  if (searchBudgetExhausted) {
    unmetConstraints.push(
      `Blueprint search budget (${maxSearchSteps} steps) was exhausted before finding a valid combination; this does not prove no solution exists.`,
    );
    return {
      status: 'search-budget-exhausted',
      satisfied: false,
      searchBudgetExhausted: true,
      blueprintId: blueprint.id,
      selectedItems: [],
      totalMarks: 0,
      estimatedMinutes: 0,
      unmetConstraints,
      resolutionNotes,
    };
  }

  // Diagnose exact inventory gaps deterministically without fabricating/substituting unrelated items
  for (const [spec, quota] of Object.entries(blueprint.specialtyQuotas)) {
    const available = pool.filter((item) => item.specialty === spec).length;
    if (available < quota) {
      unmetConstraints.push(`Specialty "${spec}": need ${quota}, bank has ${available}.`);
    }
  }
  for (const [topic, quota] of Object.entries(blueprint.topicQuotas)) {
    const available = pool.filter((item) => item.topicId === topic).length;
    if (available < quota) {
      unmetConstraints.push(`Topic "${topic}": need ${quota}, bank has ${available}.`);
    }
  }
  for (const [typeKey, quota] of Object.entries(blueprint.questionTypeQuotas)) {
    if (quota === undefined) continue;
    const available = pool.filter((item) => item.itemType === typeKey).length;
    if (available < quota) {
      unmetConstraints.push(`Question type "${typeKey}": need ${quota}, bank has ${available}.`);
    }
  }
  for (const [diffKey, quota] of Object.entries(blueprint.difficultyQuotas)) {
    if (quota === undefined) continue;
    const available = pool.filter((item) => item.intendedDifficulty === diffKey).length;
    if (available < quota) {
      unmetConstraints.push(
        `Intended difficulty "${diffKey}": need ${quota}, bank has ${available}.`,
      );
    }
  }
  for (const [cogKey, quota] of Object.entries(blueprint.cognitiveLevelQuotas)) {
    if (quota === undefined) continue;
    const available = pool.filter((item) => item.cognitiveLevel === cogKey).length;
    if (available < quota) {
      unmetConstraints.push(`Cognitive level "${cogKey}": need ${quota}, bank has ${available}.`);
    }
  }
  for (const reqObj of blueprint.requiredObjectiveIds) {
    const available = pool.filter((item) => item.objectiveIds.includes(reqObj)).length;
    if (available === 0) {
      unmetConstraints.push(`Required objective "${reqObj}" has zero matching items in bank.`);
    }
  }
  if (unmetConstraints.length === 0) {
    unmetConstraints.push(
      'Combined blueprint constraints (quotas, totalMarks, durationMinutes, or requiredObjectiveIds) have no mutually compatible item combination in current inventory.',
    );
  }

  return {
    status: 'impossible',
    satisfied: false,
    searchBudgetExhausted: false,
    blueprintId: blueprint.id,
    selectedItems: [],
    totalMarks: 0,
    estimatedMinutes: 0,
    unmetConstraints,
    resolutionNotes,
  };
}
