# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] — Sprint 0.1: Open-Source Foundation

### Added

- Official, unmodified Apache License 2.0 text in `LICENSE` (`Apache-2.0`) and `"license": "Apache-2.0"` in `package.json`, with standardized `SPDX-License-Identifier: Apache-2.0` headers across original source files.
- Apache-2.0 license badge and GitHub Actions CI status badge in `README.md`.
- Node.js engine constraint (`>=20.0.0`) and reproducible `package-lock.json`.
- Vitest + jsdom + React Testing Library automated testing foundation (`vitest.config.ts`, `src/test/setup.ts`).
- Smoke tests for app rendering, 5-screen navigation, prototype transparency assertions, zero external `fetch` verification, and build security (`src/App.test.tsx`, `src/security.test.ts`).
- GitHub Actions CI workflow (`.github/workflows/ci.yml`) running `npm ci`, `npm run typecheck`, `npm test`, `npm run build`, and a client bundle credential-leak guard.
- Open-source repository documentation: `README.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, `CHANGELOG.md`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, and `docs/LICENSING_PROPOSAL.md` (recording maintainer approval and full transitive license audit).
- Global educational prototype / non-clinical disclaimer banner and explicit demonstration-data labeling across Dashboard, Plan, Lab, Mentor, and Progress screens.

### Security

- Completed historical Git and working-tree secret scan using `gitleaks` (`0` real credentials found).
- Documented `npm audit` findings (`0` production vulnerabilities; `3` dev-only advisories in `vitest@3.2.7` deferred for coordinated toolchain upgrade in Sprint 0.2) in `SECURITY.md`.

### Changed

- Renamed `package.json` from `react-example` (`0.0.0`) to `medforge` (`0.1.0`).
- Moved Vite build plugins (`@tailwindcss/vite`, `@vitejs/plugin-react`) to `devDependencies` and added `@types/react` and `@types/react-dom`.
- Hardened `.env.example` with placeholder-only variables and explicit `VITE_*` security warnings.
- Updated `.gitignore` with `Thumbs.db`, `.vite/`, `*.pem`, and `*.key`.
- Updated `index.html` title and `metadata.json` description to accurately reflect the MedForge educational prototype.
- Removed simulated 3-second loading delay and misleading model claims (`Claude is analysing`, `Claude 3.5 Sonnet`, `GPT-4o`) from `src/App.tsx`.

### Removed

- Removed `loadEnv` and client-bundle `process.env.GEMINI_API_KEY` injection from `vite.config.ts`.
- Removed confirmed unused dependencies from `package.json`: `@google/genai`, `express`, `dotenv`, `autoprefixer`, `tsx`, and `@types/express`.

## [0.0.0] — Baseline (`0f2369d`)

### Added

- Initial MedForge AI frontend prototype generated from Google AI Studio template (`src/App.tsx`, `src/types.ts`, `src/index.css`, `src/main.tsx`).
