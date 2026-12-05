/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {describe, expect, it} from 'vitest';

const repoRoot = path.resolve(import.meta.dirname, '../../..');
const tsxCli = path.join(repoRoot, 'node_modules/tsx/dist/cli.mjs');

function runExample(relativeScriptPath: string): Record<string, unknown> {
  const stdout = execFileSync(process.execPath, [tsxCli, path.join(repoRoot, relativeScriptPath)], {
    cwd: repoRoot,
    encoding: 'utf8',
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
});
