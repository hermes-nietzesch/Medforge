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
  forbiddenSpecifiers: string[];
  forbiddenRelativeSegments: string[];
}

const LIVE_AI_VENDOR_SDKS = ['@google/genai', '@anthropic-ai/sdk', 'openai'];
const SERVER_ONLY_PARSERS = [
  'pdfjs-dist',
  '@medforge/knowledge-server',
  '@medforge/assessment-server',
];

const WORKSPACE_RULES: WorkspaceRule[] = [
  {
    dir: 'packages/schemas',
    allowedInternalDeps: [],
    forbiddenSpecifiers: [
      'react',
      'react-dom',
      'hono',
      '@hono/node-server',
      '@medforge/core',
      '@medforge/knowledge',
      '@medforge/assessment',
      '@medforge/providers',
      '@medforge/providers-server',
      '@medforge/web',
      '@medforge/api',
      ...SERVER_ONLY_PARSERS,
      ...LIVE_AI_VENDOR_SDKS,
    ],
    forbiddenRelativeSegments: [
      'packages/core',
      'packages/knowledge',
      'packages/knowledge-server',
      'packages/assessment',
      'packages/assessment-server',
      'packages/providers',
      'packages/providers-server',
      'apps/web',
      'apps/api',
    ],
  },
  {
    dir: 'packages/core',
    allowedInternalDeps: ['@medforge/schemas'],
    forbiddenSpecifiers: [
      'react',
      'react-dom',
      'hono',
      '@hono/node-server',
      '@medforge/knowledge',
      '@medforge/assessment',
      '@medforge/providers',
      '@medforge/providers-server',
      '@medforge/web',
      '@medforge/api',
      ...SERVER_ONLY_PARSERS,
      ...LIVE_AI_VENDOR_SDKS,
    ],
    forbiddenRelativeSegments: [
      'packages/knowledge',
      'packages/knowledge-server',
      'packages/assessment',
      'packages/assessment-server',
      'packages/providers',
      'packages/providers-server',
      'apps/web',
      'apps/api',
    ],
  },
  {
    dir: 'packages/knowledge',
    allowedInternalDeps: ['@medforge/schemas', '@medforge/core'],
    forbiddenSpecifiers: [
      'react',
      'react-dom',
      'hono',
      '@hono/node-server',
      '@medforge/assessment',
      '@medforge/providers-server',
      '@medforge/web',
      '@medforge/api',
      ...SERVER_ONLY_PARSERS,
      ...LIVE_AI_VENDOR_SDKS,
    ],
    forbiddenRelativeSegments: [
      'packages/knowledge-server',
      'packages/assessment',
      'packages/assessment-server',
      'packages/providers-server',
      'apps/web',
      'apps/api',
    ],
  },
  {
    dir: 'packages/assessment',
    allowedInternalDeps: ['@medforge/schemas', '@medforge/core', '@medforge/knowledge'],
    forbiddenSpecifiers: [
      'react',
      'react-dom',
      'hono',
      '@hono/node-server',
      '@medforge/providers',
      '@medforge/providers-server',
      '@medforge/web',
      '@medforge/api',
      'node:fs',
      'node:http',
      'node:https',
      'node:child_process',
      ...SERVER_ONLY_PARSERS,
      ...LIVE_AI_VENDOR_SDKS,
    ],
    forbiddenRelativeSegments: [
      'packages/knowledge-server',
      'packages/assessment-server',
      'packages/providers',
      'packages/providers-server',
      'apps/web',
      'apps/api',
    ],
  },
  {
    dir: 'packages/knowledge-server',
    allowedInternalDeps: [
      '@medforge/schemas',
      '@medforge/core',
      '@medforge/knowledge',
      '@medforge/providers',
      '@medforge/providers-server',
    ],
    forbiddenSpecifiers: [
      'react',
      'react-dom',
      'hono',
      '@hono/node-server',
      '@medforge/assessment-server',
      '@medforge/web',
      '@medforge/api',
    ],
    forbiddenRelativeSegments: ['packages/assessment-server', 'apps/web', 'apps/api'],
  },
  {
    dir: 'packages/assessment-server',
    allowedInternalDeps: [
      '@medforge/schemas',
      '@medforge/core',
      '@medforge/knowledge',
      '@medforge/assessment',
      '@medforge/providers',
      '@medforge/providers-server',
    ],
    forbiddenSpecifiers: [
      'react',
      'react-dom',
      'hono',
      '@hono/node-server',
      '@medforge/knowledge-server',
      'pdfjs-dist',
      '@medforge/web',
      '@medforge/api',
    ],
    forbiddenRelativeSegments: ['packages/knowledge-server', 'apps/web', 'apps/api'],
  },
  {
    dir: 'packages/providers',
    allowedInternalDeps: ['@medforge/schemas'],
    forbiddenSpecifiers: [
      'react',
      'react-dom',
      'hono',
      '@hono/node-server',
      '@medforge/providers-server',
      '@medforge/web',
      '@medforge/api',
      ...SERVER_ONLY_PARSERS,
      ...LIVE_AI_VENDOR_SDKS,
    ],
    forbiddenRelativeSegments: [
      'packages/knowledge-server',
      'packages/assessment-server',
      'packages/providers-server',
      'apps/web',
      'apps/api',
    ],
  },
  {
    dir: 'packages/providers-server',
    allowedInternalDeps: ['@medforge/schemas', '@medforge/core', '@medforge/providers'],
    forbiddenSpecifiers: [
      'react',
      'react-dom',
      'hono',
      '@hono/node-server',
      '@medforge/web',
      '@medforge/api',
      ...SERVER_ONLY_PARSERS,
    ],
    forbiddenRelativeSegments: [
      'packages/knowledge-server',
      'packages/assessment-server',
      'apps/web',
      'apps/api',
    ],
  },
  {
    dir: 'packages/adaptive',
    allowedInternalDeps: [
      '@medforge/schemas',
      '@medforge/core',
      '@medforge/knowledge',
      '@medforge/assessment',
    ],
    forbiddenSpecifiers: [
      'react',
      'react-dom',
      'hono',
      '@hono/node-server',
      '@medforge/providers',
      '@medforge/providers-server',
      '@medforge/adaptive-server',
      '@medforge/web',
      '@medforge/api',
      'node:fs',
      'node:http',
      'node:https',
      'node:child_process',
      ...SERVER_ONLY_PARSERS,
      ...LIVE_AI_VENDOR_SDKS,
    ],
    forbiddenRelativeSegments: [
      'packages/knowledge-server',
      'packages/assessment-server',
      'packages/adaptive-server',
      'packages/providers',
      'packages/providers-server',
      'apps/web',
      'apps/api',
    ],
  },
  {
    dir: 'packages/adaptive-server',
    allowedInternalDeps: [
      '@medforge/schemas',
      '@medforge/core',
      '@medforge/assessment',
      '@medforge/assessment-server',
      '@medforge/adaptive',
      '@medforge/providers',
    ],
    forbiddenSpecifiers: [
      'react',
      'react-dom',
      'hono',
      '@hono/node-server',
      '@medforge/knowledge-server',
      'pdfjs-dist',
      '@medforge/web',
      '@medforge/api',
      ...LIVE_AI_VENDOR_SDKS,
    ],
    forbiddenRelativeSegments: ['packages/knowledge-server', 'apps/web', 'apps/api'],
  },
  {
    dir: 'packages/evaluation',
    allowedInternalDeps: [
      '@medforge/schemas',
      '@medforge/core',
      '@medforge/knowledge',
      '@medforge/assessment',
      '@medforge/adaptive',
      '@medforge/providers',
    ],
    forbiddenSpecifiers: [
      'react',
      'react-dom',
      'hono',
      '@hono/node-server',
      '@medforge/providers-server',
      '@medforge/adaptive-server',
      '@medforge/web',
      '@medforge/api',
      ...SERVER_ONLY_PARSERS,
      ...LIVE_AI_VENDOR_SDKS,
    ],
    forbiddenRelativeSegments: [
      'packages/providers-server',
      'packages/knowledge-server',
      'packages/assessment-server',
      'packages/adaptive-server',
      'apps/web',
      'apps/api',
    ],
  },
  {
    dir: 'apps/api',
    allowedInternalDeps: [
      '@medforge/schemas',
      '@medforge/core',
      '@medforge/knowledge',
      '@medforge/knowledge-server',
      '@medforge/assessment',
      '@medforge/assessment-server',
      '@medforge/adaptive',
      '@medforge/adaptive-server',
      '@medforge/providers',
      '@medforge/providers-server',
    ],
    forbiddenSpecifiers: ['react', 'react-dom', '@medforge/web', ...LIVE_AI_VENDOR_SDKS],
    forbiddenRelativeSegments: ['apps/web'],
  },
  {
    dir: 'apps/web',
    allowedInternalDeps: ['@medforge/schemas', '@medforge/core'],
    forbiddenSpecifiers: [
      '@medforge/api',
      '@medforge/providers',
      '@medforge/providers-server',
      '@medforge/adaptive-server',
      'hono',
      '@hono/node-server',
      ...SERVER_ONLY_PARSERS,
      ...LIVE_AI_VENDOR_SDKS,
    ],
    forbiddenRelativeSegments: [
      'packages/providers-server',
      'packages/knowledge-server',
      'packages/assessment-server',
      'packages/adaptive-server',
      'apps/api',
    ],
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
      (entry.name.endsWith('.ts') ||
        entry.name.endsWith('.tsx') ||
        entry.name.endsWith('.mjs')) &&
      !entry.name.endsWith('.test.ts') &&
      !entry.name.endsWith('.test.tsx')
    ) {
      results.push(fullPath);
    }
  }
  return results;
}

