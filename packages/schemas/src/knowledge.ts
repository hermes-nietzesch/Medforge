/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {z} from 'zod';
import {EducationalMetadataSchema, StableIdSchema} from './common.js';
import {AIProviderTaskSchema, ExecutionModeSchema, ValidationStatusSchema} from './provider.js';

export const ExtractionMethodSchema = z.enum([
  'plain-text',
  'markdown',
  'pdf-text',
  'deterministic-derived',
  'ai-enrichment',
]);

export const KnowledgeCategorySchema = z.enum([
  'definition',
  'anatomy',
  'physiology',
  'pathophysiology',
  'clinical-presentation',
  'investigation-principles',
  'management-principles',
  'complications',
  'educational-comparison',
]);

export const EvidenceVerificationStatusSchema = z.enum([
  'verified-excerpt',
  'unverified',
  'mismatched',
  'missing-source',
]);

export const KnowledgeContentOriginSchema = z.enum([
  'source-extracted',
  'deterministic-derived',
  'ai-generated',
  'synthetic',
]);

export const Sha256HashSchema = z
  .string()
  .regex(/^[a-f0-9]{64}$/, 'Content hash must be a 64-character lowercase SHA-256 hex digest');

export const CoordinateSystemSchema = z.enum([
  'utf16-document-normalized',
  'utf16-chunk-text',
]);

export const TextSpanSchema = z
  .object({
    startOffset: z.number().int().nonnegative(),
    endOffset: z.number().int().positive(),
    coordinateSystem: CoordinateSystemSchema,
  })
  .superRefine((span, ctx) => {
    if (span.endOffset <= span.startOffset) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'TextSpan endOffset must be strictly greater than startOffset',
        path: ['endOffset'],
      });
    }
  });

export const DocumentMetadataSchema = z.object({
  title: z.string().trim().min(1),
  sourceType: z.enum(['plain-text', 'markdown', 'pdf']),
  mimeType: z.string().trim().min(1),
  fileName: z.string().trim().min(1).optional(),
  byteLength: z.number().int().nonnegative(),
  pageCount: z.number().int().positive(),
  specialty: z.string().trim().min(1).optional(),
  license: z.string().trim().min(1).optional(),
  attribution: z.string().trim().min(1).optional(),
  ingestedAt: z.string().datetime(),
  extractionMethod: ExtractionMethodSchema,
});

export const ExtractedPageSchema = z
  .object({
    pageNumber: z.number().int().positive(),
    rawText: z.string(),
    normalizedText: z.string(),
    startOffset: z.number().int().nonnegative(),
    endOffset: z.number().int().nonnegative(),
    coordinateSystem: z.literal('utf16-document-normalized'),
  })
  .superRefine((page, ctx) => {
    if (page.endOffset < page.startOffset) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'ExtractedPage endOffset cannot precede startOffset',
        path: ['endOffset'],
      });
    }
  });

export const SourceDocumentSchema = z.object({
  id: StableIdSchema,
  contentHash: Sha256HashSchema,
  metadata: DocumentMetadataSchema,
  rawText: z.string(),
  normalizedText: z.string().min(1),
  pages: z.array(ExtractedPageSchema).min(1),
  extractionWarnings: z.array(z.string().trim().min(1)).default([]),
  educationalMetadata: EducationalMetadataSchema,
});

export const DocumentChunkSchema = z
  .object({
    id: StableIdSchema,
    documentId: StableIdSchema,
    documentHash: Sha256HashSchema,
    chunkHash: Sha256HashSchema,
    chunkIndex: z.number().int().nonnegative(),
    text: z.string().min(1),
    span: TextSpanSchema,
    pageStart: z.number().int().positive(),
    pageEnd: z.number().int().positive(),
    sectionHeading: z.string().trim().min(1).optional(),
    tokenCount: z.number().int().positive(),
    specialty: z.string().trim().min(1).optional(),
  })
  .superRefine((chunk, ctx) => {
    if (chunk.pageEnd < chunk.pageStart) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'DocumentChunk pageEnd cannot precede pageStart',
        path: ['pageEnd'],
      });
    }
  });

export const EvidenceReferenceSchema = z.object({
  documentId: StableIdSchema,
  documentHash: Sha256HashSchema.optional(),
  chunkId: StableIdSchema,
  pageNumber: z.number().int().positive().optional(),
  span: TextSpanSchema,
  excerpt: z.string().trim().min(1),
});

