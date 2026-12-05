/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {DocumentChunk, SourceDocument} from '@medforge/schemas';
import {ingestTextDocument} from './ingestion.js';
import {retrieveChunks} from './retrieval.js';

export type BenchmarkQueryCategory =
  | 'direct-clinical-term'
  | 'duplicate-passage-multi-source'
  | 'ambiguous-lexical'
  | 'zero-relevant'
  | 'negation-limitation'
  | 'abbreviation-limitation';

export interface BenchmarkSourceSeed {
  key: string;
  title: string;
  specialty: string;
  rawText: string;
}

export interface BenchmarkQueryCase {
  id: string;
  category: BenchmarkQueryCategory;
  query: string;
  specialtyFilter?: string;
  /**
   * Pairs of [sourceKey, expectedChunkSubstring] identifying every relevant chunk in the corpus.
   * Empty array means zero relevant chunks exist in the corpus.
   */
  expectedRelevantTargets: Array<{sourceKey: string; excerptSubstring: string}>;
  knownLimitationNote?: string;
}

export interface BenchmarkQueryEvaluation {
  id: string;
  category: BenchmarkQueryCategory;
  query: string;
  expectedRelevantChunkIds: string[];
  retrievedChunkIds: string[];
  precisionAtK: number;
  recallAtK: number;
  reciprocalRank: number;
  zeroRelevantFalsePositiveCount: number;
  knownLimitationNote?: string;
}

export interface SyntheticRetrievalBenchmarkReport {
  evaluationScope: 'synthetic-software-evaluation-not-clinical-validation';
  rankingMethod: 'bm25-lexical';
  k: number;
  queryCount: number;
  queriesWithRelevantExpectations: number;
  zeroRelevantQueryCount: number;
  datasetSize: {
    documentCount: number;
    chunkCount: number;
    specialtyCount: number;
    specialties: string[];
  };
  metrics: {
    meanPrecisionAtK: number;
    meanRecallAtK: number;
    meanReciprocalRank: number;
    zeroRelevantTrueNegativeRate: number;
  };
  perQueryResults: BenchmarkQueryEvaluation[];
  knownFailureCases: Array<{
    queryId: string;
    category: BenchmarkQueryCategory;
    query: string;
    reason: string;
    recallAtK: number;
    precisionAtK: number;
  }>;
}

const SHARED_SEPSIS_PASSAGE =
  'Sepsis resuscitation prioritizes early isotonic crystalloid bolus administration, blood cultures before broad-spectrum antimicrobial therapy, and serial serum lactate clearance checks.';

