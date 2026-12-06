/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {validateSourceIntegrity, verifyEvidenceReference} from '@medforge/knowledge';
import {
  AssessmentItem,
  AssessmentItemSchema,
  AssessmentValidationFinding,
  AssessmentValidationResult,
  AssessmentValidationResultSchema,
  DocumentChunk,
  EvidenceReference,
  MCQItem,
  OSCEStation,
  SEQItem,
  SourceDocument,
} from '@medforge/schemas';
import {approxEqual, normalizeQuestionText} from './utils.js';

export const ASSESSMENT_VALIDATION_NOTE =
  'Deterministic assessment validation checks schema compliance, structural integrity, and verbatim evidence references. It does NOT establish that an MCQ has one medically correct answer or clinical validity.';

const MAX_STEM_CHARS = 2500;
const MIN_STEM_CHARS = 10;
const ABSOLUTE_ANSWER_LEAK_TERMS = ['all of the above', 'none of the above'];

export interface AssessmentValidationContext {
  documents?: readonly SourceDocument[];
  chunks?: readonly DocumentChunk[];
  requireVerifiedEvidence?: boolean;
}

function checkEvidenceList(
  refs: readonly EvidenceReference[],
  context: AssessmentValidationContext,
  findings: AssessmentValidationFinding[],
  itemId: string | undefined,
  fieldPrefix: string,
  integrityValid: boolean,
): {verifiedCount: number; hadFailure: boolean} {
  if (!context.documents || !context.chunks || !integrityValid) {
    return {verifiedCount: 0, hadFailure: !integrityValid};
  }

  let verifiedCount = 0;
  let hadFailure = false;

  for (let i = 0; i < refs.length; i += 1) {
    const check = verifyEvidenceReference(refs[i], context.documents, context.chunks, undefined, {
      skipSourceIntegrityCheck: true,
    });
    if (check.verified) {
      verifiedCount += 1;
    } else {
      hadFailure = true;
      for (const f of check.findings) {
        findings.push({
          severity: 'error',
          code: f.code,
          message: f.message,
          itemId,
          field: `${fieldPrefix}[${i}]`,
        });
      }
    }
  }

  return {verifiedCount, hadFailure};
}

function runMcqStructuralAndHeuristicChecks(
  item: MCQItem,
  findings: AssessmentValidationFinding[],
): void {
  if (item.stem.trim().length < MIN_STEM_CHARS) {
    findings.push({
      severity: 'error',
      code: 'STEM_TOO_SHORT',
      message: `MCQ stem must be at least ${MIN_STEM_CHARS} characters for meaningful educational review.`,
      itemId: item.id,
      field: 'stem',
    });
  }
  if (item.stem.length > MAX_STEM_CHARS) {
    findings.push({
      severity: 'error',
      code: 'STEM_TOO_LONG',
      message: `MCQ stem exceeds maximum allowed ${MAX_STEM_CHARS} characters.`,
      itemId: item.id,
      field: 'stem',
    });
  }

  const seenNormalizedOptions = new Map<string, string>();
  const optionLengths: number[] = [];
  for (const opt of item.options) {
    const norm = normalizeQuestionText(opt.text);
    const existingId = seenNormalizedOptions.get(norm);
    if (existingId) {
      findings.push({
        severity: 'error',
        code: 'DUPLICATE_OPTION_TEXT',
        message: `Option "${opt.id}" duplicates normalized option text from "${existingId}".`,
        itemId: item.id,
        field: 'options',
      });
    } else {
      seenNormalizedOptions.set(norm, opt.id);
    }
    optionLengths.push(opt.text.trim().length);

    if (ABSOLUTE_ANSWER_LEAK_TERMS.some((term) => norm.includes(term))) {
      findings.push({
        severity: 'warning',
        code: 'HEURISTIC_ALL_OR_NONE_OPTION',
        message: `Option "${opt.id}" uses "${opt.text}" which weakens single-best-answer validity.`,
        itemId: item.id,
        field: 'options',
      });
    }
  }

  // Heuristic check: missing distractor explanations
  for (const opt of item.options) {
    if (opt.id !== item.correctOptionId && !item.distractorExplanations[opt.id]?.trim()) {
      findings.push({
        severity: 'warning',
        code: 'MISSING_DISTRACTOR_EXPLANATION',
        message: `Distractor option "${opt.id}" lacks an educational distractor explanation.`,
        itemId: item.id,
        field: 'distractorExplanations',
      });
    }
  }

  // Heuristic check: obvious length outlier (>3x shortest option) or literal stem clue leak
  const minLen = Math.min(...optionLengths);
  const maxLen = Math.max(...optionLengths);
  if (minLen > 0 && maxLen > minLen * 3) {
    findings.push({
      severity: 'warning',
      code: 'HEURISTIC_OPTION_LENGTH_DISPARITY',
      message: `Option character lengths vary from ${minLen} to ${maxLen} (>3x ratio), which can clue test-takers.`,
      itemId: item.id,
      field: 'options',
    });
  }

  const correctOpt = item.options.find((o) => o.id === item.correctOptionId);
  if (correctOpt) {
    const correctNorm = normalizeQuestionText(correctOpt.text);
    const stemNorm = normalizeQuestionText(item.stem);
    const stemTokens = stemNorm.split(' ').filter((t) => t.length >= 6);
    const correctTokens = new Set(correctNorm.split(' '));
    const distractorTokens = new Set(
      item.options
        .filter((o) => o.id !== item.correctOptionId)
        .flatMap((o) => normalizeQuestionText(o.text).split(' ')),
    );
    const leakedToken = stemTokens.find((t) => correctTokens.has(t) && !distractorTokens.has(t));
    if (leakedToken && correctOpt.text.length >= 8) {
      findings.push({
        severity: 'warning',
        code: 'HEURISTIC_STEM_ANSWER_CONVERGENCE',
        message: `Stem shares uncommon token "${leakedToken}" exclusively with the keyed answer ("${correctOpt.id}").`,
        itemId: item.id,
        field: 'stem',
      });
    }
  }

  if (/\b(?:correct answer is|key:\s*[a-f])\b/i.test(item.stem)) {
    findings.push({
      severity: 'warning',
      code: 'HEURISTIC_EXPLICIT_ANSWER_LEAK',
      message: 'Question stem appears to contain explicit answer-key leakage wording.',
      itemId: item.id,
      field: 'stem',
    });
  }
}

