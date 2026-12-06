/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {EvaluationMetric, EvaluationMetricSchema} from '@medforge/schemas';

export interface ComputeMetricInput {
  id: string;
  name: string;
  scope: EvaluationMetric['scope'];
  numerator: number;
  denominator: number;
  missingOrUnevaluatedCount?: number;
  notRunCount?: number;
  limitations: string;
}

export function computeEvaluationMetric(input: ComputeMetricInput): EvaluationMetric {
  if (input.numerator < 0 || !Number.isInteger(input.numerator)) {
    throw new Error(`Metric "${input.id}" numerator must be a non-negative integer.`);
  }
  if (input.denominator < 0 || !Number.isInteger(input.denominator)) {
    throw new Error(`Metric "${input.id}" denominator must be a non-negative integer.`);
  }
  if (input.numerator > input.denominator) {
    throw new Error(
      `Metric "${input.id}" numerator (${input.numerator}) cannot exceed denominator (${input.denominator}).`,
    );
  }

  const rate =
    input.denominator === 0
      ? null
      : Number((input.numerator / input.denominator).toFixed(4));

  return EvaluationMetricSchema.parse({
    id: input.id,
    name: input.name,
    scope: input.scope,
    numerator: input.numerator,
    denominator: input.denominator,
    rate,
    missingOrUnevaluatedCount: input.missingOrUnevaluatedCount ?? 0,
    notRunCount: input.notRunCount ?? 0,
    limitations: input.limitations,
  });
}