export const SYNTHETIC_BENCHMARK_SEEDS: readonly BenchmarkSourceSeed[] = [
  {
    key: 'surgery-biliary',
    title: 'Acute Cholecystitis Surgical Outline',
    specialty: 'Surgery',
    rawText: [
      '# Acute Cholecystitis',
      '',
      '## Clinical Presentation',
      'Murphy sign presents with focal right upper quadrant tenderness and inspiratory arrest during gallbladder palpation. Fever and right upper quadrant pain commonly accompany calculous cholecystitis.',
      '',
      '## Operative Safety',
      'The Critical View of Safety exposes the cystic duct and cystic artery entering the gallbladder infundibulum before clipping or division during laparoscopic cholecystectomy.',
    ].join('\n'),
  },
  {
    key: 'surgery-sepsis-mirror',
    title: 'Surgical Sepsis Protocol Note',
    specialty: 'Surgery',
    rawText: [
      '# Initial Sepsis Protocol',
      '',
      SHARED_SEPSIS_PASSAGE,
      '',
      'Source control drainage should occur promptly once abscess or biliary obstruction is localized.',
    ].join('\n'),
  },
  {
    key: 'infectious-sepsis-mirror',
    title: 'Infectious Disease Sepsis Bundle Outline',
    specialty: 'Infectious Disease',
    rawText: [
      '# Initial Sepsis Protocol',
      '',
      SHARED_SEPSIS_PASSAGE,
      '',
      'Empiric broad-spectrum coverage should be narrowed once organism susceptibilities return.',
    ].join('\n'),
  },
  {
    key: 'cardiology-acs',
    title: 'Acute Coronary Syndrome Lecture Note',
    specialty: 'Cardiology',
    rawText: [
      '# Acute Coronary Syndrome Principles',
      '',
      '## Electrocardiogram Evaluation',
      'ST-elevation myocardial infarction presents with transmural injury patterns across contiguous anatomical leads and rising cardiac biomarker levels.',
      '',
      '## Rhythm Complications',
      'Right ventricular infarction may cause hypotension that worsens with nitroglycerin preload reduction and improves with cautious fluid loading.',
    ].join('\n'),
  },
  {
    key: 'pulmonology-thromboembolism',
    title: 'Pulmonary Vascular Emergency Summary',
    specialty: 'Pulmonology',
    rawText: [
      '# Venous Thromboembolism Study Note',
      '',
      '## Gas Exchange Physiology',
      'Pulmonary embolism increases alveolar dead space and triggers acute right ventricular afterload elevation with unexplained tachycardia and hypoxemia.',
      '',
      '## Imaging Strategy',
      'Computed tomography pulmonary angiography confirms filling defects in patients with elevated pretest probability.',
    ].join('\n'),
  },
  {
    key: 'endocrinology-dka',
    title: 'Diabetic Ketoacidosis Physiology Review',
    specialty: 'Endocrinology',
    rawText: [
      '# Diabetic Ketoacidosis Principles',
      '',
      '## Pathophysiology',
      'Insulin deficiency and counter-regulatory hormone excess accelerate lipolysis, ketogenesis, and high anion gap metabolic acidosis.',
      '',
      '## Potassium Balance',
      'Total body potassium is depleted even when initial serum potassium appears normal or elevated due to extracellular shift.',
    ].join('\n'),
  },
  {
    key: 'neurology-stroke',
    title: 'Acute Ischemic Stroke Study Notes',
    specialty: 'Neurology',
    rawText: [
      '# Cerebrovascular Localization',
      '',
      '## Cortical Syndromes',
      'Middle cerebral artery occlusion produces contralateral hemiparesis favoring the face and upper extremity over the lower limb.',
      '',
      '## Initial Imaging',
      'Non-contrast head computed tomography excludes acute intracranial hemorrhage prior to thrombolysis eligibility review.',
    ].join('\n'),
  },
  {
    key: 'cardiology-negation-distractor',
    title: 'Non-Calculous Biliary Differential Note',
    specialty: 'Surgery',
    rawText: [
      '# Biliary Ultrasound Findings',
      '',
      'Gallstones appear as mobile echogenic foci with posterior acoustic shadowing on abdominal ultrasound. Pericholecystic fluid and gallbladder wall thickening may occur in acute cholecystitis.',
    ].join('\n'),
  },
];

