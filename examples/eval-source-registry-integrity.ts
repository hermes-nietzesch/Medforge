/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  createReferenceMedicalSourceRegistry,
  validateMedicalSourceRegistry,
} from '@medforge/evaluation';

const registry = createReferenceMedicalSourceRegistry();
const validation = validateMedicalSourceRegistry(registry);

console.log(
  JSON.stringify(
    {
      example: 'eval-source-registry-integrity',
      registryId: registry.registryId,
      registryVersion: registry.registryVersion,
      valid: validation.valid,
      sourceCount: validation.sourceCount,
      errors: validation.errors,
      redistributionPolicy: registry.redistributionPolicy,
    },
    null,
    2,
  ),
);

if (!validation.valid) {
  process.exitCode = 1;
}
