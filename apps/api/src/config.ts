/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {loadProviderConfig, ServerProviderConfig} from '@medforge/providers-server';
import {AIProviderTask, AIProviderTaskSchema} from '@medforge/schemas';
import {z} from 'zod';

const DEFAULT_CORS_ORIGINS = ['http://localhost:3000', 'http://127.0.0.1:3000'];
const DEFAULT_ALLOWED_TASKS: AIProviderTask[] = [
  'study-plan',
  'note-summary',
  'mcq-generation',
  'mentor-guidance',
  'knowledge-extraction',
  'assessment-mcq-generation',
  'assessment-seq-generation',
  'assessment-osce-generation',
];

const OptionalTokenSchema = z
  .string()
  .optional()
  .transform((val) => {
    const trimmed = val?.trim();
    return trimmed && trimmed.length > 0 ? trimmed : undefined;
  });

const RawServerEnvSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  CORS_ALLOWED_ORIGINS: z.string().optional(),
  AI_API_AUTH_TOKEN: OptionalTokenSchema,
  AI_ALLOWED_TASKS: z.string().optional(),
  AI_MAX_REQUEST_BODY_BYTES: z.coerce.number().int().min(1024).max(131072).default(32768),
  AI_RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().min(1).max(1000).default(20),
  AI_GLOBAL_RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().min(1).max(5000).optional(),
  AI_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).max(3600000).default(60000),
  AI_RATE_LIMIT_MAX_BUCKETS: z.coerce.number().int().min(4).max(4096).default(256),
  AI_MAX_CONCURRENT_LIVE_REQUESTS: z.coerce.number().int().min(1).max(20).default(2),
  AI_MAX_KNOWLEDGE_BODY_BYTES: z.coerce.number().int().min(4096).max(6291456).default(3145728),
  KNOWLEDGE_MAX_PDF_PAGES: z.coerce.number().int().min(1).max(100).default(30),
  KNOWLEDGE_MAX_RAW_EXTRACTED_CHARS: z.coerce.number().int().min(1000).max(2000000).default(500000),
  KNOWLEDGE_MAX_EXTRACTED_CHARS: z.coerce.number().int().min(1000).max(1000000).default(250000),
  KNOWLEDGE_EXTRACTION_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30000).default(10000),
  KNOWLEDGE_MAX_CONCURRENT_EXTRACTIONS: z.coerce.number().int().min(1).max(16).default(2),
  KNOWLEDGE_MAX_DOCUMENTS_PER_REQUEST: z.coerce.number().int().min(1).max(50).default(25),
  KNOWLEDGE_MAX_CHUNKS_PER_REQUEST: z.coerce.number().int().min(1).max(500).default(250),
  ASSESSMENT_EXAMINER_TOKEN: OptionalTokenSchema,
  ASSESSMENT_AUTHOR_TOKEN: OptionalTokenSchema,
  ASSESSMENT_MAX_ITEMS_PER_REQUEST: z.coerce.number().int().min(1).max(200).default(50),
  ASSESSMENT_MAX_ACTIVE_ATTEMPTS: z.coerce.number().int().min(1).max(1000).default(100),
  ASSESSMENT_ATTEMPT_TTL_MS: z.coerce.number().int().min(5000).max(86400000).default(1800000),
  ASSESSMENT_MAX_ACTIVE_DRAFTS: z.coerce.number().int().min(1).max(1000).default(100),
  ASSESSMENT_DRAFT_TTL_MS: z.coerce.number().int().min(5000).max(86400000).default(1800000),
  ADAPTIVE_MAX_ACTIVE_LEARNERS: z.coerce.number().int().min(1).max(1000).default(100),
  ADAPTIVE_MAX_EVENTS_PER_LEARNER: z.coerce.number().int().min(10).max(10000).default(1000),
  ADAPTIVE_LEARNER_TTL_MS: z.coerce.number().int().min(5000).max(86400000).default(3600000),
});

export interface ServerConfig {
  port: number;
  nodeEnv: 'development' | 'test' | 'production';
  corsAllowedOrigins: string[];
  providerConfig: ServerProviderConfig;
  authToken?: string;
  allowedTasks: AIProviderTask[];
  maxRequestBodyBytes: number;
  rateLimitMaxRequests: number;
  globalRateLimitMaxRequests: number;
  rateLimitWindowMs: number;
  rateLimitMaxBuckets: number;
  maxConcurrentLiveRequests: number;
  maxKnowledgeBodyBytes: number;
  knowledgeMaxPdfPages: number;
  knowledgeMaxRawExtractedChars: number;
  knowledgeMaxExtractedChars: number;
  knowledgeExtractionTimeoutMs: number;
  knowledgeMaxConcurrentExtractions: number;
  knowledgeMaxDocumentsPerRequest: number;
  knowledgeMaxChunksPerRequest: number;
  assessmentExaminerToken?: string;
  assessmentAuthorToken?: string;
  assessmentMaxItemsPerRequest: number;
  assessmentMaxActiveAttempts: number;
  assessmentAttemptTtlMs: number;
  assessmentMaxActiveDrafts: number;
  assessmentDraftTtlMs: number;
  adaptiveMaxActiveLearners: number;
  adaptiveMaxEventsPerLearner: number;
  adaptiveLearnerTtlMs: number;
}

