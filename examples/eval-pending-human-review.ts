/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {createPendingHumanReviewTemplate} from '@medforge/evaluation';

const template = createPendingHumanReviewTemplate({
  reviewId: 'rev-template-hf-001',
  artifactId: 'eval-im-001',
  artifactKind: 'evaluation-case',
  contentVersionFingerprint: 'sha256-demo-fingerprint-v1',
  now: () => new Date('2026-04-12T00:00:00Z'),
});

console.log(
  JSON.stringify(
    {
      example: 'eval-pending-human-review',
      reviewId: template.reviewId,
      state: template.state,
      reviewerRole: template.reviewerRole,
      reviewerIdentity: template.reviewerIdentity,
      grantsMedicalReviewStatus: template.grantsMedicalReviewStatus,
      criteriaCount: template.criterionVerdicts.length,
    },
    null,
    2,
  ),
);

if (template.grantsMedicalReviewStatus) {
  process.exitCode = 1;
}