export const MedicalConceptSchema = z.object({
  id: StableIdSchema,
  canonicalName: z.string().trim().min(1),
  normalizedKey: z.string().trim().min(1),
  aliases: z.array(z.string().trim().min(1)).default([]),
  category: KnowledgeCategorySchema,
  sourceDocumentIds: z.array(StableIdSchema).min(1),
  evidenceReferences: z.array(EvidenceReferenceSchema).default([]),
  contentOrigin: KnowledgeContentOriginSchema,
});

export const KnowledgeClaimSchema = z
  .object({
    id: StableIdSchema,
    conceptId: StableIdSchema,
    category: KnowledgeCategorySchema,
    claimText: z.string().trim().min(1),
    contentOrigin: KnowledgeContentOriginSchema,
    evidenceReferences: z.array(EvidenceReferenceSchema).default([]),
    evidenceVerificationStatus: EvidenceVerificationStatusSchema,
    schemaValid: z.boolean(),
    medicallyReviewed: z.literal(false),
    clinicallyValidated: z.literal(false),
    disclaimer: z.string().trim().min(1),
  })
  .superRefine((claim, ctx) => {
    if (
      claim.evidenceVerificationStatus === 'verified-excerpt' &&
      claim.evidenceReferences.length === 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'verified-excerpt claims must include at least one EvidenceReference',
        path: ['evidenceReferences'],
      });
    }
  });

export const KnowledgeObjectProvenanceSchema = z.object({
  schemaValid: z.boolean(),
  sourceExtracted: z.boolean(),
  deterministicallyDerived: z.boolean(),
  aiGenerated: z.boolean(),
  evidenceSupported: z.boolean(),
  medicallyReviewed: z.literal(false),
  clinicallyValidated: z.literal(false),
});

export const KnowledgeObjectSchema = z
  .object({
    id: StableIdSchema,
    title: z.string().trim().min(1),
    specialty: z.string().trim().min(1).optional(),
    category: KnowledgeCategorySchema,
    summary: z.string().trim().min(1),
    concepts: z.array(MedicalConceptSchema).default([]),
    claims: z.array(KnowledgeClaimSchema).min(1),
    sourceDocumentIds: z.array(StableIdSchema).min(1),
    contentOrigin: KnowledgeContentOriginSchema,
    validationStatus: ValidationStatusSchema,
    provenance: KnowledgeObjectProvenanceSchema,
    metadata: EducationalMetadataSchema,
  })
  .superRefine((obj, ctx) => {
    if (obj.provenance.evidenceSupported) {
      const hasVerifiedClaim = obj.claims.some(
        (claim) =>
          claim.evidenceVerificationStatus === 'verified-excerpt' &&
          claim.evidenceReferences.length > 0,
      );
      if (!hasVerifiedClaim) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            'provenance.evidenceSupported cannot be true without at least one verified-excerpt claim',
          path: ['provenance', 'evidenceSupported'],
        });
      }
    }
  });

export const KnowledgeCollectionSchema = z.object({
  id: StableIdSchema,
  name: z.string().trim().min(1),
  documents: z.array(SourceDocumentSchema).default([]),
  chunks: z.array(DocumentChunkSchema).default([]),
  knowledgeObjects: z.array(KnowledgeObjectSchema).default([]),
  metadata: EducationalMetadataSchema,
});

export const RetrievalQuerySchema = z.object({
  query: z.string().trim().min(1).max(500),
  limit: z.number().int().min(1).max(50).default(5),
  specialty: z.string().trim().min(1).optional(),
  documentIds: z.array(StableIdSchema).max(50).optional(),
});

export const RetrievalMatchSchema = z.object({
  rank: z.number().int().positive(),
  chunk: DocumentChunkSchema,
  documentTitle: z.string().trim().min(1),
  score: z.number().nonnegative(),
  matchedTerms: z.array(z.string().trim().min(1)),
  evidenceReference: EvidenceReferenceSchema,
});

export const RetrievalResultSchema = z.object({
  query: z.string().trim().min(1),
  rankingMethod: z.literal('bm25-lexical'),
  totalCandidateChunks: z.number().int().nonnegative(),
  returnedCount: z.number().int().nonnegative(),
  matches: z.array(RetrievalMatchSchema),
  limitations: z.array(z.string().trim().min(1)).min(1),
});

export const IngestionResultSchema = z.object({
  status: z.enum(['ok', 'ocr_required', 'rejected']),
  code: z
    .string()
    .trim()
    .regex(/^[A-Z][A-Z0-9_]*$/),
  message: z.string().trim().min(1),
  document: SourceDocumentSchema.optional(),
  chunks: z.array(DocumentChunkSchema).default([]),
  deduplicated: z.boolean().default(false),
  warnings: z.array(z.string().trim().min(1)).default([]),
  privacyFlags: z.array(z.string().trim().min(1)).default([]),
});

