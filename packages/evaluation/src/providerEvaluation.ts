/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {createMockProvider} from '@medforge/providers';
import {
  AIProviderResponseSchema,
  AIProviderTask,
  EvaluationCase,
  ProviderEvaluationRecord,
  ProviderEvaluationRecordSchema,
  VALIDATION_BOUNDARY_NOTE,
} from '@medforge/schemas';

export type SupportedEvaluationProviderId = 'mock' | 'anthropic' | 'openai' | 'gemini';

const SUPPORTED_PROVIDER_SET: ReadonlySet<string> = new Set([
  'mock',
  'anthropic',
  'openai',
  'gemini',
]);

export interface ProviderEvaluationOptions {
  providers?: SupportedEvaluationProviderId[];
  cases: EvaluationCase[];
  datasetVersion: string;
  promptVersion?: string;
  dryRun?: boolean;
  maxRequestsBudget?: number;
  /** Optional clock in ms for deterministic latency measurement in tests; null/undefined uses performance.now(). */
  measureLatency?: boolean;
}

export interface ProviderEvaluationSummary {
  dryRun: boolean;
  maxRequestsBudget: number;
  /** Authorized offline executable requests planned (mock only). */
  plannedExecutableRequestsTotal: number;
  /** Unexecuted live requests that would be required if live mode were separately authorized. */
  plannedLiveRequestsTotal: number;
  /** Total provider attempts made (both succeeded and failed). */
  attemptedRequestsTotal: number;
  succeededRequestsTotal: number;
  failedRequestsTotal: number;
  liveBillableRequestsMade: 0;
  records: ProviderEvaluationRecord[];
  limitations: string[];
}

const DEFAULT_MODEL_IDS: Record<SupportedEvaluationProviderId, string> = {
  mock: 'mock-offline-v1',
  anthropic: 'claude-not-run-offline',
  openai: 'gpt-not-run-offline',
  gemini: 'gemini-not-run-offline',
};

const DEFAULT_PROVIDERS: SupportedEvaluationProviderId[] = [
  'mock',
  'anthropic',
  'openai',
  'gemini',
];

export function mapEvaluationTaskToProviderTask(
  taskType: EvaluationCase['taskType'],
): AIProviderTask {
  switch (taskType) {
    case 'mcq-quality':
      return 'assessment-mcq-generation';
    case 'seq-rubric':
      return 'assessment-seq-generation';
    case 'osce-station':
      return 'assessment-osce-generation';
    case 'educational-sequencing':
      return 'study-plan';
    case 'claim-verification':
    case 'evidence-attribution':
      return 'knowledge-extraction';
    case 'hallucination-abstention':
    case 'clinical-reasoning-communication':
    default:
      return 'note-summary';
  }
}

