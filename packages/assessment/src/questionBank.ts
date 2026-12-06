/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  ASSESSMENT_SCHEMA_VERSION,
  AssessmentDifficulty,
  AssessmentItem,
  AssessmentItemSchema,
  AssessmentReviewStatus,
  CognitiveLevel,
  DEFAULT_EDUCATIONAL_DISCLAIMER,
  EvidenceVerificationStatus,
  QuestionBank,
  QuestionBankSchema,
} from '@medforge/schemas';
import {normalizeQuestionText, seededShuffle} from './utils.js';
import {validateAssessmentItem} from './validation.js';

export interface QuestionBankFilter {
  itemType?: 'mcq' | 'seq' | 'osce';
  specialty?: string;
  topicId?: string;
  cognitiveLevel?: CognitiveLevel;
  intendedDifficulty?: AssessmentDifficulty;
  evidenceVerificationStatus?: EvidenceVerificationStatus;
  reviewStatus?: AssessmentReviewStatus;
}

export interface DuplicateQuestionGroup {
  normalizedPrompt: string;
  exactSamePrompt: boolean;
  itemIds: string[];
  notice: string;
}

function extractPrimaryPromptText(item: AssessmentItem): string {
  if (item.itemType === 'mcq') return item.stem;
  if (item.itemType === 'seq') return item.prompt;
  return `${item.title} ${item.syntheticScenario}`;
}

/**
 * In-memory reusable educational question bank with schema-validated CRUD, filtering,
 * conservative duplicate detection (never auto-merging medically distinct questions),
 * seeded selection, and versioned JSON import/export. Zero persistent DB in Sprint 3.
 */
export class InMemoryQuestionBank {
  readonly id: string;
  name: string;
  private readonly itemsById = new Map<string, AssessmentItem>();

  constructor(options: {id?: string; name?: string; initialItems?: readonly AssessmentItem[]} = {}) {
    this.id = options.id ?? 'default-question-bank';
    this.name = options.name ?? 'MedForge In-Memory Educational Question Bank';
    if (options.initialItems) {
      for (const item of options.initialItems) {
        this.addItem(item);
      }
    }
  }

  addItem(rawItem: AssessmentItem): AssessmentItem {
    const validation = validateAssessmentItem(rawItem);
    if (!validation.valid) {
      throw new Error(
        `Cannot add invalid assessment item: ${validation.findings.map((f) => f.message).join('; ')}`,
      );
    }
    const item = AssessmentItemSchema.parse(rawItem);
    if (this.itemsById.has(item.id)) {
      throw new Error(`Question bank already contains an item with id "${item.id}".`);
    }
    this.itemsById.set(item.id, item);
    return item;
  }

  updateItemMetadata(
    itemId: string,
    patch: {
      specialty?: string;
      topicId?: string;
      intendedDifficulty?: AssessmentDifficulty;
      cognitiveLevel?: CognitiveLevel;
      reviewStatus?: AssessmentReviewStatus;
    },
  ): AssessmentItem {
    const existing = this.itemsById.get(itemId);
    if (!existing) {
      throw new Error(`Item "${itemId}" not found in question bank.`);
    }
    const updated = AssessmentItemSchema.parse({
      ...existing,
      ...(patch.specialty !== undefined ? {specialty: patch.specialty} : {}),
      ...(patch.topicId !== undefined ? {topicId: patch.topicId} : {}),
      ...(patch.intendedDifficulty !== undefined
        ? {intendedDifficulty: patch.intendedDifficulty}
        : {}),
      ...(patch.cognitiveLevel !== undefined ? {cognitiveLevel: patch.cognitiveLevel} : {}),
      ...(patch.reviewStatus !== undefined ? {reviewStatus: patch.reviewStatus} : {}),
    });
    this.itemsById.set(itemId, updated);
    return updated;
  }

  removeItem(itemId: string): boolean {
    return this.itemsById.delete(itemId);
  }

