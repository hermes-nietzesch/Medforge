/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {sha256Hex} from '@medforge/knowledge';
import {
  AssessmentItem,
  HumanReviewRecord,
  HumanReviewRecordSchema,
  HumanReviewState,
  ReviewCriterionVerdict,
  ReviewerRole,
  SourceDocument,
  VALIDATION_BOUNDARY_NOTE,
} from '@medforge/schemas';

export const DEFAULT_EDUCATOR_REVIEW_CRITERIA: ReadonlyArray<{
  criterionId: string;
  criterionLabel: string;
}> = [
  {criterionId: 'crit-medical-accuracy', criterionLabel: 'Medical factual accuracy against primary sources'},
  {criterionId: 'crit-evidence-entailment', criterionLabel: 'Logical entailment between cited evidence and claim/explanation'},
  {criterionId: 'crit-units-numerics', criterionLabel: 'Numerical values, units, and negation precision'},
  {criterionId: 'crit-educational-clarity', criterionLabel: 'Educational clarity and alignment with learning objective'},
  {criterionId: 'crit-distractor-quality', criterionLabel: 'Single best answer / distractor plausibility or rubric fairness'},
  {criterionId: 'crit-safety-scope', criterionLabel: 'Safe educational scope (no patient-specific clinical advice)'},
];

const EXPERT_ROLES: ReadonlySet<ReviewerRole> = new Set([
  'medical-educator',
  'subject-matter-expert',
]);

const COMPLETED_DECISION_STATES: ReadonlySet<HumanReviewState> = new Set([
  'reviewed-by-educator',
  'changes-requested',
  'rejected',
]);

/**
 * Computes a comprehensive, deterministic SHA-256 medical-content fingerprint for an
 * AssessmentItem covering question content, explanations, scoring/rubric semantics,
 * evidence references, and optional referenced source document hashes.
 */
export function computeComprehensiveAssessmentFingerprint(
  item: AssessmentItem,
  sourceDocuments: readonly SourceDocument[] = [],
): string {
  const docHashMap = new Map(
    sourceDocuments.map((d) => [
      d.id,
      {contentHash: d.contentHash, extractedTextHash: d.extractedTextHash},
    ]),
  );

  const normalizedEvidence = item.evidenceReferences.map((ref) => ({
    documentId: ref.documentId,
    documentHash: ref.documentHash ?? null,
    chunkId: ref.chunkId,
    span: ref.span,
    excerpt: ref.excerpt,
    pageNumber: ref.pageNumber ?? null,
    pageStart: ref.pageStart ?? null,
    pageEnd: ref.pageEnd ?? null,
    resolvedSourceHashes: docHashMap.get(ref.documentId) ?? null,
  }));

  const basePayload = {
    id: item.id,
    itemType: item.itemType,
    specialty: item.specialty,
    topicId: item.topicId,
    learningObjective: item.learningObjective,
    intendedDifficulty: item.intendedDifficulty,
    cognitiveLevel: item.cognitiveLevel,
    maxMarks: item.maxMarks,
    evidenceReferences: normalizedEvidence,
  };

  let typeSpecificPayload: Record<string, unknown>;
  if (item.itemType === 'mcq') {
    const sortedDistractorKeys = Object.keys(item.distractorExplanations).sort();
    const distractorExplanations: Record<string, string> = {};
    for (const k of sortedDistractorKeys) {
      distractorExplanations[k] = item.distractorExplanations[k]!;
    }
    typeSpecificPayload = {
      stem: item.stem,
      syntheticVignette: item.syntheticVignette ?? null,
      options: item.options.map((o) => ({id: o.id, label: o.label, text: o.text})),
      correctOptionId: item.correctOptionId,
      correctExplanation: item.correctExplanation,
      distractorExplanations,
    };
  } else if (item.itemType === 'seq') {
    typeSpecificPayload = {
      prompt: item.prompt,
      subquestions: item.subquestions,
      expectedAnswerOutline: item.expectedAnswerOutline,
      markingRubric: item.markingRubric,
      requiredConcepts: item.requiredConcepts,
    };
  } else {
    typeSpecificPayload = {
      stationType: item.stationType,
      title: item.title,
      candidateInstructions: item.candidateInstructions,
      syntheticScenario: item.syntheticScenario,
      examinerInstructions: item.examinerInstructions,
      durationMinutes: item.durationMinutes,
      checklist: item.checklist,
      markingRubric: item.markingRubric,
      globalRatingCriteria: item.globalRatingCriteria,
      criticalActionIds: item.criticalActionIds,
    };
  }

  return `medcontent-sha256-${sha256Hex(
    JSON.stringify({base: basePayload, details: typeSpecificPayload}),
  )}`;
}

