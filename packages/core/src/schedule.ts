/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {formatMinutesToTime, parseTimeToMinutes} from './sessions.js';

export interface TimeCommitment {
  label: string;
  startTime: string;
  endTime: string;
}

export interface AvailableStudySlot {
  startTime: string;
  endTime: string;
  durationMinutes: number;
}

export interface CalculateAvailableStudyTimeInput {
  dayStart: string;
  dayEnd: string;
  commitments: readonly TimeCommitment[];
  minimumBlockMinutes?: number;
}

export interface AvailableStudyTimeResult {
  dayStart: string;
  dayEnd: string;
  totalWindowMinutes: number;
  totalCommittedMinutes: number;
  totalAvailableMinutes: number;
  availableSlots: AvailableStudySlot[];
}

/**
 * Computes free study intervals within [dayStart, dayEnd] around fixed commitments.
 * Overlapping, adjacent, and out-of-window commitments are normalized deterministically.
 */
export function calculateAvailableStudyTime(
  input: CalculateAvailableStudyTimeInput,
): AvailableStudyTimeResult {
  const windowStart = parseTimeToMinutes(input.dayStart);
  const windowEnd = parseTimeToMinutes(input.dayEnd);

  if (windowEnd <= windowStart) {
    throw new Error('dayEnd must be strictly after dayStart');
  }

  const minBlock = input.minimumBlockMinutes ?? 15;
  if (!Number.isInteger(minBlock) || minBlock < 1) {
    throw new RangeError('minimumBlockMinutes must be a positive integer');
  }

  const clippedIntervals: Array<{start: number; end: number}> = [];
  for (const commitment of input.commitments) {
    const start = parseTimeToMinutes(commitment.startTime);
    const end = parseTimeToMinutes(commitment.endTime);
    if (end <= start) {
      throw new Error(`Commitment "${commitment.label}" endTime must be after startTime`);
    }
    const clippedStart = Math.max(start, windowStart);
    const clippedEnd = Math.min(end, windowEnd);
    if (clippedEnd > clippedStart) {
      clippedIntervals.push({start: clippedStart, end: clippedEnd});
    }
  }

  clippedIntervals.sort((a, b) => a.start - b.start || a.end - b.end);

  const merged: Array<{start: number; end: number}> = [];
  for (const interval of clippedIntervals) {
    const prev = merged[merged.length - 1];
    if (!prev || interval.start > prev.end) {
      merged.push({...interval});
    } else {
      prev.end = Math.max(prev.end, interval.end);
    }
  }

  let totalCommittedMinutes = 0;
  for (const interval of merged) {
    totalCommittedMinutes += interval.end - interval.start;
  }

  const availableSlots: AvailableStudySlot[] = [];
  let cursor = windowStart;

  for (const busy of merged) {
    if (busy.start > cursor) {
      const duration = busy.start - cursor;
      if (duration >= minBlock) {
        availableSlots.push({
          startTime: formatMinutesToTime(cursor),
          endTime: formatMinutesToTime(busy.start),
          durationMinutes: duration,
        });
      }
    }
    cursor = Math.max(cursor, busy.end);
  }

  if (cursor < windowEnd) {
    const duration = windowEnd - cursor;
    if (duration >= minBlock) {
      availableSlots.push({
        startTime: formatMinutesToTime(cursor),
        endTime: formatMinutesToTime(windowEnd),
        durationMinutes: duration,
      });
    }
  }

  const totalAvailableMinutes = availableSlots.reduce(
    (sum, slot) => sum + slot.durationMinutes,
    0,
  );

  return {
    dayStart: input.dayStart,
    dayEnd: input.dayEnd,
    totalWindowMinutes: windowEnd - windowStart,
    totalCommittedMinutes,
    totalAvailableMinutes,
    availableSlots,
  };
}
