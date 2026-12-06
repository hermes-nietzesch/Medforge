/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {sha256Hex} from '@medforge/knowledge';

/**
 * Deterministic xorshift32 PRNG seeded from a SHA-256 digest of `seed`.
 */
export function createSeededRng(seed: string): () => number {
  const digest = sha256Hex(seed);
  let state = Number.parseInt(digest.slice(0, 8), 16) >>> 0;
  if (state === 0) {
    state = 0x6d2b79f5;
  }

  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x100000000;
  };
}

/**
 * Deterministically shuffles an array using Fisher-Yates with `createSeededRng`.
 */
export function seededShuffle<T>(items: readonly T[], seed: string): T[] {
  const copy = [...items];
  const nextRand = createSeededRng(seed);
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(nextRand() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

export function roundToPrecision(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function normalizeQuestionText(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function approxEqual(a: number, b: number, epsilon = 1e-6): boolean {
  return Math.abs(a - b) <= epsilon;
}
