# MedForge AI

[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![CI](https://github.com/hermes-nietzesch/Medforge/actions/workflows/ci.yml/badge.svg)](https://github.com/hermes-nietzesch/Medforge/actions/workflows/ci.yml)

> **Medical Education Prototype (`v0.1.0` — Sprint 0.1: Open-Source Foundation)**
>
> **Educational & Informational Use Only:** MedForge AI is an early-stage educational software prototype displaying demonstration data. It is **not** a medical device, clinical decision-support system, or validated diagnostic/therapeutic tool. Do not use it for patient care or clinical decision-making.

## Project Overview

MedForge AI is an open-source project working toward a modular, provider-independent medical education intelligence framework.

In its current `0.1.0` state, the repository contains a React + TypeScript + Vite frontend prototype that demonstrates core learner workflows (dashboard overview, rotation study planner, note-analysis lab, mentorship interface, and specialty confidence tracking) using static demonstration data. Over subsequent sprints, this frontend is planned to evolve into the reference implementation for reusable, provider-independent medical education infrastructure.

## Problem Statement

Medical students and clinical trainees juggle demanding hospital postings, dense lecture handouts, question banks, and fragmented study tools. Most AI-assisted study prototypes are tightly coupled to a single model vendor, mix client-side presentation with provider credentials, and lack transparent boundaries between simulated UI mockups and validated educational workflows.

MedForge aims to address these gaps by building:

- A clean separation between educational UI workflows and server-side AI provider adapters.
- Transparent, verifiable study-aid pipelines rather than black-box outputs.
- Open-source infrastructure that educators, students, and developers can inspect, self-host, and extend without vendor lock-in.

## Current Development Status

- **Version:** `0.1.0` (Sprint 0.1 — Open-Source Foundation)
- **Stage:** Frontend Prototype (Demonstration Data Only)
- **Live AI Status:** Disabled / Not Connected. No requests are sent to Anthropic, Google Gemini, OpenAI, or any external LLM API.
- **Persistence & Auth:** Not yet implemented. Inputs and button actions in the UI do not persist to a database or call a backend.

## Intended Users

- **Medical Students & Clinical Trainees:** Exploring structured study scheduling, active recall workflows, and rotation-focused organization.
- **Medical Educators & Curriculum Builders:** Evaluating open-source interfaces for case-based learning, MCQ/OSCE preparation, and study progress visualization.
- **Open-Source Contributors & Engineers:** Building modular, provider-agnostic medical education tooling.

## Existing Features vs. Planned Features

### Currently Implemented (`v0.1.0` Prototype)

All screens below are implemented in `src/App.tsx` with **static demonstration data**:

- **Navigation Shell & Prototype Transparency:** Responsive top bar, bottom 5-tab navigation (`Dashboard`, `Plan`, `Lab`, `Mentor`, `Status`), and persistent educational prototype / non-clinical disclaimer banner.
- **Dashboard (`dashboard`):** Displays sample confidence (`42%`), sample study streak (`7 Days`), condensed sample timetable items, and preview study tasks.
- **AI Planner (`plan`):** Displays clinical posting hour inputs, extra commitment input, a preview trigger that reveals an offline demonstration notice, and a static sample timetable.
- **AI Lab (`lab`):** Displays a non-functional upload dropzone preview alongside static sample surgical note summaries, high-yield facts, and placeholder MCQ/OSCE counts.
- **AI Mentor (`mentor`):** Displays a static sample GI surgery conversation with disabled chat input and clear simulated-preview indicators.
- **Progress Tracking (`progress`):** Displays a static 9-specialty confidence grid and illustrative sample weekly insights copy.

### Planned Features (Not Yet Implemented)

The following capabilities are part of the target roadmap (`docs/ROADMAP.md`) and **do not exist yet**:

- Server-side AI orchestration proxy and pluggable provider adapter interface (supporting multiple commercial and open-weight providers).
- Real document/image ingestion pipeline for handwritten notes and PDF handouts.
- Interactive MCQ bank, spaced-repetition / active-recall scheduling engine, and OSCE rubric workflows.
- Persistent user storage, study session history, and real learner analytics calculations.
- Educator review workflows and structured evaluation benchmarks.

## Technology Stack

- **Runtime & Package Manager:** Node.js `>=20.0.0` (verified on Node `v22.19.0` LTS), npm
- **Frontend Framework:** React 19, TypeScript (`~5.8.2`)
- **Build Tooling:** Vite 6 (`@vitejs/plugin-react`)
- **Styling & Animation:** Tailwind CSS v4 (`@tailwindcss/vite`), `motion` (`motion/react`), `lucide-react`
- **Testing:** Vitest, jsdom, React Testing Library (`@testing-library/react`, `@testing-library/jest-dom`, `@testing-library/user-event`)
- **CI:** GitHub Actions (`.github/workflows/ci.yml`)

## Installation

### Prerequisites

- **Node.js `>=20.0.0`** (Node 22 LTS recommended)
- **npm** (included with Node.js)

### Steps

1. Clone the repository and switch to the current development branch (`feat/open-source-foundation` is required until Sprint 0.1 is merged into `main`):

   ```bash
   git clone https://github.com/hermes-nietzesch/Medforge.git
   cd Medforge
   git checkout feat/open-source-foundation
   ```

2. Install dependencies reproducibly from `package-lock.json`:

   ```bash
   npm ci
   ```

3. (Optional) Inspect `.env.example`:

   No `.env` file or API key is required to run the Sprint 0.1 prototype. See [SECURITY.md](SECURITY.md) for environment variable rules before configuring any future backend integrations.

## Development Commands

| Command | Description |
| --- | --- |
| `npm run dev` | Start Vite development server on port `3000` (`0.0.0.0`) |
| `npm run build` | Build production bundle into `dist/` |
| `npm run preview` | Preview the production build locally |
| `npm run typecheck` | Run TypeScript type checking (`tsc --noEmit`) |
| `npm run lint` | Alias for `tsc --noEmit` |
| `npm test` | Run automated smoke and security tests via Vitest |
| `npm run test:watch` | Run Vitest in interactive watch mode |
| `npm run clean` | Remove the `dist/` build directory |

## Architecture Overview

Sprint 0.1 is a single-page Vite + React application (`src/App.tsx`, `src/types.ts`, `src/index.css`, `src/main.tsx`) with zero backend services and zero client-side API secrets.

For full details on the current structure and the planned modular, provider-independent architecture, see:

- [Architecture Overview](docs/ARCHITECTURE.md)
- [Project Roadmap](docs/ROADMAP.md)

## Contributing

Contributions are welcome once you have reviewed our workflow and standards:

- [Contributing Guide](CONTRIBUTING.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)
- [Security Policy](SECURITY.md)
- [Changelog](CHANGELOG.md)

## Licensing

MedForge AI is licensed under the **Apache License 2.0** ([LICENSE](LICENSE), SPDX: `Apache-2.0`).

For the full third-party dependency audit and maintainer approval record, see [docs/LICENSING_PROPOSAL.md](docs/LICENSING_PROPOSAL.md).

## Medical Education Disclaimer

MedForge AI is provided solely for software engineering and medical education prototyping. None of the metrics, sample schedules, surgical summaries, MCQs, OSCE prompts, or insights displayed in the application are medically reviewed, clinically validated, or dynamically generated by a clinical system. Always rely on accredited medical curricula, peer-reviewed clinical guidelines, and qualified supervising clinicians for medical training and patient care.