export const KnowledgeValidationFindingSchema = z.object({
  severity: z.enum(['error', 'warning']),
  code: z
    .string()
    .trim()
    .regex(/^[A-Z][A-Z0-9_]*$/),
  message: z.string().trim().min(1),
  claimId: StableIdSchema.optional(),
  documentId: StableIdSchema.optional(),
  chunkId: StableIdSchema.optional(),
});

export const KnowledgeValidationResultSchema = z.object({
  valid: z.boolean(),
  schemaValid: z.boolean(),
  evidenceVerified: z.boolean(),
  medicallyValidated: z.literal(false),
  clinicallyValidated: z.literal(false),
  note: z.string().trim().min(1),
  findings: z.array(KnowledgeValidationFindingSchema),
});

export const AIKnowledgeEnrichmentClaimProposalSchema = z.object({
  conceptName: z.string().trim().min(1),
  category: KnowledgeCategorySchema,
  claimText: z.string().trim().min(1),
  proposedEvidence: z.array(EvidenceReferenceSchema).default([]),
});

export const AIKnowledgeEnrichmentProposalSchema = z.object({
  summary: z.string().trim().min(1),
  studyObjectives: z.array(z.string().trim().min(1)).default([]),
  concepts: z.array(
    z.object({
      canonicalName: z.string().trim().min(1),
      category: KnowledgeCategorySchema,
      aliases: z.array(z.string().trim().min(1)).default([]),
    }),
  ),
  claims: z.array(AIKnowledgeEnrichmentClaimProposalSchema).min(1),
  cautions: z.array(z.string().trim().min(1)).default([]),
});

export const KnowledgeEnrichmentOutputSchema = z.object({
  proposal: AIKnowledgeEnrichmentProposalSchema,
  knowledgeObject: KnowledgeObjectSchema,
  validation: KnowledgeValidationResultSchema,
  executionMode: ExecutionModeSchema,
  simulated: z.boolean(),
  providerId: StableIdSchema,
  modelId: z.string().trim().min(1),
  task: AIProviderTaskSchema,
});

export const KnowledgeIngestApiResponseSchema = z.object({
  ingestion: IngestionResultSchema,
  knowledgeObject: KnowledgeObjectSchema.optional(),
  validation: KnowledgeValidationResultSchema.optional(),
});

export type ExtractionMethod = z.infer<typeof ExtractionMethodSchema>;
export type KnowledgeCategory = z.infer<typeof KnowledgeCategorySchema>;
export type EvidenceVerificationStatus = z.infer<typeof EvidenceVerificationStatusSchema>;
export type KnowledgeContentOrigin = z.infer<typeof KnowledgeContentOriginSchema>;
export type CoordinateSystem = z.infer<typeof CoordinateSystemSchema>;
export type TextSpan = z.infer<typeof TextSpanSchema>;
export type DocumentMetadata = z.infer<typeof DocumentMetadataSchema>;
export type ExtractedPage = z.infer<typeof ExtractedPageSchema>;
export type SourceDocument = z.infer<typeof SourceDocumentSchema>;
export type DocumentChunk = z.infer<typeof DocumentChunkSchema>;
export type EvidenceReference = z.infer<typeof EvidenceReferenceSchema>;
export type MedicalConcept = z.infer<typeof MedicalConceptSchema>;
export type KnowledgeClaim = z.infer<typeof KnowledgeClaimSchema>;
export type KnowledgeObjectProvenance = z.infer<typeof KnowledgeObjectProvenanceSchema>;
export type KnowledgeObject = z.infer<typeof KnowledgeObjectSchema>;
export type KnowledgeCollection = z.infer<typeof KnowledgeCollectionSchema>;
export type RetrievalQuery = z.infer<typeof RetrievalQuerySchema>;
export type RetrievalMatch = z.infer<typeof RetrievalMatchSchema>;
export type RetrievalResult = z.infer<typeof RetrievalResultSchema>;
export type IngestionResult = z.infer<typeof IngestionResultSchema>;
export type KnowledgeValidationFinding = z.infer<typeof KnowledgeValidationFindingSchema>;
export type KnowledgeValidationResult = z.infer<typeof KnowledgeValidationResultSchema>;
export type AIKnowledgeEnrichmentProposal = z.infer<typeof AIKnowledgeEnrichmentProposalSchema>;
export type KnowledgeEnrichmentOutput = z.infer<typeof KnowledgeEnrichmentOutputSchema>;
export type KnowledgeIngestApiResponse = z.infer<typeof KnowledgeIngestApiResponseSchema>;
