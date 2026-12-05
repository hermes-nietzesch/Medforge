/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'node:fs';
import path from 'node:path';
import {describe, expect, it} from 'vitest';

const webRoot = path.resolve(import.meta.dirname, '..');
const repoRoot = path.resolve(webRoot, '../..');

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
    expect(appPkg.dependencies?.['@anthropic-ai/sdk']).toBeUndefined();
    expect(appPkg.dependencies?.['@google/genai']).toBeUndefined();
    expect(appPkg.dependencies?.['openai']).toBeUndefined();

    const topBar = fs.readFileSync(
      path.join(webRoot, 'src/components/TopBar.tsx'),
      'utf8',
    );
    expect(topBar).not.toMatch(/picsum\.photos/i);
  });
});