/**
 * Extracts static imports, side-effect imports, re-exports, dynamic import(),
 * template-literal import(), require(), and createRequire() specifiers.
 */
function extractModuleSpecifiers(sourceCode: string): string[] {
  const specifiers: string[] = [];
  const patterns = [
    /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"`]([^'"`$]+)['"`]\s*\)/g,
    /\b(?:require|createRequire)\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];
  for (const pattern of patterns) {
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(sourceCode)) !== null) {
      specifiers.push(match[1]);
    }
  }
  return specifiers;
}

describe('Monorepo package boundary enforcement across all 10 workspaces', () => {
  it.each(WORKSPACE_RULES)(
    '$dir enforces manifest and static/dynamic/re-export/relative import boundaries',
    (rule) => {
      const pkgJson = JSON.parse(
        fs.readFileSync(path.join(repoRoot, rule.dir, 'package.json'), 'utf8'),
      ) as {
        dependencies?: Record<string, string>;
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

      for (const forbidden of rule.forbiddenSpecifiers) {
        expect(declaredDeps.has(forbidden)).toBe(false);
      }

      const sourceFiles = collectSourceFiles(path.join(repoRoot, rule.dir, 'src'));
      expect(sourceFiles.length).toBeGreaterThan(0);

      for (const filePath of sourceFiles) {
        const content = fs.readFileSync(filePath, 'utf8');
        const specifiers = extractModuleSpecifiers(content);

        for (const spec of specifiers) {
          for (const forbidden of rule.forbiddenSpecifiers) {
            expect(spec === forbidden || spec.startsWith(`${forbidden}/`)).toBe(false);
          }

          if (spec.startsWith('.') || spec.startsWith('@/')) {
            const resolved = spec.startsWith('@/')
              ? path.resolve(repoRoot, rule.dir, 'src', spec.slice(2)).replace(/\\/g, '/')
              : path.resolve(path.dirname(filePath), spec).replace(/\\/g, '/');
            for (const segment of rule.forbiddenRelativeSegments) {
              expect(resolved.includes(`/${segment}/`) || resolved.endsWith(`/${segment}`)).toBe(
                false,
              );
            }
          }
        }
      }
    },
  );

  it('verifies developer examples consume only public @medforge/* entrypoints', () => {
    const exampleFiles = [
      'examples/study-time-calculator.ts',
      'examples/assessment-scorer.ts',
      'examples/provider-mock-execution.ts',
      'examples/provider-registry-selection.ts',
      'examples/provider-errors-and-cancellation.ts',
      'examples/provider-live-server-execution.ts',
      'examples/knowledge-markdown-ingestion.ts',
      'examples/knowledge-pdf-ingestion.ts',
      'examples/knowledge-normalize-and-chunk.ts',
      'examples/knowledge-bm25-retrieval.ts',
      'examples/knowledge-object-validation.ts',
      'examples/knowledge-fabricated-evidence-check.ts',
      'examples/knowledge-mock-enrichment.ts',
      'examples/assessment-mcq-build-validate.ts',
      'examples/assessment-seq-rubric-score.ts',
      'examples/assessment-osce-checklist-score.ts',
      'examples/assessment-blueprint-assembly.ts',
      'examples/assessment-offline-generation.ts',
      'examples/assessment-fabricated-evidence-rejection.ts',
      'examples/assessment-attempt-lifecycle.ts',
      'examples/assessment-performance-summary.ts',
      'examples/assessment-quality-benchmark.ts',
      'examples/assessment-mock-ai-proposal.ts',
      'examples/eval-load-validate-dataset.ts',
      'examples/eval-source-registry-integrity.ts',
      'examples/eval-reject-fabricated-evidence.ts',
      'examples/eval-assessment-structure.ts',
      'examples/eval-educational-sequencing.ts',
      'examples/eval-hallucination-fixtures.ts',
      'examples/eval-mock-provider-comparison.ts',
      'examples/eval-generate-report.ts',
      'examples/eval-pending-human-review.ts',
      'examples/eval-invalidate-review-on-change.ts',
    ];

    for (const relPath of exampleFiles) {
      const content = fs.readFileSync(path.join(repoRoot, relPath), 'utf8');
      const specifiers = extractModuleSpecifiers(content);
      for (const spec of specifiers) {
        expect(spec.startsWith('..')).toBe(false);
      }
      expect(
        specifiers.some((spec) => spec.startsWith('@medforge/')),
      ).toBe(true);
    }
  });
});