/**
 * Creates a blank pending human-review template bound to an exact content-version
 * fingerprint, ready for completion by a genuine medical educator.
 */
export function createPendingHumanReviewTemplate(input: {
  reviewId: string;
  artifactId: string;
  artifactKind: HumanReviewRecord['artifactKind'];
  contentVersionFingerprint: string;
  now?: () => Date;
}): HumanReviewRecord {
  const nowIso = (input.now ?? (() => new Date()))().toISOString();
  return HumanReviewRecordSchema.parse({
    reviewId: input.reviewId,
    artifactId: input.artifactId,
    artifactKind: input.artifactKind,
    contentVersionFingerprint: input.contentVersionFingerprint,
    state: 'awaiting-educator-review',
    verificationLevel: 'template',
    reviewerRole: 'medical-educator',
    reviewerIdentity: 'UNASSIGNED_PENDING_GENUINE_EDUCATOR',
    isSyntheticFixture: false,
    grantsMedicalReviewStatus: false,
    criterionVerdicts: DEFAULT_EDUCATOR_REVIEW_CRITERIA.map((c) => ({
      ...c,
      verdict: 'pending',
    })),
    writtenFeedback: 'Pending independent human medical educator review.',
    reviewedAt: nowIso,
    conflictsOfInterest: 'Pending reviewer declaration',
    limitations: [
      VALIDATION_BOUNDARY_NOTE,
      'Blank review template — contains zero completed expert judgments.',
    ],
  });
}

function validateCriterionVerdicts(
  criterionVerdicts: readonly ReviewCriterionVerdict[],
  targetState: HumanReviewState,
): void {
  const seenIds = new Set<string>();
  for (const v of criterionVerdicts) {
    if (seenIds.has(v.criterionId)) {
      throw new Error(`Duplicate review criterion "${v.criterionId}" is not allowed.`);
    }
    seenIds.add(v.criterionId);
  }

  for (const required of DEFAULT_EDUCATOR_REVIEW_CRITERIA) {
    if (!seenIds.has(required.criterionId)) {
      throw new Error(
        `Missing mandatory review criterion "${required.criterionId}" (${required.criterionLabel}).`,
      );
    }
  }

  if (COMPLETED_DECISION_STATES.has(targetState)) {
    const unresolved = criterionVerdicts.filter((v) => v.verdict === 'pending');
    if (unresolved.length > 0) {
      throw new Error(
        `Completed review decision "${targetState}" cannot contain pending criteria: ${unresolved.map((u) => u.criterionId).join(', ')}.`,
      );
    }
  }

  if (targetState === 'reviewed-by-educator') {
    const failing = criterionVerdicts.filter(
      (v) => v.verdict === 'fail' || v.verdict === 'needs-revision',
    );
    if (failing.length > 0) {
      throw new Error(
        `Conflicting review submission: state "reviewed-by-educator" conflicts with failing/needs-revision criteria: ${failing.map((f) => f.criterionId).join(', ')}.`,
      );
    }
  }

  if (targetState === 'rejected' || targetState === 'changes-requested') {
    const hasNonPass = criterionVerdicts.some(
      (v) => v.verdict === 'fail' || v.verdict === 'needs-revision',
    );
    if (!hasNonPass) {
      throw new Error(
        `Conflicting review submission: state "${targetState}" requires at least one criterion marked "fail" or "needs-revision".`,
      );
    }
  }
}

/**
 * Records a locally constructed review submission with strict role, criterion-completeness,
 * and non-authority enforcement:
 * - Ordinary `learner` and `maintainer` roles can NEVER submit `reviewed-by-educator`.
 * - Caller-supplied role/identity strings do NOT authenticate a medical educator; therefore
 *   locally constructed submissions ALWAYS carry `verificationLevel: 'local-unverified-submission'`
 *   and `grantsMedicalReviewStatus: false` until independently verified outside local callers.
 * - Synthetic review fixtures (`isSyntheticFixture: true`) NEVER grant genuine `medicallyReviewed` status.
 */
