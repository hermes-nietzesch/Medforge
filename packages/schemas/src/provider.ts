/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {z} from 'zod';
import {EducationalMetadataSchema, StableIdSchema} from './common.js';
import {SourceReferenceSchema} from './study.js';

export const StructuredErrorSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1)
    .regex(/^[A-Z][A-Z0-9_]*$/, 'Error code must be UPPER_SNAKE_CASE'),
  message: z.string().trim().min(1),
  category: z.enum(['validation', 'configuration', 'provider', 'cancelled', 'internal']),
  retryable: z.boolean(),
  details: z.record(z.string(), z.unknown()).optional(),
});

export const AIProviderTaskSchema = z.enum([
  'study-plan',
  'note-summary',
  'mcq-generation',
  'mentor-guidance',
]);

export const AIProviderRequestSchema = z.object({
  requestId: StableIdSchema,
  task: AIProviderTaskSchema,
  prompt: z.string().trim().min(1),
  contextText: z.string().trim().optional(),
  topicIds: z.array(StableIdSchema).default([]),
  maxTokens: z.number().int().positive().max(8192).optional(),
});

export const AIProviderResponseSchema = z.object({
  requestId: StableIdSchema,
  providerId: StableIdSchema,
  modelId: z.string().trim().min(1),
  simulated: z.boolean(),
  outputText: z.string().trim().min(1),
  structuredPayload: z.record(z.string(), z.unknown()).optional(),
  sourceReferences: z.array(SourceReferenceSchema).default([]),
  metadata: EducationalMetadataSchema,
});

export type StructuredError = z.infer<typeof StructuredErrorSchema>;
export type AIProviderTask = z.infer<typeof AIProviderTaskSchema>;
export type AIProviderRequest = z.infer<typeof AIProviderRequestSchema>;
export type AIProviderResponse = z.infer<typeof AIProviderResponseSchema>;
