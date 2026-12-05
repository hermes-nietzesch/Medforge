/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export {sha256Hex} from './hash.js';
export {
  normalizeEducationalText,
  type TextNormalizationOptions,
  type TextNormalizationResult,
} from './normalization.js';
export {
  buildEvidencePageFields,
  resolveSpanPageRange,
  type SpanPageRange,
} from './pageRange.js';
export {
  assertSourceIntegrity,
  SourceIntegrityError,
  validateSourceIntegrity,
  type SourceIntegrityResult,
} from './integrity.js';
export {chunkSourceDocument, type ChunkingOptions} from './chunking.js';
export {ingestTextDocument, type TextIngestionInput} from './ingestion.js';
export {
  computeEvidenceCoverage,
  verifyEvidenceReference,
  type EvidenceVerificationReport,
  type VerifyEvidenceOptions,
} from './provenance.js';
export {EVIDENCE_VALIDATION_NOTE, validateKnowledgeObject} from './validation.js';
export {
  classifyEducationalCategory,
  extractConceptsDeterministically,
  normalizeConceptKey,
} from './conceptExtraction.js';
export {
  buildDeterministicKnowledgeObject,
  createUnverifiedClaim,
  type BuildKnowledgeObjectInput,
  type UnverifiedClaimInput,
} from './knowledgeObjects.js';
export {retrieveChunks, tokenizeMedicalText} from './retrieval.js';
export {
  deduplicateChunks,
  deduplicateDocuments,
  detectDuplicateConcepts,
  type ChunkProvenanceOrigin,
  type DeduplicatedChunkRecord,
  type DocumentDeduplicationResult,
  type DuplicateConceptGroup,
} from './deduplication.js';
export {
  runSyntheticRetrievalBenchmark,
  SYNTHETIC_BENCHMARK_QUERIES,
  SYNTHETIC_BENCHMARK_SEEDS,
  type BenchmarkQueryCase,
  type BenchmarkQueryCategory,
  type BenchmarkQueryEvaluation,
  type BenchmarkSourceSeed,
  type SyntheticRetrievalBenchmarkReport,
} from './benchmark.js';
