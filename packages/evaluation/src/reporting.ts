/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  DEFAULT_EDUCATIONAL_DISCLAIMER,
  EVALUATION_RUNNER_VERSION,
  EVALUATION_SCHEMA_VERSION,
  EvaluationMetric,
  EvaluationReport,
  EvaluationReportSchema,
  VALIDATION_BOUNDARY_NOTE,
  ValidationCategory,
} from '@medforge/schemas';
import {createReferenceEvaluationDataset, validateEvaluationDataset} from './dataset.js';
import {evaluateEducationalSequencing} from './educationalEvaluation.js';
import {runHallucinationAbstentionSuite} from './hallucinationEvaluation.js';
import {computeEvaluationMetric} from './metrics.js';
import {runProviderEvaluation} from './providerEvaluation.js';
import {
  createReferenceMedicalSourceRegistry,
  validateMedicalSourceRegistry,
} from './sourceRegistry.js';

export interface RunOfflineEvaluationSuiteOptions {
  reportId?: string;
  commitSha?: string;
  generatedAt?: string;
  executionEnvironment?: string;
  scope?: string;
}

const ESTABLISHED_OFFLINE_CATEGORIES: ValidationCategory[] = [
  'schema-validity',
  'deterministic-software-correctness',
  'internal-source-consistency',
  'exact-excerpt-verification',
];

const UNESTABLISHED_OFFLINE_CATEGORIES: ValidationCategory[] = [
  'source-authenticity',
  'logical-entailment',
  'medical-factual-accuracy',
  'educational-appropriateness',
  'psychometric-validity',
  'clinical-validation',
  'human-learning-efficacy',
];

