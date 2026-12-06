/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {createSyntheticHeartFailureLearningGraph} from '@medforge/adaptive';
import {InMemoryAdaptiveLearnerStore} from '@medforge/adaptive-server';
import {
  assembleAssessmentFromBlueprint,
  validateAssessmentItem,
} from '@medforge/assessment';
import {
  generateAssessmentWithOrchestrator,
  InMemoryAssessmentAttemptStore,
  InMemoryAssessmentDraftStore,
} from '@medforge/assessment-server';
import {
  buildDeterministicKnowledgeObject,
  retrieveChunks,
  SourceIntegrityError,
  validateKnowledgeObject,
} from '@medforge/knowledge';
import {
  DEFAULT_INGESTION_LIMITS,
  enrichKnowledgeWithOrchestrator,
  ExtractionConcurrencyLimiter,
  ingestDocumentBuffer,
} from '@medforge/knowledge-server';
import {ProviderError} from '@medforge/providers';
import {
  createAIOrchestrator,
  createServerProviderRegistry,
  describeProviderAvailability,
  InjectedServerClients,
} from '@medforge/providers-server';
import {
  AIProviderRequestSchema,
  AdaptiveStudySessionSchema,
  AssessmentAdministrationPolicySchema,
  AssessmentBlueprintSchema,
  AssessmentGenerationRequestSchema,
  AssessmentItemSchema,
  AssessmentResponseSchema,
  DEFAULT_EDUCATIONAL_DISCLAIMER,
  DocumentChunkSchema,
  KnowledgeObjectSchema,
  LearnerPreferencesSchema,
  LearningGraphSchema,
  LearningHistorySchema,
  ManualEvaluationInputSchema,
  NegativeMarkingPolicySchema,
  RetrievalQuerySchema,
  ReviewCardSchema,
  ReviewEventSchema,
  SourceDocumentSchema,
  StableIdSchema,
  StructuredErrorSchema,
  TopicIdSchema,
} from '@medforge/schemas';
import {Context, Hono} from 'hono';
import {cors} from 'hono/cors';
import {z} from 'zod';
import {loadServerConfig, ServerConfig} from './config.js';
import {
  ConcurrencyLimiter,
  deriveRateLimitBucketKey,
  extractCanonicalBearerToken,
  InMemoryRateLimiter,
  isSupportedJsonContentType,
  readBoundedJsonBody,
  verifyBearerToken,
} from './guards.js';

export interface CreateAppOptions {
  injectedClients?: InjectedServerClients;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  now?: () => number;
}

const KnowledgeIngestBodySchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    fileName: z.string().trim().min(1).max(200).optional(),
    mimeType: z.string().trim().min(1).max(120).optional(),
    specialty: z.string().trim().min(1).max(100).optional(),
    contentText: z.string().optional(),
    contentBase64: z.string().optional(),
    repairPdfLineBreakHyphens: z.boolean().optional(),
    chunkOptions: z
      .object({
        maxChunkChars: z.number().int().min(100).max(4000).optional(),
        overlapChars: z.number().int().min(0).max(1000).optional(),
      })
      .optional(),
  })
  .superRefine((body, ctx) => {
    if (!body.contentText && !body.contentBase64) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Either contentText or contentBase64 must be provided.',
      });
    }
  });

const KnowledgeRetrieveBodySchema = z.object({
  documents: z.array(SourceDocumentSchema).max(50),
  chunks: z.array(DocumentChunkSchema).max(500),
  query: RetrievalQuerySchema.shape.query,
  limit: RetrievalQuerySchema.shape.limit,
  specialty: z.string().trim().min(1).optional(),
  documentIds: z.array(StableIdSchema).max(50).optional(),
});

const KnowledgeValidateBodySchema = z.object({
  knowledgeObject: z.unknown(),
  documents: z.array(SourceDocumentSchema).max(50),
  chunks: z.array(DocumentChunkSchema).max(500),
});

const KnowledgeEnrichBodySchema = z.object({
  document: SourceDocumentSchema,
  chunks: z.array(DocumentChunkSchema).max(500),
  providerId: StableIdSchema.optional(),
  maxTokens: z.number().int().positive().max(8192).optional(),
});

const AssessmentValidateBodySchema = z.object({
  item: z.unknown(),
  documents: z.array(SourceDocumentSchema).max(50).optional(),
  chunks: z.array(DocumentChunkSchema).max(500).optional(),
  requireVerifiedEvidence: z.boolean().optional(),
});

const AssessmentBlueprintBodySchema = z.object({
  blueprint: AssessmentBlueprintSchema,
  items: z.array(AssessmentItemSchema).min(1).max(200),
  seed: z.string().trim().min(1).max(120).optional(),
});

const AUTHORING_SECURITY_DISCLOSURE =
  'Authoring/self-study mode exposes complete draft items including answer keys and is NOT a secure examination workflow.';

const AssessmentGenerateBodySchema = z.object({
  mode: z.enum(['administered', 'authoring']).default('administered'),
  title: z.string().trim().min(1).max(200).optional(),
  document: SourceDocumentSchema,
  chunks: z.array(DocumentChunkSchema).max(500),
  knowledgeObjects: z.array(KnowledgeObjectSchema).max(50).optional(),
  request: AssessmentGenerationRequestSchema,
  policy: AssessmentAdministrationPolicySchema.optional(),
  maxTokens: z.number().int().positive().max(8192).optional(),
});

const AssessmentDraftCreateBodySchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  items: z.array(AssessmentItemSchema).min(1).max(200),
  policy: AssessmentAdministrationPolicySchema.optional(),
  permittedWorkflow: z.enum(['administered', 'practice']).default('administered'),
});

const AssessmentDraftAuthorizationBodySchema = z.object({
  ttlMs: z.number().int().min(1_000).max(86_400_000).optional(),
});

const AssessmentAttemptCreateBodySchema = z
  .object({
    mode: z.enum(['administered', 'practice']).default('administered'),
    draftId: StableIdSchema.optional(),
    title: z.string().trim().min(1).max(200).optional(),
    items: z.array(AssessmentItemSchema).min(1).max(200).optional(),
    releaseExplanationsOnSubmit: z.boolean().optional(),
    releaseCorrectnessOnSubmit: z.boolean().optional(),
    releaseAggregateScoreWhenCorrectnessWithheld: z.boolean().optional(),
    allowOsceGlobalRatingOverride: z.boolean().optional(),
    negativeMarking: NegativeMarkingPolicySchema.optional(),
  })
  .superRefine((body, ctx) => {
    if (body.mode === 'administered') {
      if (!body.draftId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            'Administered attempts require a server-held draftId and cannot accept client-supplied answer keys.',
          path: ['draftId'],
        });
      }
      if (
        body.negativeMarking !== undefined ||
        body.releaseExplanationsOnSubmit !== undefined ||
        body.releaseCorrectnessOnSubmit !== undefined ||
        body.releaseAggregateScoreWhenCorrectnessWithheld !== undefined ||
        body.allowOsceGlobalRatingOverride !== undefined
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            'Administered attempts enforce immutable server-held draft policies; learners cannot override negativeMarking, result release, or OSCE override settings.',
          path: ['mode'],
        });
      }
    }
    if (body.mode === 'practice') {
      if (!body.draftId && (!body.items || body.items.length === 0)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Practice attempts require either draftId or explicit items.',
          path: ['items'],
        });
      }
      if (
        body.releaseExplanationsOnSubmit === true &&
        body.releaseCorrectnessOnSubmit === false
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            'Contradictory result release policy: releaseExplanationsOnSubmit cannot be true when releaseCorrectnessOnSubmit is false.',
          path: ['releaseExplanationsOnSubmit'],
        });
      }
    }
  });

const AssessmentAttemptSubmitBodySchema = z.object({
  responses: z.array(AssessmentResponseSchema).max(200),
});

const AssessmentAttemptEvaluateBodySchema = z.object({
  evaluations: z.array(ManualEvaluationInputSchema).min(1).max(200),
});

const AdaptiveLearnerCreateBodySchema = z
  .object({
    learnerId: StableIdSchema.optional(),
    displayLabel: z.string().trim().min(1).max(80).optional(),
    trainingStage: z
      .enum(['pre-clinical', 'clinical-clerkship', 'exam-candidate', 'self-directed'])
      .optional(),
    targetSpecialties: z.array(z.string().trim().min(1)).max(20).optional(),
    preferences: LearnerPreferencesSchema.partial().optional(),
    initialTopics: z
      .array(
        z.object({
          topicId: TopicIdSchema,
          specialty: z.string().trim().min(1),
          status: z.enum(['unknown', 'not-introduced']).optional(),
        }),
      )
      .max(50)
      .optional(),
  })
  .strict();

const AdaptiveStudyEventBodySchema = z
  .object({
    eventId: StableIdSchema.optional(),
    eventType: z.enum([
      'material-viewed',
      'learning-objective-introduced',
      'study-session-completed',
      'recommendation-accepted',
      'recommendation-dismissed',
    ]),
    topicId: TopicIdSchema.optional(),
    specialty: z.string().trim().min(1).optional(),
    sourceDocumentId: StableIdSchema.optional(),
    recommendationId: StableIdSchema.optional(),
    metadata: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
  })
  .strict();

const AdaptiveImportHistoryBodySchema = z
  .object({
    history: LearningHistorySchema,
    confirmOverwriteAuthoritative: z.boolean().optional(),
  })
  .strict();

const AdaptiveAssessmentEvidenceBodySchema = z
  .object({
    attemptId: StableIdSchema,
  })
  .strict();

const AdaptiveReviewRecordBodySchema = z.object({
  card: ReviewCardSchema.optional(),
  event: ReviewEventSchema,
});

const AdaptiveStudyPlanBodySchema = z.object({
  planDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD date'),
  graph: LearningGraphSchema.optional(),
  lockedSessions: z.array(AdaptiveStudySessionSchema).max(20).optional(),
});

