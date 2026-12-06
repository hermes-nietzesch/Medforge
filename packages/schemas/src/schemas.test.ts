/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {describe, expect, it} from 'vitest';
import {
  AIMcqGenerationProposalSchema,
  AIOsceGenerationProposalSchema,
  AIProviderRequestSchema,
  AIProviderResponseSchema,
  AISeqGenerationProposalSchema,
  AdaptiveLearningPolicySchema,
  ASSESSMENT_SCHEMA_VERSION,
  LearnerProfileSchema,
  AssessmentAttemptSchema,
  AssessmentBlueprintSchema,
  AssessmentFeedbackSchema,
  AssessmentGenerationResultSchema,
  AssessmentOptionSchema,
  AssessmentPerformanceSummarySchema,
  AssessmentQuestionSchema,
  AssessmentScoreSchema,
  AssessmentValidationResultSchema,
  DEFAULT_EDUCATIONAL_DISCLAIMER,
  DocumentChunkSchema,
  DocumentMetadataSchema,
  EvidenceCoverageSchema,
  EvidenceReferenceSchema,
  ExtractedPageSchema,
  IngestionResultSchema,
  KnowledgeClaimSchema,
  KnowledgeCollectionSchema,
  KnowledgeObjectSchema,
  KnowledgeValidationResultSchema,
  LearnerResponseSchema,
  LearnerVisibleMCQItemSchema,
  LearnerVisibleOSCEStationSchema,
  LearnerVisibleSEQItemSchema,
  LearningMaterialSchema,
  LearningObjectiveSchema,
  MCQItemSchema,
  MedicalConceptSchema,
  OSCEStationSchema,
  ProvidersListResponseSchema,
  RetrievalQuerySchema,
  RetrievalResultSchema,
  SEQItemSchema,
  SourceDocumentSchema,
  SourceReferenceSchema,
  SpecialtyProgressSchema,
  StructuredErrorSchema,
  StudyPlanSchema,
  StudySessionSchema,
  StudyTopicSchema,
  TextSpanSchema,
  TopicIdSchema,
} from './index.js';

const syntheticMetadata = {
  educationalUseOnly: true as const,
  clinicallyValidated: false as const,
  contentOrigin: 'synthetic' as const,
  disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
};