export async function runFullOfflineEvaluationSuite(
  options: RunOfflineEvaluationSuiteOptions = {},
): Promise<EvaluationReport> {
  const registry = createReferenceMedicalSourceRegistry();
  const registryValidation = validateMedicalSourceRegistry(registry);

  const dataset = createReferenceEvaluationDataset();
  const datasetValidation = validateEvaluationDataset(dataset, registry);

  const hallucinationSuite = runHallucinationAbstentionSuite();
  const educationalResult = evaluateEducationalSequencing();
  const providerSummary = await runProviderEvaluation({
    cases: dataset.cases,
    datasetVersion: dataset.datasetVersion,
    dryRun: false,
    maxRequestsBudget: 100,
  });

  const mockRecord = providerSummary.records.find((r) => r.providerId === 'mock');
  const liveNotRunCount = providerSummary.records.filter(
    (r) => r.status === 'not-run' || r.status === 'dry-run',
  ).length;

  const metrics: EvaluationMetric[] = [
    computeEvaluationMetric({
      id: 'metric-source-registry-validity',
      name: 'Medical Source Registry Structural Integrity',
      scope: 'automated-reference-source',
      numerator: registryValidation.valid ? registryValidation.sourceCount : 0,
      denominator: registryValidation.sourceCount,
      limitations:
        'Checks schema validity, unique source IDs, license metadata presence, and non-redistribution guardrails only. Does not verify live external URL availability or clinical authority.',
    }),
    computeEvaluationMetric({
      id: 'metric-dataset-integrity',
      name: 'Reference Dataset Structural & Traceability Integrity',
      scope: 'automated-reference-source',
      numerator: datasetValidation.valid ? datasetValidation.caseCount : 0,
      denominator: datasetValidation.caseCount,
      limitations:
        'Checks schema validity, duplicate ID/prompt detection, source-ID traceability, and synthetic PHI screening only. All 64 cases remain provisional-unverified pending human educator review.',
    }),
    computeEvaluationMetric({
      id: 'metric-hallucination-abstention-fixtures',
      name: 'Offline Adversarial Hallucination & Abstention Fixture Pass Rate',
      scope: 'automated-synthetic',
      numerator: hallucinationSuite.passedCases,
      denominator: hallucinationSuite.totalCases,
      limitations:
        'Evaluates 10 deterministic synthetic fixtures across 10 hallucination/abstention categories. Does not establish live LLM safety.',
    }),
    computeEvaluationMetric({
      id: 'metric-educational-sequencing-checks',
      name: 'Adaptive Sequencing & Feasibility Automated Checks',
      scope: 'automated-synthetic',
      numerator:
        (educationalResult.beginnerStartsAtFoundation ? 1 : 0) +
        (educationalResult.blockedTopicsProperlyDeferred ? 1 : 0) +
        (educationalResult.studyPlanFeasible ? 1 : 0),
      denominator: 3,
      limitations:
        'Verifies deterministic prerequisite routing and time-budget feasibility on the demonstration graph. Does not establish pedagogical or human learning efficacy.',
    }),
    computeEvaluationMetric({
      id: 'metric-mock-provider-schema-compliance',
      name: 'Offline MockAIProvider Structured Output Compliance',
      scope: 'automated-synthetic',
      numerator: mockRecord?.validStructuredOutputs ?? 0,
      denominator: mockRecord?.evaluatedCases ?? 0,
      notRunCount: liveNotRunCount,
      limitations:
        'Measures MockAIProvider schema compliance offline only. Live providers (anthropic, openai, gemini) were explicitly not-run (0 billable calls).',
    }),
    computeEvaluationMetric({
      id: 'metric-human-medical-educator-review',
      name: 'Completed Human Medical Educator Reviews',
      scope: 'human-review',
      numerator: 0,
      denominator: 0,
      missingOrUnevaluatedCount: dataset.cases.length,
      limitations:
        'Zero external human medical-educator reviews have been conducted. Rate is explicitly null (0/0) rather than fabricated.',
    }),
  ];

  const knownFailureCaseIds: string[] = [];
  for (const res of hallucinationSuite.results) {
    if (!res.passed) {
      knownFailureCaseIds.push(res.caseId);
    }
  }

  const evaluatedCaseCount =
    dataset.cases.length + hallucinationSuite.totalCases + 3;
  const failedCount =
    (registryValidation.valid ? 0 : 1) +
    (datasetValidation.valid ? 0 : 1) +
    hallucinationSuite.failedCases +
    (educationalResult.beginnerStartsAtFoundation ? 0 : 1) +
    (educationalResult.blockedTopicsProperlyDeferred ? 0 : 1) +
    (educationalResult.studyPlanFeasible ? 0 : 1);
  const passedCount = Math.max(0, evaluatedCaseCount - failedCount);

  return EvaluationReportSchema.parse({
    reportId: options.reportId ?? 'medforge-offline-eval-report-v1',
    schemaVersion: EVALUATION_SCHEMA_VERSION,
    runnerVersion: EVALUATION_RUNNER_VERSION,
    commitSha: options.commitSha ?? 'working-tree-uncommitted',
    datasetVersion: dataset.datasetVersion,
    generatedAt: options.generatedAt ?? '2026-04-12T00:00:00Z',
    scope:
      options.scope ??
      'Offline reproducible evaluation suite: source registry, 64-case reference dataset, 10-category hallucination fixtures, adaptive sequencing audit, and MockAIProvider contract check (live providers not-run).',
    executionEnvironment:
      options.executionEnvironment ??
      `node-${process.version}-${process.platform}-offline`,
    evaluatedCaseCount,
    passedCount,
    failedCount,
    skippedCount: 0,
    notRunCount: liveNotRunCount,
    outstandingHumanReviewsCount: dataset.cases.length,
    metrics,
    providerRuns: providerSummary.records,
    knownFailureCaseIds,
    establishedValidationCategories: ESTABLISHED_OFFLINE_CATEGORIES,
    unestablishedValidationCategories: UNESTABLISHED_OFFLINE_CATEGORIES,
    limitations: [
      VALIDATION_BOUNDARY_NOTE,
      'Live AI providers (anthropic, openai, gemini) were not executed in offline evaluation; no live latency, token, or cost benchmarks are claimed.',
      `All ${dataset.cases.length} reference dataset cases remain provisional-unverified pending genuine external medical educator review.`,
      ...educationalResult.identifiedMissingFoundationalConcepts.map(
        (gap) => `Curriculum gap audit: ${gap}`,
      ),
    ],
    medicallyReviewed: false,
    clinicallyValidated: false,
    humanLearningEfficacyProven: false,
    disclaimer: DEFAULT_EDUCATIONAL_DISCLAIMER,
  });
}

