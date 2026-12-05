/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'node:fs';
import path from 'node:path';
import {describe, expect, it} from 'vitest';

const repoRoot = path.resolve(import.meta.dirname, '../../..');

interface WorkspaceRule {
  dir: string;
  allowedInternalDeps: string[];
  forbiddenDeps: string[];
}

const LIVE_AI_VENDOR_SDKS = ['@google/genai', '@anthropic-ai/sdk', 'openai'];

const WORKSPACE_RULES: WorkspaceRule[] = [
  {
    dir: 'packages/schemas',
    allowedInternalDeps: [],
    forbiddenDeps: [
      'react',
      'react-dom',
      'hono',
      '@hono/node-server',
      '@medforge/core',
      '@medforge/providers',
      '@medforge/web',
      '@medforge/api',
      ...LIVE_AI_VENDOR_SDKS,
    ],
  },
  {
    dir: 'packages/core',
    allowedInternalDeps: ['@medforge/schemas'],
    forbiddenDeps: [
      'react',
      'react-dom',
      'hono',
      '@hono/node-server',
      '@medforge/providers',
      '@medforge/web',
      '@medforge/api',
      ...LIVE_AI_VENDOR_SDKS,
    ],
  },
  {
    dir: 'packages/providers',
    allowedInternalDeps: ['@medforge/schemas'],
    forbiddenDeps: [
      'react',
      'react-dom',
      'hono',
      '@hono/node-server',
      '@medforge/web',
      '@medforge/api',
      ...LIVE_AI_VENDOR_SDKS,
    ],
  },
  {
    dir: 'apps/api',
    allowedInternalDeps: ['@medforge/schemas', '@medforge/core', '@medforge/providers'],
    forbiddenDeps: ['react', 'react-dom', '@medforge/web', ...LIVE_AI_VENDOR_SDKS],
  },
  {
    dir: 'apps/web',
    allowedInternalDeps: ['@medforge/schemas', '@medforge/core'],
    forbiddenDeps: ['@medforge/api', '@medforge/providers', 'hono', '@hono/node-server', ...LIVE_AI_VENDOR_SDKS],
  },
];

function collectSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'dist' || entry.name === 'node_modules') continue;
      results.push(...collectSourceFiles(fullPath));
    } else if (
      (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) &&
      !entry.name.endsWith('.test.ts') &&
      !entry.name.endsWith('.test.tsx')
    ) {
      results.push(fullPath);
    }
  }
  return results;
}

describe('Monorepo package boundary enforcement across all 5 workspaces', () => {
  it.each(WORKSPACE_RULES)(
    '$dir declares only allowed internal deps and imports no forbidden packages',
    (rule) => {
      const pkgJson = JSON.parse(
        fs.readFileSync(path.join(repoRoot, rule.dir, 'package.json'), 'utf8'),
      ) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
        peerDependencies?: Record<string, string>;
      };

      const declaredDeps = new Set([
        ...Object.keys(pkgJson.dependencies ?? {}),
        ...Object.keys(pkgJson.peerDependencies ?? {}),
      ]);

      for (const dep of declaredDeps) {
        if (dep.startsWith('@medforge/')) {
          expect(rule.allowedInternalDeps).toContain(dep);
        }
      }

      for (const forbidden of rule.forbiddenDeps) {
        expect(declaredDeps.has(forbidden)).toBe(false);
      }

      const sourceFiles = collectSourceFiles(path.join(repoRoot, rule.dir, 'src'));
      expect(sourceFiles.length).toBeGreaterThan(0);

      for (const filePath of sourceFiles) {
        const content = fs.readFileSync(filePath, 'utf8');
        for (const forbidden of rule.forbiddenDeps) {
          const importPattern = new RegExp(`from\\s+['"]${forbidden}(?:/|['"])`);
          expect(content).not.toMatch(importPattern);
        }
      }
    },
  );

  it('verifies developer examples consume only public @medforge/* entrypoints', () => {
    const exampleFiles = ['examples/study-time-calculator.ts', 'examples/assessment-scorer.ts'];

    for (const relPath of exampleFiles) {
      const content = fs.readFileSync(path.join(repoRoot, relPath), 'utf8');
      expect(content).not.toMatch(/from\s+['"]\.\.\/(?:packages|apps)\//);
      expect(content).toMatch(/from\s+['"]@medforge\/(?:core|schemas)['"]/);
    }
  });
});
