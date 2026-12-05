# Licensing Audit & Approval Record

> **Status: Approved & Applied** — The maintainer explicitly approved **Apache License 2.0 (`SPDX: Apache-2.0`)** during Sprint 0.1 Closeout. Root `LICENSE`, `package.json` `"license": "Apache-2.0"`, and standardized SPDX headers across original source files are now applied on `feat/open-source-foundation`.

---

## 1. Repository Licensing Summary

- **Repository License:** Official, unmodified **Apache License 2.0** text in [LICENSE](../LICENSE).
- **Package Manifest:** `"license": "Apache-2.0"` recorded in [package.json](../package.json) and synchronized in [package-lock.json](../package-lock.json).
- **SPDX Source Headers:** `SPDX-License-Identifier: Apache-2.0` applied consistently across `src/App.tsx`, `src/main.tsx`, `src/types.ts`, `src/index.css`, `src/App.test.tsx`, `src/security.test.ts`, `src/test/setup.ts`, `vite.config.ts`, and `vitest.config.ts`.

---

## 2. Direct Dependency License Audit

Verified directly against installed `node_modules/*/package.json` manifests after `npm ci`:

### Runtime Dependencies (`dependencies`)

| Package | Installed Version | License | Compatibility with Apache-2.0 |
| --- | --- | --- | --- |
| `lucide-react` | `0.546.0` | `ISC` | Compatible (permissive) |
| `motion` | `12.43.0` | `MIT` | Compatible (permissive) |
| `react` | `19.3.1` | `MIT` | Compatible (permissive) |
| `react-dom` | `19.3.1` | `MIT` | Compatible (permissive) |

### Development & Test Dependencies (`devDependencies`)

| Package | Installed Version | License | Compatibility with Apache-2.0 |
| --- | --- | --- | --- |
| `@tailwindcss/vite` | `4.3.5` | `MIT` | Compatible (permissive) |
| `@testing-library/jest-dom` | `6.9.1` | `MIT` | Compatible (permissive) |
| `@testing-library/react` | `16.3.3` | `MIT` | Compatible (permissive) |
| `@testing-library/user-event` | `14.6.14` | `MIT` | Compatible (permissive) |
| `@types/node` | `22.20.7` | `MIT` | Compatible (permissive) |
| `@types/react` | `19.3.3` | `MIT` | Compatible (permissive) |
| `@types/react-dom` | `19.3.0` | `MIT` | Compatible (permissive) |
| `@vitejs/plugin-react` | `5.2.0` | `MIT` | Compatible (permissive) |
| `jsdom` | `26.1.0` | `MIT` | Compatible (permissive) |
| `tailwindcss` | `4.3.5` | `MIT` | Compatible (permissive) |
| `typescript` | `5.8.3` | `Apache-2.0` | Identical |
| `vite` | `6.4.6` | `MIT` | Compatible (permissive) |
| `vitest` | `3.2.7` | `MIT` | Compatible (permissive) |

---

## 3. Full Transitive Dependency License Summary (`package-lock.json`)

Audited across all 261 locked packages in `package-lock.json`:

| License | Package Count | Scope | Notes |
| --- | --- | --- | --- |
| `MIT` | 225 | Runtime & Dev | Permissive, compatible with Apache-2.0 |
| `MPL-2.0` | 12 | Dev/Build only | `lightningcss` (`1.33.0`) and its platform binaries (`@tailwindcss/vite` build toolchain). File-level weak copyleft; not bundled into client `dist/` output. |
| `ISC` | 9 | Runtime & Dev | Permissive, compatible with Apache-2.0 |
| `Apache-2.0` | 6 | Dev | Identical license |
| `0BSD` | 2 | Dev | Permissive, compatible with Apache-2.0 |
| `BSD-2-Clause` | 2 | Dev | Permissive, compatible with Apache-2.0 |
| `BSD-3-Clause` | 2 | Dev | Permissive, compatible with Apache-2.0 |
| `BlueOak-1.0.0` | 1 | Dev | Permissive, compatible with Apache-2.0 |
| `CC-BY-4.0` | 1 | Dev/Build only | `caniuse-lite` (`1.0.30001830`, browser-support metadata used at build time; not bundled into client `dist/`). |
| `MIT-0` | 1 | Dev | `@csstools/color-helpers` (`5.1.0`, permissive) |

---

## 4. Unresolved Third-Party Obligations & Follow-Up Recommendations

1. **External placeholder avatar (`src/App.tsx`):** `TopBar` references `https://picsum.photos/seed/doctor/200/200` as a placeholder avatar image. Although not a bundled npm dependency, external image URLs introduce third-party hosting and attribution considerations; replace this with a locally owned SVG/avatar asset in Sprint 0.2.
2. **Redistribution of compiled bundles (`dist/`):** All runtime dependencies bundled into `dist/` (`react`, `react-dom`, `motion`, `lucide-react`) are `MIT` or `ISC`. Standard copyright and license notice preservation applies when distributing compiled release artifacts (e.g., generating a `THIRD_PARTY_NOTICES.md` file if binary/hosted distribution packages are published in future sprints).