function mapProviderErrorStatus(
  error: ProviderError,
): 400 | 401 | 403 | 404 | 408 | 409 | 429 | 500 | 502 | 503 | 504 {
  if (
    error.structured.code === 'ATTEMPT_NOT_FOUND' ||
    error.structured.code === 'DRAFT_NOT_FOUND' ||
    error.structured.code === 'LEARNER_NOT_FOUND'
  ) {
    return 404;
  }
  if (
    error.structured.code === 'DRAFT_AUTHORIZATION_ALREADY_USED' ||
    error.structured.code === 'ATTEMPT_OWNERSHIP_CONFLICT'
  ) {
    return 409;
  }
  if (
    error.structured.code === 'EXAMINER_AUTHORIZATION_REQUIRED' ||
    error.structured.code === 'EXAMINER_AUTHORIZATION_NOT_CONFIGURED' ||
    error.structured.code === 'AUTHOR_AUTHORIZATION_REQUIRED' ||
    error.structured.code === 'AUTHOR_AUTHORIZATION_NOT_CONFIGURED' ||
    error.structured.code === 'ADMIN_AUTHORIZATION_REQUIRED' ||
    error.structured.code === 'ADMIN_AUTHORIZATION_NOT_CONFIGURED' ||
    error.structured.code === 'DRAFT_WORKFLOW_MISMATCH'
  ) {
    return 403;
  }
  if (
    error.structured.code === 'ATTEMPT_UNAUTHORIZED' ||
    error.structured.code === 'DRAFT_UNAUTHORIZED' ||
    error.structured.code === 'DRAFT_AUTHORIZATION_EXPIRED' ||
    error.structured.code === 'LEARNER_UNAUTHORIZED'
  ) {
    return 401;
  }
  switch (error.structured.category) {
    case 'validation':
      return 400;
    case 'configuration':
      return 403;
    case 'rate_limit':
      return 429;
    case 'timeout':
      return 504;
    case 'unavailable':
      return 503;
    case 'cancelled':
      return 408;
    case 'authentication':
    case 'provider':
      return 502;
    case 'internal':
    default:
      return 500;
  }
}

