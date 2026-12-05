/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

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
  DEFAULT_EDUCATIONAL_DISCLAIMER,
  DocumentChunkSchema,
  RetrievalQuerySchema,
  SourceDocumentSchema,
  StableIdSchema,
  StructuredErrorSchema,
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

function mapProviderErrorStatus(error: ProviderError): 400 | 401 | 403 | 408 | 429 | 500 | 502 | 503 | 504 {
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

  app.use(
    '*',
    cors({
      origin: (origin) => {
        if (!origin) return null;
        return config.corsAllowedOrigins.includes(origin) ? origin : null;
      },
      allowMethods: ['GET', 'POST', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Authorization'],
      maxAge: 600,
    }),
  );

  app.get('/health', (c) => {
    return c.json({
      status: 'ok',
      service: '@medforge/api',
      version: '0.3.0-dev',
      mode: config.providerConfig.enableLiveAi ? 'prototype-live-capable' : 'prototype',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/v1/capabilities', (c) => {
    const availability = describeProviderAvailability(config.providerConfig);
    const liveConfiguredCount = availability.filter((p) => p.mode === 'live' && p.enabled).length;

    return c.json({
      service: '@medforge/api',
      version: '0.3.0-dev',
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
      ],
      knowledgeTrustBoundary:
        config.nodeEnv === 'production'
          ? 'authenticated-bearer-required'
          : 'local-development-only',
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
      },
      frameworkComponents: [
        {name: '@medforge/web', role: 'frontend-reference-app', status: 'prototype'},
        {name: '@medforge/api', role: 'http-service', status: 'sprint-2-knowledge-enabled'},
        {name: '@medforge/schemas', role: 'runtime-contracts', status: 'implemented'},
        {name: '@medforge/core', role: 'deterministic-utilities', status: 'implemented'},
        {name: '@medforge/knowledge', role: 'deterministic-knowledge-engine', status: 'implemented'},
        {name: '@medforge/knowledge-server', role: 'server-only-document-ingestion', status: 'implemented'},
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
