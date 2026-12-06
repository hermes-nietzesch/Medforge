# Third-Party Notices & License Inventory

## 1. Software vs. Educational Content Licensing Separation

- **MedForge Software (`LICENSE`):** All original MedForge AI TypeScript source code, scripts, SVG branding (`docs/assets/*.svg`), synthetic test fixtures (`examples/fixtures/*`), and documentation authored in this repository are licensed under the **Apache License 2.0** (`SPDX-License-Identifier: Apache-2.0`).
- **Third-Party Medical Reference Sources (`packages/evaluation/src/sourceRegistry.ts`):** Apache 2.0 applies **only** to MedForge's software and original synthetic text — it does **not** relicense third-party medical textbooks, clinical guidelines, or institutional materials. MedForge stores canonical metadata, URLs, and license/reuse terms only and redistributes **zero** copyrighted textbooks, proprietary question banks, or protected licensing exam items. See [docs/MEDICAL_SOURCE_POLICY.md](docs/MEDICAL_SOURCE_POLICY.md).
- **Icons, Fonts & UI Assets:**
  - Icons: `lucide-react` (`ISC` license)
  - Fonts: Standard system UI sans-serif font stack (no proprietary font files redistributed in the repository)
  - Branding & Screenshots: Original Apache-2.0 SVGs (`docs/assets/medforge-logo.svg`, `docs/assets/medforge-social-preview.svg`) and original screenshots of MedForge running with synthetic data (`docs/assets/screenshots/*.png`). No third-party vendor or medical-organization logos are used.

## 2. Direct npm Dependencies Inventory (from `package-lock.json`)

| Package | Locked Version | License | Role |
| --- | --- | --- | --- |
| `@anthropic-ai/sdk` | `1.17.0` | `Apache-2.0` | Server-only optional Anthropic adapter (`@medforge/providers-server`) |
| `@google/genai` | `3.7.0` | `Apache-2.0` | Server-only optional Gemini adapter (`@medforge/providers-server`) |
| `openai` | `7.71.0` | `Apache-2.0` | Server-only optional OpenAI adapter (`@medforge/providers-server`) |
| `pdfjs-dist` | `6.5.438` | `Apache-2.0` | Server-only isolated worker PDF text extraction (`@medforge/knowledge-server`) |
| `hono` | `4.13.23` | `MIT` | HTTP API framework (`@medforge/api`) |
| `@hono/node-server` | `2.1.11` | `MIT` | Node HTTP adapter (`@medforge/api`) |
| `zod` | `4.6.7` | `MIT` | Shared runtime schema validation (`@medforge/schemas`) |
| `react` / `react-dom` | `19.3.1` | `MIT` | Reference frontend UI (`@medforge/web`) |
| `lucide-react` | `0.546.0` | `ISC` | UI icons (`@medforge/web`) |
| `motion` | `12.43.0` | `MIT` | UI transitions (`@medforge/web`) |
| `tailwindcss` / `@tailwindcss/vite` | `4.3.5` | `MIT` | CSS utility styling (`@medforge/web`) |
| `vite` / `@vitejs/plugin-react` | `8.4.1` / `5.2.0` | `MIT` | Frontend build tooling |
| `vitest` | `5.1.2` | `MIT` | Unit & integration test runner |
| `typescript` | `5.8.3` | `Apache-2.0` | Language compiler |
| `tsx` | `4.23.15` | `MIT` | TypeScript example & dev runner |
| `jsdom` / `@testing-library/*` | `26.1.0` / `16.3.3` | `MIT` | Frontend DOM testing |

## 3. Transitive Dependency License Summary (`305` Locked Entries)

- **Permissive licenses:** `MIT` (234), `Apache-2.0` (17), `BSD-3-Clause` (13), `ISC` (8), `BSD-2-Clause` (2), `0BSD` (2), `MIT-0` (1), `BlueOak-1.0.0` (1), `Unlicense` (1)
- **Data / weak file-level copyleft (dev/build tooling):** `MPL-2.0` (12 — `lightningcss` build-time CSS processor, unmodified), `CC-BY-4.0` (1 — `caniuse-lite` browser compatibility table)
- **Workspace internal links:** `13` internal `@medforge/*` workspace entries (`Apache-2.0` via root `LICENSE`)
- **Strong copyleft (`GPL`/`AGPL`/`LGPL`):** **`0` packages found.**
- **Unresolved licensing blockers:** None identified for source release `v0.1.0-alpha.1`.