/**
 * Validates server-side environment variables at startup without logging secrets.
 */
export function loadServerConfig(
  env: Record<string, string | undefined> = process.env,
): ServerConfig {
  const parsed = RawServerEnvSchema.safeParse({
    PORT: env.PORT || undefined,
    NODE_ENV: env.NODE_ENV || undefined,
    CORS_ALLOWED_ORIGINS: env.CORS_ALLOWED_ORIGINS,
    AI_API_AUTH_TOKEN: env.AI_API_AUTH_TOKEN,
    AI_ALLOWED_TASKS: env.AI_ALLOWED_TASKS,
    AI_MAX_REQUEST_BODY_BYTES: env.AI_MAX_REQUEST_BODY_BYTES || undefined,
    AI_RATE_LIMIT_MAX_REQUESTS: env.AI_RATE_LIMIT_MAX_REQUESTS || undefined,
    AI_GLOBAL_RATE_LIMIT_MAX_REQUESTS: env.AI_GLOBAL_RATE_LIMIT_MAX_REQUESTS || undefined,
    AI_RATE_LIMIT_WINDOW_MS: env.AI_RATE_LIMIT_WINDOW_MS || undefined,
    AI_RATE_LIMIT_MAX_BUCKETS: env.AI_RATE_LIMIT_MAX_BUCKETS || undefined,
    AI_MAX_CONCURRENT_LIVE_REQUESTS: env.AI_MAX_CONCURRENT_LIVE_REQUESTS || undefined,
    AI_MAX_KNOWLEDGE_BODY_BYTES: env.AI_MAX_KNOWLEDGE_BODY_BYTES || undefined,
    KNOWLEDGE_MAX_PDF_PAGES: env.KNOWLEDGE_MAX_PDF_PAGES || undefined,
    KNOWLEDGE_MAX_RAW_EXTRACTED_CHARS: env.KNOWLEDGE_MAX_RAW_EXTRACTED_CHARS || undefined,
    KNOWLEDGE_MAX_EXTRACTED_CHARS: env.KNOWLEDGE_MAX_EXTRACTED_CHARS || undefined,
    KNOWLEDGE_EXTRACTION_TIMEOUT_MS: env.KNOWLEDGE_EXTRACTION_TIMEOUT_MS || undefined,
    KNOWLEDGE_MAX_CONCURRENT_EXTRACTIONS: env.KNOWLEDGE_MAX_CONCURRENT_EXTRACTIONS || undefined,
    KNOWLEDGE_MAX_DOCUMENTS_PER_REQUEST: env.KNOWLEDGE_MAX_DOCUMENTS_PER_REQUEST || undefined,
    KNOWLEDGE_MAX_CHUNKS_PER_REQUEST: env.KNOWLEDGE_MAX_CHUNKS_PER_REQUEST || undefined,
    ASSESSMENT_EXAMINER_TOKEN: env.ASSESSMENT_EXAMINER_TOKEN,
    ASSESSMENT_AUTHOR_TOKEN: env.ASSESSMENT_AUTHOR_TOKEN,
    ASSESSMENT_MAX_ITEMS_PER_REQUEST: env.ASSESSMENT_MAX_ITEMS_PER_REQUEST || undefined,
    ASSESSMENT_MAX_ACTIVE_ATTEMPTS: env.ASSESSMENT_MAX_ACTIVE_ATTEMPTS || undefined,
    ASSESSMENT_ATTEMPT_TTL_MS: env.ASSESSMENT_ATTEMPT_TTL_MS || undefined,
    ASSESSMENT_MAX_ACTIVE_DRAFTS: env.ASSESSMENT_MAX_ACTIVE_DRAFTS || undefined,
    ASSESSMENT_DRAFT_TTL_MS: env.ASSESSMENT_DRAFT_TTL_MS || undefined,
    ADAPTIVE_MAX_ACTIVE_LEARNERS: env.ADAPTIVE_MAX_ACTIVE_LEARNERS || undefined,
    ADAPTIVE_MAX_EVENTS_PER_LEARNER: env.ADAPTIVE_MAX_EVENTS_PER_LEARNER || undefined,
    ADAPTIVE_LEARNER_TTL_MS: env.ADAPTIVE_LEARNER_TTL_MS || undefined,
  });

  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => issue.path.join('.') || 'env').join(', ');
    throw new Error(`Invalid server configuration for fields: ${fields}`);
  }

  const origins = parsed.data.CORS_ALLOWED_ORIGINS
    ? parsed.data.CORS_ALLOWED_ORIGINS.split(',')
        .map((origin) => origin.trim())
        .filter(Boolean)
    : DEFAULT_CORS_ORIGINS;

  if (origins.includes('*')) {
    throw new Error('Wildcard CORS origin "*" is not permitted');
  }

  for (const origin of origins) {
    let url: URL;
    try {
      url = new URL(origin);
    } catch {
      throw new Error(`Invalid CORS origin URL: ${origin}`);
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error(`Unsupported CORS origin protocol: ${origin}`);
    }
  }

  if (parsed.data.AI_API_AUTH_TOKEN && parsed.data.AI_API_AUTH_TOKEN.length < 16) {
    throw new Error('AI_API_AUTH_TOKEN must be at least 16 characters when configured');
  }

  if (parsed.data.ASSESSMENT_EXAMINER_TOKEN && parsed.data.ASSESSMENT_EXAMINER_TOKEN.length < 16) {
    throw new Error('ASSESSMENT_EXAMINER_TOKEN must be at least 16 characters when configured');
  }

  if (parsed.data.ASSESSMENT_AUTHOR_TOKEN && parsed.data.ASSESSMENT_AUTHOR_TOKEN.length < 16) {
    throw new Error('ASSESSMENT_AUTHOR_TOKEN must be at least 16 characters when configured');
  }

  const allowedTasks: AIProviderTask[] = parsed.data.AI_ALLOWED_TASKS
    ? parsed.data.AI_ALLOWED_TASKS.split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .map((t) => AIProviderTaskSchema.parse(t))
    : DEFAULT_ALLOWED_TASKS;

  if (allowedTasks.length === 0) {
    throw new Error('AI_ALLOWED_TASKS must include at least one valid task');
  }

  const providerConfig = loadProviderConfig(env);
  const globalRateLimitMaxRequests =
    parsed.data.AI_GLOBAL_RATE_LIMIT_MAX_REQUESTS ??
    Math.max(parsed.data.AI_RATE_LIMIT_MAX_REQUESTS * 3, 60);

  return {
    port: parsed.data.PORT,
    nodeEnv: parsed.data.NODE_ENV,
    corsAllowedOrigins: origins,
    providerConfig,
    authToken: parsed.data.AI_API_AUTH_TOKEN,
    allowedTasks,
    maxRequestBodyBytes: parsed.data.AI_MAX_REQUEST_BODY_BYTES,
    rateLimitMaxRequests: parsed.data.AI_RATE_LIMIT_MAX_REQUESTS,
    globalRateLimitMaxRequests,
    rateLimitWindowMs: parsed.data.AI_RATE_LIMIT_WINDOW_MS,
    rateLimitMaxBuckets: parsed.data.AI_RATE_LIMIT_MAX_BUCKETS,
    maxConcurrentLiveRequests: parsed.data.AI_MAX_CONCURRENT_LIVE_REQUESTS,
    maxKnowledgeBodyBytes: parsed.data.AI_MAX_KNOWLEDGE_BODY_BYTES,
    knowledgeMaxPdfPages: parsed.data.KNOWLEDGE_MAX_PDF_PAGES,
    knowledgeMaxRawExtractedChars: parsed.data.KNOWLEDGE_MAX_RAW_EXTRACTED_CHARS,
    knowledgeMaxExtractedChars: parsed.data.KNOWLEDGE_MAX_EXTRACTED_CHARS,
    knowledgeExtractionTimeoutMs: parsed.data.KNOWLEDGE_EXTRACTION_TIMEOUT_MS,
    knowledgeMaxConcurrentExtractions: parsed.data.KNOWLEDGE_MAX_CONCURRENT_EXTRACTIONS,
    knowledgeMaxDocumentsPerRequest: parsed.data.KNOWLEDGE_MAX_DOCUMENTS_PER_REQUEST,
    knowledgeMaxChunksPerRequest: parsed.data.KNOWLEDGE_MAX_CHUNKS_PER_REQUEST,
    assessmentExaminerToken: parsed.data.ASSESSMENT_EXAMINER_TOKEN,
    assessmentAuthorToken: parsed.data.ASSESSMENT_AUTHOR_TOKEN,
    assessmentMaxItemsPerRequest: parsed.data.ASSESSMENT_MAX_ITEMS_PER_REQUEST,
    assessmentMaxActiveAttempts: parsed.data.ASSESSMENT_MAX_ACTIVE_ATTEMPTS,
    assessmentAttemptTtlMs: parsed.data.ASSESSMENT_ATTEMPT_TTL_MS,
    assessmentMaxActiveDrafts: parsed.data.ASSESSMENT_MAX_ACTIVE_DRAFTS,
    assessmentDraftTtlMs: parsed.data.ASSESSMENT_DRAFT_TTL_MS,
    adaptiveMaxActiveLearners: parsed.data.ADAPTIVE_MAX_ACTIVE_LEARNERS,
    adaptiveMaxEventsPerLearner: parsed.data.ADAPTIVE_MAX_EVENTS_PER_LEARNER,
    adaptiveLearnerTtlMs: parsed.data.ADAPTIVE_LEARNER_TTL_MS,
  };
}
