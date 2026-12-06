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
  /** Optional explicit ISO timestamp for deterministic reproducibility tests. */
  generatedAt?: string;
  /** Optional clock provider for tests; defaults to real runtime clock. */
  now?: () => Date;
  /** Optional toggle for latency measurement (set false for byte-identical deterministic test reports). */
  measureMockLatency?: boolean;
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
  const clock = options.now ?? (() => new Date());
  const generatedAt = options.generatedAt ?? clock().toISOString();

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
    measureLatency: options.measureMockLatency ?? true,
  });

  const mockRecord = providerSummary.records.find((r) => r.providerId === 'mock');
  const liveNotRunCount = providerSummary.records.filter(
    (r) => r.status === 'not-run' || r.status === 'dry-run',
  ).length;

  const sequencingPassed =
    (educationalResult.beginnerStartsAtFoundation ? 1 : 0) +
    (educationalResult.blockedTopicsProperlyDeferred ? 1 : 0) +
    (educationalResult.studyPlanFeasible ? 1 : 0);
  const sequencingTotal = 3;

  const structuralChecksCount = 2;
  const structuralChecksPassed =
    (registryValidation.valid ? 1 : 0) + (datasetValidation.valid ? 1 : 0);
  const structuralChecksFailed = structuralChecksCount - structuralChecksPassed;

  // Keep evaluatedCaseCount / passedCount / failedCount strictly in consistent executed-check units
  // (10 offline adversarial hallucination fixtures + 3 deterministic educational sequencing checks = 13).
  // The 64 provisional dataset cases are reported separately under datasetCaseCount & structural checks,
  // NEVER conflated with evaluated medical-accuracy passes.
  const evaluatedCaseCount = hallucinationSuite.totalCases + sequencingTotal;
  const passedCount = hallucinationSuite.passedCases + sequencingPassed;
  const failedCount = evaluatedCaseCount - passedCount;

  const metrics: EvaluationMetric[] = [
    computeEvaluationMetric({
      id: 'metric-source-registry-validity',
      name: 'Medical Source Registry Structural Integrity (Metadata Only)',
      scope: 'automated-reference-source',
      numerator: registryValidation.valid ? registryValidation.sourceCount : 0,
      denominator: registryValidation.sourceCount,
      limitations:
        'Structural check only: verifies schema validity, unique source IDs, license metadata presence, and non-redistribution guardrails. Does NOT verify external URL availability or clinical authority.',
    }),
    computeEvaluationMetric({
      id: 'metric-dataset-structural-integrity',
      name: 'Reference Dataset Structural & Traceability Integrity (Not Medical Accuracy)',
      scope: 'automated-reference-source',
      numerator: datasetValidation.valid ? datasetValidation.caseCount : 0,
      denominator: datasetValidation.caseCount,
      limitations:
        'Structural check only: verifies schema validity, duplicate ID/prompt detection, source-ID traceability, and synthetic PHI screening. All 64 cases remain provisional-unverified pending human medical-educator review.',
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
      numerator: sequencingPassed,
      denominator: sequencingTotal,
      limitations:
        'Verifies deterministic prerequisite routing and time-budget feasibility on the demonstration graph. Does not establish pedagogical or human learning efficacy.',
    }),
    computeEvaluationMetric({
      id: 'metric-mock-provider-schema-compliance',
      name: 'Offline MockAIProvider Generic Schema-Contract Compliance (Not Medical Accuracy)',
      scope: 'automated-synthetic',
      numerator: mockRecord?.validStructuredOutputs ?? 0,
      denominator: mockRecord?.evaluatedCases ?? 0,
      notRunCount: liveNotRunCount,
      limitations:
        'Verifies MockAIProvider request/response Zod schema compliance offline only — NOT medical accuracy, evidence grounding, or abstention quality. Live providers (anthropic, openai, gemini) were explicitly not-run (0 billable calls).',
    }),
    computeEvaluationMetric({
      id: 'metric-human-medical-educator-review',
      name: 'Independently Verified Human Medical Educator Reviews',
      scope: 'human-review',
      numerator: 0,
      denominator: 0,
      missingOrUnevaluatedCount: dataset.cases.length,
      limitations:
        'Zero external independently verified human medical-educator reviews have been conducted. Rate is explicitly null (0/0) rather than fabricated.',
    }),
  ];

  const knownFailureCaseIds: string[] = [];
  for (const res of hallucinationSuite.results) {
    if (!res.passed) {
      knownFailureCaseIds.push(res.caseId);
    }
  }
  if (!registryValidation.valid) knownFailureCaseIds.push('structural-source-registry');
  if (!datasetValidation.valid) knownFailureCaseIds.push('structural-dataset-manifest');

  return EvaluationReportSchema.parse({
    reportId: options.reportId ?? 'medforge-offline-eval-report-v1',
    schemaVersion: EVALUATION_SCHEMA_VERSION,
    runnerVersion: EVALUATION_RUNNER_VERSION,
    commitSha: options.commitSha ?? 'working-tree-uncommitted',
    datasetVersion: dataset.datasetVersion,
    generatedAt,
    scope:
      options.scope ??
      'Offline reproducible evaluation suite: 2 structural integrity suites (12-source registry + 64-case provisional dataset), 13 deterministic checks (10 adversarial hallucination fixtures + 3 adaptive sequencing checks), and offline MockAIProvider generic schema-contract check (3 live providers not-run).',
    executionEnvironment:
      options.executionEnvironment ??
      `node-${process.version}-${process.platform}-offline`,
    datasetCaseCount: dataset.cases.length,
    structuralChecksCount,
    structuralChecksPassed,
    structuralChecksFailed,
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
      'Dataset structural validation (64 provisional cases) is reported separately from executed deterministic checks (13 checks) and never represents medical accuracy evaluation.',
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
    '## Summary Counts (Consistent Units)',
    '',
    `| Category | Value |`,
    `| --- | ---: |`,
    `| Structural Integrity Suites Passed / Total | ${report.structuralChecksPassed} / ${report.structuralChecksCount} |`,
    `| Provisional Dataset Cases (Awaiting Human Review) | ${report.datasetCaseCount} |`,
    `| Executed Deterministic Checks (Fixtures + Sequencing) | ${report.evaluatedCaseCount} |`,
    `| Executed Deterministic Checks Passed | ${report.passedCount} |`,
    `| Executed Deterministic Checks Failed | ${report.failedCount} |`,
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
    '| Provider | Mode | Status | Evaluated | Valid Structured | Evidence Verified | Abstentions | Latency (ms) | Cost (USD) |',
    '| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |',
  );

  for (const p of report.providerRuns) {
    const costText = p.costUsdIncurred === null ? 'not-run' : `$${p.costUsdIncurred.toFixed(4)}`;
    const latencyText = p.latencyMsMeasured === null ? 'not-measured' : `${p.latencyMsMeasured}`;
    const evText = p.evidenceVerifiedCount === null ? 'not-executed' : String(p.evidenceVerifiedCount);
    const absText = p.appropriateAbstentions === null ? 'not-executed' : String(p.appropriateAbstentions);
    lines.push(
      `| \`${p.providerId}\` | \`${p.executionMode}\` | \`${p.status}\` | ${p.evaluatedCases} | ${p.validStructuredOutputs} | ${evText} | ${absText} | ${latencyText} | ${costText} |`,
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