export function createApp(
  config: ServerConfig = loadServerConfig(),
  options: CreateAppOptions = {},
): Hono {
  const app = new Hono();
  const registry = createServerProviderRegistry(config.providerConfig, options.injectedClients);
  const orchestrator = createAIOrchestrator({
    registry,
    config: config.providerConfig,
    sleep: options.sleep,
  });
  const nowFn = options.now ?? Date.now;
  const globalRateLimiter = new InMemoryRateLimiter(
    config.globalRateLimitMaxRequests,
    config.rateLimitWindowMs,
    1,
  );
  const rateLimiter = new InMemoryRateLimiter(
    config.rateLimitMaxRequests,
    config.rateLimitWindowMs,
    config.rateLimitMaxBuckets,
  );
  const liveConcurrencyLimiter = new ConcurrencyLimiter(config.maxConcurrentLiveRequests);
  const extractionConcurrencyLimiter = new ExtractionConcurrencyLimiter(
    config.knowledgeMaxConcurrentExtractions,
  );
  const draftStore = new InMemoryAssessmentDraftStore({
    maxDrafts: config.assessmentMaxActiveDrafts,
    ttlMs: config.assessmentDraftTtlMs,
    authorAuthToken: config.assessmentAuthorToken,
    now: nowFn,
  });
  const attemptStore = new InMemoryAssessmentAttemptStore({
    maxAttempts: config.assessmentMaxActiveAttempts,
    ttlMs: config.assessmentAttemptTtlMs,
    examinerAuthToken: config.assessmentExaminerToken,
    now: nowFn,
  });
  const learnerStore = new InMemoryAdaptiveLearnerStore({
    maxLearners: config.adaptiveMaxActiveLearners,
    maxEventsPerLearner: config.adaptiveMaxEventsPerLearner,
    ttlMs: config.adaptiveLearnerTtlMs,
    now: nowFn,
  });
  const defaultLearningGraph = createSyntheticHeartFailureLearningGraph();

  app.use(
    '*',
    cors({
      origin: (origin) => {
        if (!origin) return null;
        return config.corsAllowedOrigins.includes(origin) ? origin : null;
      },
      allowMethods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
      allowHeaders: [
        'Content-Type',
        'Authorization',
        'X-Attempt-Token',
        'X-Examiner-Token',
        'X-Draft-Token',
        'X-Author-Token',
        'X-Learner-Token',
      ],
      maxAge: 600,
    }),
  );

  app.get('/health', (c) => {
    return c.json({
      status: 'ok',
      service: '@medforge/api',
      version: '0.4.0-dev',
      mode: config.providerConfig.enableLiveAi ? 'prototype-live-capable' : 'prototype',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/v1/capabilities', (c) => {
    const availability = describeProviderAvailability(config.providerConfig);
    const liveConfiguredCount = availability.filter((p) => p.mode === 'live' && p.enabled).length;

    return c.json({
      service: '@medforge/api',
      version: '0.4.0-dev',
      status: 'prototype',
      educationalUseOnly: true,
      clinicallyValidated: false,
      disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
      liveAiEnabled: config.providerConfig.enableLiveAi,
      liveAuthRequired: true,
      allowedTasks: config.allowedTasks,
      endpoints: [
        'GET /health',
        'GET /api/v1/capabilities',
        'GET /api/v1/providers',
        'POST /api/v1/ai/execute',
        'POST /api/v1/knowledge/ingest',
        'POST /api/v1/knowledge/retrieve',
        'POST /api/v1/knowledge/validate',
        'POST /api/v1/knowledge/enrich',
        'POST /api/v1/assessment/validate',
        'POST /api/v1/assessment/blueprint',
        'POST /api/v1/assessment/generate',
        'POST /api/v1/assessment/drafts',
        'POST /api/v1/assessment/attempts',
        'POST /api/v1/assessment/attempts/:id/submit',
        'POST /api/v1/assessment/attempts/:id/evaluate',
        'GET /api/v1/assessment/attempts/:id/results',
        'POST /api/v1/adaptive/learners',
        'GET /api/v1/adaptive/learners/:id/state',
        'POST /api/v1/adaptive/learners/:id/assessment-evidence',
        'POST /api/v1/adaptive/learners/:id/reviews',
        'GET /api/v1/adaptive/learners/:id/recommendations',
        'POST /api/v1/adaptive/learners/:id/study-plan',
        'GET /api/v1/adaptive/learners/:id/history',
        'DELETE /api/v1/adaptive/learners/:id',
      ],
      knowledgeTrustBoundary:
        config.nodeEnv === 'production'
          ? 'authenticated-bearer-required'
          : 'local-development-only',
      assessment: {
        supportedItemTypes: ['mcq', 'seq', 'osce'],
        answerKeyIsolation: true,
        endToEndDraftIsolation: true,
        examinerAuthorizationConfigured: attemptStore.examinerConfigured,
        authorAuthorizationConfigured: Boolean(config.assessmentAuthorToken),
        trustBoundary:
          config.nodeEnv === 'production'
            ? 'authenticated-single-instance-prototype'
            : 'single-instance-local-development-only',
        medicallyReviewed: false,
        clinicallyValidated: false,
        maxItemsPerRequest: config.assessmentMaxItemsPerRequest,
        maxActiveAttempts: config.assessmentMaxActiveAttempts,
        attemptTtlMs: config.assessmentAttemptTtlMs,
        maxActiveDrafts: config.assessmentMaxActiveDrafts,
        draftTtlMs: config.assessmentDraftTtlMs,
      },
      limits: {
        maxRequestBodyBytes: config.maxRequestBodyBytes,
        maxInputBytes: config.providerConfig.maxInputBytes,
        maxOutputTokens: config.providerConfig.maxOutputTokens,
        requestTimeoutMs: config.providerConfig.requestTimeoutMs,
        maxRetries: config.providerConfig.maxRetries,
        maxAttemptsPerRequest: config.providerConfig.maxRetries + 1,
        rateLimitMaxRequests: config.rateLimitMaxRequests,
        globalRateLimitMaxRequests: config.globalRateLimitMaxRequests,
        rateLimitWindowMs: config.rateLimitWindowMs,
        rateLimitMaxBuckets: config.rateLimitMaxBuckets,
        maxConcurrentLiveRequests: config.maxConcurrentLiveRequests,
        maxKnowledgeBodyBytes: config.maxKnowledgeBodyBytes,
        knowledgeMaxPdfPages: config.knowledgeMaxPdfPages,
        knowledgeMaxRawExtractedChars: config.knowledgeMaxRawExtractedChars,
        knowledgeMaxExtractedChars: config.knowledgeMaxExtractedChars,
        knowledgeExtractionTimeoutMs: config.knowledgeExtractionTimeoutMs,
        knowledgeMaxConcurrentExtractions: config.knowledgeMaxConcurrentExtractions,
        knowledgeMaxDocumentsPerRequest: config.knowledgeMaxDocumentsPerRequest,
        knowledgeMaxChunksPerRequest: config.knowledgeMaxChunksPerRequest,
        assessmentMaxItemsPerRequest: config.assessmentMaxItemsPerRequest,
        assessmentMaxActiveAttempts: config.assessmentMaxActiveAttempts,
        assessmentAttemptTtlMs: config.assessmentAttemptTtlMs,
      },
      frameworkComponents: [
        {name: '@medforge/web', role: 'frontend-reference-app', status: 'prototype'},
        {name: '@medforge/api', role: 'http-service', status: 'sprint-3-assessment-enabled'},
        {name: '@medforge/schemas', role: 'runtime-contracts', status: 'implemented'},
        {name: '@medforge/core', role: 'deterministic-utilities', status: 'implemented'},
        {name: '@medforge/knowledge', role: 'deterministic-knowledge-engine', status: 'implemented'},
        {name: '@medforge/knowledge-server', role: 'server-only-document-ingestion', status: 'implemented'},
        {name: '@medforge/assessment', role: 'deterministic-assessment-engine', status: 'implemented'},
        {name: '@medforge/assessment-server', role: 'server-only-assessment-generation-and-store', status: 'implemented'},
        {name: '@medforge/providers', role: 'provider-abstraction', status: 'implemented'},
        {
          name: '@medforge/providers-server',
          role: 'server-only-provider-adapters',
          status: config.providerConfig.enableLiveAi ? 'live-enabled' : 'mock-default',
        },
      ],
      providers: {
        defaultProvider: config.providerConfig.defaultProvider,
        liveProvidersConfigured: liveConfiguredCount,
        mockProvider: {
          available: true,
          identity: registry.resolve('mock').identity,
          capabilities: registry.resolve('mock').capabilities,
        },
      },
    });
  });

  app.get('/api/v1/providers', (c) => {
    return c.json({
      status: 'prototype',
      educationalUseOnly: true,
      clinicallyValidated: false,
      liveAiEnabled: config.providerConfig.enableLiveAi,
      defaultProvider: config.providerConfig.defaultProvider,
      providers: describeProviderAvailability(config.providerConfig),
    });
  });

  app.post('/api/v1/ai/execute', async (c) => {
    if (!isSupportedJsonContentType(c.req.header('content-type'))) {
      const error = StructuredErrorSchema.parse({
        code: 'UNSUPPORTED_MEDIA_TYPE',
        message: 'Content-Type must be application/json (UTF-8).',
        category: 'validation',
        retryable: false,
      });
      return c.json({error}, 415);
    }

    const bodyResult = await readBoundedJsonBody(c.req.raw, config.maxRequestBodyBytes);
    if (!bodyResult.ok) {
      return c.json({error: bodyResult.error}, bodyResult.status);
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(bodyResult.text);
    } catch {
      const error = StructuredErrorSchema.parse({
        code: 'INVALID_JSON',
        message: 'Request body must be valid JSON.',
        category: 'validation',
        retryable: false,
      });
      return c.json({error}, 400);
    }

    const parsedRequest = AIProviderRequestSchema.safeParse(parsedJson);
    if (!parsedRequest.success) {
      const error = StructuredErrorSchema.parse({
        code: 'INVALID_AI_REQUEST',
        message: 'Request payload failed AIProviderRequest validation.',
        category: 'validation',
        retryable: false,
        details: {issueCount: parsedRequest.error.issues.length},
      });
      return c.json({error}, 400);
    }

    const request = parsedRequest.data;
    if (!config.allowedTasks.includes(request.task)) {
      const error = StructuredErrorSchema.parse({
        code: 'TASK_NOT_ALLOWED',
        message: `Task "${request.task}" is not enabled on this server.`,
        category: 'validation',
        retryable: false,
      });
      return c.json({error}, 403);
    }

    const targetProviderId = request.providerId ?? config.providerConfig.defaultProvider;
    const isKnownProvider = ['mock', 'anthropic', 'gemini', 'openai'].includes(targetProviderId);
    if (!isKnownProvider && !registry.has(targetProviderId)) {
      const error = StructuredErrorSchema.parse({
        code: 'PROVIDER_NOT_FOUND',
        message: `Provider "${targetProviderId}" is not recognized.`,
        category: 'validation',
        retryable: false,
      });
      return c.json({error}, 400);
    }

    const isLiveExecution = targetProviderId !== 'mock';
    let authenticatedToken: string | null = null;
    if (isLiveExecution) {
      if (!config.providerConfig.enableLiveAi) {
        const error = StructuredErrorSchema.parse({
          code: 'LIVE_AI_DISABLED',
          message: 'Live AI execution is disabled on this server (ENABLE_LIVE_AI=false).',
          category: 'configuration',
          retryable: false,
        });
        return c.json({error}, 403);
      }

      if (!config.authToken) {
        const error = StructuredErrorSchema.parse({
          code: 'LIVE_AUTH_NOT_CONFIGURED',
          message:
            'Live AI execution is blocked because AI_API_AUTH_TOKEN is not configured on the server.',
          category: 'configuration',
          retryable: false,
        });
        return c.json({error}, 403);
      }

      const rawAuth = c.req.header('authorization');
      if (!verifyBearerToken(rawAuth, config.authToken)) {
        const error = StructuredErrorSchema.parse({
          code: 'UNAUTHORIZED',
          message: 'Valid Bearer authentication is required for live AI execution.',
          category: 'authentication',
          retryable: false,
        });
        return c.json({error}, 401);
      }
      authenticatedToken = extractCanonicalBearerToken(rawAuth);
    }

    const nowMs = nowFn();
    const globalResult = globalRateLimiter.consume('global', nowMs);
    if (!globalResult.allowed) {
      c.header('Retry-After', String(globalResult.retryAfterSeconds));
      const error = StructuredErrorSchema.parse({
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Server global rate limit exceeded. Please wait before retrying.',
        category: 'rate_limit',
        retryable: true,
        retryAfterSeconds: globalResult.retryAfterSeconds,
        details: {scope: 'global'},
      });
      return c.json({error}, 429);
    }

    const bucketKey = deriveRateLimitBucketKey(authenticatedToken);
    const rateResult = rateLimiter.consume(bucketKey, nowMs);
    if (!rateResult.allowed) {
      c.header('Retry-After', String(rateResult.retryAfterSeconds));
      const error = StructuredErrorSchema.parse({
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Prototype rate limit exceeded. Please wait before retrying.',
        category: 'rate_limit',
        retryable: true,
        retryAfterSeconds: rateResult.retryAfterSeconds,
        details: {scope: 'identity'},
      });
      return c.json({error}, 429);
    }

    if (isLiveExecution && !liveConcurrencyLimiter.tryAcquire()) {
      const error = StructuredErrorSchema.parse({
        code: 'CONCURRENCY_LIMIT_EXCEEDED',
        message: 'Maximum concurrent live AI requests reached.',
        category: 'rate_limit',
        retryable: true,
        retryAfterSeconds: 1,
      });
      return c.json({error}, 429);
    }

    let slotReleased = false;
    const releaseSlotOnce = () => {
      if (isLiveExecution && !slotReleased) {
        slotReleased = true;
        liveConcurrencyLimiter.release();
      }
    };
    let handedOffToUpstream = false;

    try {
      const response = await orchestrator.execute(request, {
        signal: c.req.raw.signal,
        onUpstreamSettlement: (settled, alreadySettled) => {
          handedOffToUpstream = true;
          if (alreadySettled) {
            releaseSlotOnce();
          } else {
            void settled.finally(releaseSlotOnce);
          }
        },
      });
      return c.json(response, 200);
    } catch (err) {
      if (err instanceof ProviderError) {
        if (err.structured.retryAfterSeconds !== undefined) {
          c.header('Retry-After', String(Math.ceil(err.structured.retryAfterSeconds)));
        }
        return c.json({error: err.structured}, mapProviderErrorStatus(err));
      }
      const error = StructuredErrorSchema.parse({
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected error occurred during AI execution.',
        category: 'internal',
        retryable: false,
      });
      return c.json({error}, 500);
    } finally {
      if (!handedOffToUpstream) {
        releaseSlotOnce();
      }
    }
  });

  function enforceKnowledgeTrustBoundary(c: Context): {ok: true; bucketKey: string} | {ok: false; response: Response} {
    if (config.nodeEnv === 'production') {
      if (!config.authToken || !verifyBearerToken(c.req.header('authorization'), config.authToken)) {
        const error = StructuredErrorSchema.parse({
          code: 'KNOWLEDGE_ENDPOINT_RESTRICTED',
          message:
            'Document-processing endpoints are restricted to local development or authenticated production deployments with AI_API_AUTH_TOKEN.',
          category: 'authentication',
          retryable: false,
        });
        return {ok: false, response: c.json({error}, 403)};
      }
      return {
        ok: true,
        bucketKey: deriveRateLimitBucketKey(extractCanonicalBearerToken(c.req.header('authorization'))),
      };
    }

    return {ok: true, bucketKey: 'anonymous-local'};
  }

  async function readAndRateLimitJson(
    c: Context,
    maxBytes: number,
    explicitBucketKey?: string,
  ): Promise<{ok: true; json: unknown} | {ok: false; response: Response}> {
    if (!isSupportedJsonContentType(c.req.header('content-type'))) {
      const error = StructuredErrorSchema.parse({
        code: 'UNSUPPORTED_MEDIA_TYPE',
        message: 'Content-Type must be application/json (UTF-8).',
        category: 'validation',
        retryable: false,
      });
      return {ok: false, response: c.json({error}, 415)};
    }

    const nowMs = nowFn();
    const globalResult = globalRateLimiter.consume('global', nowMs);
    if (!globalResult.allowed) {
      c.header('Retry-After', String(globalResult.retryAfterSeconds));
      const error = StructuredErrorSchema.parse({
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Server global rate limit exceeded. Please wait before retrying.',
        category: 'rate_limit',
        retryable: true,
        retryAfterSeconds: globalResult.retryAfterSeconds,
        details: {scope: 'global'},
      });
      return {ok: false, response: c.json({error}, 429)};
    }

    const rateResult = rateLimiter.consume(explicitBucketKey ?? 'anonymous-local', nowMs);
    if (!rateResult.allowed) {
      c.header('Retry-After', String(rateResult.retryAfterSeconds));
      const error = StructuredErrorSchema.parse({
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Prototype rate limit exceeded. Please wait before retrying.',
        category: 'rate_limit',
        retryable: true,
        retryAfterSeconds: rateResult.retryAfterSeconds,
        details: {scope: 'identity'},
      });
      return {ok: false, response: c.json({error}, 429)};
    }

    const bodyResult = await readBoundedJsonBody(c.req.raw, maxBytes);
    if (!bodyResult.ok) {
      return {ok: false, response: c.json({error: bodyResult.error}, bodyResult.status)};
    }

    try {
      return {ok: true, json: JSON.parse(bodyResult.text) as unknown};
    } catch {
      const error = StructuredErrorSchema.parse({
        code: 'INVALID_JSON',
        message: 'Request body must be valid JSON.',
        category: 'validation',
        retryable: false,
      });
      return {ok: false, response: c.json({error}, 400)};
    }
  }

  app.post('/api/v1/knowledge/ingest', async (c) => {
    const boundary = enforceKnowledgeTrustBoundary(c);
    if (!boundary.ok) {
      return boundary.response;
    }

    const preflight = await readAndRateLimitJson(
      c,
      config.maxKnowledgeBodyBytes,
      boundary.bucketKey,
    );
    if (!preflight.ok) {
      return preflight.response;
    }

    const parsedBody = KnowledgeIngestBodySchema.safeParse(preflight.json);
    if (!parsedBody.success) {
      const error = StructuredErrorSchema.parse({
        code: 'INVALID_KNOWLEDGE_REQUEST',
        message: 'Request payload failed knowledge ingestion validation.',
        category: 'validation',
        retryable: false,
        details: {issueCount: parsedBody.error.issues.length},
      });
      return c.json({error}, 400);
    }

    const body = parsedBody.data;
    let buffer: Uint8Array;
    if (body.contentBase64 !== undefined) {
      const cleaned = body.contentBase64.replace(/\s+/g, '');
      if (!/^[A-Za-z0-9+/]*={0,2}$/.test(cleaned) || cleaned.length % 4 !== 0) {
        const error = StructuredErrorSchema.parse({
          code: 'INVALID_BASE64_PAYLOAD',
          message: 'contentBase64 must be valid base64-encoded document data.',
          category: 'validation',
          retryable: false,
        });
        return c.json({error}, 400);
      }
      buffer = new Uint8Array(Buffer.from(cleaned, 'base64'));
    } else {
      buffer = new TextEncoder().encode(body.contentText ?? '');
    }

    const ingestion = await ingestDocumentBuffer({
      buffer,
      fileName: body.fileName,
      declaredMimeType: body.mimeType,
      title: body.title,
      specialty: body.specialty,
      limits: {
        maxFileBytes: DEFAULT_INGESTION_LIMITS.maxFileBytes,
        maxPages: config.knowledgeMaxPdfPages,
        maxRawExtractedChars: config.knowledgeMaxRawExtractedChars,
        maxExtractedChars: config.knowledgeMaxExtractedChars,
        extractionTimeoutMs: config.knowledgeExtractionTimeoutMs,
        maxConcurrentExtractions: config.knowledgeMaxConcurrentExtractions,
      },
      normalizationOptions: {
        repairPdfLineBreakHyphens: body.repairPdfLineBreakHyphens === true,
      },
      chunkOptions: body.chunkOptions,
      signal: c.req.raw.signal,
      concurrencyLimiter: extractionConcurrencyLimiter,
    });

    if (ingestion.code === 'EXTRACTION_CONCURRENCY_LIMIT_EXCEEDED') {
      c.header('Retry-After', '1');
      return c.json({ingestion}, 429);
    }

    if (ingestion.status !== 'ok' || !ingestion.document) {
      return c.json({ingestion}, 422);
    }

    const knowledgeObject = buildDeterministicKnowledgeObject({
      document: ingestion.document,
      chunks: ingestion.chunks,
    });
    const validation = validateKnowledgeObject(
      knowledgeObject,
      [ingestion.document],
      ingestion.chunks,
    );

    return c.json({ingestion, knowledgeObject, validation}, 200);
  });

  app.post('/api/v1/knowledge/retrieve', async (c) => {
    const boundary = enforceKnowledgeTrustBoundary(c);
    if (!boundary.ok) {
      return boundary.response;
    }

    const preflight = await readAndRateLimitJson(
      c,
      config.maxKnowledgeBodyBytes,
      boundary.bucketKey,
    );
    if (!preflight.ok) {
      return preflight.response;
    }

    const parsedBody = KnowledgeRetrieveBodySchema.safeParse(preflight.json);
    if (!parsedBody.success) {
      const error = StructuredErrorSchema.parse({
        code: 'INVALID_RETRIEVAL_REQUEST',
        message: 'Request payload failed retrieval request validation.',
        category: 'validation',
        retryable: false,
        details: {issueCount: parsedBody.error.issues.length},
      });
      return c.json({error}, 400);
    }

    const data = parsedBody.data;
    if (
      data.documents.length > config.knowledgeMaxDocumentsPerRequest ||
      data.chunks.length > config.knowledgeMaxChunksPerRequest
    ) {
      const error = StructuredErrorSchema.parse({
        code: 'KNOWLEDGE_LIMIT_EXCEEDED',
        message: `Request exceeds server limits (${config.knowledgeMaxDocumentsPerRequest} docs, ${config.knowledgeMaxChunksPerRequest} chunks).`,
        category: 'validation',
        retryable: false,
      });
      return c.json({error}, 400);
    }

    try {
      const result = retrieveChunks(data.chunks, data.documents, {
        query: data.query,
        limit: data.limit,
        specialty: data.specialty,
        documentIds: data.documentIds,
      });
      return c.json(result, 200);
    } catch (err) {
      if (err instanceof SourceIntegrityError) {
        const error = StructuredErrorSchema.parse({
          code: 'SOURCE_INTEGRITY_ERROR',
          message: err.message,
          category: 'validation',
          retryable: false,
          details: {
            findingCount: err.findings.length,
            codes: err.findings.slice(0, 5).map((f) => f.code),
          },
        });
        return c.json({error}, 400);
      }
      throw err;
    }
  });

  app.post('/api/v1/knowledge/validate', async (c) => {
    const boundary = enforceKnowledgeTrustBoundary(c);
    if (!boundary.ok) {
      return boundary.response;
    }

    const preflight = await readAndRateLimitJson(
      c,
      config.maxKnowledgeBodyBytes,
      boundary.bucketKey,
    );
    if (!preflight.ok) {
      return preflight.response;
    }

    const parsedBody = KnowledgeValidateBodySchema.safeParse(preflight.json);
    if (!parsedBody.success) {
      const error = StructuredErrorSchema.parse({
        code: 'INVALID_VALIDATION_REQUEST',
        message: 'Request payload failed knowledge validation request schema.',
        category: 'validation',
        retryable: false,
        details: {issueCount: parsedBody.error.issues.length},
      });
      return c.json({error}, 400);
    }

    const data = parsedBody.data;
    if (
      data.documents.length > config.knowledgeMaxDocumentsPerRequest ||
      data.chunks.length > config.knowledgeMaxChunksPerRequest
    ) {
      const error = StructuredErrorSchema.parse({
        code: 'KNOWLEDGE_LIMIT_EXCEEDED',
        message: `Request exceeds server limits (${config.knowledgeMaxDocumentsPerRequest} docs, ${config.knowledgeMaxChunksPerRequest} chunks).`,
        category: 'validation',
        retryable: false,
      });
      return c.json({error}, 400);
    }

    const result = validateKnowledgeObject(data.knowledgeObject, data.documents, data.chunks);
    return c.json(result, 200);
  });

  app.post('/api/v1/knowledge/enrich', async (c) => {
    const boundary = enforceKnowledgeTrustBoundary(c);
    if (!boundary.ok) {
      return boundary.response;
    }

    if (!isSupportedJsonContentType(c.req.header('content-type'))) {
      const error = StructuredErrorSchema.parse({
        code: 'UNSUPPORTED_MEDIA_TYPE',
        message: 'Content-Type must be application/json (UTF-8).',
        category: 'validation',
        retryable: false,
      });
      return c.json({error}, 415);
    }

    const bodyResult = await readBoundedJsonBody(c.req.raw, config.maxKnowledgeBodyBytes);
    if (!bodyResult.ok) {
      return c.json({error: bodyResult.error}, bodyResult.status);
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(bodyResult.text);
    } catch {
      const error = StructuredErrorSchema.parse({
        code: 'INVALID_JSON',
        message: 'Request body must be valid JSON.',
        category: 'validation',
        retryable: false,
      });
      return c.json({error}, 400);
    }

    const parsedBody = KnowledgeEnrichBodySchema.safeParse(parsedJson);
    if (!parsedBody.success) {
      const error = StructuredErrorSchema.parse({
        code: 'INVALID_ENRICHMENT_REQUEST',
        message: 'Request payload failed knowledge enrichment schema validation.',
        category: 'validation',
        retryable: false,
        details: {issueCount: parsedBody.error.issues.length},
      });
      return c.json({error}, 400);
    }

    const data = parsedBody.data;
    if (data.chunks.length > config.knowledgeMaxChunksPerRequest) {
      const error = StructuredErrorSchema.parse({
        code: 'KNOWLEDGE_LIMIT_EXCEEDED',
        message: `Enrichment chunks exceed limit of ${config.knowledgeMaxChunksPerRequest} chunks.`,
        category: 'validation',
        retryable: false,
      });
      return c.json({error}, 400);
    }

    if (!config.allowedTasks.includes('knowledge-extraction')) {
      const error = StructuredErrorSchema.parse({
        code: 'TASK_NOT_ALLOWED',
        message: 'Task "knowledge-extraction" is not enabled on this server.',
        category: 'validation',
        retryable: false,
      });
      return c.json({error}, 403);
    }

    const targetProviderId = data.providerId ?? config.providerConfig.defaultProvider;
    const isKnownProvider = ['mock', 'anthropic', 'gemini', 'openai'].includes(targetProviderId);
    if (!isKnownProvider && !registry.has(targetProviderId)) {
      const error = StructuredErrorSchema.parse({
        code: 'PROVIDER_NOT_FOUND',
        message: `Provider "${targetProviderId}" is not recognized.`,
        category: 'validation',
        retryable: false,
      });
      return c.json({error}, 400);
    }

    const isLiveExecution = targetProviderId !== 'mock';
    let authenticatedToken: string | null = null;
    if (isLiveExecution) {
      if (!config.providerConfig.enableLiveAi) {
        const error = StructuredErrorSchema.parse({
          code: 'LIVE_AI_DISABLED',
          message: 'Live AI execution is disabled on this server (ENABLE_LIVE_AI=false).',
          category: 'configuration',
          retryable: false,
        });
        return c.json({error}, 403);
      }

      if (!config.authToken) {
        const error = StructuredErrorSchema.parse({
          code: 'LIVE_AUTH_NOT_CONFIGURED',
          message:
            'Live AI execution is blocked because AI_API_AUTH_TOKEN is not configured on the server.',
          category: 'configuration',
          retryable: false,
        });
        return c.json({error}, 403);
      }

      const rawAuth = c.req.header('authorization');
      if (!verifyBearerToken(rawAuth, config.authToken)) {
        const error = StructuredErrorSchema.parse({
          code: 'UNAUTHORIZED',
          message: 'Valid Bearer authentication is required for live AI enrichment.',
          category: 'authentication',
          retryable: false,
        });
        return c.json({error}, 401);
      }
      authenticatedToken = extractCanonicalBearerToken(rawAuth);
    }

    const nowMs = nowFn();
    const globalResult = globalRateLimiter.consume('global', nowMs);
    if (!globalResult.allowed) {
      c.header('Retry-After', String(globalResult.retryAfterSeconds));
      const error = StructuredErrorSchema.parse({
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Server global rate limit exceeded. Please wait before retrying.',
        category: 'rate_limit',
        retryable: true,
        retryAfterSeconds: globalResult.retryAfterSeconds,
        details: {scope: 'global'},
      });
      return c.json({error}, 429);
    }

    const bucketKey = isLiveExecution
      ? deriveRateLimitBucketKey(authenticatedToken)
      : boundary.bucketKey;
    const rateResult = rateLimiter.consume(bucketKey, nowMs);
    if (!rateResult.allowed) {
      c.header('Retry-After', String(rateResult.retryAfterSeconds));
      const error = StructuredErrorSchema.parse({
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Prototype rate limit exceeded. Please wait before retrying.',
        category: 'rate_limit',
        retryable: true,
        retryAfterSeconds: rateResult.retryAfterSeconds,
        details: {scope: 'identity'},
      });
      return c.json({error}, 429);
    }

    if (isLiveExecution && !liveConcurrencyLimiter.tryAcquire()) {
      const error = StructuredErrorSchema.parse({
        code: 'CONCURRENCY_LIMIT_EXCEEDED',
        message: 'Maximum concurrent live AI requests reached.',
        category: 'rate_limit',
        retryable: true,
        retryAfterSeconds: 1,
      });
      return c.json({error}, 429);
    }

    let slotReleased = false;
    const releaseSlotOnce = () => {
      if (isLiveExecution && !slotReleased) {
        slotReleased = true;
        liveConcurrencyLimiter.release();
      }
    };
    let handedOffToUpstream = false;

    try {
      const enrichment = await enrichKnowledgeWithOrchestrator({
        document: data.document,
        chunks: data.chunks,
        orchestrator,
        providerId: targetProviderId,
        maxTokens: data.maxTokens,
        signal: c.req.raw.signal,
        onUpstreamSettlement: (settled, alreadySettled) => {
          handedOffToUpstream = true;
          if (alreadySettled) {
            releaseSlotOnce();
          } else {
            void settled.finally(releaseSlotOnce);
          }
        },
      });
      return c.json(enrichment, 200);
    } catch (err) {
      if (err instanceof ProviderError) {
        if (err.structured.retryAfterSeconds !== undefined) {
          c.header('Retry-After', String(Math.ceil(err.structured.retryAfterSeconds)));
        }
        return c.json({error: err.structured}, mapProviderErrorStatus(err));
      }
      const error = StructuredErrorSchema.parse({
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected error occurred during knowledge enrichment.',
        category: 'internal',
        retryable: false,
      });
      return c.json({error}, 500);
    } finally {
      if (!handedOffToUpstream) {
        releaseSlotOnce();
      }
    }
  });

  app.post('/api/v1/assessment/validate', async (c) => {
    const boundary = enforceKnowledgeTrustBoundary(c);
    if (!boundary.ok) {
      return boundary.response;
    }

    const preflight = await readAndRateLimitJson(
      c,
      config.maxKnowledgeBodyBytes,
      boundary.bucketKey,
    );
    if (!preflight.ok) {
      return preflight.response;
    }

    const parsedBody = AssessmentValidateBodySchema.safeParse(preflight.json);
    if (!parsedBody.success) {
      const error = StructuredErrorSchema.parse({
        code: 'INVALID_ASSESSMENT_VALIDATION_REQUEST',
        message: 'Request payload failed assessment validation request schema.',
        category: 'validation',
        retryable: false,
        details: {issueCount: parsedBody.error.issues.length},
      });
      return c.json({error}, 400);
    }

    const data = parsedBody.data;
    if (
      (data.documents?.length ?? 0) > config.knowledgeMaxDocumentsPerRequest ||
      (data.chunks?.length ?? 0) > config.knowledgeMaxChunksPerRequest
    ) {
      const error = StructuredErrorSchema.parse({
        code: 'KNOWLEDGE_LIMIT_EXCEEDED',
        message: `Request exceeds server limits (${config.knowledgeMaxDocumentsPerRequest} docs, ${config.knowledgeMaxChunksPerRequest} chunks).`,
        category: 'validation',
        retryable: false,
      });
      return c.json({error}, 400);
    }

    const result = validateAssessmentItem(data.item, {
      documents: data.documents,
      chunks: data.chunks,
      requireVerifiedEvidence: data.requireVerifiedEvidence,
    });
    return c.json(result, 200);
  });

  app.post('/api/v1/assessment/blueprint', async (c) => {
    const boundary = enforceKnowledgeTrustBoundary(c);
    if (!boundary.ok) {
      return boundary.response;
    }

    const preflight = await readAndRateLimitJson(
      c,
      config.maxKnowledgeBodyBytes,
      boundary.bucketKey,
    );
    if (!preflight.ok) {
      return preflight.response;
    }

    const parsedBody = AssessmentBlueprintBodySchema.safeParse(preflight.json);
    if (!parsedBody.success) {
      const error = StructuredErrorSchema.parse({
        code: 'INVALID_BLUEPRINT_REQUEST',
        message: 'Request payload failed assessment blueprint assembly schema.',
        category: 'validation',
        retryable: false,
        details: {issueCount: parsedBody.error.issues.length},
      });
      return c.json({error}, 400);
    }

    const data = parsedBody.data;
    if (data.items.length > config.assessmentMaxItemsPerRequest) {
      const error = StructuredErrorSchema.parse({
        code: 'ASSESSMENT_ITEM_LIMIT_EXCEEDED',
        message: `Blueprint assembly request exceeds server item limit (${config.assessmentMaxItemsPerRequest}).`,
        category: 'validation',
        retryable: false,
      });
      return c.json({error}, 400);
    }

    const assembled = assembleAssessmentFromBlueprint(data.items, data.blueprint, {
      seed: data.seed,
    });
    return c.json(assembled, 200);
  });

  app.post('/api/v1/assessment/generate', async (c) => {
    const boundary = enforceKnowledgeTrustBoundary(c);
    if (!boundary.ok) {
      return boundary.response;
    }

    const preflight = await readAndRateLimitJson(
      c,
      config.maxKnowledgeBodyBytes,
      boundary.bucketKey,
    );
    if (!preflight.ok) {
      return preflight.response;
    }

    const parsedBody = AssessmentGenerateBodySchema.safeParse(preflight.json);
    if (!parsedBody.success) {
      const error = StructuredErrorSchema.parse({
        code: 'INVALID_ASSESSMENT_GENERATION_REQUEST',
        message: 'Request payload failed assessment generation schema validation.',
        category: 'validation',
        retryable: false,
        details: {issueCount: parsedBody.error.issues.length},
      });
      return c.json({error}, 400);
    }

    const data = parsedBody.data;
    if (data.chunks.length > config.knowledgeMaxChunksPerRequest) {
      const error = StructuredErrorSchema.parse({
        code: 'KNOWLEDGE_LIMIT_EXCEEDED',
        message: `Assessment generation chunks exceed limit of ${config.knowledgeMaxChunksPerRequest} chunks.`,
        category: 'validation',
        retryable: false,
      });
      return c.json({error}, 400);
    }

    const requiredTask =
      data.request.itemType === 'mcq'
        ? 'assessment-mcq-generation'
        : data.request.itemType === 'seq'
          ? 'assessment-seq-generation'
          : 'assessment-osce-generation';

    if (!config.allowedTasks.includes(requiredTask)) {
      const error = StructuredErrorSchema.parse({
        code: 'TASK_NOT_ALLOWED',
        message: `Task "${requiredTask}" is not enabled on this server.`,
        category: 'validation',
        retryable: false,
      });
      return c.json({error}, 403);
    }

    const targetProviderId = data.request.providerId ?? config.providerConfig.defaultProvider;
    const isKnownProvider = ['mock', 'anthropic', 'gemini', 'openai'].includes(targetProviderId);
    if (!isKnownProvider && !registry.has(targetProviderId)) {
      const error = StructuredErrorSchema.parse({
        code: 'PROVIDER_NOT_FOUND',
        message: `Provider "${targetProviderId}" is not recognized.`,
        category: 'validation',
        retryable: false,
      });
      return c.json({error}, 400);
    }

    const isLiveExecution = targetProviderId !== 'mock';
    if (isLiveExecution) {
      if (!config.providerConfig.enableLiveAi) {
        const error = StructuredErrorSchema.parse({
          code: 'LIVE_AI_DISABLED',
          message: 'Live AI execution is disabled on this server (ENABLE_LIVE_AI=false).',
          category: 'configuration',
          retryable: false,
        });
        return c.json({error}, 403);
      }

      if (!config.authToken) {
        const error = StructuredErrorSchema.parse({
          code: 'LIVE_AUTH_NOT_CONFIGURED',
          message:
            'Live AI execution is blocked because AI_API_AUTH_TOKEN is not configured on the server.',
          category: 'configuration',
          retryable: false,
        });
        return c.json({error}, 403);
      }

      const rawAuth = c.req.header('authorization');
      if (!verifyBearerToken(rawAuth, config.authToken)) {
        const error = StructuredErrorSchema.parse({
          code: 'UNAUTHORIZED',
          message: 'Valid Bearer authentication is required for live AI assessment generation.',
          category: 'authentication',
          retryable: false,
        });
        return c.json({error}, 401);
      }
    }

    // Enforce author authorization BEFORE live/expensive AI generation where required:
    // - Privileged administered generation (live/billable or custom server policy) fails closed
    //   when ASSESSMENT_AUTHOR_TOKEN is unset and requires X-Author-Token.
    // - Authoring mode requires X-Author-Token whenever ASSESSMENT_AUTHOR_TOKEN is configured
    //   (or in production), while preserving credential-free open local mock self-study in dev.
    const authorHeader = c.req.header('x-author-token')
      ? `Bearer ${c.req.header('x-author-token')}`
      : undefined;
    const isPrivilegedAdministeredGeneration =
      data.mode === 'administered' && (isLiveExecution || data.policy !== undefined);
    const requiresAuthorAuth =
      isPrivilegedAdministeredGeneration ||
      (data.mode === 'authoring' &&
        (Boolean(config.assessmentAuthorToken) || config.nodeEnv === 'production'));

    if (requiresAuthorAuth) {
      if (!config.assessmentAuthorToken) {
        const error = StructuredErrorSchema.parse({
          code: 'AUTHOR_AUTHORIZATION_NOT_CONFIGURED',
          message:
            'Privileged assessment authoring is disabled because ASSESSMENT_AUTHOR_TOKEN is not configured on the server.',
          category: 'configuration',
          retryable: false,
        });
        return c.json({error}, 403);
      }
      if (!verifyBearerToken(authorHeader, config.assessmentAuthorToken)) {
        const error = StructuredErrorSchema.parse({
          code: 'AUTHOR_AUTHORIZATION_REQUIRED',
          message:
            'Valid X-Author-Token authorization is required before executing privileged assessment generation.',
          category: 'authentication',
          retryable: false,
        });
        return c.json({error}, 403);
      }
    }

    if (isLiveExecution && !liveConcurrencyLimiter.tryAcquire()) {
      const error = StructuredErrorSchema.parse({
        code: 'CONCURRENCY_LIMIT_EXCEEDED',
        message: 'Maximum concurrent live AI requests reached.',
        category: 'rate_limit',
        retryable: true,
        retryAfterSeconds: 1,
      });
      return c.json({error}, 429);
    }

    let slotReleased = false;
    const releaseSlotOnce = () => {
      if (isLiveExecution && !slotReleased) {
        slotReleased = true;
        liveConcurrencyLimiter.release();
      }
    };
    let handedOffToUpstream = false;

    try {
      const generated = await generateAssessmentWithOrchestrator({
        document: data.document,
        chunks: data.chunks,
        knowledgeObjects: data.knowledgeObjects,
        request: {
          ...data.request,
          providerId: targetProviderId,
        },
        orchestrator,
        maxTokens: data.maxTokens,
        signal: c.req.raw.signal,
        onUpstreamSettlement: (settled, alreadySettled) => {
          handedOffToUpstream = true;
          if (alreadySettled) {
            releaseSlotOnce();
          } else {
            void settled.finally(releaseSlotOnce);
          }
        },
      });

      if (data.mode === 'authoring') {
        return c.json(
          {
            ...generated,
            mode: 'authoring',
            authorizationScope: config.assessmentAuthorToken
              ? 'authorized-authoring'
              : 'open-local-self-study',
            securityDisclosure: AUTHORING_SECURITY_DISCLOSURE,
          },
          200,
        );
      }

      // Administered mode (default): retain complete generated items server-side
      // and return only opaque draftId, ownership token, and stripped learner previews.
      if (generated.status !== 'ok' || generated.items.length === 0) {
        const {items: _omitted, ...safeResult} = generated;
        return c.json(
          {
            ...safeResult,
            mode: 'administered',
            answerKeysRetainedServerSide: true,
            learnerPreviewItems: [],
          },
          200,
        );
      }

      const stored = draftStore.storeDraft({
        title:
          data.title ??
          `${data.request.specialty} ${data.request.itemType.toUpperCase()} Assessment`,
        items: generated.items,
        policy: data.policy,
      });
      const {items: _strippedItems, ...safeResult} = generated;
      return c.json(
        {
          ...safeResult,
          mode: 'administered',
          authorizationScope: isPrivilegedAdministeredGeneration
            ? 'privileged-administered'
            : 'local-demo-mock-only',
          answerKeysRetainedServerSide: true,
          draftId: stored.draftId,
          draftAccessToken: stored.draftAccessToken,
          policy: stored.policy,
          expiresAt: stored.expiresAt,
          learnerPreviewItems: stored.learnerPreviewItems,
        },
        200,
      );
    } catch (err) {
      if (err instanceof ProviderError) {
        if (err.structured.retryAfterSeconds !== undefined) {
          c.header('Retry-After', String(Math.ceil(err.structured.retryAfterSeconds)));
        }
        return c.json({error: err.structured}, mapProviderErrorStatus(err));
      }
      const error = StructuredErrorSchema.parse({
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected error occurred during assessment generation.',
        category: 'internal',
        retryable: false,
      });
      return c.json({error}, 500);
    } finally {
      if (!handedOffToUpstream) {
        releaseSlotOnce();
      }
    }
  });

  app.post('/api/v1/assessment/drafts', async (c) => {
    const boundary = enforceKnowledgeTrustBoundary(c);
    if (!boundary.ok) {
      return boundary.response;
    }

    // Registering authoritative administered drafts is a privileged operation:
    // ALWAYS fail closed when ASSESSMENT_AUTHOR_TOKEN is not configured.
    if (!config.assessmentAuthorToken) {
      const error = StructuredErrorSchema.parse({
        code: 'AUTHOR_AUTHORIZATION_NOT_CONFIGURED',
        message:
          'Authoritative assessment draft registration is disabled because ASSESSMENT_AUTHOR_TOKEN is not configured on the server.',
        category: 'configuration',
        retryable: false,
      });
      return c.json({error}, 403);
    }

    const authorHeader = c.req.header('x-author-token')
      ? `Bearer ${c.req.header('x-author-token')}`
      : undefined;
    if (!verifyBearerToken(authorHeader, config.assessmentAuthorToken)) {
      const error = StructuredErrorSchema.parse({
        code: 'AUTHOR_AUTHORIZATION_REQUIRED',
        message:
          'Valid X-Author-Token authorization is required to register authoritative server-held assessment drafts.',
        category: 'authentication',
        retryable: false,
      });
      return c.json({error}, 403);
    }

    const preflight = await readAndRateLimitJson(
      c,
      config.maxKnowledgeBodyBytes,
      boundary.bucketKey,
    );
    if (!preflight.ok) {
      return preflight.response;
    }

    const parsedBody = AssessmentDraftCreateBodySchema.safeParse(preflight.json);
    if (!parsedBody.success) {
      const error = StructuredErrorSchema.parse({
        code: 'INVALID_DRAFT_REQUEST',
        message:
          parsedBody.error.issues[0]?.message ??
          'Request payload failed assessment draft registration schema.',
        category: 'validation',
        retryable: false,
        details: {issueCount: parsedBody.error.issues.length},
      });
      return c.json({error}, 400);
    }

    if (parsedBody.data.items.length > config.assessmentMaxItemsPerRequest) {
      const error = StructuredErrorSchema.parse({
        code: 'ASSESSMENT_ITEM_LIMIT_EXCEEDED',
        message: `Draft exceeds server item limit (${config.assessmentMaxItemsPerRequest}).`,
        category: 'validation',
        retryable: false,
      });
      return c.json({error}, 400);
    }

    try {
      const stored = draftStore.storeDraft({
        title: parsedBody.data.title,
        items: parsedBody.data.items,
        policy: parsedBody.data.policy,
        permittedWorkflow: parsedBody.data.permittedWorkflow,
      });
      return c.json(stored, 201);
    } catch (err) {
      if (err instanceof ProviderError) {
        return c.json({error: err.structured}, mapProviderErrorStatus(err));
      }
      throw err;
    }
  });

  app.post('/api/v1/assessment/drafts/:id/authorizations', async (c) => {
    const boundary = enforceKnowledgeTrustBoundary(c);
    if (!boundary.ok) {
      return boundary.response;
    }

    if (!config.assessmentAuthorToken) {
      const error = StructuredErrorSchema.parse({
        code: 'AUTHOR_AUTHORIZATION_NOT_CONFIGURED',
        message:
          'Issuing additional attempt authorizations is disabled because ASSESSMENT_AUTHOR_TOKEN is not configured on the server.',
        category: 'configuration',
        retryable: false,
      });
      return c.json({error}, 403);
    }

    const authorToken = c.req.header('x-author-token') ?? undefined;
    const preflight = await readAndRateLimitJson(
      c,
      config.maxRequestBodyBytes,
      boundary.bucketKey,
    );
    if (!preflight.ok) {
      return preflight.response;
    }

    const parsedBody = AssessmentDraftAuthorizationBodySchema.safeParse(preflight.json ?? {});
    if (!parsedBody.success) {
      const error = StructuredErrorSchema.parse({
        code: 'INVALID_AUTHORIZATION_REQUEST',
        message: 'Request payload failed draft authorization schema.',
        category: 'validation',
        retryable: false,
        details: {issueCount: parsedBody.error.issues.length},
      });
      return c.json({error}, 400);
    }

    try {
      const issued = draftStore.issueAttemptAuthorization(
        c.req.param('id'),
        authorToken,
        {ttlMs: parsedBody.data.ttlMs},
      );
      return c.json(issued, 201);
    } catch (err) {
      if (err instanceof ProviderError) {
        return c.json({error: err.structured}, mapProviderErrorStatus(err));
      }
      throw err;
    }
  });

  app.post('/api/v1/assessment/attempts', async (c) => {
    const boundary = enforceKnowledgeTrustBoundary(c);
    if (!boundary.ok) {
      return boundary.response;
    }

    const preflight = await readAndRateLimitJson(
      c,
      config.maxKnowledgeBodyBytes,
      boundary.bucketKey,
    );
    if (!preflight.ok) {
      return preflight.response;
    }

    const parsedBody = AssessmentAttemptCreateBodySchema.safeParse(preflight.json);
    if (!parsedBody.success) {
      const error = StructuredErrorSchema.parse({
        code: 'INVALID_ATTEMPT_REQUEST',
        message:
          parsedBody.error.issues[0]?.message ??
          'Request payload failed assessment attempt creation schema.',
        category: 'validation',
        retryable: false,
        details: {issueCount: parsedBody.error.issues.length},
      });
      return c.json({error}, 400);
    }

    const data = parsedBody.data;
    try {
      let created;

      if (data.mode === 'administered') {
        // Learner attempt creation strictly uses learner-held X-Draft-Token (not X-Author-Token),
        // keeping administrative operations explicitly distinguished from learner operations.
        const draftToken = c.req.header('x-draft-token') ?? undefined;

        // Atomically validate workflow binding + single-use/multi-use authorization and create
        // attempt using immutable server-held draft policies. Failed creation never consumes token.
        created = draftStore.consumeAuthorizationForAttempt(
          data.draftId!,
          draftToken,
          (resolved) => {
            if (resolved.items.length > config.assessmentMaxItemsPerRequest) {
              throw new ProviderError({
                code: 'ASSESSMENT_ITEM_LIMIT_EXCEEDED',
                message: `Attempt exceeds server item limit (${config.assessmentMaxItemsPerRequest}).`,
                category: 'validation',
                retryable: false,
              });
            }
            return attemptStore.createAttempt({
              title: data.title ?? resolved.title,
              items: resolved.items,
              mode: 'administered',
              negativeMarking: resolved.policy.negativeMarking,
              releaseExplanationsOnSubmit: resolved.policy.releaseExplanationsOnSubmit,
              releaseCorrectnessOnSubmit: resolved.policy.releaseCorrectnessOnSubmit,
              releaseAggregateScoreWhenCorrectnessWithheld:
                resolved.policy.releaseAggregateScoreWhenCorrectnessWithheld,
              allowOsceGlobalRatingOverride: resolved.policy.allowOsceGlobalRatingOverride,
            });
          },
          {requiredWorkflow: 'administered', allowAuthorToken: false},
        );
      } else {
        // Explicit practice mode: unrestricted repetition using separate practice items OR
        // practice-specific drafts. Administered draft tokens are strictly rejected server-side.
        let practiceItems;
        let practiceTitle = data.title;
        if (data.draftId) {
          const draftToken = c.req.header('x-draft-token') ?? undefined;
          const resolved = draftStore.resolveDraftItems(data.draftId, draftToken, {
            requiredWorkflow: 'practice',
            allowAuthorToken: false,
          });
          practiceItems = resolved.items;
          practiceTitle = data.title ?? resolved.title;
        } else {
          practiceItems = data.items!;
        }

        if (practiceItems.length > config.assessmentMaxItemsPerRequest) {
          const error = StructuredErrorSchema.parse({
            code: 'ASSESSMENT_ITEM_LIMIT_EXCEEDED',
            message: `Attempt exceeds server item limit (${config.assessmentMaxItemsPerRequest}).`,
            category: 'validation',
            retryable: false,
          });
          return c.json({error}, 400);
        }

        created = attemptStore.createAttempt({
          title: practiceTitle,
          items: practiceItems,
          mode: 'practice',
          releaseExplanationsOnSubmit: data.releaseExplanationsOnSubmit,
          releaseCorrectnessOnSubmit: data.releaseCorrectnessOnSubmit,
          releaseAggregateScoreWhenCorrectnessWithheld:
            data.releaseAggregateScoreWhenCorrectnessWithheld,
          allowOsceGlobalRatingOverride: data.allowOsceGlobalRatingOverride,
          negativeMarking: data.negativeMarking,
        });
      }

      return c.json(
        {
          ...created,
          ...(data.draftId ? {draftId: data.draftId} : {}),
          ...(data.mode === 'practice'
            ? {securityDisclosure: AUTHORING_SECURITY_DISCLOSURE}
            : {}),
        },
        201,
      );
    } catch (err) {
      if (err instanceof ProviderError) {
        return c.json({error: err.structured}, mapProviderErrorStatus(err));
      }
      throw err;
    }
  });

  app.post('/api/v1/assessment/attempts/:id/submit', async (c) => {
    const boundary = enforceKnowledgeTrustBoundary(c);
    if (!boundary.ok) {
      return boundary.response;
    }

    const preflight = await readAndRateLimitJson(
      c,
      config.maxRequestBodyBytes,
      boundary.bucketKey,
    );
    if (!preflight.ok) {
      return preflight.response;
    }

    const parsedBody = AssessmentAttemptSubmitBodySchema.safeParse(preflight.json);
    if (!parsedBody.success) {
      const error = StructuredErrorSchema.parse({
        code: 'INVALID_ATTEMPT_SUBMISSION',
        message: 'Request payload failed assessment response submission schema.',
        category: 'validation',
        retryable: false,
        details: {issueCount: parsedBody.error.issues.length},
      });
      return c.json({error}, 400);
    }

    const attemptId = c.req.param('id');
    const learnerToken =
      c.req.header('x-attempt-token') ??
      extractCanonicalBearerToken(c.req.header('authorization')) ??
      undefined;

    try {
      const result = attemptStore.submitAttempt(attemptId, learnerToken, parsedBody.data.responses);
      return c.json(result, 200);
    } catch (err) {
      if (err instanceof ProviderError) {
        return c.json({error: err.structured}, mapProviderErrorStatus(err));
      }
      throw err;
    }
  });

  app.post('/api/v1/assessment/attempts/:id/evaluate', async (c) => {
    const boundary = enforceKnowledgeTrustBoundary(c);
    if (!boundary.ok) {
      return boundary.response;
    }

    if (!config.assessmentExaminerToken) {
      const error = StructuredErrorSchema.parse({
        code: 'EXAMINER_AUTHORIZATION_NOT_CONFIGURED',
        message:
          'Examiner authorization is not configured on this server (set ASSESSMENT_EXAMINER_TOKEN).',
        category: 'authentication',
        retryable: false,
      });
      return c.json({error}, 403);
    }

    const preflight = await readAndRateLimitJson(
      c,
      config.maxRequestBodyBytes,
      boundary.bucketKey,
    );
    if (!preflight.ok) {
      return preflight.response;
    }

    const parsedBody = AssessmentAttemptEvaluateBodySchema.safeParse(preflight.json);
    if (!parsedBody.success) {
      const error = StructuredErrorSchema.parse({
        code: 'INVALID_MANUAL_EVALUATION',
        message: 'Request payload failed manual evaluation schema.',
        category: 'validation',
        retryable: false,
        details: {issueCount: parsedBody.error.issues.length},
      });
      return c.json({error}, 400);
    }

    const attemptId = c.req.param('id');
    // Examiner endpoints strictly read X-Examiner-Token (never accepting learner X-Attempt-Token)
    const examinerToken = c.req.header('x-examiner-token') ?? undefined;

    try {
      const result = attemptStore.evaluateAttempt(
        attemptId,
        examinerToken,
        parsedBody.data.evaluations,
      );
      return c.json(result, 200);
    } catch (err) {
      if (err instanceof ProviderError) {
        return c.json({error: err.structured}, mapProviderErrorStatus(err));
      }
      throw err;
    }
  });

  app.get('/api/v1/assessment/attempts/:id/results', (c) => {
    const boundary = enforceKnowledgeTrustBoundary(c);
    if (!boundary.ok) {
      return boundary.response;
    }

    const nowMs = nowFn();
    const globalResult = globalRateLimiter.consume('global', nowMs);
    if (!globalResult.allowed) {
      c.header('Retry-After', String(globalResult.retryAfterSeconds));
      const error = StructuredErrorSchema.parse({
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Server global rate limit exceeded. Please wait before retrying.',
        category: 'rate_limit',
        retryable: true,
        retryAfterSeconds: globalResult.retryAfterSeconds,
        details: {scope: 'global'},
      });
      return c.json({error}, 429);
    }

    const rateResult = rateLimiter.consume(boundary.bucketKey, nowMs);
    if (!rateResult.allowed) {
      c.header('Retry-After', String(rateResult.retryAfterSeconds));
      const error = StructuredErrorSchema.parse({
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Prototype rate limit exceeded. Please wait before retrying.',
        category: 'rate_limit',
        retryable: true,
        retryAfterSeconds: rateResult.retryAfterSeconds,
        details: {scope: 'identity'},
      });
      return c.json({error}, 429);
    }

    const attemptId = c.req.param('id');
    const requestedView = c.req.query('view');
    const examinerToken = c.req.header('x-examiner-token');
    const wantsExaminerView = requestedView === 'examiner' || examinerToken !== undefined;
    const role = wantsExaminerView ? ('examiner' as const) : ('learner' as const);
    const token = wantsExaminerView
      ? (examinerToken ?? undefined)
      : (c.req.header('x-attempt-token') ??
        extractCanonicalBearerToken(c.req.header('authorization')) ??
        undefined);

    try {
      const results = attemptStore.getResults(attemptId, token, role);
      return c.json(results, 200);
    } catch (err) {
      if (err instanceof ProviderError) {
        return c.json({error: err.structured}, mapProviderErrorStatus(err));
      }
      throw err;
    }
  });

  // -------------------------------------------------------------------------
  // Sprint 4: Adaptive Learning & Learner Intelligence Endpoints
  // -------------------------------------------------------------------------

  const consumeAdaptiveReadRateLimit = (c: Context, bucketKey: string) => {
    const nowMs = nowFn();
    const globalResult = globalRateLimiter.consume('global', nowMs);
    if (!globalResult.allowed) {
      c.header('Retry-After', String(globalResult.retryAfterSeconds));
      const error = StructuredErrorSchema.parse({
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Server global rate limit exceeded. Please wait before retrying.',
        category: 'rate_limit',
        retryable: true,
        retryAfterSeconds: globalResult.retryAfterSeconds,
        details: {scope: 'global'},
      });
      return c.json({error}, 429);
    }
    const rateResult = rateLimiter.consume(bucketKey, nowMs);
    if (!rateResult.allowed) {
      c.header('Retry-After', String(rateResult.retryAfterSeconds));
      const error = StructuredErrorSchema.parse({
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Prototype rate limit exceeded. Please wait before retrying.',
        category: 'rate_limit',
        retryable: true,
        retryAfterSeconds: rateResult.retryAfterSeconds,
        details: {scope: 'identity'},
      });
      return c.json({error}, 429);
    }
    return null;
  };

  app.post('/api/v1/adaptive/learners', async (c) => {
    const boundary = enforceKnowledgeTrustBoundary(c);
    if (!boundary.ok) return boundary.response;

    const preflight = await readAndRateLimitJson(
      c,
      config.maxRequestBodyBytes,
      boundary.bucketKey,
    );
    if (!preflight.ok) return preflight.response;

    const parsedBody = AdaptiveLearnerCreateBodySchema.safeParse(preflight.json ?? {});
    if (!parsedBody.success) {
      const error = StructuredErrorSchema.parse({
        code: 'INVALID_LEARNER_REQUEST',
        message: 'Request payload failed adaptive learner creation schema.',
        category: 'validation',
        retryable: false,
        details: {issueCount: parsedBody.error.issues.length},
      });
      return c.json({error}, 400);
    }

    try {
      const created = learnerStore.createLearner(parsedBody.data);
      return c.json(created, 201);
    } catch (err) {
      if (err instanceof ProviderError) {
        return c.json({error: err.structured}, mapProviderErrorStatus(err));
      }
      throw err;
    }
  });

  app.get('/api/v1/adaptive/learners/:id/state', (c) => {
    const boundary = enforceKnowledgeTrustBoundary(c);
    if (!boundary.ok) return boundary.response;
    const rateLimitRes = consumeAdaptiveReadRateLimit(c, boundary.bucketKey);
    if (rateLimitRes) return rateLimitRes;

    const learnerToken = c.req.header('x-learner-token') ?? undefined;
    try {
      const result = learnerStore.getState(c.req.param('id'), learnerToken);
      return c.json(result, 200);
    } catch (err) {
      if (err instanceof ProviderError) {
        return c.json({error: err.structured}, mapProviderErrorStatus(err));
      }
      throw err;
    }
  });

  app.post('/api/v1/adaptive/learners/:id/assessment-evidence', async (c) => {
    const boundary = enforceKnowledgeTrustBoundary(c);
    if (!boundary.ok) return boundary.response;

    const preflight = await readAndRateLimitJson(
      c,
      config.maxRequestBodyBytes,
      boundary.bucketKey,
    );
    if (!preflight.ok) return preflight.response;

    // Strictly accepts ONLY { attemptId } — rejects forged client scores or raw attempt payloads
    const parsedBody = AdaptiveAssessmentEvidenceBodySchema.safeParse(preflight.json);
    if (!parsedBody.success) {
      const error = StructuredErrorSchema.parse({
        code: 'INVALID_ASSESSMENT_EVIDENCE_REQUEST',
        message:
          'Assessment evidence ingestion accepts only { attemptId } and resolves trusted scores strictly server-side.',
        category: 'validation',
        retryable: false,
        details: {issueCount: parsedBody.error.issues.length},
      });
      return c.json({error}, 400);
    }

    const learnerToken = c.req.header('x-learner-token') ?? undefined;
    const attemptToken = c.req.header('x-attempt-token') ?? undefined;

    try {
      // Verify learner ownership of BOTH the learner record and the assessment attempt
      learnerStore.getState(c.req.param('id'), learnerToken);
      const trusted = attemptStore.getTrustedAttemptForLearner(
        parsedBody.data.attemptId,
        attemptToken,
      );
      const result = learnerStore.ingestTrustedAssessmentAttempt(
        c.req.param('id'),
        learnerToken,
        {
          attempt: trusted.attempt,
          assessmentMode: trusted.mode,
          ownerLearnerId: trusted.ownerLearnerId,
          attemptExpiresAtMs: trusted.expiresAtMs,
        },
      );
      return c.json(result, 200);
    } catch (err) {
      if (err instanceof ProviderError) {
        return c.json({error: err.structured}, mapProviderErrorStatus(err));
      }
      throw err;
    }
  });

  app.post('/api/v1/adaptive/learners/:id/events', async (c) => {
    const boundary = enforceKnowledgeTrustBoundary(c);
    if (!boundary.ok) return boundary.response;

    const preflight = await readAndRateLimitJson(
      c,
      config.maxRequestBodyBytes,
      boundary.bucketKey,
    );
    if (!preflight.ok) return preflight.response;

    const parsedBody = AdaptiveStudyEventBodySchema.safeParse(preflight.json);
    if (!parsedBody.success) {
      const error = StructuredErrorSchema.parse({
        code: 'INVALID_STUDY_EVENT_REQUEST',
        message: 'Request payload failed passive study event schema.',
        category: 'validation',
        retryable: false,
        details: {issueCount: parsedBody.error.issues.length},
      });
      return c.json({error}, 400);
    }

    const learnerToken = c.req.header('x-learner-token') ?? undefined;
    try {
      const result = learnerStore.recordStudyEvent(c.req.param('id'), learnerToken, parsedBody.data);
      return c.json(result, 200);
    } catch (err) {
      if (err instanceof ProviderError) {
        return c.json({error: err.structured}, mapProviderErrorStatus(err));
      }
      throw err;
    }
  });

  app.post('/api/v1/adaptive/learners/:id/import', async (c) => {
    const boundary = enforceKnowledgeTrustBoundary(c);
    if (!boundary.ok) return boundary.response;

    const preflight = await readAndRateLimitJson(
      c,
      config.maxRequestBodyBytes,
      boundary.bucketKey,
    );
    if (!preflight.ok) return preflight.response;

    const parsedBody = AdaptiveImportHistoryBodySchema.safeParse(preflight.json);
    if (!parsedBody.success) {
      const error = StructuredErrorSchema.parse({
        code: 'INVALID_LEARNING_HISTORY',
        message: 'Request payload failed learning history import schema.',
        category: 'validation',
        retryable: false,
        details: {issueCount: parsedBody.error.issues.length},
      });
      return c.json({error}, 400);
    }

    const learnerToken = c.req.header('x-learner-token') ?? undefined;
    try {
      const state = learnerStore.importPracticeHistory(
        c.req.param('id'),
        learnerToken,
        parsedBody.data.history,
        {confirmOverwriteAuthoritative: parsedBody.data.confirmOverwriteAuthoritative},
      );
      return c.json({state}, 200);
    } catch (err) {
      if (err instanceof ProviderError) {
        return c.json({error: err.structured}, mapProviderErrorStatus(err));
      }
      throw err;
    }
  });

  app.post('/api/v1/adaptive/learners/:id/reviews', async (c) => {
    const boundary = enforceKnowledgeTrustBoundary(c);
    if (!boundary.ok) return boundary.response;

    const preflight = await readAndRateLimitJson(
      c,
      config.maxRequestBodyBytes,
      boundary.bucketKey,
    );
    if (!preflight.ok) return preflight.response;

    const parsedBody = AdaptiveReviewRecordBodySchema.safeParse(preflight.json);
    if (!parsedBody.success) {
      const error = StructuredErrorSchema.parse({
        code: 'INVALID_REVIEW_REQUEST',
        message: 'Request payload failed spaced-repetition review event schema.',
        category: 'validation',
        retryable: false,
        details: {issueCount: parsedBody.error.issues.length},
      });
      return c.json({error}, 400);
    }

    const learnerToken = c.req.header('x-learner-token') ?? undefined;
    try {
      const result = learnerStore.recordReview(c.req.param('id'), learnerToken, parsedBody.data);
      return c.json(result, 200);
    } catch (err) {
      if (err instanceof ProviderError) {
        return c.json({error: err.structured}, mapProviderErrorStatus(err));
      }
      throw err;
    }
  });

  app.get('/api/v1/adaptive/learners/:id/recommendations', (c) => {
    const boundary = enforceKnowledgeTrustBoundary(c);
    if (!boundary.ok) return boundary.response;
    const rateLimitRes = consumeAdaptiveReadRateLimit(c, boundary.bucketKey);
    if (rateLimitRes) return rateLimitRes;

    const learnerToken = c.req.header('x-learner-token') ?? undefined;
    try {
      const result = learnerStore.getRecommendations(c.req.param('id'), learnerToken, {
        graph: defaultLearningGraph,
      });
      return c.json(result, 200);
    } catch (err) {
      if (err instanceof ProviderError) {
        return c.json({error: err.structured}, mapProviderErrorStatus(err));
      }
      throw err;
    }
  });

  app.post('/api/v1/adaptive/learners/:id/study-plan', async (c) => {
    const boundary = enforceKnowledgeTrustBoundary(c);
    if (!boundary.ok) return boundary.response;

    const preflight = await readAndRateLimitJson(
      c,
      config.maxRequestBodyBytes,
      boundary.bucketKey,
    );
    if (!preflight.ok) return preflight.response;

    const parsedBody = AdaptiveStudyPlanBodySchema.safeParse(preflight.json);
    if (!parsedBody.success) {
      const error = StructuredErrorSchema.parse({
        code: 'INVALID_STUDY_PLAN_REQUEST',
        message: 'Request payload failed adaptive study plan schema.',
        category: 'validation',
        retryable: false,
        details: {issueCount: parsedBody.error.issues.length},
      });
      return c.json({error}, 400);
    }

    const learnerToken = c.req.header('x-learner-token') ?? undefined;
    try {
      const plan = learnerStore.generateStudyPlan(c.req.param('id'), learnerToken, {
        planDate: parsedBody.data.planDate,
        graph: parsedBody.data.graph ?? defaultLearningGraph,
        lockedSessions: parsedBody.data.lockedSessions,
      });
      return c.json({plan}, 200);
    } catch (err) {
      if (err instanceof ProviderError) {
        return c.json({error: err.structured}, mapProviderErrorStatus(err));
      }
      throw err;
    }
  });

  app.get('/api/v1/adaptive/learners/:id/history', (c) => {
    const boundary = enforceKnowledgeTrustBoundary(c);
    if (!boundary.ok) return boundary.response;
    const rateLimitRes = consumeAdaptiveReadRateLimit(c, boundary.bucketKey);
    if (rateLimitRes) return rateLimitRes;

    const learnerToken = c.req.header('x-learner-token') ?? undefined;
    try {
      const history = learnerStore.getHistory(c.req.param('id'), learnerToken);
      return c.json({history}, 200);
    } catch (err) {
      if (err instanceof ProviderError) {
        return c.json({error: err.structured}, mapProviderErrorStatus(err));
      }
      throw err;
    }
  });

  app.delete('/api/v1/adaptive/learners/:id', (c) => {
    const boundary = enforceKnowledgeTrustBoundary(c);
    if (!boundary.ok) return boundary.response;
    const rateLimitRes = consumeAdaptiveReadRateLimit(c, boundary.bucketKey);
    if (rateLimitRes) return rateLimitRes;

    const learnerToken = c.req.header('x-learner-token') ?? undefined;
    try {
      const result = learnerStore.deleteLearner(c.req.param('id'), learnerToken);
      return c.json(result, 200);
    } catch (err) {
      if (err instanceof ProviderError) {
        return c.json({error: err.structured}, mapProviderErrorStatus(err));
      }
      throw err;
    }
  });

  app.notFound((c) => {
    const error = StructuredErrorSchema.parse({
      code: 'ROUTE_NOT_FOUND',
      message: `No handler registered for ${c.req.method} ${c.req.path}`,
      category: 'validation',
      retryable: false,
    });
    return c.json({error}, 404);
  });

  app.onError((_err, c) => {
    const error = StructuredErrorSchema.parse({
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected internal server error occurred.',
      category: 'internal',
      retryable: false,
    });
    return c.json({error}, 500);
  });

  return app;
}