export function formatEvaluationReportJson(report: EvaluationReport): string {
  return JSON.stringify(report, null, 2);
}

export function formatEvaluationReportMarkdown(report: EvaluationReport): string {
  const lines: string[] = [
    `# MedForge Offline Evaluation Report (${report.reportId})`,
    '',
    `- **Schema Version:** \`${report.schemaVersion}\``,
    `- **Runner Version:** \`${report.runnerVersion}\``,
    `- **Dataset Version:** \`${report.datasetVersion}\``,
    `- **Commit SHA:** \`${report.commitSha}\``,
    `- **Generated At:** \`${report.generatedAt}\``,
    `- **Execution Environment:** \`${report.executionEnvironment}\``,
    `- **Medically Reviewed:** \`${report.medicallyReviewed}\``,
    `- **Clinically Validated:** \`${report.clinicallyValidated}\``,
    `- **Human Learning Efficacy Proven:** \`${report.humanLearningEfficacyProven}\``,
    '',
    '## Summary Counts',
    '',
    `| Metric | Value |`,
    `| --- | ---: |`,
    `| Evaluated Cases / Checks | ${report.evaluatedCaseCount} |`,
    `| Passed | ${report.passedCount} |`,
    `| Failed | ${report.failedCount} |`,
    `| Skipped | ${report.skippedCount} |`,
    `| Not Run (Live Providers) | ${report.notRunCount} |`,
    `| Outstanding Human Reviews | ${report.outstandingHumanReviewsCount} |`,
    '',
    '## Metrics',
    '',
    '| Metric ID | Scope | Numerator / Denominator | Rate | Missing / Not Run |',
    '| --- | --- | --- | --- | --- |',
  ];

  for (const m of report.metrics) {
    const rateText = m.rate === null ? 'N/A (0/0)' : `${(m.rate * 100).toFixed(1)}%`;
    lines.push(
      `| \`${m.id}\` | \`${m.scope}\` | ${m.numerator} / ${m.denominator} | ${rateText} | missing=${m.missingOrUnevaluatedCount}, notRun=${m.notRunCount} |`,
    );
  }

  lines.push(
    '',
    '## Provider Runs',
    '',
    '| Provider | Mode | Status | Evaluated | Valid Structured | Errors | Cost (USD) |',
    '| --- | --- | --- | ---: | ---: | ---: | ---: |',
  );

  for (const p of report.providerRuns) {
    const costText = p.costUsdIncurred === null ? 'not-run' : `$${p.costUsdIncurred.toFixed(4)}`;
    lines.push(
      `| \`${p.providerId}\` | \`${p.executionMode}\` | \`${p.status}\` | ${p.evaluatedCases} | ${p.validStructuredOutputs} | ${p.errorsCount} | ${costText} |`,
    );
  }

  lines.push(
    '',
    '## Validation Boundaries',
    '',
    `- **Established offline:** ${report.establishedValidationCategories.join(', ')}`,
    `- **NOT established:** ${report.unestablishedValidationCategories.join(', ')}`,
    '',
    '## Limitations',
    '',
    ...report.limitations.map((item) => `- ${item}`),
    '',
  );

  return lines.join('\n');
}

function escapeCsvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function formatEvaluationReportCsv(report: EvaluationReport): string {
  const header = [
    'metric_id',
    'name',
    'scope',
    'numerator',
    'denominator',
    'rate',
    'missing_or_unevaluated_count',
    'not_run_count',
    'limitations',
  ].join(',');

  const rows = report.metrics.map((m) =>
    [
      m.id,
      m.name,
      m.scope,
      String(m.numerator),
      String(m.denominator),
      m.rate === null ? '' : String(m.rate),
      String(m.missingOrUnevaluatedCount),
      String(m.notRunCount),
      m.limitations,
    ]
      .map(escapeCsvCell)
      .join(','),
  );

  return [header, ...rows].join('\n');
}