function runSeqStructuralAndHeuristicChecks(
  item: SEQItem,
  findings: AssessmentValidationFinding[],
): void {
  if (item.prompt.trim().length < MIN_STEM_CHARS) {
    findings.push({
      severity: 'error',
      code: 'PROMPT_TOO_SHORT',
      message: `SEQ prompt must be at least ${MIN_STEM_CHARS} characters.`,
      itemId: item.id,
      field: 'prompt',
    });
  }

  const rubricSum = item.markingRubric.criteria.reduce((acc, c) => acc + c.maxPoints, 0);
  if (!approxEqual(rubricSum, item.maxMarks)) {
    findings.push({
      severity: 'error',
      code: 'RUBRIC_MARKS_MISMATCH',
      message: `SEQ rubric criteria sum (${rubricSum}) does not reconcile with maxMarks (${item.maxMarks}).`,
      itemId: item.id,
      field: 'markingRubric',
    });
  }

  if (item.subquestions.length > 0) {
    const subSum = item.subquestions.reduce((acc, s) => acc + s.maxMarks, 0);
    if (!approxEqual(subSum, item.maxMarks)) {
      findings.push({
        severity: 'error',
        code: 'SUBQUESTION_MARKS_MISMATCH',
        message: `Subquestion marks (${subSum}) do not reconcile with item maxMarks (${item.maxMarks}).`,
        itemId: item.id,
        field: 'subquestions',
      });
    }
  }

  if (item.requiredConcepts.length === 0) {
    findings.push({
      severity: 'warning',
      code: 'MISSING_REQUIRED_CONCEPTS',
      message: 'SEQ item specifies zero requiredConcepts to guide human graders.',
      itemId: item.id,
      field: 'requiredConcepts',
    });
  }
}

function runOsceStructuralAndHeuristicChecks(
  station: OSCEStation,
  findings: AssessmentValidationFinding[],
): void {
  const checklistIds = new Set(station.checklist.map((c) => c.id));
  for (const critId of station.criticalActionIds) {
    if (!checklistIds.has(critId)) {
      findings.push({
        severity: 'error',
        code: 'INVALID_CRITICAL_ACTION_ID',
        message: `OSCE critical action "${critId}" does not exist in checklist.`,
        itemId: station.id,
        field: 'criticalActionIds',
      });
    }
  }

  const checklistSum = station.checklist.reduce((acc, c) => acc + c.maxMarks, 0);
  const globalWeightSum = station.globalRatingCriteria.reduce((acc, g) => acc + g.weightMarks, 0);
  if (!approxEqual(checklistSum + globalWeightSum, station.maxMarks)) {
    findings.push({
      severity: 'error',
      code: 'OSCE_MARKS_MISMATCH',
      message: `Checklist (${checklistSum}) + global rating weights (${globalWeightSum}) != maxMarks (${station.maxMarks}).`,
      itemId: station.id,
      field: 'maxMarks',
    });
  }

  if (station.criticalActionIds.length === 0) {
    findings.push({
      severity: 'warning',
      code: 'NO_CRITICAL_ACTIONS_DEFINED',
      message: 'OSCE station defines zero criticalActionIds.',
      itemId: station.id,
      field: 'criticalActionIds',
    });
  }
}

