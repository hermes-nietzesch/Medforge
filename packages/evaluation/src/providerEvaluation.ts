/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {createMockProvider} from '@medforge/providers';
import {
  AIProviderResponseSchema,
  EvaluationCase,
  ProviderEvaluationRecord,
  ProviderEvaluationRecordSchema,
  VALIDATION_BOUNDARY_NOTE,
} from '@medforge/schemas';

export type SupportedEvaluationProviderId = 'mock' | 'anthropic' | 'openai' | 'gemini';

export interface ProviderEvaluationOptions {
  providers?: SupportedEvaluationProviderId[];
  cases: EvaluationCase[];
  datasetVersion: string;
  promptVersion?: string;
  dryRun?: boolean;
  maxRequestsBudget?: number;
}

export interface ProviderEvaluationSummary {
  dryRun: boolean;
  maxRequestsBudget: number;
  plannedRequestsTotal: number;
  executedRequestsTotal: number;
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

function mapTaskToProviderTask(taskType: EvaluationCase['taskType']) {
  switch (taskType) {
    case 'mcq-quality':
    case 'seq-rubric':
    case 'osce-station':
      return 'mcq-generation' as const;
    case 'educational-sequencing':
      return 'study-plan' as const;
    default:
      return 'note-summary' as const;
  }
}

export async function runProviderEvaluation(
  options: ProviderEvaluationOptions,
): Promise<ProviderEvaluationSummary> {
  const providers = options.providers ?? DEFAULT_PROVIDERS;
  const promptVersion = options.promptVersion ?? 'eval-prompt-v1';
  const dryRun = options.dryRun ?? false;
  const maxRequestsBudget = options.maxRequestsBudget ?? 100;

  if (maxRequestsBudget < 0 || !Number.isInteger(maxRequestsBudget)) {
    throw new Error('maxRequestsBudget must be a non-negative integer.');
  }

  const plannedMockRequests = providers.includes('mock') ? options.cases.length : 0;
  if (!dryRun && plannedMockRequests > maxRequestsBudget) {
    throw new Error(
      `Planned offline evaluation requests (${plannedMockRequests}) exceed maxRequestsBudget (${maxRequestsBudget}).`,
    );
  }

  const records: ProviderEvaluationRecord[] = [];
  let executedRequestsTotal = 0;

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
          evidenceVerifiedCount: 0,
          appropriateAbstentions: 0,
          errorsCount: 0,
          retriesCount: 0,
          latencyMsMeasured: null,
          tokenUsageTotal: null,
          costUsdIncurred: null,
          notRunReason: dryRun
            ? `Dry-run mode: live provider "${providerId}" would require ${options.cases.length} budgeted API call(s); zero live requests executed.`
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
          evidenceVerifiedCount: 0,
          appropriateAbstentions: 0,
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

    for (const evalCase of options.cases) {
      try {
        const response = await mockProvider.execute({
          requestId: `eval-req-${evalCase.id}`,
          task: mapTaskToProviderTask(evalCase.taskType),
          prompt: evalCase.educationalPrompt,
          topicIds: [evalCase.topicId],
        });
        const parsed = AIProviderResponseSchema.safeParse(response);
        if (parsed.success) {
          validStructuredOutputs += 1;
        } else {
          errorsCount += 1;
        }
        executedRequestsTotal += 1;
      } catch {
        errorsCount += 1;
      }
    }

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
        evidenceVerifiedCount: 0,
        appropriateAbstentions: 0,
        errorsCount,
        retriesCount: 0,
        latencyMsMeasured: 0,
        tokenUsageTotal: 0,
        costUsdIncurred: 0,
      }),
    );
  }

  return {
    dryRun,
    maxRequestsBudget,
    plannedRequestsTotal: plannedMockRequests,
    executedRequestsTotal,
    liveBillableRequestsMade: 0,
    records,
    limitations: [
      VALIDATION_BOUNDARY_NOTE,
      'Offline provider comparison executes only MockAIProvider. Live providers (anthropic, openai, gemini) are explicitly recorded as not-run or dry-run with null latency/token/cost metrics.',
    ],
  };
}