export async function runProviderEvaluation(
  options: ProviderEvaluationOptions,
): Promise<ProviderEvaluationSummary> {
  const providers = options.providers ?? DEFAULT_PROVIDERS;
  const promptVersion = options.promptVersion ?? 'eval-prompt-v1';
  const dryRun = options.dryRun ?? false;
  const maxRequestsBudget = options.maxRequestsBudget ?? 100;
  const measureLatency = options.measureLatency ?? true;

  if (!Array.isArray(providers) || providers.length === 0) {
    throw new Error('At least one provider must be selected for evaluation.');
  }

  const seenProviders = new Set<string>();
  for (const p of providers) {
    if (!SUPPORTED_PROVIDER_SET.has(p)) {
      throw new Error(`Unsupported evaluation provider "${String(p)}".`);
    }
    if (seenProviders.has(p)) {
      throw new Error(`Duplicate provider selection "${p}" is not allowed.`);
    }
    seenProviders.add(p);
  }

  if (maxRequestsBudget < 0 || !Number.isInteger(maxRequestsBudget)) {
    throw new Error('maxRequestsBudget must be a non-negative integer.');
  }

  const plannedExecutableRequestsTotal = providers.includes('mock') ? options.cases.length : 0;
  const liveProviderCount = providers.filter((p) => p !== 'mock').length;
  const plannedLiveRequestsTotal = liveProviderCount * options.cases.length;

  if (!dryRun && plannedExecutableRequestsTotal > maxRequestsBudget) {
    throw new Error(
      `Planned executable offline requests (${plannedExecutableRequestsTotal}) exceed maxRequestsBudget (${maxRequestsBudget}).`,
    );
  }

  const records: ProviderEvaluationRecord[] = [];
  let attemptedRequestsTotal = 0;
  let succeededRequestsTotal = 0;
  let failedRequestsTotal = 0;

  for (const providerId of providers) {
    if (providerId !== 'mock') {
      records.push(
        ProviderEvaluationRecordSchema.parse({
          providerId,
          modelId: DEFAULT_MODEL_IDS[providerId],
          executionMode: 'live',
          status: dryRun ? 'dry-run' : 'not-run',
          promptVersion,
          datasetVersion: options.datasetVersion,
          evaluatedCases: 0,
          validStructuredOutputs: 0,
          evidenceVerifiedCount: null,
          appropriateAbstentions: null,
          errorsCount: 0,
          retriesCount: 0,
          latencyMsMeasured: null,
          tokenUsageTotal: null,
          costUsdIncurred: null,
          notRunReason: dryRun
            ? `Dry-run mode: live provider "${providerId}" would require ${options.cases.length} separately authorized API call(s); zero live requests executed.`
            : `Offline CI/evaluation mode: live provider "${providerId}" was intentionally not executed (zero billable API calls made).`,
        }),
      );
      continue;
    }

    if (dryRun) {
      records.push(
        ProviderEvaluationRecordSchema.parse({
          providerId: 'mock',
          modelId: DEFAULT_MODEL_IDS.mock,
          executionMode: 'mock',
          status: 'dry-run',
          promptVersion,
          datasetVersion: options.datasetVersion,
          evaluatedCases: 0,
          validStructuredOutputs: 0,
          evidenceVerifiedCount: null,
          appropriateAbstentions: null,
          errorsCount: 0,
          retriesCount: 0,
          latencyMsMeasured: null,
          tokenUsageTotal: null,
          costUsdIncurred: 0,
          notRunReason: `Dry-run mode: planned ${options.cases.length} offline MockAIProvider request(s).`,
        }),
      );
      continue;
    }

    const mockProvider = createMockProvider({
      id: 'mock',
      modelId: DEFAULT_MODEL_IDS.mock,
    });

    let validStructuredOutputs = 0;
    let errorsCount = 0;
    const startMs = measureLatency ? performance.now() : 0;

    for (const evalCase of options.cases) {
      attemptedRequestsTotal += 1;
      try {
        const response = await mockProvider.execute({
          requestId: `eval-req-${evalCase.id}`,
          task: mapEvaluationTaskToProviderTask(evalCase.taskType),
          prompt: evalCase.educationalPrompt,
          topicIds: [evalCase.topicId],
        });
        const parsed = AIProviderResponseSchema.safeParse(response);
        if (parsed.success) {
          validStructuredOutputs += 1;
          succeededRequestsTotal += 1;
        } else {
          errorsCount += 1;
          failedRequestsTotal += 1;
        }
      } catch {
        errorsCount += 1;
        failedRequestsTotal += 1;
      }
    }

    const elapsedMs = measureLatency
      ? Number(Math.max(0, performance.now() - startMs).toFixed(2))
      : null;

    records.push(
      ProviderEvaluationRecordSchema.parse({
        providerId: 'mock',
        modelId: DEFAULT_MODEL_IDS.mock,
        executionMode: 'mock',
        status: 'executed-mock',
        promptVersion,
        datasetVersion: options.datasetVersion,
        evaluatedCases: options.cases.length,
        validStructuredOutputs,
        // Generic schema-contract check does NOT execute evidence or abstention scoring
        evidenceVerifiedCount: null,
        appropriateAbstentions: null,
        errorsCount,
        retriesCount: 0,
        latencyMsMeasured: elapsedMs,
        tokenUsageTotal: 0,
        costUsdIncurred: 0,
      }),
    );
  }

  return {
    dryRun,
    maxRequestsBudget,
    plannedExecutableRequestsTotal,
    plannedLiveRequestsTotal,
    attemptedRequestsTotal,
    succeededRequestsTotal,
    failedRequestsTotal,
    liveBillableRequestsMade: 0,
    records,
    limitations: [
      VALIDATION_BOUNDARY_NOTE,
      'Offline MockAIProvider execution verifies generic provider request/response schema contracts only — NOT task-specific medical factual accuracy, evidence grounding, or abstention quality (reported explicitly as null).',
      'Live providers (anthropic, openai, gemini) are explicitly recorded as not-run or dry-run with null latency, token, and cost metrics.',
    ],
  };
}
