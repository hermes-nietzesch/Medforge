/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, Plugin} from 'vite';

const FORBIDDEN_SERVER_IMPORTS = [
  '@medforge/providers-server',
  '@medforge/api',
  '@anthropic-ai/sdk',
  '@google/genai',
  'openai',
];

/**
 * Bundler-level safeguard preventing server-only packages or live AI SDKs
 * from entering the client browser bundle.
 */
function forbidServerOnlyImports(): Plugin {
  return {
    name: 'medforge-forbid-server-only-imports',
    enforce: 'pre',
    resolveId(source) {
      const normalized = source.replace(/\\/g, '/');
      for (const forbidden of FORBIDDEN_SERVER_IMPORTS) {
        if (
          normalized === forbidden ||
          normalized.startsWith(`${forbidden}/`) ||
          normalized.includes('/packages/providers-server') ||
          normalized.includes('/apps/api')
        ) {
          throw new Error(
            `Security policy violation: "@medforge/web" cannot import server-only module "${source}".`,
          );
        }
      }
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