export const SYNTHETIC_BENCHMARK_QUERIES: readonly BenchmarkQueryCase[] = [
  {
    id: 'q-murphy-sign',
    category: 'direct-clinical-term',
    query: 'Murphy sign inspiratory arrest',
    expectedRelevantTargets: [
      {sourceKey: 'surgery-biliary', excerptSubstring: 'Murphy sign presents with focal right upper quadrant tenderness'},
    ],
  },
  {
    id: 'q-critical-view',
    category: 'direct-clinical-term',
    query: 'Critical View of Safety cystic duct',
    expectedRelevantTargets: [
      {sourceKey: 'surgery-biliary', excerptSubstring: 'The Critical View of Safety exposes the cystic duct'},
    ],
  },
  {
    id: 'q-duplicate-sepsis',
    category: 'duplicate-passage-multi-source',
    query: 'lactate clearance isotonic crystalloid bolus sepsis',
    expectedRelevantTargets: [
      {sourceKey: 'surgery-sepsis-mirror', excerptSubstring: SHARED_SEPSIS_PASSAGE},
      {sourceKey: 'infectious-sepsis-mirror', excerptSubstring: SHARED_SEPSIS_PASSAGE},
    ],
  },
  {
    id: 'q-ambiguous-imaging-ct',
    category: 'ambiguous-lexical',
    query: 'computed tomography acute',
    expectedRelevantTargets: [
      {sourceKey: 'pulmonology-thromboembolism', excerptSubstring: 'Computed tomography pulmonary angiography'},
      {sourceKey: 'neurology-stroke', excerptSubstring: 'Non-contrast head computed tomography excludes acute intracranial hemorrhage'},
    ],
    knownLimitationNote:
      'Generic modality terms match multiple specialties unless filtered by specialty or clinical context.',
  },
  {
    id: 'q-ambiguous-right-ventricular',
    category: 'ambiguous-lexical',
    query: 'right ventricular',
    expectedRelevantTargets: [
      {sourceKey: 'cardiology-acs', excerptSubstring: 'Right ventricular infarction'},
      {sourceKey: 'pulmonology-thromboembolism', excerptSubstring: 'acute right ventricular afterload elevation'},
    ],
  },
  {
    id: 'q-zero-relevant-ophthalmology',
    category: 'zero-relevant',
    query: 'glaucoma trabecular meshwork timolol',
    expectedRelevantTargets: [],
  },
  {
    id: 'q-zero-relevant-nephrology',
    category: 'zero-relevant',
    query: 'tacrolimus calcineurin nephrotoxicity',
    expectedRelevantTargets: [],
  },
  {
    id: 'q-negation-no-gallstones',
    category: 'negation-limitation',
    query: 'cholecystitis without gallstones',
    expectedRelevantTargets: [
      {sourceKey: 'surgery-biliary', excerptSubstring: 'Murphy sign presents with focal right upper quadrant tenderness'},
    ],
    knownLimitationNote:
      'Lexical BM25 rewards the literal token "gallstones" in the ultrasound gallstones distractor because it does not understand negation ("without").',
  },
  {
    id: 'q-abbreviation-stemi-troponin',
    category: 'abbreviation-limitation',
    query: 'STEMI troponin ECG',
    expectedRelevantTargets: [
      {sourceKey: 'cardiology-acs', excerptSubstring: 'ST-elevation myocardial infarction presents with transmural injury patterns'},
    ],
    knownLimitationNote:
      'Corpus spells out "ST-elevation myocardial infarction", "electrocardiogram", and "cardiac biomarker"; lexical BM25 misses unexpanded abbreviations ("STEMI", "ECG", "troponin").',
  },
  {
    id: 'q-abbreviation-dvt-pe',
    category: 'abbreviation-limitation',
    query: 'PE DVT CTPA',
    expectedRelevantTargets: [
      {sourceKey: 'pulmonology-thromboembolism', excerptSubstring: 'Pulmonary embolism increases alveolar dead space'},
      {sourceKey: 'pulmonology-thromboembolism', excerptSubstring: 'Computed tomography pulmonary angiography'},
    ],
    knownLimitationNote:
      'Lexical BM25 cannot bridge "PE", "DVT", or "CTPA" to spelled-out corpus phrases.',
  },
];

/**
 * Runs a deterministic, reproducible synthetic BM25 evaluation across multi-specialty
 * study documents, measuring Precision@k, Recall@k, MRR, and documenting real lexical
 * failure modes (negation and unexpanded medical abbreviations).
 *
 * Clearly labeled as synthetic software evaluation — NOT clinical validation.
 */