  getItem(itemId: string): AssessmentItem | undefined {
    return this.itemsById.get(itemId);
  }

  listItems(): AssessmentItem[] {
    return Array.from(this.itemsById.values());
  }

  filterItems(filter: QuestionBankFilter = {}): AssessmentItem[] {
    const specLower = filter.specialty?.trim().toLowerCase();
    return this.listItems().filter((item) => {
      if (filter.itemType && item.itemType !== filter.itemType) return false;
      if (specLower && item.specialty.toLowerCase() !== specLower) return false;
      if (filter.topicId && item.topicId !== filter.topicId) return false;
      if (filter.cognitiveLevel && item.cognitiveLevel !== filter.cognitiveLevel) return false;
      if (filter.intendedDifficulty && item.intendedDifficulty !== filter.intendedDifficulty)
        return false;
      if (
        filter.evidenceVerificationStatus &&
        item.evidenceVerificationStatus !== filter.evidenceVerificationStatus
      ) {
        return false;
      }
      if (filter.reviewStatus && item.reviewStatus !== filter.reviewStatus) return false;
      return true;
    });
  }

  selectSeeded(filter: QuestionBankFilter, count: number, seed: string): AssessmentItem[] {
    const matches = this.filterItems(filter);
    return seededShuffle(matches, seed).slice(0, Math.max(0, count));
  }

  /**
   * Flags exact or normalized stem duplicates for educator inspection.
   * Never automatically merges items because clinically distinct questions can share wording.
   */
  detectDuplicates(): DuplicateQuestionGroup[] {
    const byNorm = new Map<string, AssessmentItem[]>();
    for (const item of this.itemsById.values()) {
      const norm = normalizeQuestionText(extractPrimaryPromptText(item));
      const list = byNorm.get(norm) ?? [];
      list.push(item);
      byNorm.set(norm, list);
    }

    const groups: DuplicateQuestionGroup[] = [];
    for (const [norm, items] of byNorm.entries()) {
      if (items.length > 1) {
        const rawSet = new Set(items.map((i) => extractPrimaryPromptText(i)));
        groups.push({
          normalizedPrompt: norm,
          exactSamePrompt: rawSet.size === 1,
          itemIds: items.map((i) => i.id),
          notice:
            'Flagged for educator inspection only; medically distinct items are never auto-merged.',
        });
      }
    }
    return groups;
  }

  exportBank(): QuestionBank {
    return QuestionBankSchema.parse({
      id: this.id,
      schemaVersion: ASSESSMENT_SCHEMA_VERSION,
      name: this.name,
      items: this.listItems(),
      metadata: {
        educationalUseOnly: true,
        clinicallyValidated: false,
        contentOrigin: 'synthetic',
        disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
      },
    });
  }

  exportJson(): string {
    return JSON.stringify(this.exportBank(), null, 2);
  }

  static importJson(rawJson: string): InMemoryQuestionBank {
    let parsedRaw: unknown;
    try {
      parsedRaw = JSON.parse(rawJson);
    } catch {
      throw new Error('QuestionBank import failed: input is not valid JSON.');
    }

    const version = (parsedRaw as {schemaVersion?: unknown})?.schemaVersion;
    if (version !== ASSESSMENT_SCHEMA_VERSION) {
      throw new Error(
        `Unsupported QuestionBank schemaVersion "${String(version)}"; expected "${ASSESSMENT_SCHEMA_VERSION}". Automatic migration is not implemented in Sprint 3.`,
      );
    }

    const parsedBank = QuestionBankSchema.safeParse(parsedRaw);
    if (!parsedBank.success) {
      throw new Error(
        `QuestionBank import failed schema validation: ${parsedBank.error.issues[0]?.message ?? 'invalid structure'}`,
      );
    }

    const bank = new InMemoryQuestionBank({
      id: parsedBank.data.id,
      name: parsedBank.data.name,
    });
    for (const item of parsedBank.data.items) {
      bank.addItem(item);
    }
    return bank;
  }
}
