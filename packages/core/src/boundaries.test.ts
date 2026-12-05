/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'node:fs';
import path from 'node:path';
import {describe, expect, it} from 'vitest';

const repoRoot = path.resolve(import.meta.dirname, '../../..');

const FORBIDDEN_REUSABLE_DEPS = [
  'react',
  'react-dom',
  'hono',
  '@hono/node-server',
  '@medforge/web',
  '@medforge/api',
  '@google/genai',
  '@anthropic-ai/sdk',
  'openai',
];

function collectTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'dist' || entry.name === 'node_modules') continue;
      results.push(...collectTsFiles(fullPath));
    } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) {
      results.push(fullPath);
    }
  }
  return results;
}

describe('Monorepo package boundary enforcement', () => {
  it.each(['packages/schemas', 'packages/core', 'packages/providers'])(
    '%s declares no forbidden frontend, backend, or vendor SDK dependencies',
    (pkgRelDir) => {
      const pkgJson = JSON.parse(
        fs.readFileSync(path.join(repoRoot, pkgRelDir, 'package.json'), 'utf8'),
      ) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
        peerDependencies?: Record<string, string>;
      };

      const allDeps = new Set([
        ...Object.keys(pkgJson.dependencies ?? {}),
        ...Object.keys(pkgJson.peerDependencies ?? {}),
      ]);

      for (const forbidden of FORBIDDEN_REUSABLE_DEPS) {
        expect(allDeps.has(forbidden)).toBe(false);
      }

      const sourceFiles = collectTsFiles(path.join(repoRoot, pkgRelDir, 'src'));
      expect(sourceFiles.length).toBeGreaterThan(0);

      for (const filePath of sourceFiles) {
        const content = fs.readFileSync(filePath, 'utf8');
        for (const forbidden of FORBIDDEN_REUSABLE_DEPS) {
          const importPattern = new RegExp(`from\\s+['"]${forbidden}(?:/|['"])`);
          expect(content).not.toMatch(importPattern);
        }
      }
    },
  );
});