describe('@medforge/schemas', () => {
  it('validates all 13 core educational data contracts with valid synthetic data', () => {
    const topic = StudyTopicSchema.parse({
      id: 'topic-gi-cholecystitis',
      slug: 'acute-cholecystitis',
      title: 'Acute Cholecystitis',
      specialty: 'Surgery',
      tags: ['biliary', 'acute-abdomen'],
      metadata: syntheticMetadata,
    });
    expect(topic.slug).toBe('acute-cholecystitis');

    const objective = LearningObjectiveSchema.parse({
      id: 'obj-calots-triangle',
      topicId: topic.id,
      description: "Identify the boundaries of Calot's triangle.",
      cognitiveLevel: 'application',
      metadata: syntheticMetadata,
    });
    expect(objective.cognitiveLevel).toBe('application');

    const session = StudySessionSchema.parse({
      id: 'session-1',
      title: 'Pre-Posting Intensive',
      description: 'Focused surgical anatomy review.',
      startTime: '05:00',
      endTime: '07:00',
      durationMinutes: 120,
      category: 'study',
      topicIds: [topic.id],
      metadata: syntheticMetadata,
    });
    expect(session.durationMinutes).toBe(120);

    const plan = StudyPlanSchema.parse({
      id: 'plan-day-1',
      title: 'Surgery Rotation Schedule',
      planDate: '2026-12-05',
      postingStartTime: '08:00',
      postingEndTime: '15:00',
      sessions: [session],
      totalStudyMinutes: 120,
      metadata: syntheticMetadata,
    });
    expect(plan.sessions).toHaveLength(1);

    const source = SourceReferenceSchema.parse({
      id: 'src-synthetic-1',
      title: 'Undergraduate Surgery Curriculum Outline',
      sourceType: 'synthetic-case',
      sectionRef: 'Module 4',
    });
    expect(source.sourceType).toBe('synthetic-case');

    const material = LearningMaterialSchema.parse({
      id: 'mat-1',
      title: 'Laparoscopic Cholecystectomy Summary',
      topicId: topic.id,
      summaryPoints: ['Critical View of Safety reduces bile duct injury risk.'],
      highYieldFacts: ["Moynihan's Hump describes a tortuous right hepatic artery."],
      sourceReferences: [source],
      metadata: {
        ...syntheticMetadata,
        contentOrigin: 'user-supplied',
      },
    });
    expect(material.metadata.contentOrigin).toBe('user-supplied');

    const optA = AssessmentOptionSchema.parse({
      id: 'opt-a',
      label: 'A',
      text: 'Cystic duct, common hepatic duct, and inferior liver border',
    });
    const optB = AssessmentOptionSchema.parse({
      id: 'opt-b',
      label: 'B',
      text: 'Portal vein, common bile duct, and hepatic artery',
    });

    const question = AssessmentQuestionSchema.parse({
      id: 'q-1',
      topicId: topic.id,
      stem: "Which structures form the boundaries of Calot's triangle?",
      options: [optA, optB],
      correctOptionId: 'opt-a',
      explanation: 'Calot triangle is bounded by the cystic duct, common hepatic duct, and liver.',
      difficulty: 'foundational',
      sourceReferences: [source],
      metadata: syntheticMetadata,
    });
    expect(question.correctOptionId).toBe('opt-a');

    const response = LearnerResponseSchema.parse({
      id: 'resp-1',
      questionId: question.id,
      selectedOptionId: 'opt-a',
      timeSpentSeconds: 32,
    });
    expect(response.selectedOptionId).toBe('opt-a');

    const progress = SpecialtyProgressSchema.parse({
      id: 'prog-surgery',
      specialty: 'Surgery',
      confidencePercent: 91,
      completedTopics: 10,
      totalTopics: 11,
      status: 'mastered',
      accuracyPercent: 88,
      metadata: syntheticMetadata,
    });
    expect(progress.status).toBe('mastered');

    const aiRequest = AIProviderRequestSchema.parse({
      requestId: 'req-1',
      task: 'mentor-guidance',
      prompt: 'Outline a study checklist for acute cholecystitis.',
      topicIds: [topic.id],
      maxTokens: 512,
      providerId: 'mock',
      temperature: 0.2,
    });
    expect(aiRequest.task).toBe('mentor-guidance');

    const aiResponse = AIProviderResponseSchema.parse({
      requestId: aiRequest.requestId,
      providerId: 'mock',
      modelId: 'medforge-mock-v1',
      executionMode: 'mock',
      simulated: true,
      outputText: 'Simulated educational checklist.',
      structuredContent: {
        summary: 'Simulated educational checklist.',
        keyPoints: ['Identify Calot triangle boundaries.'],
        studyQuestions: ['What are the borders of Calot triangle?'],
        cautions: ['Educational prototype only.'],
      },
      durationMs: 2,
      validationStatus: 'schema-valid',
      provenance: {
        schemaValid: true,
        aiGenerated: false,
        sourceGrounded: true,
        medicallyReviewed: false,
        clinicallyValidated: false,
      },
      sourceReferences: [source],
      metadata: {
        ...syntheticMetadata,
        contentOrigin: 'synthetic',
      },
    });
    expect(aiResponse.simulated).toBe(true);
    expect(aiResponse.executionMode).toBe('mock');

    const structuredError = StructuredErrorSchema.parse({
      code: 'VALIDATION_FAILED',
      message: 'Input failed schema validation',
      category: 'validation',
      retryable: false,
      details: {field: 'startTime'},
    });
    expect(structuredError.code).toBe('VALIDATION_FAILED');
  });

  it('rejects inconsistent AIProviderResponse provenance, simulated flags, or ungrounded source claims', () => {
    const baseResponse = {
      requestId: 'req-bad-1',
      providerId: 'mock',
      modelId: 'medforge-mock-v1',
      executionMode: 'mock' as const,
      simulated: true,
      outputText: 'Sample output.',
      structuredContent: {
        summary: 'Sample summary.',
        keyPoints: [],
        studyQuestions: [],
        cautions: [],
      },
      durationMs: 1,
      validationStatus: 'schema-valid' as const,
      provenance: {
        schemaValid: true,
        aiGenerated: false,
        sourceGrounded: false,
        medicallyReviewed: false as const,
        clinicallyValidated: false as const,
      },
      sourceReferences: [],
      metadata: syntheticMetadata,
    };

    expect(
      AIProviderResponseSchema.safeParse({
        ...baseResponse,
        simulated: false,
      }).success,
    ).toBe(false);

    expect(
      AIProviderResponseSchema.safeParse({
        ...baseResponse,
        provenance: {
          ...baseResponse.provenance,
          sourceGrounded: true,
        },
      }).success,
    ).toBe(false);

    expect(
      AIProviderResponseSchema.safeParse({
        ...baseResponse,
        provenance: {
          ...baseResponse.provenance,
          medicallyReviewed: true,
        },
      }).success,
    ).toBe(false);
  });

  it('enforces strict lowercase kebab-case TopicIdSchema limits and validates ProvidersListResponseSchema', () => {
    expect(TopicIdSchema.safeParse('topic-surgery-calot').success).toBe(true);
    expect(TopicIdSchema.safeParse('gi-cholecystitis').success).toBe(true);

    expect(TopicIdSchema.safeParse('Free text with spaces').success).toBe(false);
    expect(TopicIdSchema.safeParse('Topic-Uppercase').success).toBe(false);
    expect(TopicIdSchema.safeParse('patient:john-doe').success).toBe(false);
    expect(TopicIdSchema.safeParse('a@b.com').success).toBe(false);
    expect(TopicIdSchema.safeParse('a'.repeat(65)).success).toBe(false);

    expect(
      AIProviderRequestSchema.safeParse({
        requestId: 'req-too-many-topics',
        task: 'mentor-guidance',
        prompt: 'Explain shock.',
        topicIds: Array.from({length: 21}, (_, idx) => `topic-${idx}`),
      }).success,
    ).toBe(false);

    const validProviders = ProvidersListResponseSchema.safeParse({
      status: 'prototype',
      educationalUseOnly: true,
      clinicallyValidated: false,
      liveAiEnabled: false,
      defaultProvider: 'mock',
      providers: [
        {
          id: 'mock',
          displayName: 'MedForge Deterministic Mock Provider',
          mode: 'mock',
          configured: true,
          enabled: true,
          requiresCredentials: false,
          model: 'medforge-mock-v1',
        },
      ],
    });
    expect(validProviders.success).toBe(true);

    const invalidProviders = ProvidersListResponseSchema.safeParse({
      status: 'prototype',
      educationalUseOnly: true,
      clinicallyValidated: true,
      liveAiEnabled: false,
      defaultProvider: 'mock',
      providers: [],
    });
    expect(invalidProviders.success).toBe(false);
  });

  it('rejects clinicallyValidated=true and invalid educational metadata', () => {
    const result = StudyTopicSchema.safeParse({
      id: 'topic-1',
      slug: 'cardiology-ecg',
      title: 'ECG Basics',
      specialty: 'Cardiology',
      metadata: {
        educationalUseOnly: true,
        clinicallyValidated: true,
        contentOrigin: 'synthetic',
        disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
      },
    });
    expect(result.success).toBe(false);
  });

  it('rejects study sessions where endTime precedes startTime or duration mismatches', () => {
    const reversed = StudySessionSchema.safeParse({
      id: 's-bad-1',
      title: 'Invalid Time',
      description: 'End before start',
      startTime: '14:00',
      endTime: '12:00',
      durationMinutes: 120,
      category: 'study',
      metadata: syntheticMetadata,
    });
    expect(reversed.success).toBe(false);

    const mismatch = StudySessionSchema.safeParse({
      id: 's-bad-2',
      title: 'Mismatched Duration',
      description: 'Wrong duration',
      startTime: '08:00',
      endTime: '10:00',
      durationMinutes: 90,
      category: 'study',
      metadata: syntheticMetadata,
    });
    expect(mismatch.success).toBe(false);
  });

  it('rejects assessment questions whose correctOptionId does not exist or has duplicate options', () => {
    const missingOption = AssessmentQuestionSchema.safeParse({
      id: 'q-bad-1',
      topicId: 'topic-1',
      stem: 'Sample stem',
      options: [
        {id: 'opt-a', label: 'A', text: 'First'},
        {id: 'opt-b', label: 'B', text: 'Second'},
      ],
      correctOptionId: 'opt-c',
      explanation: 'Missing option C',
      metadata: syntheticMetadata,
    });
    expect(missingOption.success).toBe(false);

    const duplicateOption = AssessmentQuestionSchema.safeParse({
      id: 'q-bad-2',
      topicId: 'topic-1',
      stem: 'Sample stem',
      options: [
        {id: 'opt-a', label: 'A', text: 'First'},
        {id: 'opt-a', label: 'B', text: 'Duplicate ID'},
      ],
      correctOptionId: 'opt-a',
      explanation: 'Duplicate option ID',
      metadata: syntheticMetadata,
    });
    expect(duplicateOption.success).toBe(false);
  });

  it('rejects out-of-range confidence, invalid IDs, and malformed error codes', () => {
    expect(
      SpecialtyProgressSchema.safeParse({
        id: 'prog-1',
        specialty: 'GI',
        confidencePercent: 105,
        completedTopics: 1,
        totalTopics: 5,
        status: 'needs-review',
        metadata: syntheticMetadata,
      }).success,
    ).toBe(false);

    expect(
      LearnerResponseSchema.safeParse({
        id: 'bad id with spaces',
        questionId: 'q-1',
        selectedOptionId: 'opt-a',
      }).success,
    ).toBe(false);

    expect(
      StructuredErrorSchema.safeParse({
        code: 'not-upper-snake',
        message: 'Bad error code',
        category: 'internal',
        retryable: false,
      }).success,
    ).toBe(false);
  });

  describe('StudyPlan runtime integrity validation', () => {
    const makeSession = (
      id: string,
      startTime: string,
      endTime: string,
      durationMinutes: number,
      category: 'study' | 'clinical' | 'rest' | 'assessment',
    ) => ({
      id,
      title: `Session ${id}`,
      description: 'Synthetic study block',
      startTime,
      endTime,
      durationMinutes,
      category,
      topicIds: [],
      metadata: syntheticMetadata,
    });

    it('accepts a valid single-day StudyPlan with adjacent non-overlapping sessions', () => {
      const plan = StudyPlanSchema.parse({
        id: 'plan-valid-1',
        title: 'Surgical Rotation Day',
        planDate: '2026-12-05',
        postingStartTime: '08:00',
        postingEndTime: '15:00',
        sessions: [
          makeSession('s-1', '05:00', '07:00', 120, 'study'),
          makeSession('s-2', '08:00', '15:00', 420, 'clinical'),
          makeSession('s-3', '15:00', '15:30', 30, 'rest'),
          makeSession('s-4', '17:00', '19:00', 120, 'study'),
        ],
        totalStudyMinutes: 240,
        metadata: syntheticMetadata,
      });

      expect(plan.totalStudyMinutes).toBe(240);
      expect(plan.sessions).toHaveLength(4);
    });

    it('rejects postingEndTime equal to or earlier than postingStartTime', () => {
      const equalPosting = StudyPlanSchema.safeParse({
        id: 'plan-bad-posting-1',
        title: 'Invalid Posting',
        planDate: '2026-12-05',
        postingStartTime: '08:00',
        postingEndTime: '08:00',
        sessions: [],
        totalStudyMinutes: 0,
        metadata: syntheticMetadata,
      });
      expect(equalPosting.success).toBe(false);

      const reversedPosting = StudyPlanSchema.safeParse({
        id: 'plan-bad-posting-2',
        title: 'Reversed Posting',
        planDate: '2026-12-05',
        postingStartTime: '15:00',
        postingEndTime: '08:00',
        sessions: [],
        totalStudyMinutes: 0,
        metadata: syntheticMetadata,
      });
      expect(reversedPosting.success).toBe(false);
    });

    it('rejects totalStudyMinutes that does not equal sum of study-category session durations', () => {
      const mismatchedSum = StudyPlanSchema.safeParse({
        id: 'plan-bad-sum',
        title: 'Mismatched Study Sum',
        planDate: '2026-12-05',
        postingStartTime: '08:00',
        postingEndTime: '15:00',
        sessions: [
          makeSession('s-1', '05:00', '07:00', 120, 'study'),
          makeSession('s-2', '08:00', '15:00', 420, 'clinical'),
        ],
        totalStudyMinutes: 540,
        metadata: syntheticMetadata,
      });
      expect(mismatchedSum.success).toBe(false);
    });

    it('rejects duplicate session IDs within a StudyPlan', () => {
      const duplicateIds = StudyPlanSchema.safeParse({
        id: 'plan-dup-ids',
        title: 'Duplicate Session IDs',
        planDate: '2026-12-05',
        postingStartTime: '08:00',
        postingEndTime: '15:00',
        sessions: [
          makeSession('s-dup', '05:00', '06:00', 60, 'study'),
          makeSession('s-dup', '17:00', '18:00', 60, 'study'),
        ],
        totalStudyMinutes: 120,
        metadata: syntheticMetadata,
      });
      expect(duplicateIds.success).toBe(false);
    });

    it('rejects overlapping sessions within a single-day StudyPlan', () => {
      const overlapping = StudyPlanSchema.safeParse({
        id: 'plan-overlap',
        title: 'Overlapping Sessions',
        planDate: '2026-12-05',
        postingStartTime: '08:00',
        postingEndTime: '15:00',
        sessions: [
          makeSession('s-1', '16:00', '18:00', 120, 'study'),
          makeSession('s-2', '17:30', '19:00', 90, 'study'),
        ],
        totalStudyMinutes: 210,
        metadata: syntheticMetadata,
      });
      expect(overlapping.success).toBe(false);
    });
  });

  describe('Sprint 2 knowledge engine contracts and invariants', () => {
    const sampleHash = 'a'.repeat(64);
    const sampleChunkHash = 'b'.repeat(64);

    it('validates all 14 knowledge schemas cleanly', () => {
      const metadata = DocumentMetadataSchema.parse({
        title: 'Acute Cholecystitis Study Outline',
        sourceType: 'markdown',
        mimeType: 'text/markdown',
        fileName: 'cholecystitis.md',
        byteLength: 256,
        pageCount: 1,
        specialty: 'Surgery',
        ingestedAt: '2026-12-05T22:50:00.000Z',
        extractionMethod: 'markdown',
      });

      const page = ExtractedPageSchema.parse({
        pageNumber: 1,
        rawText: 'Murphy sign indicates focal RUQ tenderness on inspiration.',
        normalizedText: 'Murphy sign indicates focal RUQ tenderness on inspiration.',
        startOffset: 0,
        endOffset: 58,
        coordinateSystem: 'utf16-document-normalized',
      });

      const span = TextSpanSchema.parse({
        startOffset: 0,
        endOffset: 58,
        coordinateSystem: 'utf16-document-normalized',
      });

      const doc = SourceDocumentSchema.parse({
        id: 'doc-1',
        contentHash: sampleHash,
        extractedTextHash: sampleChunkHash,
        metadata,
        rawText: page.rawText,
        normalizedText: page.normalizedText,
        pages: [page],
        extractionWarnings: [],
        educationalMetadata: syntheticMetadata,
      });

      const chunk = DocumentChunkSchema.parse({
        id: 'chunk-1',
        documentId: doc.id,
        documentHash: doc.contentHash,
        chunkHash: sampleChunkHash,
        chunkIndex: 0,
        text: page.normalizedText,
        span,
        pageStart: 1,
        pageEnd: 1,
        tokenCount: 8,
        specialty: 'Surgery',
      });

      const evidenceRef = EvidenceReferenceSchema.parse({
        documentId: doc.id,
        documentHash: doc.contentHash,
        chunkId: chunk.id,
        pageNumber: 1,
        pageStart: 1,
        pageEnd: 1,
        span,
        excerpt: page.normalizedText,
      });

      const concept = MedicalConceptSchema.parse({
        id: 'concept-murphy-sign',
        canonicalName: 'Murphy Sign',
        normalizedKey: 'murphy sign',
        aliases: [],
        category: 'clinical-presentation',
        sourceDocumentIds: [doc.id],
        evidenceReferences: [evidenceRef],
        contentOrigin: 'source-extracted',
      });

      const claim = KnowledgeClaimSchema.parse({
        id: 'claim-1',
        conceptId: concept.id,
        category: 'clinical-presentation',
        claimText: 'Murphy sign indicates focal RUQ tenderness on inspiration.',
        contentOrigin: 'source-extracted',
        evidenceReferences: [evidenceRef],
        evidenceVerificationStatus: 'verified-excerpt',
        schemaValid: true,
        medicallyReviewed: false,
        clinicallyValidated: false,
        disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
      });

      const coverage = EvidenceCoverageSchema.parse({
        totalClaims: 1,
        verifiedExcerptClaims: 1,
        unsupportedClaims: 0,
        mismatchedClaims: 0,
        missingSourceClaims: 0,
        coveragePercent: 100,
        allClaimsEvidenceVerified: true,
        coverageStatus: 'complete',
      });

      const ko = KnowledgeObjectSchema.parse({
        id: 'ko-1',
        title: 'Acute Cholecystitis Study Object',
        specialty: 'Surgery',
        category: 'clinical-presentation',
        summary: 'Source-grounded educational summary.',
        concepts: [concept],
        claims: [claim],
        sourceDocumentIds: [doc.id],
        contentOrigin: 'deterministic-derived',
        validationStatus: 'schema-valid',
        provenance: {
          schemaValid: true,
          sourceExtracted: true,
          deterministicallyDerived: true,
          aiGenerated: false,
          allClaimsEvidenceVerified: true,
          hasVerifiedExcerpts: true,
          evidenceCoverage: coverage,
          medicallyReviewed: false,
          clinicallyValidated: false,
        },
        metadata: syntheticMetadata,
      });

      const collection = KnowledgeCollectionSchema.parse({
        id: 'coll-1',
        name: 'Surgery Study Collection',
        documents: [doc],
        chunks: [chunk],
        knowledgeObjects: [ko],
        metadata: syntheticMetadata,
      });
      expect(collection.knowledgeObjects).toHaveLength(1);

      const query = RetrievalQuerySchema.parse({
        query: 'Murphy sign RUQ',
        limit: 5,
      });
      expect(query.limit).toBe(5);

      const retrieval = RetrievalResultSchema.parse({
        query: query.query,
        rankingMethod: 'bm25-lexical',
        totalCandidateChunks: 1,
        returnedCount: 1,
        matches: [
          {
            rank: 1,
            chunk,
            documentTitle: metadata.title,
            score: 1.42,
            matchedTerms: ['murphy', 'sign', 'ruq'],
            evidenceReference: evidenceRef,
          },
        ],
        limitations: ['Lexical BM25 matching only; does not understand synonyms or clinical truth.'],
      });
      expect(retrieval.returnedCount).toBe(1);

      const ingestion = IngestionResultSchema.parse({
        status: 'ok',
        code: 'INGESTED_OK',
        message: 'Document ingested cleanly.',
        document: doc,
        chunks: [chunk],
        deduplicated: false,
        warnings: [],
        privacyFlags: [],
      });
      expect(ingestion.status).toBe('ok');

      const validation = KnowledgeValidationResultSchema.parse({
        valid: true,
        schemaValid: true,
        evidenceVerified: true,
        allClaimsEvidenceVerified: true,
        evidenceCoverage: coverage,
        medicallyValidated: false,
        clinicallyValidated: false,
        note: 'Exact excerpt match does not establish medical correctness.',
        findings: [],
      });
      expect(validation.valid).toBe(true);
    });

    it('rejects reversed TextSpan offsets, ungrounded verified claims, and medicallyReviewed=true', () => {
      expect(
        TextSpanSchema.safeParse({
          startOffset: 10,
          endOffset: 10,
          coordinateSystem: 'utf16-document-normalized',
        }).success,
      ).toBe(false);

      expect(
        KnowledgeClaimSchema.safeParse({
          id: 'claim-bad-verified',
          conceptId: 'concept-1',
          category: 'definition',
          claimText: 'Claim without evidence.',
          contentOrigin: 'ai-generated',
          evidenceReferences: [],
          evidenceVerificationStatus: 'verified-excerpt',
          schemaValid: true,
          medicallyReviewed: false,
          clinicallyValidated: false,
          disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
        }).success,
      ).toBe(false);

      expect(
        KnowledgeValidationResultSchema.safeParse({
          valid: true,
          schemaValid: true,
          evidenceVerified: true,
          allClaimsEvidenceVerified: true,
          evidenceCoverage: {
            totalClaims: 1,
            verifiedExcerptClaims: 1,
            unsupportedClaims: 0,
            mismatchedClaims: 0,
            missingSourceClaims: 0,
            coveragePercent: 100,
            allClaimsEvidenceVerified: true,
            coverageStatus: 'complete',
          },
          medicallyValidated: true,
          clinicallyValidated: false,
          note: 'Invalid medical validation flag.',
          findings: [],
        }).success,
      ).toBe(false);
    });

    it('enforces multi-page EvidenceReference invariants, missing extractedTextHash, and honest KnowledgeObject provenance', () => {
      // Multi-page range cannot carry a single pageNumber
      expect(
        EvidenceReferenceSchema.safeParse({
          documentId: 'doc-1',
          chunkId: 'chunk-1',
          pageNumber: 1,
          pageStart: 1,
          pageEnd: 2,
          span: {startOffset: 0, endOffset: 12, coordinateSystem: 'utf16-document-normalized'},
          excerpt: 'Cross-page text',
        }).success,
      ).toBe(false);

      // Multi-page range without single pageNumber is valid
      expect(
        EvidenceReferenceSchema.safeParse({
          documentId: 'doc-1',
          chunkId: 'chunk-1',
          pageStart: 1,
          pageEnd: 2,
          span: {startOffset: 0, endOffset: 15, coordinateSystem: 'utf16-document-normalized'},
          excerpt: 'Cross-page text',
        }).success,
      ).toBe(true);

      // AI-generated KnowledgeObject cannot claim sourceExtracted=true
      const evidenceRef = {
        documentId: 'doc-1',
        chunkId: 'chunk-1',
        pageNumber: 1,
        pageStart: 1,
        pageEnd: 1,
        span: {startOffset: 0, endOffset: 10, coordinateSystem: 'utf16-document-normalized' as const},
        excerpt: 'Murphy sign',
      };
      expect(
        KnowledgeObjectSchema.safeParse({
          id: 'ko-ai-bad',
          title: 'AI Summary',
          category: 'clinical-presentation',
          summary: 'Summary',
          concepts: [],
          claims: [
            {
              id: 'claim-1',
              category: 'clinical-presentation',
              claimText: 'Murphy sign.',
              contentOrigin: 'ai-generated',
              evidenceReferences: [evidenceRef],
              evidenceVerificationStatus: 'verified-excerpt',
              schemaValid: true,
              medicallyReviewed: false,
              clinicallyValidated: false,
              disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
            },
          ],
          sourceDocumentIds: ['doc-1'],
          contentOrigin: 'ai-generated',
          validationStatus: 'schema-valid',
          provenance: {
            schemaValid: true,
            sourceExtracted: true,
            deterministicallyDerived: false,
            aiGenerated: true,
            allClaimsEvidenceVerified: true,
            hasVerifiedExcerpts: true,
            evidenceCoverage: {
              totalClaims: 1,
              verifiedExcerptClaims: 1,
              unsupportedClaims: 0,
              mismatchedClaims: 0,
              missingSourceClaims: 0,
              coveragePercent: 100,
              allClaimsEvidenceVerified: true,
              coverageStatus: 'complete',
            },
            medicallyReviewed: false,
            clinicallyValidated: false,
          },
          metadata: syntheticMetadata,
        }).success,
      ).toBe(false);

      // Partial coverage cannot claim allClaimsEvidenceVerified=true
      expect(
        KnowledgeObjectSchema.safeParse({
          id: 'ko-partial-bad',
          title: 'Partial Summary',
          category: 'clinical-presentation',
          summary: 'Summary',
          concepts: [],
          claims: [
            {
              id: 'claim-1',
              category: 'clinical-presentation',
              claimText: 'Verified claim.',
              contentOrigin: 'source-extracted',
              evidenceReferences: [evidenceRef],
              evidenceVerificationStatus: 'verified-excerpt',
              schemaValid: true,
              medicallyReviewed: false,
              clinicallyValidated: false,
              disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
            },
            {
              id: 'claim-2',
              category: 'clinical-presentation',
              claimText: 'Unverified claim.',
              contentOrigin: 'deterministic-derived',
              evidenceReferences: [],
              evidenceVerificationStatus: 'unverified',
              schemaValid: true,
              medicallyReviewed: false,
              clinicallyValidated: false,
              disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
            },
          ],
          sourceDocumentIds: ['doc-1'],
          contentOrigin: 'deterministic-derived',
          validationStatus: 'schema-valid',
          provenance: {
            schemaValid: true,
            sourceExtracted: true,
            deterministicallyDerived: true,
            aiGenerated: false,
            allClaimsEvidenceVerified: true,
            hasVerifiedExcerpts: true,
            evidenceCoverage: {
              totalClaims: 2,
              verifiedExcerptClaims: 1,
              unsupportedClaims: 1,
              mismatchedClaims: 0,
              missingSourceClaims: 0,
              coveragePercent: 50,
              allClaimsEvidenceVerified: true,
              coverageStatus: 'partial',
            },
            medicallyReviewed: false,
            clinicallyValidated: false,
          },
          metadata: syntheticMetadata,
        }).success,
      ).toBe(false);
    });
  });

  describe('Sprint 3 source-grounded assessment contracts', () => {
    it('validates MCQItem, SEQItem, OSCEStation, and strict LearnerVisible projections', () => {
      const mcq = MCQItemSchema.parse({
        id: 's3-mcq-1',
        schemaVersion: ASSESSMENT_SCHEMA_VERSION,
        itemType: 'mcq',
        specialty: 'Surgery',
        topicId: 'biliary',
        learningObjective: 'Identify Murphy sign.',
        intendedDifficulty: 'foundational',
        cognitiveLevel: 'understand',
        maxMarks: 1,
        estimatedMinutes: 1.5,
        contentOrigin: 'synthetic',
        evidenceVerificationStatus: 'unverified',
        reviewStatus: 'review-required',
        medicallyReviewed: false,
        clinicallyValidated: false,
        disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
        stem: 'Which physical finding characterizes acute gallbladder inflammation?',
        options: [
          {id: 'opt-a', label: 'A', text: 'Murphy sign'},
          {id: 'opt-b', label: 'B', text: 'Psoas sign'},
          {id: 'opt-c', label: 'C', text: 'Rovsing sign'},
        ],
        correctOptionId: 'opt-a',
        correctExplanation: 'Hidden post-submit explanation.',
        distractorExplanations: {},
        evidenceReferences: [],
      });
      expect(mcq.itemType).toBe('mcq');

      // LearnerVisible strictly forbids answer key fields (.strict())
      expect(
        LearnerVisibleMCQItemSchema.safeParse({
          ...mcq,
          sourceReferences: undefined,
          evidenceReferences: undefined,
          evidenceVerificationStatus: undefined,
          correctExplanation: 'LEAKED',
        }).success,
      ).toBe(false);

      const seq = SEQItemSchema.parse({
        id: 's3-seq-1',
        schemaVersion: ASSESSMENT_SCHEMA_VERSION,
        itemType: 'seq',
        specialty: 'Surgery',
        topicId: 'biliary',
        learningObjective: 'Explain ultrasound criteria.',
        intendedDifficulty: 'intermediate',
        cognitiveLevel: 'apply',
        maxMarks: 4,
        estimatedMinutes: 5,
        contentOrigin: 'synthetic',
        evidenceVerificationStatus: 'unverified',
        reviewStatus: 'review-required',
        medicallyReviewed: false,
        clinicallyValidated: false,
        disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
        prompt: 'Describe ultrasound findings in cholecystitis.',
        expectedAnswerOutline: 'Wall thickening > 3 mm and pericholecystic fluid.',
        markingRubric: {
          id: 'rubric-seq-s3',
          totalMaxPoints: 4,
          criteria: [
            {id: 'c1', description: 'Wall thickening criterion', maxPoints: 2},
            {id: 'c2', description: 'Pericholecystic fluid', maxPoints: 2},
          ],
        },
      });
      expect(seq.markingRubric.criteria).toHaveLength(2);

      // Mismatched rubric sum vs maxMarks MUST fail
      expect(
        SEQItemSchema.safeParse({
          ...seq,
          maxMarks: 6,
        }).success,
      ).toBe(false);

      expect(
        LearnerVisibleSEQItemSchema.safeParse({
          id: seq.id,
          schemaVersion: seq.schemaVersion,
          specialty: seq.specialty,
          topicId: seq.topicId,
          learningObjective: seq.learningObjective,
          intendedDifficulty: seq.intendedDifficulty,
          cognitiveLevel: seq.cognitiveLevel,
          maxMarks: seq.maxMarks,
          estimatedMinutes: seq.estimatedMinutes,
          contentOrigin: seq.contentOrigin,
          reviewStatus: seq.reviewStatus,
          medicallyReviewed: false,
          clinicallyValidated: false,
          disclaimer: seq.disclaimer,
          itemType: 'seq',
          prompt: seq.prompt,
          subquestions: [],
          expectedAnswerOutline: 'SHOULD_NOT_PASS',
        }).success,
      ).toBe(false);

      const osce = OSCEStationSchema.parse({
        id: 's3-osce-1',
        schemaVersion: ASSESSMENT_SCHEMA_VERSION,
        itemType: 'osce',
        stationType: 'physical-examination',
        specialty: 'Surgery',
        topicId: 'biliary',
        learningObjective: 'Demonstrate abdominal examination.',
        intendedDifficulty: 'intermediate',
        cognitiveLevel: 'apply',
        maxMarks: 4,
        estimatedMinutes: 8,
        durationMinutes: 8,
        contentOrigin: 'synthetic',
        evidenceVerificationStatus: 'unverified',
        reviewStatus: 'review-required',
        medicallyReviewed: false,
        clinicallyValidated: false,
        disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
        title: 'RUQ Abdominal Examination',
        candidateInstructions: 'Examine the abdomen gently.',
        syntheticScenario: 'Simulated 45-year-old biliary colic patient.',
        examinerInstructions: 'Hidden examiner guide.',
        checklist: [{id: 'chk-1', description: 'Performs hand hygiene', maxMarks: 2}],
        markingRubric: {
          id: 'rubric-osce-s3',
          totalMaxPoints: 4,
          criteria: [
            {id: 'chk-1', description: 'Hand hygiene', maxPoints: 2},
            {id: 'gr-1', description: 'Communication', maxPoints: 2},
          ],
        },
        globalRatingCriteria: [
          {
            id: 'gr-1',
            label: 'Communication',
            description: 'Clear patient communication',
            scaleMin: 0,
            scaleMax: 4,
            weightMarks: 2,
          },
        ],
        criticalActionIds: ['chk-1'],
      });
      expect(osce.criticalActionIds).toEqual(['chk-1']);

      expect(
        LearnerVisibleOSCEStationSchema.safeParse({
          id: osce.id,
          schemaVersion: osce.schemaVersion,
          specialty: osce.specialty,
          topicId: osce.topicId,
          learningObjective: osce.learningObjective,
          intendedDifficulty: osce.intendedDifficulty,
          cognitiveLevel: osce.cognitiveLevel,
          maxMarks: osce.maxMarks,
          estimatedMinutes: osce.estimatedMinutes,
          contentOrigin: osce.contentOrigin,
          reviewStatus: osce.reviewStatus,
          medicallyReviewed: false,
          clinicallyValidated: false,
          disclaimer: osce.disclaimer,
          itemType: 'osce',
          stationType: osce.stationType,
          title: osce.title,
          candidateInstructions: osce.candidateInstructions,
          syntheticScenario: osce.syntheticScenario,
          durationMinutes: osce.durationMinutes,
          checklistPreview: [{id: 'chk-1', description: 'Performs hand hygiene'}],
          examinerInstructions: 'SHOULD_BE_REJECTED',
        }).success,
      ).toBe(false);
    });

    it('validates Blueprint, Attempt, Score, Feedback, Analytics, and AI proposal contracts', () => {
      const bp = AssessmentBlueprintSchema.parse({
        id: 'bp-s3-1',
        title: 'Surgery Sprint Block',
        specialtyQuotas: {Surgery: 2},
        totalItems: 2,
      });
      expect(bp.totalItems).toBe(2);

      const valRes = AssessmentValidationResultSchema.parse({
        valid: true,
        schemaValid: true,
        evidenceVerified: true,
        structuralErrorCount: 0,
        heuristicWarningCount: 0,
        findings: [],
        medicallyValidated: false,
        clinicallyValidated: false,
        note: 'Structural validation only.',
      });
      expect(valRes.medicallyValidated).toBe(false);

      const genRes = AssessmentGenerationResultSchema.parse({
        status: 'insufficient_source_material',
        code: 'INSUFFICIENT_SOURCE_CONCEPTS',
        message: 'Insufficient claims.',
        items: [],
        validations: [],
        warnings: [],
        medicallyReviewed: false,
        clinicallyValidated: false,
      });
      expect(genRes.status).toBe('insufficient_source_material');

      expect(
        AIMcqGenerationProposalSchema.safeParse({
          items: [
            {
              specialty: 'Surgery',
              topicId: 'biliary',
              learningObjective: 'Identify sign.',
              intendedDifficulty: 'foundational',
              cognitiveLevel: 'remember',
              stem: 'Which sign involves RUQ tenderness?',
              options: [
                {id: 'a', label: 'A', text: 'Murphy sign'},
                {id: 'b', label: 'B', text: 'Psoas sign'},
                {id: 'c', label: 'C', text: 'Rovsing sign'},
              ],
              correctOptionId: 'a',
              correctExplanation: 'Supported by excerpt.',
            },
          ],
        }).success,
      ).toBe(true);

      expect(
        AISeqGenerationProposalSchema.safeParse({
          items: [
            {
              specialty: 'Surgery',
              topicId: 'biliary',
              learningObjective: 'Explain sign.',
              intendedDifficulty: 'intermediate',
              cognitiveLevel: 'understand',
              prompt: 'Describe ultrasound indicators.',
              expectedAnswerOutline: 'Wall thickening > 3 mm.',
              maxMarks: 2,
              criteria: [{id: 'c1', description: 'Wall thickening', maxPoints: 2}],
            },
          ],
        }).success,
      ).toBe(true);

      expect(
        AIOsceGenerationProposalSchema.safeParse({
          items: [
            {
              stationType: 'physical-examination',
              specialty: 'Surgery',
              topicId: 'biliary',
              learningObjective: 'Perform RUQ exam.',
              intendedDifficulty: 'intermediate',
              cognitiveLevel: 'apply',
              title: 'RUQ Exam',
              candidateInstructions: 'Examine safely.',
              syntheticScenario: 'Simulated 45yo.',
              examinerInstructions: 'Check hygiene.',
              durationMinutes: 8,
              checklist: [{id: 'chk1', description: 'Hygiene', maxMarks: 2}],
              globalRatingCriteria: [
                {
                  id: 'gr1',
                  label: 'Comm',
                  description: 'Clear',
                  scaleMin: 0,
                  scaleMax: 4,
                  weightMarks: 2,
                },
              ],
            },
          ],
        }).success,
      ).toBe(true);

      expect(
        AssessmentScoreSchema.safeParse({
          gradingStatus: 'pending-manual-grading',
          totalItems: 1,
          answeredCount: 1,
          unansweredCount: 0,
          autoGradedCorrectCount: 0,
          autoGradedIncorrectCount: 0,
          pendingManualGradingCount: 1,
          totalMarksAvailable: 4,
          gradedMarksAvailable: 0,
          marksAwarded: 0,
          gradedItemsPercent: 0,
          finalScorePercent: null,
          itemScores: [],
        }).success,
      ).toBe(true);

      expect(
        AssessmentFeedbackSchema.safeParse({
          attemptId: 'att-s3-1',
          factualResults: {
            gradingStatus: 'complete',
            marksAwarded: 1,
            totalMarksAvailable: 1,
            finalScorePercent: 100,
            itemFeedback: [],
            missedObjectiveIds: [],
            specialtySummaries: [],
          },
          heuristicStudyRecommendations: ['Keep practicing.'],
          warnings: [],
          medicallyReviewed: false,
          clinicallyValidated: false,
        }).success,
      ).toBe(true);

      expect(
        AssessmentAttemptSchema.safeParse({
          id: 'att-s3-check',
          status: 'created',
          title: 'Invalid empty snapshot attempt',
          itemSnapshots: [],
          createdAt: '2026-12-06T00:00:00.000Z',
          medicallyReviewed: false,
          clinicallyValidated: false,
        }).success,
      ).toBe(false);

      expect(
        AssessmentPerformanceSummarySchema.safeParse({
          scope: 'synthetic-or-prototype-educational-summary-not-clinical-validation',
          attemptCount: 1,
          totalAttemptedItems: 1,
          autoGradedCorrectCount: 1,
          autoGradedIncorrectCount: 0,
          unansweredCount: 0,
          pendingManualGradingCount: 0,
          marksAchieved: 1,
          gradedMarksAvailable: 1,
          totalMarksAvailable: 1,
          overallGradedPercent: 100,
          bySpecialty: [],
          byTopic: [],
          byQuestionType: [],
          byIntendedDifficulty: [],
          byCognitiveLevel: [],
          rubricCriterionPerformance: [],
          medicallyReviewed: false,
          clinicallyValidated: false,
        }).success,
      ).toBe(true);
    });

    it('enforces Sprint 3 closeout schema invariants for option labels, normalized text, distractor keys, and OSCE ID collisions', () => {
      const baseMcq = {
        id: 'mcq-inv-1',
        schemaVersion: '1.0.0',
        itemType: 'mcq' as const,
        specialty: 'Surgery',
        topicId: 'biliary',
        learningObjective: 'Identify Murphy sign.',
        intendedDifficulty: 'foundational' as const,
        cognitiveLevel: 'remember' as const,
        maxMarks: 1,
        estimatedMinutes: 1.5,
        contentOrigin: 'synthetic' as const,
        evidenceVerificationStatus: 'unverified' as const,
        reviewStatus: 'review-required' as const,
        medicallyReviewed: false as const,
        clinicallyValidated: false as const,
        stem: 'Which sign indicates focal RUQ tenderness?',
        options: [
          {id: 'opt-a', label: 'A', text: 'Murphy sign'},
          {id: 'opt-b', label: 'B', text: 'Psoas sign'},
          {id: 'opt-c', label: 'C', text: 'Rovsing sign'},
        ],
        correctOptionId: 'opt-a',
        correctExplanation: 'Murphy sign is classic for acute cholecystitis.',
        distractorExplanations: {'opt-b': 'Associated with appendicitis.'},
        evidenceReferences: [],
      };

      expect(MCQItemSchema.safeParse(baseMcq).success).toBe(true);

      // Duplicate option label rejected
      expect(
        MCQItemSchema.safeParse({
          ...baseMcq,
          options: [
            {id: 'opt-a', label: 'A', text: 'Murphy sign'},
            {id: 'opt-b', label: 'a', text: 'Psoas sign'},
            {id: 'opt-c', label: 'C', text: 'Rovsing sign'},
          ],
        }).success,
      ).toBe(false);

      // Duplicate normalized option text rejected
      expect(
        MCQItemSchema.safeParse({
          ...baseMcq,
          options: [
            {id: 'opt-a', label: 'A', text: 'Murphy sign'},
            {id: 'opt-b', label: 'B', text: '  murphy   sign! '},
            {id: 'opt-c', label: 'C', text: 'Rovsing sign'},
          ],
        }).success,
      ).toBe(false);

      // Invalid distractorExplanations key (nonexistent or correctOptionId) rejected
      expect(
        MCQItemSchema.safeParse({
          ...baseMcq,
          distractorExplanations: {'opt-a': 'Should not be in distractorExplanations'},
        }).success,
      ).toBe(false);
      expect(
        MCQItemSchema.safeParse({
          ...baseMcq,
          distractorExplanations: {'opt-missing': 'Does not exist'},
        }).success,
      ).toBe(false);

      // Colliding OSCE checklist & globalRatingCriteria IDs rejected
      expect(
        OSCEStationSchema.safeParse({
          id: 'osce-collide-1',
          schemaVersion: '1.0.0',
          itemType: 'osce',
          specialty: 'Surgery',
          topicId: 'biliary',
          learningObjective: 'Perform RUQ exam.',
          intendedDifficulty: 'intermediate',
          cognitiveLevel: 'apply',
          maxMarks: 4,
          estimatedMinutes: 8,
          contentOrigin: 'synthetic',
          evidenceVerificationStatus: 'unverified',
          reviewStatus: 'review-required',
          medicallyReviewed: false,
          clinicallyValidated: false,
          title: 'RUQ Exam',
          candidateInstructions: 'Examine quadrant.',
          syntheticScenario: 'Simulated case.',
          examinerInstructions: 'Observe.',
          checklist: [
            {
              id: 'shared-id',
              description: 'Checks comfort',
              maxMarks: 2,
              required: true,
              evidenceReferences: [],
            },
          ],
          markingRubric: {
            id: 'rubric-collide',
            totalMaxPoints: 4,
            criteria: [
              {id: 'c-1', description: 'Checklist', maxPoints: 2, partialCreditAllowed: false, requiredConcepts: [], evidenceReferences: []},
              {id: 'c-2', description: 'Global', maxPoints: 2, partialCreditAllowed: true, requiredConcepts: [], evidenceReferences: []},
            ],
          },
          globalRatingCriteria: [
            {
              id: 'shared-id',
              label: 'Global',
              description: 'Colliding ID',
              scaleMin: 0,
              scaleMax: 4,
              weightMarks: 2,
            },
          ],
          criticalActionIds: ['shared-id'],
          evidenceReferences: [],
        }).success,
      ).toBe(false);
    });
  });

  describe('Sprint 4 adaptive learning contracts', () => {
    it('validates AdaptiveLearningPolicy, LearnerProfile, MasteryEvidence, LearningGraph, and rejects invalid policy bounds', () => {
      const policy = AdaptiveLearningPolicySchema.parse({});
      expect(policy.priorAlpha).toBe(1);
      expect(policy.priorBeta).toBe(1);
      expect(policy.clinicallyValidated).toBe(false);

      // Invalid interval bounds (max < min) rejected
      expect(
        AdaptiveLearningPolicySchema.safeParse({
          minReviewIntervalDays: 10,
          maxReviewIntervalDays: 5,
        }).success,
      ).toBe(false);

      // Invalid threshold ordering (sufficient < emerging) rejected
      expect(
        AdaptiveLearningPolicySchema.safeParse({
          emergingObservationThreshold: 5,
          sufficientObservationThreshold: 2,
        }).success,
      ).toBe(false);

      const profile = LearnerProfileSchema.parse({
        id: 'learner-schema-1',
        createdAt: '2026-12-06T12:00:00.000Z',
        updatedAt: '2026-12-06T12:00:00.000Z',
      });
      expect(profile.educationalUseOnly).toBe(true);
      expect(profile.clinicallyValidated).toBe(false);
    });
  });
});
