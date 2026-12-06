/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  createReferenceEvaluationDataset,
  createReferenceMedicalSourceRegistry,
  validateEvaluationDataset,
} from '@medforge/evaluation';

const registry = createReferenceMedicalSourceRegistry();
const dataset = createReferenceEvaluationDataset();
const validation = validateEvaluationDataset(dataset, registry);

console.log(
  JSON.stringify(
    {
      example: 'eval-load-validate-dataset',
      datasetId: dataset.datasetId,
      datasetVersion: dataset.datasetVersion,
      valid: validation.valid,
      caseCount: validation.caseCount,
      countsBySpecialty: validation.countsBySpecialty,
      countsBySplit: validation.countsBySplit,
      countsByTaskType: validation.countsByTaskType,
      medicallyReviewed: dataset.medicallyReviewed,
      clinicallyValidated: dataset.clinicallyValidated,
    },
    null,
    2,
  ),
);

if (!validation.valid) {
  process.exitCode = 1;
}
