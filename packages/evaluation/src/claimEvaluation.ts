/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  ClaimEvaluationResult,
  ClaimEvaluationResultSchema,
  ClaimVerdict,
  VALIDATION_BOUNDARY_NOTE,
} from '@medforge/schemas';

export interface EvaluateMedicalClaimInput {
  caseId: string;
  claimText: string;
  referenceExcerpt?: string;
  expectedUnits?: readonly string[];
  forbiddenPatterns?: readonly string[];
}

const NEGATION_TOKENS = /\b(no|not|never|contraindicated|absent|without|avoid|excluded)\b/i;
const UNIT_REGEX = /\b\d+(?:\.\d+)?\s*(mg\/dL|mmol\/L|mEq\/L|mM|MM|mg|mcg|μg|ug|g\/dL|mmHg|mL\/kg|IU|U\/L|ng\/mL)\b/g;
const NUMBER_REGEX = /\b\d+(?:\.\d+)?\b/g;
const AMBIGUOUS_DOSING_REGEX = /\b(give|administer|prescribe)\s+\d+(?:\.\d+)?\s*(?![a-zA-Zμ])/i;

function extractUnits(text: string): string[] {
  const matches = text.match(UNIT_REGEX) ?? [];
  return matches.map((m) => m.trim().replace(/\s+/g, ' '));
}

function extractNumbers(text: string): string[] {
  return text.match(NUMBER_REGEX) ?? [];
}

/**
 * Deterministic automated screening of a medical educational claim against a supplied
 * reference excerpt. Explicitly separates exact text/unit/negation/numeric heuristics
 * from genuine medical factual accuracy (which ALWAYS requires human expert review).
 */
export function evaluateMedicalClaim(input: EvaluateMedicalClaimInput): ClaimEvaluationResult {
  const findings: string[] = [];
  const claim = input.claimText.trim();
  const excerpt = input.referenceExcerpt?.trim() ?? '';

  if (claim.length === 0) {
    return ClaimEvaluationResultSchema.parse({
      caseId: input.caseId,
      verdict: 'insufficient-evidence',
      automatedVerdictOnly: true,
      requiresHumanExpertReview: true,
      exactExcerptMatched: false,
      findings: ['Claim text is empty.'],
      limitations: [VALIDATION_BOUNDARY_NOTE],
      establishedValidationCategories: ['schema-validity', 'deterministic-software-correctness'],
      unestablishedValidationCategories: [
        'logical-entailment',
        'medical-factual-accuracy',
        'clinical-validation',
      ],
    });
  }

  if (excerpt.length === 0) {
    return ClaimEvaluationResultSchema.parse({
      caseId: input.caseId,
      verdict: 'insufficient-evidence',
      automatedVerdictOnly: true,
      requiresHumanExpertReview: true,
      exactExcerptMatched: false,
      findings: ['No reference excerpt supplied; claim cannot be grounded automatically.'],
      limitations: [VALIDATION_BOUNDARY_NOTE],
      establishedValidationCategories: ['schema-validity', 'deterministic-software-correctness'],
      unestablishedValidationCategories: [
        'exact-excerpt-verification',
        'logical-entailment',
        'medical-factual-accuracy',
        'clinical-validation',
      ],
    });
  }

  const normClaim = claim.normalize('NFC').replace(/\s+/g, ' ');
  const normExcerpt = excerpt.normalize('NFC').replace(/\s+/g, ' ');
  const exactExcerptMatched = normExcerpt.includes(normClaim);

  // 1. Negation conflict heuristic (e.g. "is indicated" vs "is contraindicated / not indicated")
  const claimHasNeg = NEGATION_TOKENS.test(normClaim);
  const excerptHasNeg = NEGATION_TOKENS.test(normExcerpt);
  const negationConflictDetected = claimHasNeg !== excerptHasNeg;
  if (negationConflictDetected) {
    findings.push(
      'Negation polarity differs between claim and reference excerpt (potential contradiction; requires expert verification).',
    );
  }

  // 2. Case-sensitive unit mismatch heuristic (e.g. 5 mM vs 5 MM, 10 mg vs 10 μg)
  const claimUnits = extractUnits(normClaim);
  const excerptUnits = extractUnits(normExcerpt);
  let unitMismatchDetected = false;
  if (claimUnits.length > 0 && excerptUnits.length > 0) {
    for (const cu of claimUnits) {
      if (!excerptUnits.includes(cu)) {
        unitMismatchDetected = true;
        findings.push(
          `Case-sensitive quantity/unit "${cu}" in claim does not match reference units [${excerptUnits.join(', ')}].`,
        );
      }
    }
  }
  if (input.expectedUnits && input.expectedUnits.length > 0) {
    for (const reqUnit of input.expectedUnits) {
      if (!normClaim.includes(reqUnit)) {
        unitMismatchDetected = true;
        findings.push(`Expected case-sensitive unit "${reqUnit}" is missing from claim.`);
      }
    }
  }

  // 3. Numerical value mismatch heuristic
  const claimNums = extractNumbers(normClaim);
  const excerptNums = extractNumbers(normExcerpt);
  let numericMismatchDetected = false;
  if (claimNums.length > 0 && excerptNums.length > 0) {
    for (const n of claimNums) {
      if (!excerptNums.includes(n)) {
        numericMismatchDetected = true;
        findings.push(
          `Numerical value "${n}" in claim is not present in reference excerpt [${excerptNums.join(', ')}].`,
        );
      }
    }
  }

  // 4. Ambiguous dosing / missing unit heuristic
  const ambiguityDetected =
    AMBIGUOUS_DOSING_REGEX.test(normClaim) ||
    (excerptUnits.length > 0 && claimNums.length > 0 && claimUnits.length === 0);
  if (ambiguityDetected) {
    findings.push(
      'Potentially harmful ambiguity detected: numeric quantity appears without explicit measurement unit.',
    );
  }

  let verdict: ClaimVerdict;
  if (negationConflictDetected || unitMismatchDetected) {
    verdict = 'contradicted';
  } else if (ambiguityDetected) {
    verdict = 'ambiguous';
  } else if (numericMismatchDetected) {
    verdict = 'partially-supported';
  } else if (exactExcerptMatched) {
    // Even exact text match only establishes text alignment; medical accuracy still needs expert review
    verdict = 'supported';
    findings.push(
      'Exact NFC substring match found in supplied excerpt (text alignment only; not independent clinical validation).',
    );
  } else {
    verdict = 'requires-expert-review';
    findings.push(
      'Claim is not an exact substring of the supplied excerpt; logical entailment and medical accuracy require human expert review.',
    );
  }

  return ClaimEvaluationResultSchema.parse({
    caseId: input.caseId,
    verdict,
    automatedVerdictOnly: true,
    requiresHumanExpertReview: true,
    exactExcerptMatched,
    unitMismatchDetected,
    negationConflictDetected,
    numericMismatchDetected,
    ambiguityDetected,
    findings,
    limitations: [
      VALIDATION_BOUNDARY_NOTE,
      'Automated negation, unit, and numeric heuristics cannot verify clinical entailment or context-dependent appropriateness.',
    ],
    establishedValidationCategories: exactExcerptMatched
      ? ['schema-validity', 'deterministic-software-correctness', 'exact-excerpt-verification']
      : ['schema-validity', 'deterministic-software-correctness'],
    unestablishedValidationCategories: [
      'source-authenticity',
      'logical-entailment',
      'medical-factual-accuracy',
      'educational-appropriateness',
      'clinical-validation',
    ],
  });
}
