/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  ADAPTIVE_ALGORITHM_VERSION,
  AdaptiveLearningPolicy,
  AdaptiveLearningPolicySchema,
  EvidenceSufficiency,
  MasteryEvidence,
  MasteryStatus,
} from '@medforge/schemas';

export interface MasteryCalculationResult {
  estimatedMastery: number | null;
  uncertainty: number;
  alpha: number;
  beta: number;
  /** Total active recorded observations (including zero-weight repeated exposures) */
  observationCount: number;
  /** Active observations with effectiveWeight > 0 that actually contributed to mastery */
  effectiveObservationCount: number;
  /** Distinct item/exposure-group count among meaningful (effectiveWeight > 0) observations */
  distinctItemCount: number;
  effectiveObservationWeight: number;
  correctCount: number;
  incorrectCount: number;
  partialCreditCount: number;
  evidenceSufficiency: EvidenceSufficiency;
  status: MasteryStatus;
  /** Timestamp of last meaningful (effectiveWeight > 0) assessment observation */
  lastAssessedAt?: string;
  /** Timestamp of last recorded active attempt (including zero-weight repeats) */
  lastAttemptedAt?: string;
}

export function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

/**
 * Computes posterior standard deviation of Beta(alpha, beta) as an explicit bounded
 * uncertainty measure in [0, 1]. For uniform prior Beta(1,1), sigma ≈ 0.2887.
 */
export function computeBetaUncertainty(alpha: number, beta: number): number {
  const total = alpha + beta;
  if (total <= 0) return 1;
  const variance = (alpha * beta) / (total * total * (total + 1));
  return round4(Math.min(1, Math.max(0, Math.sqrt(variance))));
}

/**
 * Computes heuristic evidence weight for a single assessment observation, applying
 * item-type weight, administered-vs-practice multiplier, provenance/review multiplier,
 * and repeated-item exposure decay + cap so answering the same question repeatedly
 * cannot indefinitely inflate mastery.
 */
export function computeEvidenceWeight(
  params: {
    itemType: 'mcq' | 'seq' | 'osce';
    assessmentMode: 'administered' | 'practice';
    contentOrigin: MasteryEvidence['contentOrigin'];
    reviewStatus: MasteryEvidence['reviewStatus'];
    itemExposureCount: number;
  },
  rawPolicy?: Partial<AdaptiveLearningPolicy>,
): {baseWeight: number; effectiveWeight: number} {
  const policy = AdaptiveLearningPolicySchema.parse(rawPolicy ?? {});
  const typeWeight = policy.itemTypeWeights[params.itemType];
  const modeWeight = policy.modeWeights[params.assessmentMode];

  let originWeight = policy.originWeights['review-required'];
  if (params.contentOrigin === 'ai-generated') {
    originWeight = policy.originWeights['ai-generated'];
  } else if (params.contentOrigin === 'synthetic') {
    originWeight = policy.originWeights.synthetic;
  } else if (params.reviewStatus === 'educator-reviewed-prototype') {
    originWeight = policy.originWeights['educator-reviewed-prototype'];
  }

  const baseWeight = round4(typeWeight * modeWeight * originWeight);
  const exposure = Math.max(1, Math.floor(params.itemExposureCount));
  if (exposure > policy.maxCountedExposuresPerItem) {
    return {baseWeight, effectiveWeight: 0};
  }
  const decay = Math.pow(policy.repeatedItemDecayFactor, exposure - 1);
  return {baseWeight, effectiveWeight: round4(baseWeight * decay)};
}

/**
 * Reconciles evidence sufficiency with BOTH effective observation weight AND distinct
 * item diversity so neither zero-weight repeated exposures nor a single heavily weighted
 * item can establish 'sufficient' evidence alone.
 */
export function classifyEvidenceSufficiency(
  observationCount: number,
  effectiveObservationWeight: number,
  policy: AdaptiveLearningPolicy,
  distinctItemCount: number = observationCount,
  effectiveObservationCount: number = observationCount,
): EvidenceSufficiency {
  if (observationCount === 0) return 'none';
  if (effectiveObservationCount === 0 || effectiveObservationWeight <= 0) {
    return 'insufficient';
  }
  if (effectiveObservationWeight < policy.emergingObservationThreshold) {
    return 'insufficient';
  }
  if (
    effectiveObservationWeight < policy.sufficientObservationThreshold ||
    distinctItemCount < policy.minDistinctItemsForSufficient
  ) {
    return 'emerging';
  }
  return 'sufficient';
}

