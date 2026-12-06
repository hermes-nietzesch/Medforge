# Support — MedForge AI

> **Prototype Scope:** MedForge AI (`v0.1.0-alpha.1`) is an early-stage, open-source **educational software prototype**. It is **not** a medical device, diagnostic system, treatment tool, or clinical support service. Never seek medical advice or submit real patient data (PHI) through GitHub issues or discussions.

## Getting Help

1. **Setup & Local Usage:** Start with [README.md](README.md) and [docs/DEVELOPER_QUICKSTART.md](docs/DEVELOPER_QUICKSTART.md).
2. **Documentation Hub:** Browse all technical, architectural, and evaluation guides in [docs/INDEX.md](docs/INDEX.md).
3. **Common Troubleshooting:**
   - **Node version:** Requires **Node.js `>=22.13.0`**. Verify with `node -v`.
   - **Port conflicts:** `@medforge/api` listens on `http://127.0.0.1:3001` and `@medforge/web` listens on `http://localhost:3000`.
   - **Zero credentials needed:** Default mode runs offline with `MockAIProvider` (`AI_PROVIDER=mock`, `ENABLE_LIVE_AI=false`). No `.env` file is required.
   - **Windows `npm ci` native bindings:** If local Vite/Vitest runs on Windows report a missing `@rolldown/binding-win32-x64-msvc` or `lightningcss-win32-x64-msvc` optional binding (known upstream npm lockfile behavior on Windows), install them locally without touching `package-lock.json` via `npm install --no-save --package-lock=false @rolldown/binding-win32-x64-msvc lightningcss-win32-x64-msvc`.
4. **Bug Reports & Feature Requests:** Open an issue using the structured templates in `.github/ISSUE_TEMPLATE/`.
5. **Medical Content Corrections:** Use the **Medical Content Correction** issue template (no real patient data or copyrighted textbook text).
6. **Security Vulnerabilities:** **Never** post security issues or secrets publicly. Report privately via [GitHub Security Advisories](https://github.com/hermes-nietzesch/Medforge/security/advisories/new) per [SECURITY.md](SECURITY.md).
