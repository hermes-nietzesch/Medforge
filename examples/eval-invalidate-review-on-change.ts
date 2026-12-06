/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  DEFAULT_EDUCATOR_REVIEW_CRITERIA,
  evaluateReviewValidityForContent,
  submitHumanReviewDecision,
} from '@medforge/evaluation';

const syntheticFixtureReview = submitHumanReviewDecision({
  reviewId: 'rev-synthetic-fixture-001',
  artifactId: 'eval-im-001',
  artifactKind: 'evaluation-case',
  contentVersionFingerprint: 'v1-original-content-hash',
  targetState: 'reviewed-by-educator',
  reviewerRole: 'medical-educator',
  reviewerIdentity: 'SYNTHETIC_WORKFLOW_FIXTURE',
  isSyntheticFixture: true,
  criterionVerdicts: DEFAULT_EDUCATOR_REVIEW_CRITERIA.map((c) => ({
    ...c,
    verdict: 'pass' as const,
  })),
  writtenFeedback: 'Synthetic software test fixture only — not a genuine expert review.',
  now: () => new Date('2026-04-12T00:00:00Z'),
});

const afterEdit = evaluateReviewValidityForContent(syntheticFixtureReview, {
  artifactId: 'eval-im-001',
  artifactKind: 'evaluation-case',
  contentVersionFingerprint: 'v2-modified-content-hash',
});

console.log(
  JSON.stringify(
    {
      example: 'eval-invalidate-review-on-change',
      originalState: syntheticFixtureReview.state,
      originalGrantsMedicalReview: syntheticFixtureReview.grantsMedicalReviewStatus,
      stillValidAfterEdit: afterEdit.stillValid,
      updatedState: afterEdit.updatedRecord.state,
      updatedGrantsMedicalReview: afterEdit.updatedRecord.grantsMedicalReviewStatus,
      invalidationReason: afterEdit.reason,
    },
    null,
    2,
  ),
);

if (afterEdit.stillValid || afterEdit.updatedRecord.state !== 'superseded') {
  process.exitCode = 1;
}
