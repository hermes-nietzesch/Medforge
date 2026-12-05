/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type PotentialPhiCategory =
  | 'ssn'
  | 'mrn'
  | 'dob'
  | 'patient-name-label'
  | 'email'
  | 'phone';

export interface PotentialPhiDetectionResult {
  hasPotentialIdentifiers: boolean;
  matchedCategories: PotentialPhiCategory[];
  /**
   * Heuristic pattern checks are a safety friction control only and never
   * guarantee de-identification or HIPAA/GDPR compliance.
   */
  guaranteesAnonymization: false;
}

const PHI_PATTERNS: Array<{category: PotentialPhiCategory; regex: RegExp}> = [
  {category: 'ssn', regex: /\b\d{3}-\d{2}-\d{4}\b/},
  {
    category: 'mrn',
    regex: /\b(?:mrn|medical\s*record(?:\s*(?:no|num|number|#))?)\s*[:#-]?\s*[a-z0-9-]{4,}/i,
  },
  {
    category: 'dob',
    regex: /\b(?:dob|date\s+of\s+birth)\s*[:#-]?\s*(?:\d{1,4}[/-]\d{1,2}[/-]\d{1,4}|[a-z]{3,9}\s+\d{1,2},?\s+\d{2,4})/i,
  },
  {
    category: 'patient-name-label',
    regex: /\bpatient(?:\s+full)?\s*name\s*[:#]/i,
  },
  {
    category: 'email',
    regex: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i,
  },
  {
    category: 'phone',
    regex: /(?<!\w)(?:\+?\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/,
  },
];

/**
 * Best-effort heuristic scan for obvious patient identifiers in educational text.
 * Rejecting matches acts as a safety friction guard and does NOT guarantee
 * anonymization or regulatory compliance.
 */
export function detectPotentialPatientIdentifiers(text: string): PotentialPhiDetectionResult {
  const matchedCategories: PotentialPhiCategory[] = [];

  for (const rule of PHI_PATTERNS) {
    if (rule.regex.test(text)) {
      matchedCategories.push(rule.category);
    }
  }

  return {
    hasPotentialIdentifiers: matchedCategories.length > 0,
    matchedCategories,
    guaranteesAnonymization: false,
  };
}