export function runSyntheticRetrievalBenchmark(k = 3): SyntheticRetrievalBenchmarkReport {
  const safeK = Math.max(1, Math.min(10, Math.floor(k)));
  const documents: SourceDocument[] = [];
  const chunks: DocumentChunk[] = [];
  const docIdByKey = new Map<string, string>();
  const specialties = new Set<string>();

  for (const seed of SYNTHETIC_BENCHMARK_SEEDS) {
    const res = ingestTextDocument({
      rawText: seed.rawText,
      sourceType: 'markdown',
      title: seed.title,
      specialty: seed.specialty,
      chunkOptions: {maxChunkChars: 340, overlapChars: 0},
      ingestedAt: '2026-12-06T00:00:00.000Z',
    });
    if (res.status !== 'ok' || !res.document) {
      throw new Error(`Failed to ingest synthetic benchmark document "${seed.key}".`);
    }
    documents.push(res.document);
    chunks.push(...res.chunks);
    docIdByKey.set(seed.key, res.document.id);
    specialties.add(seed.specialty);
  }

  const perQueryResults: BenchmarkQueryEvaluation[] = [];
  const knownFailureCases: SyntheticRetrievalBenchmarkReport['knownFailureCases'] = [];

  for (const qCase of SYNTHETIC_BENCHMARK_QUERIES) {
    const expectedIds: string[] = [];
    for (const target of qCase.expectedRelevantTargets) {
      const targetDocId = docIdByKey.get(target.sourceKey);
      const matchingChunks = chunks.filter(
        (c) => c.documentId === targetDocId && c.text.includes(target.excerptSubstring),
      );
      for (const mc of matchingChunks) {
        if (!expectedIds.includes(mc.id)) {
          expectedIds.push(mc.id);
        }
      }
    }

    const res = retrieveChunks(chunks, documents, {
      query: qCase.query,
      limit: safeK,
      specialty: qCase.specialtyFilter,
    });
    const retrievedIds = res.matches.map((m) => m.chunk.id);
    const expectedSet = new Set(expectedIds);

    let precisionAtK = 0;
    let recallAtK = 0;
    let reciprocalRank = 0;
    let zeroRelevantFalsePositiveCount = 0;

    if (expectedIds.length === 0) {
      zeroRelevantFalsePositiveCount = retrievedIds.length;
      precisionAtK = retrievedIds.length === 0 ? 1 : 0;
      recallAtK = retrievedIds.length === 0 ? 1 : 0;
    } else {
      const truePositives = retrievedIds.filter((id) => expectedSet.has(id)).length;
      precisionAtK = retrievedIds.length === 0 ? 0 : Number((truePositives / safeK).toFixed(4));
      recallAtK = Number((truePositives / expectedIds.length).toFixed(4));
      const firstHitIdx = retrievedIds.findIndex((id) => expectedSet.has(id));
      reciprocalRank = firstHitIdx >= 0 ? Number((1 / (firstHitIdx + 1)).toFixed(4)) : 0;
    }

    perQueryResults.push({
      id: qCase.id,
      category: qCase.category,
      query: qCase.query,
      expectedRelevantChunkIds: expectedIds,
      retrievedChunkIds: retrievedIds,
      precisionAtK,
      recallAtK,
      reciprocalRank,
      zeroRelevantFalsePositiveCount,
      knownLimitationNote: qCase.knownLimitationNote,
    });

    if (expectedIds.length > 0 && (recallAtK < 1 || reciprocalRank < 1)) {
      knownFailureCases.push({
        queryId: qCase.id,
        category: qCase.category,
        query: qCase.query,
        reason:
          qCase.knownLimitationNote ??
          'Lexical BM25 ranking missed or demoted an expected relevant chunk.',
        recallAtK,
        precisionAtK,
      });
    }
  }

  const relevantQueries = perQueryResults.filter((r) => r.expectedRelevantChunkIds.length > 0);
  const zeroQueries = perQueryResults.filter((r) => r.expectedRelevantChunkIds.length === 0);

  const avg = (vals: number[]): number =>
    vals.length === 0 ? 0 : Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(4));

  return {
    evaluationScope: 'synthetic-software-evaluation-not-clinical-validation',
    rankingMethod: 'bm25-lexical',
    k: safeK,
    queryCount: perQueryResults.length,
    queriesWithRelevantExpectations: relevantQueries.length,
    zeroRelevantQueryCount: zeroQueries.length,
    datasetSize: {
      documentCount: documents.length,
      chunkCount: chunks.length,
      specialtyCount: specialties.size,
      specialties: Array.from(specialties).sort(),
    },
    metrics: {
      meanPrecisionAtK: avg(relevantQueries.map((r) => r.precisionAtK)),
      meanRecallAtK: avg(relevantQueries.map((r) => r.recallAtK)),
      meanReciprocalRank: avg(relevantQueries.map((r) => r.reciprocalRank)),
      zeroRelevantTrueNegativeRate: avg(
        zeroQueries.map((r) => (r.zeroRelevantFalsePositiveCount === 0 ? 1 : 0)),
      ),
    },
    perQueryResults,
    knownFailureCases,
  };
}
