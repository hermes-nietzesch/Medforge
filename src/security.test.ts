/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'node:fs';
import path from 'node:path';
import {describe, expect, it} from 'vitest';

const rootDir = path.resolve(__dirname, '..');

describe('Security foundation checks', () => {
  it('does not inject API keys via Vite define in vite.config.ts', () => {
    const viteConfig = fs.readFileSync(path.join(rootDir, 'vite.config.ts'), 'utf8');

    expect(viteConfig).not.toMatch(/process\.env\.GEMINI_API_KEY/);
    expect(viteConfig).not.toMatch(/define\s*:/);
    expect(viteConfig).not.toMatch(/loadEnv/);
  });

  it('keeps .env.example free of real credentials and VITE_* secret variables', () => {
    const envExample = fs.readFileSync(path.join(rootDir, '.env.example'), 'utf8');

    expect(envExample).not.toMatch(/AIza[0-9A-Za-z\-_]{35}/);
    expect(envExample).not.toMatch(/sk-(?:ant-)?[A-Za-z0-9\-_]{20,}/);
    expect(envExample).not.toMatch(/^VITE_.*(?:KEY|SECRET|TOKEN|PASSWORD)=/m);
  });
});