/**
 * Validates any MCQItem, SEQItem, or OSCEStation against runtime schemas, structural
 * scoring invariants, heuristic quality checks (warnings), and source evidence references.
 */
export function validateAssessmentItem(
  candidate: unknown,
  context: AssessmentValidationContext = {},
): AssessmentValidationResult {
  const findings: AssessmentValidationFinding[] = [];
  const rawId =
    typeof (candidate as {id?: unknown})?.id === 'string'
      ? (candidate as {id: string}).id
      : undefined;

  let sourceIntegrityValid = true;
  if (context.documents || context.chunks) {
    const integrity = validateSourceIntegrity(context.documents ?? [], context.chunks ?? []);
    if (!integrity.valid) {
      sourceIntegrityValid = false;
      for (const f of integrity.findings) {
        findings.push({
          severity: 'error',
          code: f.code,
          message: f.message,
          itemId: rawId,
          field: 'sourceContext',
        });
      }
    }
  }

  const parsed = AssessmentItemSchema.safeParse(candidate);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      findings.push({
        severity: 'error',
        code: 'SCHEMA_VALIDATION_ERROR',
        message: `${issue.path.join('.') || 'root'}: ${issue.message}`,
        itemId: rawId,
        field: issue.path[0] ? String(issue.path[0]) : undefined,
      });
    }
    return AssessmentValidationResultSchema.parse({
      valid: false,
      schemaValid: false,
      evidenceVerified: false,
      structuralErrorCount: findings.filter((f) => f.severity === 'error').length,
      heuristicWarningCount: findings.filter((f) => f.severity === 'warning').length,
      findings,
      medicallyValidated: false,
      clinicallyValidated: false,
      note: ASSESSMENT_VALIDATION_NOTE,
    });
  }

  const item: AssessmentItem = parsed.data;
  if (item.itemType === 'mcq') {
    runMcqStructuralAndHeuristicChecks(item, findings);
  } else if (item.itemType === 'seq') {
    runSeqStructuralAndHeuristicChecks(item, findings);
  } else {
    runOsceStructuralAndHeuristicChecks(item, findings);
  }

  // Verify item-level EvidenceReferences and rubric/checklist EvidenceReferences independently
  const itemRefCount = item.evidenceReferences.length;
  let totalRefs = itemRefCount;
  let totalVerified = 0;
  let hadAnyEvidenceFailure = false;

  if (context.documents && context.chunks) {
    const itemCheck = checkEvidenceList(
      item.evidenceReferences,
      context,
      findings,
      item.id,
      'evidenceReferences',
      sourceIntegrityValid,
    );
    totalVerified += itemCheck.verifiedCount;
    if (itemCheck.hadFailure) hadAnyEvidenceFailure = true;

    if (item.itemType === 'seq' || item.itemType === 'osce') {
      for (let i = 0; i < item.markingRubric.criteria.length; i += 1) {
        const criterion = item.markingRubric.criteria[i]!;
        totalRefs += criterion.evidenceReferences.length;
        if (criterion.evidenceReferences.length > 0) {
          const cCheck = checkEvidenceList(
            criterion.evidenceReferences,
            context,
            findings,
            item.id,
            `markingRubric.criteria[${i}].evidenceReferences`,
            sourceIntegrityValid,
          );
          totalVerified += cCheck.verifiedCount;
          if (cCheck.hadFailure) hadAnyEvidenceFailure = true;
        } else if (itemRefCount > 0) {
          findings.push({
            severity: 'warning',
            code: 'CRITERION_WITHOUT_DEDICATED_EVIDENCE',
            message: `Rubric criterion "${criterion.id}" has no dedicated EvidenceReference; item-level excerpt does not independently verify every rubric criterion.`,
            itemId: item.id,
            field: `markingRubric.criteria[${i}].evidenceReferences`,
          });
        }
      }
    }

    if (item.itemType === 'osce') {
      for (let i = 0; i < item.checklist.length; i += 1) {
        const checkItem = item.checklist[i]!;
        totalRefs += checkItem.evidenceReferences.length;
        if (checkItem.evidenceReferences.length > 0) {
          const kCheck = checkEvidenceList(
            checkItem.evidenceReferences,
            context,
            findings,
            item.id,
            `checklist[${i}].evidenceReferences`,
            sourceIntegrityValid,
          );
          totalVerified += kCheck.verifiedCount;
          if (kCheck.hadFailure) hadAnyEvidenceFailure = true;
        } else if (itemRefCount > 0) {
          findings.push({
            severity: 'warning',
            code: 'CHECKLIST_ITEM_WITHOUT_DEDICATED_EVIDENCE',
            message: `OSCE checklist item "${checkItem.id}" has no dedicated EvidenceReference.`,
            itemId: item.id,
            field: `checklist[${i}].evidenceReferences`,
          });
        }
      }
    }
  } else {
    if (item.itemType === 'seq' || item.itemType === 'osce') {
      for (const criterion of item.markingRubric.criteria) {
        totalRefs += criterion.evidenceReferences.length;
      }
    }
    if (item.itemType === 'osce') {
      for (const checkItem of item.checklist) {
        totalRefs += checkItem.evidenceReferences.length;
      }
    }
  }

  if (totalRefs === 0) {
    if (item.evidenceVerificationStatus === 'verified-excerpt' || context.requireVerifiedEvidence) {
      findings.push({
        severity: 'error',
        code: 'MISSING_EVIDENCE_REFERENCE',
        message: `Assessment item "${item.id}" lacks EvidenceReferences required for verified-excerpt grounding.`,
        itemId: item.id,
        field: 'evidenceReferences',
      });
    } else {
      findings.push({
        severity: 'warning',
        code: 'UNSUPPORTED_ASSESSMENT_EVIDENCE',
        message: `Assessment item "${item.id}" has zero EvidenceReferences.`,
        itemId: item.id,
        field: 'evidenceReferences',
      });
    }
  }

  // Without source documents/chunks, evidence is NEVER verified (schemaValid !== evidenceVerified)
  let evidenceVerified = false;
  let declaredEvidenceMatchesVerified = true;
  if (context.documents && context.chunks) {
    evidenceVerified =
      sourceIntegrityValid &&
      !hadAnyEvidenceFailure &&
      totalVerified > 0 &&
      totalRefs > 0 &&
      totalVerified === totalRefs;

    if (item.evidenceVerificationStatus === 'verified-excerpt' && !evidenceVerified) {
      declaredEvidenceMatchesVerified = false;
      findings.push({
        severity: 'error',
        code: 'DECLARED_EVIDENCE_STATUS_MISMATCH',
        message: `Item "${item.id}" declares evidenceVerificationStatus="verified-excerpt" but verified ${totalVerified}/${totalRefs} evidence reference(s).`,
        itemId: item.id,
        field: 'evidenceVerificationStatus',
      });
    }
    if (context.requireVerifiedEvidence && !evidenceVerified) {
      findings.push({
        severity: 'error',
        code: 'EVIDENCE_VERIFICATION_REQUIRED',
        message: `Item "${item.id}" failed mandatory source evidence verification.`,
        itemId: item.id,
        field: 'evidenceReferences',
      });
    }
  } else {
    evidenceVerified = false;
    if (context.requireVerifiedEvidence) {
      declaredEvidenceMatchesVerified = false;
      findings.push({
        severity: 'error',
        code: 'MISSING_SOURCE_CONTEXT_FOR_VERIFICATION',
        message: `Item "${item.id}" requires verified evidence, but no source documents/chunks were supplied.`,
        itemId: item.id,
        field: 'sourceContext',
      });
    }
  }

  const structuralErrorCount = findings.filter((f) => f.severity === 'error').length;
  const heuristicWarningCount = findings.filter((f) => f.severity === 'warning').length;

  return AssessmentValidationResultSchema.parse({
    valid: structuralErrorCount === 0,
    schemaValid: true,
    evidenceVerified: structuralErrorCount === 0 && evidenceVerified,
    declaredEvidenceMatchesVerified,
    structuralErrorCount,
    heuristicWarningCount,
    findings,
    medicallyValidated: false,
    clinicallyValidated: false,
    note: ASSESSMENT_VALIDATION_NOTE,
  });
}

export function validateMcqItem(
  candidate: unknown,
  context: AssessmentValidationContext = {},
): AssessmentValidationResult {
  return validateAssessmentItem(candidate, context);
}

export function validateSeqItem(
  candidate: unknown,
  context: AssessmentValidationContext = {},
): AssessmentValidationResult {
  return validateAssessmentItem(candidate, context);
}

export function validateOsceStation(
  candidate: unknown,
  context: AssessmentValidationContext = {},
): AssessmentValidationResult {
  return validateAssessmentItem(candidate, context);
}
