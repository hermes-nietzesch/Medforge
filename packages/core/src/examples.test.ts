/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {describe, expect, it} from 'vitest';

const repoRoot = path.resolve(import.meta.dirname, '../../..');
const tsxCli = path.join(repoRoot, 'node_modules/tsx/dist/cli.mjs');

function runExample(
  relativeScriptPath: string,
  envOverrides: Record<string, string> = {},
): Record<string, unknown> {
  const stdout = execFileSync(process.execPath, [tsxCli, path.join(repoRoot, relativeScriptPath)], {
    cwd: repoRoot,
    encoding: 'utf8',
    env: {...process.env, ...envOverrides},
  });
  return JSON.parse(stdout) as Record<string, unknown>;
}

describe('Executable developer examples', () => {
  it('runs examples/study-time-calculator.ts and outputs deterministic available blocks', () => {
    const output = runExample('examples/study-time-calculator.ts');

    expect(output.example).toBe('study-time-calculator');
    expect(output.educationalUseOnly).toBe(true);
    expect(output.normalizedTopicCount).toBe(2);
    expect(output.totalCommittedMinutes).toBe(480);
    expect(output.totalAvailableMinutes).toBe(510);
    expect(output.availableSlots).toEqual([
      {startTime: '05:00', endTime: '08:00', durationMinutes: 180},
      {startTime: '15:00', endTime: '15:30', durationMinutes: 30},
      {startTime: '16:30', endTime: '21:30', durationMinutes: 300},
    ]);
  });

  it('runs examples/assessment-scorer.ts and validates + scores synthetic responses', () => {
    const output = runExample('examples/assessment-scorer.ts');

    expect(output.example).toBe('assessment-scorer');
    expect(output.educationalUseOnly).toBe(true);
    expect(output.clinicallyValidated).toBe(false);
    expect(output.totalQuestions).toBe(2);
    expect(output.correctCount).toBe(1);
    expect(output.incorrectCount).toBe(1);
    expect(output.scorePercent).toBe(50);
  });

  it('runs offline provider examples without credentials or network access', () => {
    const mockOut = runExample('examples/provider-mock-execution.ts');
    expect(mockOut.example).toBe('provider-mock-execution');
    expect(mockOut.executionMode).toBe('mock');
    expect(mockOut.simulated).toBe(true);

    const regOut = runExample('examples/provider-registry-selection.ts');
    expect(regOut.example).toBe('provider-registry-selection');
    expect(regOut.defaultProviderId).toBe('mock');
    expect(String(regOut.missingExplicitLookupResult)).toMatch(/PROVIDER_NOT_FOUND/);

    const errOut = runExample('examples/provider-errors-and-cancellation.ts');
    expect(errOut.example).toBe('provider-errors-and-cancellation');
    expect(errOut.cancelledError).toMatchObject({code: 'REQUEST_CANCELLED', category: 'cancelled'});
    expect(errOut.validationError).toMatchObject({
      code: 'INVALID_PROVIDER_REQUEST',
      category: 'validation',
    });
  });

  it('keeps examples/provider-live-server-execution.ts safely disabled without explicit opt-in', () => {
    const liveGuardOut = runExample('examples/provider-live-server-execution.ts', {
      ENABLE_LIVE_AI: 'false',
      AI_PROVIDER: 'mock',
    });
    expect(liveGuardOut.example).toBe('provider-live-server-execution');
    expect(liveGuardOut.executed).toBe(false);
  });
});
