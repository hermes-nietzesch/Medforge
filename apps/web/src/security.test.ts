/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'node:fs';
import path from 'node:path';
import {build, Plugin} from 'vite';
import {describe, expect, it} from 'vitest';
import {forbidServerOnlyImports} from '../vite.config';

const webRoot = path.resolve(import.meta.dirname, '..');
const repoRoot = path.resolve(webRoot, '../..');

function virtualEntryPlugin(code: string, virtualImporter: string): Plugin {
  const normalizedTarget = virtualImporter.replace(/\\/g, '/');
  return {
    name: 'medforge-test-virtual-entry',
    enforce: 'pre',
    resolveId(source) {
      if (source.replace(/\\/g, '/') === normalizedTarget) {
        return normalizedTarget;
      }
      return null;
    },
    load(id) {
      if (id.replace(/\\/g, '/') === normalizedTarget) {
        return code;
      }
      return null;
    },
  };
}

async function runNegativeBundle(code: string, extraAliases: Record<string, string> = {}) {
  const virtualImporter = path.join(webRoot, 'src', '__forbidden_probe__.ts');
  await build({
    root: webRoot,
    logLevel: 'silent',
    resolve: {
      alias: {
        '@': path.resolve(webRoot, 'src'),
        ...extraAliases,
      },
    },
    plugins: [forbidServerOnlyImports(), virtualEntryPlugin(code, virtualImporter)],
    build: {
      write: false,
      minify: false,
      lib: {
        entry: virtualImporter,
        formats: ['es'],
      },
    },
  });
}

describe('@medforge/web security and boundary checks', () => {
  it('forbids server-only imports and secret injection in apps/web/vite.config.ts', () => {
    const viteConfig = fs.readFileSync(path.join(webRoot, 'vite.config.ts'), 'utf8');

    expect(viteConfig).not.toMatch(/process\.env\.GEMINI_API_KEY/);
    expect(viteConfig).not.toMatch(/define\s*:/);
    expect(viteConfig).not.toMatch(/loadEnv/);
    expect(viteConfig).toMatch(/forbidServerOnlyImports/);
    expect(viteConfig).toMatch(/@medforge\/providers-server/);
  });

  it('keeps root .env.example free of real credentials and VITE_* secret variables', () => {
    const envExample = fs.readFileSync(path.join(repoRoot, '.env.example'), 'utf8');

    expect(envExample).not.toMatch(/AIza[0-9A-Za-z\-_]{35}/);
    expect(envExample).not.toMatch(/sk-(?:ant-)?[A-Za-z0-9\-_]{20,}/);
    expect(envExample).not.toMatch(/^VITE_.*(?:KEY|SECRET|TOKEN|PASSWORD)=/m);
  });

  it('does not depend on @medforge/api, @medforge/providers-server, or live AI SDKs', () => {
    const appPkg = JSON.parse(
      fs.readFileSync(path.join(webRoot, 'package.json'), 'utf8'),
    ) as {dependencies?: Record<string, string>};

    expect(appPkg.dependencies?.['@medforge/api']).toBeUndefined();
    expect(appPkg.dependencies?.['@medforge/providers-server']).toBeUndefined();
    expect(appPkg.dependencies?.['@medforge/knowledge-server']).toBeUndefined();
    expect(appPkg.dependencies?.['@medforge/assessment-server']).toBeUndefined();
    expect(appPkg.dependencies?.['@medforge/adaptive-server']).toBeUndefined();
    expect(appPkg.dependencies?.['@anthropic-ai/sdk']).toBeUndefined();
    expect(appPkg.dependencies?.['@google/genai']).toBeUndefined();
    expect(appPkg.dependencies?.['openai']).toBeUndefined();
    expect(appPkg.dependencies?.['pdfjs-dist']).toBeUndefined();

    const topBar = fs.readFileSync(
      path.join(webRoot, 'src/components/TopBar.tsx'),
      'utf8',
    );
    expect(topBar).not.toMatch(/picsum\.photos/i);
  });

  it('rejects forbidden server imports across static, dynamic, side-effect, re-export, relative, and alias paths in Vite build', async () => {
    const serverIndex = path.join(repoRoot, 'packages/providers-server/src/index.ts');

    await expect(
      runNegativeBundle("import {loadProviderConfig} from '@medforge/providers-server'; export {loadProviderConfig};"),
    ).rejects.toThrow(/Security policy violation/);

    await expect(
      runNegativeBundle("import {ingestDocumentBuffer} from '@medforge/knowledge-server'; export {ingestDocumentBuffer};"),
    ).rejects.toThrow(/Security policy violation/);

    await expect(
      runNegativeBundle("import {InMemoryAssessmentAttemptStore} from '@medforge/assessment-server'; export {InMemoryAssessmentAttemptStore};"),
    ).rejects.toThrow(/Security policy violation/);

    await expect(
      runNegativeBundle("import 'pdfjs-dist/legacy/build/pdf.mjs'; export const ok = true;"),
    ).rejects.toThrow(/Security policy violation/);

    await expect(
      runNegativeBundle("export const loadOpenAI = () => import('openai');"),
    ).rejects.toThrow(/Security policy violation/);

    await expect(
      runNegativeBundle("import '@google/genai'; export const ok = true;"),
    ).rejects.toThrow(/Security policy violation/);

    await expect(
      runNegativeBundle("export * from '@anthropic-ai/sdk';"),
    ).rejects.toThrow(/Security policy violation/);

    await expect(
      runNegativeBundle("import {loadProviderConfig} from '../../../packages/providers-server/src/index.ts'; export {loadProviderConfig};"),
    ).rejects.toThrow(/Security policy violation/);

    await expect(
      runNegativeBundle("import {loadProviderConfig} from '@server-alias'; export {loadProviderConfig};", {
        '@server-alias': serverIndex,
      }),
    ).rejects.toThrow(/Security policy violation/);
  }, 20000);
});
