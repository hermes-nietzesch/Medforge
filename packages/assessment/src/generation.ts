/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  assertSourceIntegrity,
  buildEvidencePageFields,
  resolveSpanPageRange,
  sha256Hex,
  validateKnowledgeObject,
} from '@medforge/knowledge';
import {
  ASSESSMENT_SCHEMA_VERSION,
  AssessmentDifficulty,
  AssessmentGenerationResult,
  AssessmentGenerationResultSchema,
  AssessmentItem,
  AssessmentObjective,
  AssessmentValidationResult,
  CognitiveLevel,
  DEFAULT_EDUCATIONAL_DISCLAIMER,
  DocumentChunk,
  KnowledgeObject,
  MCQItemSchema,
  OSCEStationSchema,
  OSCEStationType,
  SEQItemSchema,
  SourceDocument,
} from '@medforge/schemas';
import {normalizeQuestionText, seededShuffle} from './utils.js';
import {validateAssessmentItem} from './validation.js';

export interface OfflineAssessmentGenerationInput {
  itemType: 'mcq' | 'seq' | 'osce';
  documents: readonly SourceDocument[];
  chunks: readonly DocumentChunk[];
  knowledgeObjects?: readonly KnowledgeObject[];
  objectives?: readonly AssessmentObjective[];
  osceCriteria?: ReadonlyArray<{
    stationType: OSCEStationType;
    title: string;
    syntheticScenario: string;
    candidateInstructions: string;
    examinerInstructions: string;
    checklistDescriptions: readonly string[];
    criticalActionIndices?: readonly number[];
  }>;
  specialty: string;
  topicId: string;
  intendedDifficulty?: AssessmentDifficulty;
  cognitiveLevel?: CognitiveLevel;
  count?: number;
  seed?: string;
  allowAiGeneratedClaims?: boolean;
}

/**
 * Generates reproducible, source-grounded educational assessments completely offline
 * without AI providers or fabricated clinical claims.
 *
 * If source material lacks enough verified distinct concept-to-claim pairs to form
 * reliable MCQ distractors without fabricating misinformation, returns an explicit
 * `status: 'insufficient_source_material'` result.
 */