export function classifyMasteryStatus(params: {
  estimatedMastery: number | null;
  observationCount: number;
  effectiveObservationCount?: number;
  evidenceSufficiency: EvidenceSufficiency;
  introduced: boolean;
  hasOverdueReview?: boolean;
}): MasteryStatus {
  const effectiveCount = params.effectiveObservationCount ?? params.observationCount;
  if (params.observationCount === 0 || effectiveCount === 0 || params.estimatedMastery === null) {
    return params.introduced ? 'introduced' : 'unknown';
  }

  // Never establish strong observed performance from insufficient/emerging evidence
  if (
    params.evidenceSufficiency === 'insufficient' ||
    params.evidenceSufficiency === 'emerging'
  ) {
    if (params.hasOverdueReview) return 'review-recommended';
    return 'developing';
  }

  if (params.hasOverdueReview) {
    return 'review-recommended';
  }
  if (params.estimatedMastery >= 0.8) {
    return 'strong-observed-performance';
  }
  if (params.estimatedMastery >= 0.65) {
    return 'strengthening';
  }
  if (params.estimatedMastery >= 0.45) {
    return 'developing';
  }
  return 'review-recommended';
}

/**
 * Deterministic Beta-Bernoulli-inspired weighted mastery estimator.
 *
 * Formulas:
 *   alpha = alpha0 + sum_i (w_i * s_i)
 *   beta  = beta0  + sum_i (w_i * (1 - s_i))
 *   estimatedMastery = effectiveObservationCount === 0 ? null : alpha / (alpha + beta)
 *   uncertainty      = sqrt((alpha * beta) / ((alpha + beta)^2 * (alpha + beta + 1)))
 *
 * Only active (non-superseded), eligible (answered), non-unverified records with
 * effectiveWeight > 0 contribute to mastery estimation. Zero-weight repeated exposures
 * are tracked in `observationCount` and `lastAttemptedAt` without inflating sufficiency
 * or overwriting `lastAssessedAt`.
 */
export function calculateMasteryFromEvidence(
  evidenceRecords: readonly MasteryEvidence[],
  options: {
    policy?: Partial<AdaptiveLearningPolicy>;
    introduced?: boolean;
    hasOverdueReview?: boolean;
  } = {},
): MasteryCalculationResult {
  const policy = AdaptiveLearningPolicySchema.parse(options.policy ?? {});
  const active = evidenceRecords.filter(
    (e) =>
      !e.supersededByEvidenceId &&
      !e.isImportedUnverified &&
      e.responseOutcome === 'answered',
  );

  let alpha = policy.priorAlpha;
  let beta = policy.priorBeta;
  let effectiveWeightSum = 0;
  let effectiveObservationCount = 0;
  const distinctExposureKeys = new Set<string>();
  let correctCount = 0;
  let incorrectCount = 0;
  let partialCreditCount = 0;
  let lastAssessedAt: string | undefined;
  let lastAttemptedAt: string | undefined;

  for (const ev of active) {
    const score = Math.min(1, Math.max(0, ev.normalizedScore));
    const w = Math.max(0, ev.effectiveWeight);
    const evTimeMs = Date.parse(ev.observedAt);

    if (!lastAttemptedAt || evTimeMs > Date.parse(lastAttemptedAt)) {
      lastAttemptedAt = ev.observedAt;
    }

    if (w > 0) {
      alpha += w * score;
      beta += w * (1 - score);
      effectiveWeightSum += w;
      effectiveObservationCount += 1;
      distinctExposureKeys.add(ev.exposureGroupKey ?? ev.itemId);

      if (ev.isPartialCredit) {
        partialCreditCount += 1;
      } else if (ev.isCorrect === true || score >= 1 - 1e-6) {
        correctCount += 1;
      } else if (ev.isCorrect === false || score <= 1e-6) {
        incorrectCount += 1;
      } else {
        partialCreditCount += 1;
      }

      if (!lastAssessedAt || evTimeMs > Date.parse(lastAssessedAt)) {
        lastAssessedAt = ev.observedAt;
      }
    }
  }

  const observationCount = active.length;
  const distinctItemCount = distinctExposureKeys.size;
  const roundedAlpha = round4(alpha);
  const roundedBeta = round4(beta);
  const roundedWeight = round4(effectiveWeightSum);
  const estimatedMastery =
    effectiveObservationCount === 0
      ? null
      : round4(roundedAlpha / (roundedAlpha + roundedBeta));
  const uncertainty = computeBetaUncertainty(roundedAlpha, roundedBeta);
  const evidenceSufficiency = classifyEvidenceSufficiency(
    observationCount,
    roundedWeight,
    policy,
    distinctItemCount,
    effectiveObservationCount,
  );
  const status = classifyMasteryStatus({
    estimatedMastery,
    observationCount,
    effectiveObservationCount,
    evidenceSufficiency,
    introduced: Boolean(options.introduced),
    hasOverdueReview: options.hasOverdueReview,
  });

  return {
    estimatedMastery,
    uncertainty,
    alpha: roundedAlpha,
    beta: roundedBeta,
    observationCount,
    effectiveObservationCount,
    distinctItemCount,
    effectiveObservationWeight: roundedWeight,
    correctCount,
    incorrectCount,
    partialCreditCount,
    evidenceSufficiency,
    status,
    lastAssessedAt,
    lastAttemptedAt,
  };
}

export const MASTERY_ALGORITHM_METADATA = {
  algorithmVersion: ADAPTIVE_ALGORITHM_VERSION,
  modelFamily: 'bounded-weighted-beta-bernoulli',
  clinicallyValidated: false as const,
  psychometricallyCalibrated: false as const,
};