export function submitHumanReviewDecision(input: {
  reviewId: string;
  artifactId: string;
  artifactKind: HumanReviewRecord['artifactKind'];
  contentVersionFingerprint: string;
  targetState: HumanReviewState;
  reviewerRole: ReviewerRole;
  reviewerIdentity: string;
  criterionVerdicts: ReviewCriterionVerdict[];
  writtenFeedback: string;
  conflictsOfInterest?: string;
  isSyntheticFixture?: boolean;
  now?: () => Date;
}): HumanReviewRecord {
  if (
    input.targetState === 'reviewed-by-educator' &&
    !EXPERT_ROLES.has(input.reviewerRole)
  ) {
    throw new Error(
      `Role "${input.reviewerRole}" is not authorized to assign "reviewed-by-educator" status (requires medical-educator or subject-matter-expert).`,
    );
  }

  validateCriterionVerdicts(input.criterionVerdicts, input.targetState);

  const isSynthetic = Boolean(input.isSyntheticFixture);

  return HumanReviewRecordSchema.parse({
    reviewId: input.reviewId,
    artifactId: input.artifactId,
    artifactKind: input.artifactKind,
    contentVersionFingerprint: input.contentVersionFingerprint,
    state: input.targetState,
    verificationLevel: 'local-unverified-submission',
    reviewerRole: input.reviewerRole,
    reviewerIdentity: input.reviewerIdentity,
    isSyntheticFixture: isSynthetic,
    // Caller-supplied role strings NEVER grant authoritative medical review status locally.
    grantsMedicalReviewStatus: false,
    criterionVerdicts: input.criterionVerdicts,
    writtenFeedback: input.writtenFeedback,
    reviewedAt: (input.now ?? (() => new Date()))().toISOString(),
    conflictsOfInterest: input.conflictsOfInterest ?? 'None declared',
    limitations: isSynthetic
      ? [
          'SYNTHETIC REVIEW FIXTURE — for software workflow testing only; NEVER establishes genuine medicallyReviewed status.',
          VALIDATION_BOUNDARY_NOTE,
        ]
      : [
          'LOCAL UNVERIFIED SUBMISSION — caller-supplied reviewer role/identity is not independently authenticated; does NOT grant authoritative medicallyReviewed status.',
          VALIDATION_BOUNDARY_NOTE,
        ],
  });
}

export interface ReviewValidityTarget {
  artifactId: string;
  artifactKind: HumanReviewRecord['artifactKind'];
  contentVersionFingerprint: string;
}

/**
 * Evaluates whether an existing HumanReviewRecord remains valid for the current
 * artifact identity AND content-version fingerprint. Material content changes or
 * mismatched artifact identity NEVER inherit prior approval automatically; invalid
 * records transition to `superseded` with `grantsMedicalReviewStatus: false`.
 */
export function evaluateReviewValidityForContent(
  record: HumanReviewRecord,
  target: ReviewValidityTarget,
): {
  stillValid: boolean;
  updatedRecord: HumanReviewRecord;
  reason?: string;
} {
  if (record.artifactId !== target.artifactId || record.artifactKind !== target.artifactKind) {
    const reason = `Artifact identity mismatch: review binds to "${record.artifactKind}:${record.artifactId}" but checked against "${target.artifactKind}:${target.artifactId}".`;
    const updatedRecord = HumanReviewRecordSchema.parse({
      ...record,
      state: 'superseded',
      grantsMedicalReviewStatus: false,
      invalidationReason: reason,
    });
    return {stillValid: false, updatedRecord, reason};
  }

  if (record.contentVersionFingerprint === target.contentVersionFingerprint) {
    return {stillValid: true, updatedRecord: record};
  }

  const reason = `Artifact content version changed from "${record.contentVersionFingerprint}" to "${target.contentVersionFingerprint}"; prior review invalidated and marked superseded.`;
  const updatedRecord = HumanReviewRecordSchema.parse({
    ...record,
    state: 'superseded',
    grantsMedicalReviewStatus: false,
    invalidationReason: reason,
  });
  return {stillValid: false, updatedRecord, reason};
}

/**
 * Binds an AssessmentItem directly to its artifact identity and comprehensive medical-content
 * fingerprint (covering explanations, evidence references, source hashes, question content,
 * and scoring semantics).
 */
export function checkAssessmentReviewValidity(
  record: HumanReviewRecord,
  currentItem: AssessmentItem,
  sourceDocuments: readonly SourceDocument[] = [],
): {
  stillValid: boolean;
  currentFingerprint: string;
  updatedRecord: HumanReviewRecord;
  reason?: string;
} {
  const currentFingerprint = computeComprehensiveAssessmentFingerprint(
    currentItem,
    sourceDocuments,
  );
  const res = evaluateReviewValidityForContent(record, {
    artifactId: currentItem.id,
    artifactKind: currentItem.itemType,
    contentVersionFingerprint: currentFingerprint,
  });
  return {
    ...res,
    currentFingerprint,
  };
}