export function generateAssessmentItemsOffline(
  input: OfflineAssessmentGenerationInput,
): AssessmentGenerationResult {
  assertSourceIntegrity(input.documents, input.chunks);

  const knowledgeObjects = input.knowledgeObjects ?? [];
  const docById = new Map(input.documents.map((d) => [d.id, d]));

  for (const ko of knowledgeObjects) {
    const val = validateKnowledgeObject(ko, input.documents, input.chunks);
    if (!val.valid) {
      throw new Error(
        `Source KnowledgeObject "${ko.id}" failed deterministic integrity/evidence validation: ${val.findings.map((f) => f.message).join('; ')}`,
      );
    }
  }

  const count = Math.max(1, Math.min(20, input.count ?? 1));
  const seed = input.seed ?? 'offline-seed';
  const intendedDifficulty = input.intendedDifficulty ?? 'foundational';
  const cognitiveLevel = input.cognitiveLevel ?? 'remember';
  const items: AssessmentItem[] = [];
  const validations: AssessmentValidationResult[] = [];
  const warnings: string[] = [
    'Deterministic offline generation requires human educator review before use (medicallyReviewed=false, clinicallyValidated=false).',
    'Intended difficulty and cognitive level labels are author-intended metadata only and are not psychometrically calibrated.',
  ];

  // Validate requested specialty against declared source document specialties
  const declaredDocSpecialties = input.documents
    .map((d) => d.metadata.specialty?.trim())
    .filter((s): s is string => Boolean(s));
  if (declaredDocSpecialties.length > 0) {
    const reqSpecLower = input.specialty.trim().toLowerCase();
    const matchesAnyDoc = declaredDocSpecialties.some((s) => s.toLowerCase() === reqSpecLower);
    if (!matchesAnyDoc) {
      return AssessmentGenerationResultSchema.parse({
        status: 'insufficient_source_material',
        code: 'SPECIALTY_MISMATCH',
        message: `Requested specialty "${input.specialty}" does not match declared source document specialty (${declaredDocSpecialties.join(', ')}); refusing to mislabel unrelated content.`,
        requestedCount: count,
        generatedCount: 0,
        fulfillmentStatus: 'insufficient',
        simulated: false,
        items: [],
        validations: [],
        warnings,
        medicallyReviewed: false,
        clinicallyValidated: false,
      });
    }
  }

  // Prefer exact source-extracted claims; exclude AI-generated claims unless explicitly opted in
  const allVerifiedClaims = knowledgeObjects.flatMap((ko) =>
    ko.claims.filter(
      (c) =>
        c.evidenceVerificationStatus === 'verified-excerpt' && c.evidenceReferences.length > 0,
    ),
  );
  const sourceExtractedClaims = allVerifiedClaims.filter(
    (c) => c.contentOrigin === 'source-extracted' || c.contentOrigin === 'deterministic-derived',
  );
  const aiDerivedClaims = allVerifiedClaims.filter((c) => c.contentOrigin === 'ai-generated');
  if (aiDerivedClaims.length > 0 && !input.allowAiGeneratedClaims) {
    warnings.push(
      `Excluded ${aiDerivedClaims.length} AI-generated claim(s) from deterministic offline recall generation; only exact source-extracted claims are used by default.`,
    );
  }
  const verifiedClaims =
    sourceExtractedClaims.length > 0 || !input.allowAiGeneratedClaims
      ? sourceExtractedClaims
      : allVerifiedClaims;

  if (input.itemType === 'mcq') {
    // Establish genuinely distinct concept candidates (never allowing multiple statements
    // about the same conceptId to act as distractors for one another).
    const distinctByConcept = new Map<string, (typeof verifiedClaims)[number]>();
    for (const claim of verifiedClaims) {
      const conceptKey = claim.conceptId
        ? `concept:${claim.conceptId}`
        : `chunk:${claim.evidenceReferences[0]!.chunkId}`;
      if (!distinctByConcept.has(conceptKey)) {
        distinctByConcept.set(conceptKey, claim);
      }
    }

    const candidates = Array.from(distinctByConcept.values());
    if (candidates.length < 3) {
      return AssessmentGenerationResultSchema.parse({
        status: 'insufficient_source_material',
        code: 'INSUFFICIENT_SOURCE_CONCEPTS',
        message:
          'Offline MCQ generation requires at least 3 verified source-extracted claims across genuinely distinct concepts so distractors are not fabricated or drawn from the same concept.',
        requestedCount: count,
        generatedCount: 0,
        fulfillmentStatus: 'insufficient',
        simulated: false,
        items: [],
        validations: [],
        warnings: [
          ...warnings,
          'Supply at least 3 distinct concept-backed source-extracted claims from ingested KnowledgeObjects.',
        ],
        medicallyReviewed: false,
        clinicallyValidated: false,
      });
    }

    const ordered = seededShuffle(candidates, `${seed}:mcq`);
    for (let idx = 0; idx < Math.min(count, ordered.length); idx += 1) {
      const target = ordered[idx];
      const distractors = seededShuffle(
        candidates.filter((c) => c.id !== target.id),
        `${seed}:distractors:${idx}`,
      ).slice(0, 3);

      const ref = target.evidenceReferences[0];
      const buildGroundedRef = (r: typeof ref) => {
        const doc = docById.get(r.documentId);
        const pageFields =
          doc && r.span.coordinateSystem === 'utf16-document-normalized'
            ? buildEvidencePageFields(
                resolveSpanPageRange(doc.pages, r.span.startOffset, r.span.endOffset) ?? {
                  pageStart: 1,
                  pageEnd: 1,
                },
              )
            : {};
        return {...r, ...pageFields};
      };

      const itemEvidenceRefs = [
        buildGroundedRef(ref),
        ...distractors
          .map((d) => d.evidenceReferences[0])
          .filter((r): r is typeof ref => Boolean(r))
          .map((r) => buildGroundedRef(r)),
      ].filter(
        (r, i, arr) =>
          arr.findIndex(
            (x) =>
              x.documentId === r.documentId &&
              x.chunkId === r.chunkId &&
              x.span.startOffset === r.span.startOffset &&
              x.span.endOffset === r.span.endOffset,
          ) === i,
      );

      const allRawOptions = seededShuffle(
        [
          {
            key: 'target',
            text: target.claimText,
            explanation: `Verified excerpt matches source statement: "${ref.excerpt}".`,
          },
          ...distractors.map((d, dIdx) => ({
            key: `dist-${dIdx}`,
            text: d.claimText,
            explanation: `Contrasting verified statement from a distinct source concept ("${d.evidenceReferences[0]?.excerpt ?? d.claimText}"). Educator review is required to confirm single-best-answer exclusivity.`,
          })),
        ],
        `${seed}:optorder:${idx}`,
      );

      const labels = ['A', 'B', 'C', 'D'];
      const options = allRawOptions.map((o, oIdx) => ({
        id: `opt-${labels[oIdx].toLowerCase()}`,
        label: labels[oIdx],
        text: o.text,
      }));
      const targetOptIdx = allRawOptions.findIndex((o) => o.key === 'target');
      const correctOptionId = options[targetOptIdx].id;
      const distractorExplanations: Record<string, string> = {};
      for (let oIdx = 0; oIdx < options.length; oIdx += 1) {
        if (oIdx !== targetOptIdx) {
          distractorExplanations[options[oIdx].id] = allRawOptions[oIdx].explanation;
        }
      }

      const item = MCQItemSchema.parse({
        id: `gen-mcq-${sha256Hex(`${seed}:${target.id}:${idx}`).slice(0, 12)}`,
        schemaVersion: ASSESSMENT_SCHEMA_VERSION,
        itemType: 'mcq',
        specialty: input.specialty,
        topicId: input.topicId,
        conceptIds: target.conceptId ? [target.conceptId] : [],
        learningObjective: `Recall verified source principle regarding category "${target.category}".`,
        objectiveIds: input.objectives?.slice(0, 1).map((o) => o.id) ?? [],
        intendedDifficulty,
        cognitiveLevel,
        maxMarks: 1,
        estimatedMinutes: 1.5,
        evidenceReferences: itemEvidenceRefs,
        contentOrigin: 'deterministic-derived',
        evidenceVerificationStatus: 'verified-excerpt',
        reviewStatus: 'review-required',
        medicallyReviewed: false,
        clinicallyValidated: false,
        disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
        stem: `According to the provided source document, which verified educational statement directly addresses "${target.category}" around page ${ref.pageNumber ?? ref.pageStart ?? 1}?`,
        options,
        correctOptionId,
        correctExplanation: `Verbatim excerpt confirmed in source document: "${ref.excerpt}".`,
        distractorExplanations,
      });

      const validation = validateAssessmentItem(item, {
        documents: input.documents,
        chunks: input.chunks,
      });
      items.push(item);
      validations.push(validation);
    }

    const fulfillmentStatus =
      items.length === 0 ? 'insufficient' : items.length < count ? 'partial' : 'complete';
    if (fulfillmentStatus === 'partial') {
      warnings.push(
        `Partial fulfillment: requested ${count} MCQ item(s), but only ${items.length} distinct source concept candidate(s) were available.`,
      );
    }

    return AssessmentGenerationResultSchema.parse({
      status: 'ok',
      code: fulfillmentStatus === 'partial' ? 'GENERATED_OFFLINE_PARTIAL' : 'GENERATED_OFFLINE_OK',
      message: `Generated ${items.length} of ${count} requested deterministic source-grounded MCQ item(s) requiring educator review.`,
      requestedCount: count,
      generatedCount: items.length,
      fulfillmentStatus,
      simulated: false,
      items,
      validations,
      warnings,
      medicallyReviewed: false,
      clinicallyValidated: false,
    });
  }

  if (input.itemType === 'seq') {
    const objectives = input.objectives ?? [];
    if (objectives.length === 0 && verifiedClaims.length === 0) {
      return AssessmentGenerationResultSchema.parse({
        status: 'insufficient_source_material',
        code: 'INSUFFICIENT_SOURCE_CONTEXT',
        message: 'Offline SEQ generation requires verified source claims or explicit AssessmentObjectives.',
        simulated: false,
        items: [],
        validations: [],
        warnings,
        medicallyReviewed: false,
        clinicallyValidated: false,
      });
    }

    const sourceClaims = seededShuffle(verifiedClaims, `${seed}:seq`);
    const seenNormalizedPrompts = new Set<string>();
    const maxCandidates =
      objectives.length > 0 ? Math.min(count, objectives.length) : Math.min(count, sourceClaims.length);

    for (let idx = 0; idx < maxCandidates; idx += 1) {
      const obj = objectives.length > 0 ? objectives[idx] : undefined;
      const selectedClaims =
        sourceClaims.length > 0
          ? objectives.length > 0
            ? sourceClaims.slice(0, Math.min(2, sourceClaims.length))
            : [sourceClaims[idx]]
          : [];

      const promptText = obj
        ? `Structured short-answer prompt: ${obj.description} Reference key points from the ingested educational text.`
        : `Summarize key principles from "${input.documents[0]?.metadata.title ?? input.topicId}" addressing ${selectedClaims[0].category} (concept: ${selectedClaims[0].conceptId ?? `claim-${idx + 1}`}).`;

      const normalizedPrompt = normalizeQuestionText(promptText);
      if (seenNormalizedPrompts.has(normalizedPrompt)) {
        warnings.push(
          `Skipped duplicate normalized SEQ prompt for candidate index ${idx + 1}.`,
        );
        continue;
      }
      seenNormalizedPrompts.add(normalizedPrompt);

      const criteria =
        selectedClaims.length > 0
          ? selectedClaims.map((claim, cIdx) => ({
              id: `crit-${idx}-${cIdx + 1}`,
              description: `Accurately state and contextualize: ${claim.claimText}`,
              maxPoints: 2,
              partialCreditAllowed: true,
              partialCreditRules: 'Award 1 point for partial identification without complete mechanism/context.',
              requiredConcepts: claim.conceptId ? [claim.conceptId] : [input.topicId],
              evidenceReferences: claim.evidenceReferences,
            }))
          : [
              {
                id: `crit-${idx}-1`,
                description: obj?.description ?? 'Address primary educational objective clearly.',
                maxPoints: 2,
                partialCreditAllowed: true,
                requiredConcepts: [input.topicId],
                evidenceReferences: [],
              },
            ];

      const maxMarks = criteria.reduce((sum, c) => sum + c.maxPoints, 0);
      const evidenceRefs = selectedClaims.flatMap((c) => c.evidenceReferences);
      const hasEvidence = evidenceRefs.length > 0;

      const seqItem = SEQItemSchema.parse({
        id: `gen-seq-${sha256Hex(`${seed}:seq:${idx}:${obj?.id ?? selectedClaims[0]?.id ?? input.topicId}`).slice(0, 12)}`,
        schemaVersion: ASSESSMENT_SCHEMA_VERSION,
        itemType: 'seq',
        specialty: obj?.specialty ?? input.specialty,
        topicId: obj?.topicId ?? input.topicId,
        conceptIds: selectedClaims.map((c) => c.conceptId).filter((v): v is string => Boolean(v)),
        learningObjective: obj?.description ?? `Explain verified concepts for ${input.topicId}.`,
        objectiveIds: obj ? [obj.id] : [],
        intendedDifficulty,
        cognitiveLevel: obj?.cognitiveLevel ?? cognitiveLevel,
        maxMarks,
        estimatedMinutes: 5,
        evidenceReferences: evidenceRefs,
        contentOrigin: 'deterministic-derived',
        evidenceVerificationStatus: hasEvidence ? 'verified-excerpt' : 'unverified',
        reviewStatus: 'review-required',
        medicallyReviewed: false,
        clinicallyValidated: false,
        disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
        prompt: promptText,
        expectedAnswerOutline:
          selectedClaims.length > 0
            ? selectedClaims.map((c, i) => `${i + 1}. ${c.claimText}`).join('\n')
            : obj!.description,
        markingRubric: {
          id: `rubric-${idx}`,
          criteria,
          totalMaxPoints: maxMarks,
          notes: 'Requires human evaluator judgment; automated keyword matching is not authoritative.',
        },
        requiredConcepts: criteria.flatMap((c) => c.requiredConcepts),
      });

      const validation = validateAssessmentItem(seqItem, {
        documents: input.documents,
        chunks: input.chunks,
      });
      items.push(seqItem);
      validations.push(validation);
    }

    if (items.length === 0) {
      return AssessmentGenerationResultSchema.parse({
        status: 'insufficient_source_material',
        code: 'INSUFFICIENT_DISTINCT_SEQ_PROMPTS',
        message: 'Could not construct any unique SEQ prompts from the supplied source material.',
        requestedCount: count,
        generatedCount: 0,
        fulfillmentStatus: 'insufficient',
        simulated: false,
        items: [],
        validations: [],
        warnings,
        medicallyReviewed: false,
        clinicallyValidated: false,
      });
    }

    const fulfillmentStatus = items.length < count ? 'partial' : 'complete';
    if (fulfillmentStatus === 'partial') {
      warnings.push(
        `Partial fulfillment: requested ${count} SEQ item(s), but only ${items.length} distinct non-duplicate prompt(s) could be constructed from the supplied material.`,
      );
    }

    return AssessmentGenerationResultSchema.parse({
      status: 'ok',
      code: fulfillmentStatus === 'partial' ? 'GENERATED_OFFLINE_PARTIAL' : 'GENERATED_OFFLINE_OK',
      message: `Generated ${items.length} of ${count} requested deterministic SEQ item(s) requiring educator review.`,
      requestedCount: count,
      generatedCount: items.length,
      fulfillmentStatus,
      simulated: false,
      items,
      validations,
      warnings,
      medicallyReviewed: false,
      clinicallyValidated: false,
    });
  }

  // OSCE generation requires explicit criteria so clinical scenarios are never invented
  const osceSpecs = input.osceCriteria ?? [];
  if (osceSpecs.length === 0) {
    return AssessmentGenerationResultSchema.parse({
      status: 'insufficient_source_material',
      code: 'INSUFFICIENT_OSCE_CRITERIA',
      message:
        'Offline OSCE generation requires explicitly supplied osceCriteria (fictional scenario and checklist criteria) rather than inventing clinical encounters.',
      simulated: false,
      items: [],
      validations: [],
      warnings,
      medicallyReviewed: false,
      clinicallyValidated: false,
    });
  }

  for (let idx = 0; idx < Math.min(count, osceSpecs.length); idx += 1) {
    const spec = osceSpecs[idx];
    if (spec.checklistDescriptions.length === 0) continue;

    const checklist = spec.checklistDescriptions.map((desc, cIdx) => ({
      id: `chk-${idx}-${cIdx + 1}`,
      description: desc,
      maxMarks: 2,
      partialCreditMarks: 1,
      required: true,
      evidenceReferences: verifiedClaims[cIdx]?.evidenceReferences ?? [],
    }));
    const totalMarks = checklist.length * 2;
    const criticalActionIds = (spec.criticalActionIndices ?? [0])
      .filter((ci) => ci >= 0 && ci < checklist.length)
      .map((ci) => checklist[ci].id);

    const evidenceRefs = checklist.flatMap((c) => c.evidenceReferences);
    const station = OSCEStationSchema.parse({
      id: `gen-osce-${sha256Hex(`${seed}:osce:${spec.title}:${idx}`).slice(0, 12)}`,
      schemaVersion: ASSESSMENT_SCHEMA_VERSION,
      itemType: 'osce',
      stationType: spec.stationType,
      specialty: input.specialty,
      topicId: input.topicId,
      learningObjective: `Demonstrate structured educational approach in "${spec.title}".`,
      intendedDifficulty,
      cognitiveLevel: 'apply',
      maxMarks: totalMarks,
      estimatedMinutes: 8,
      durationMinutes: 8,
      evidenceReferences: evidenceRefs,
      contentOrigin: 'deterministic-derived',
      evidenceVerificationStatus: evidenceRefs.length > 0 ? 'verified-excerpt' : 'unverified',
      reviewStatus: 'review-required',
      medicallyReviewed: false,
      clinicallyValidated: false,
      disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
      title: spec.title,
      candidateInstructions: spec.candidateInstructions,
      syntheticScenario: spec.syntheticScenario,
      examinerInstructions: spec.examinerInstructions,
      checklist,
      markingRubric: {
        id: `osce-rubric-${idx}`,
        criteria: checklist.map((c) => ({
          id: `rubric-${c.id}`,
          description: c.description,
          maxPoints: c.maxMarks,
          partialCreditAllowed: true,
          requiredConcepts: [input.topicId],
          evidenceReferences: c.evidenceReferences,
        })),
        totalMaxPoints: totalMarks,
      },
      globalRatingCriteria: [
        {
          id: `global-org-${idx}`,
          label: 'Structured Communication & Organization',
          description: 'Qualitative global examiner band (unweighted).',
          scaleMin: 0,
          scaleMax: 4,
          weightMarks: 0,
        },
      ],
      criticalActionIds,
    });

    items.push(station);
    validations.push(
      validateAssessmentItem(station, {
        documents: input.documents,
        chunks: input.chunks,
      }),
    );
  }

  if (items.length === 0) {
    return AssessmentGenerationResultSchema.parse({
      status: 'insufficient_source_material',
      code: 'INSUFFICIENT_OSCE_CRITERIA',
      message: 'Supplied OSCE criteria contained zero valid checklist items.',
      simulated: false,
      items: [],
      validations: [],
      warnings,
      medicallyReviewed: false,
      clinicallyValidated: false,
    });
  }

  return AssessmentGenerationResultSchema.parse({
    status: 'ok',
    code: 'GENERATED_OFFLINE_OK',
    message: `Generated ${items.length} deterministic fictional educational OSCE station(s) requiring educator review.`,
    simulated: false,
    items,
    validations,
    warnings,
    medicallyReviewed: false,
    clinicallyValidated: false,
  });
}
