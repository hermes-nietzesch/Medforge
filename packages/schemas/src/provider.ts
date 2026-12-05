/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {z} from 'zod';
import {EducationalMetadataSchema, StableIdSchema} from './common.js';
import {SourceReferenceSchema} from './study.js';

export const StructuredErrorCategorySchema = z.enum([
  'validation',
  'configuration',
  'authentication',
  'rate_limit',
  'timeout',
  'unavailable',
  'provider',
  'cancelled',
  'internal',
]);

export const StructuredErrorSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1)
    .regex(/^[A-Z][A-Z0-9_]*$/, 'Error code must be UPPER_SNAKE_CASE'),
  message: z.string().trim().min(1),
  category: StructuredErrorCategorySchema,
  retryable: z.boolean(),
  retryAfterSeconds: z.number().nonnegative().optional(),
  details: z.record(z.string(), z.unknown()).optional(),
});

export const AIProviderTaskSchema = z.enum([
  'study-plan',
  'note-summary',
  'mcq-generation',
  'mentor-guidance',
]);

export const ExecutionModeSchema = z.enum(['mock', 'live']);

export const TokenUsageSchema = z.object({
  inputTokens: z.number().int().nonnegative().optional(),
  outputTokens: z.number().int().nonnegative().optional(),
  totalTokens: z.number().int().nonnegative().optional(),
});

export const ValidationStatusSchema = z.enum(['schema-valid', 'schema-invalid']);

/**
 * Explicit separation between JSON schema validation, AI generation,
 * source grounding, medical review, and clinical validation.
 */
export const ContentProvenanceSchema = z.object({
  schemaValid: z.boolean(),
  aiGenerated: z.boolean(),
  sourceGrounded: z.boolean(),
  medicallyReviewed: z.literal(false),
  clinicallyValidated: z.literal(false),
});

export const StructuredEducationalContentSchema = z.object({
  summary: z.string().trim().min(1),
  keyPoints: z.array(z.string().trim().min(1)).default([]),
  studyQuestions: z.array(z.string().trim().min(1)).default([]),
  cautions: z.array(z.string().trim().min(1)).default([]),
});

export const AIProviderRequestSchema = z.object({
  requestId: StableIdSchema,
  task: AIProviderTaskSchema,
  prompt: z.string().trim().min(1),
  contextText: z.string().trim().optional(),
  topicIds: z.array(StableIdSchema).default([]),
  maxTokens: z.number().int().positive().max(8192).optional(),
  providerId: StableIdSchema.optional(),
  temperature: z.number().min(0).max(2).optional(),
});

export const AIProviderResponseSchema = z
  .object({
    requestId: StableIdSchema,
    providerId: StableIdSchema,
    modelId: z.string().trim().min(1),
    executionMode: ExecutionModeSchema,
    simulated: z.boolean(),
    outputText: z.string().trim().min(1),
    structuredContent: StructuredEducationalContentSchema,
    structuredPayload: z.record(z.string(), z.unknown()).optional(),
    usage: TokenUsageSchema.optional(),
    durationMs: z.number().int().nonnegative(),
    validationStatus: ValidationStatusSchema,
    provenance: ContentProvenanceSchema,
    sourceReferences: z.array(SourceReferenceSchema).default([]),
    metadata: EducationalMetadataSchema,
  })
  .superRefine((response, ctx) => {
    const expectedSimulated = response.executionMode === 'mock';
    if (response.simulated !== expectedSimulated) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'simulated must be true only when executionMode is "mock"',
        path: ['simulated'],
      });
    }

    const expectedAiGenerated = response.executionMode === 'live';
    if (response.provenance.aiGenerated !== expectedAiGenerated) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'provenance.aiGenerated must match live executionMode',
        path: ['provenance', 'aiGenerated'],
      });
    }

    if (response.provenance.sourceGrounded && response.sourceReferences.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'provenance.sourceGrounded cannot be true without sourceReferences',
        path: ['provenance', 'sourceGrounded'],
      });
    }
  });

export type StructuredErrorCategory = z.infer<typeof StructuredErrorCategorySchema>;
export type StructuredError = z.infer<typeof StructuredErrorSchema>;
export type AIProviderTask = z.infer<typeof AIProviderTaskSchema>;
export type ExecutionMode = z.infer<typeof ExecutionModeSchema>;
export type TokenUsage = z.infer<typeof TokenUsageSchema>;
export type ValidationStatus = z.infer<typeof ValidationStatusSchema>;
export type ContentProvenance = z.infer<typeof ContentProvenanceSchema>;
export type StructuredEducationalContent = z.infer<typeof StructuredEducationalContentSchema>;
export type AIProviderRequest = z.infer<typeof AIProviderRequestSchema>;
export type AIProviderResponse = z.infer<typeof AIProviderResponseSchema>;
