/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {computeItemContentVersion} from '@medforge/adaptive';
import {
  AssessmentItem,
  HumanReviewRecord,
  HumanReviewRecordSchema,
  HumanReviewState,
  ReviewCriterionVerdict,
  ReviewerRole,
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

/**
 * Records a structured review decision with strict role & provenance enforcement:
 * - Ordinary `learner` roles can NEVER assign `reviewed-by-educator` status.
 * - `maintainer` reviews are clearly distinguished from independent medical expert reviews
 *   and NEVER grant `grantsMedicalReviewStatus = true`.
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

  const isSynthetic = Boolean(input.isSyntheticFixture);
  const grantsMedicalReviewStatus =
    input.targetState === 'reviewed-by-educator' &&
    EXPERT_ROLES.has(input.reviewerRole) &&
    !isSynthetic &&
    input.criterionVerdicts.every((v) => v.verdict === 'pass' || v.verdict === 'not-applicable');

  return HumanReviewRecordSchema.parse({
    reviewId: input.reviewId,
    artifactId: input.artifactId,
    artifactKind: input.artifactKind,
    contentVersionFingerprint: input.contentVersionFingerprint,
    state: input.targetState,
    reviewerRole: input.reviewerRole,
    reviewerIdentity: input.reviewerIdentity,
    isSyntheticFixture: isSynthetic,
    grantsMedicalReviewStatus,
    criterionVerdicts: input.criterionVerdicts,
    writtenFeedback: input.writtenFeedback,
    reviewedAt: (input.now ?? (() => new Date()))().toISOString(),
    conflictsOfInterest: input.conflictsOfInterest ?? 'None declared',
    limitations: isSynthetic
      ? [
          'SYNTHETIC REVIEW FIXTURE — for software workflow testing only; NEVER establishes genuine medicallyReviewed status.',
          VALIDATION_BOUNDARY_NOTE,
        ]
      : [VALIDATION_BOUNDARY_NOTE],
  });
}

/**
 * Evaluates whether an existing HumanReviewRecord remains valid for the current
 * artifact content-version fingerprint. Material content changes NEVER inherit prior
 * approval automatically; changed content transitions the review to `superseded`.
 */
export function evaluateReviewValidityForContent(
  record: HumanReviewRecord,
  currentContentVersionFingerprint: string,
): {
  stillValid: boolean;
  updatedRecord: HumanReviewRecord;
  reason?: string;
} {
  if (record.contentVersionFingerprint === currentContentVersionFingerprint) {
    return {stillValid: true, updatedRecord: record};
  }

  const reason = `Artifact content version changed from "${record.contentVersionFingerprint}" to "${currentContentVersionFingerprint}"; prior review invalidated and marked superseded.`;
  const updatedRecord = HumanReviewRecordSchema.parse({
    ...record,
    state: 'superseded',
    grantsMedicalReviewStatus: false,
    invalidationReason: reason,
  });
  return {stillValid: false, updatedRecord, reason};
}

/**
 * Convenience helper binding an AssessmentItem directly to its canonical content fingerprint.
 */
export function checkAssessmentReviewValidity(
  record: HumanReviewRecord,
  currentItem: AssessmentItem,
): {
  stillValid: boolean;
  currentFingerprint: string;
  updatedRecord: HumanReviewRecord;
  reason?: string;
} {
  const currentFingerprint = computeItemContentVersion(currentItem);
  const res = evaluateReviewValidityForContent(record, currentFingerprint);
  return {
    ...res,
    currentFingerprint,
  };
}
