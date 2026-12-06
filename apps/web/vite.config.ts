/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, Plugin} from 'vite';

const FORBIDDEN_SERVER_SPECIFIERS = [
  '@medforge/providers-server',
  '@medforge/knowledge-server',
  '@medforge/assessment-server',
  '@medforge/adaptive-server',
  '@medforge/api',
  '@anthropic-ai/sdk',
  '@google/genai',
  'openai',
  'pdfjs-dist',
  'hono',
  '@hono/node-server',
];

const FORBIDDEN_PATH_SEGMENTS = [
  '/packages/providers-server',
  '/packages/knowledge-server',
  '/packages/assessment-server',
  '/packages/adaptive-server',
  '/apps/api',
  '/node_modules/@anthropic-ai/sdk',
  '/node_modules/@google/genai',
  '/node_modules/openai',
  '/node_modules/pdfjs-dist',
  '/node_modules/hono',
  '/node_modules/@hono/node-server',
];

function stripQueryAndHash(id: string): string {
  return id.split('?')[0].split('#')[0];
}

function assertNotForbiddenTarget(rawTarget: string, originalSource: string): void {
  const normalized = stripQueryAndHash(rawTarget).replace(/\\/g, '/');

  for (const forbidden of FORBIDDEN_SERVER_SPECIFIERS) {
    if (normalized === forbidden || normalized.startsWith(`${forbidden}/`)) {
      throw new Error(
        `Security policy violation: "@medforge/web" cannot import server-only module "${originalSource}".`,
      );
    }
  }

  for (const segment of FORBIDDEN_PATH_SEGMENTS) {
    if (normalized.includes(`${segment}/`) || normalized.endsWith(segment)) {
      throw new Error(
        `Security policy violation: "@medforge/web" cannot import server-only path "${originalSource}".`,
      );
    }
  }
}

/**
 * Bundler-level safeguard preventing server-only packages, backend API code,
 * or live AI vendor SDKs from entering the client browser bundle via static imports,
 * dynamic imports, side-effect imports, re-exports, aliases, or relative paths.
 */
export function forbidServerOnlyImports(): Plugin {
  return {
    name: 'medforge-forbid-server-only-imports',
    enforce: 'pre',
    resolveId(source, importer) {
      assertNotForbiddenTarget(source, source);
      const clean = stripQueryAndHash(source);
      if (clean.startsWith('.') && importer) {
        const cleanImporter = stripQueryAndHash(importer);
        const resolved = path.resolve(path.dirname(cleanImporter), clean);
        assertNotForbiddenTarget(resolved, source);
      }
      return null;
    },
    load(id) {
      assertNotForbiddenTarget(id, id);
      return null;
    },
  };
}

// Security: Never inject API keys or secrets into the client bundle via Vite
// `define` or `VITE_*` environment variables. All live AI provider calls must
// route exclusively through the server-side `@medforge/api` proxy.
export default defineConfig({
  plugins: [forbidServerOnlyImports(), react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
    },
  },
  server: {
    // HMR is disabled in AI Studio via DISABLE_HMR env var.
    // Do not modify — file watching is disabled to prevent flickering during agent edits.
    hmr: process.env.DISABLE_HMR !== 'true',
    proxy: {
      '/api': 'http://127.0.0.1:3001',
    },
  },
});
