# Licensing Audit & Proposed Repository License

> **Status:** Proposal pending maintainer approval. Per Sprint 0.1 scope, no repository-wide `LICENSE` file or `package.json` `"license"` field has been applied yet.

---

## 1. Existing Licensing Signals in the Repository

- **`src/App.tsx` (lines 1–4):** Contains the SPDX license header:
  ```ts
  /**
   * @license
   * SPDX-License-Identifier: Apache-2.0
   */
  ```
- **Repository Root:** No `LICENSE` or `LICENSE.md` file exists on `main` (`0f2369d`).
- **GitHub Metadata:** GitHub API reports `license: null`.
- **`package.json`:** Previously omitted a `"license"` field (`"private": true`).

---

## 2. Third-Party Dependency License Audit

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

All direct runtime and development dependencies use permissive licenses (`MIT`, `ISC`, or `Apache-2.0`) with no copyleft obligations or conflicts. Standard attribution/notice preservation obligations apply when redistributing bundled third-party code (`dist/`).

---

## 3. Proposed Repository License: Apache License 2.0 (`Apache-2.0`)

**Recommendation:** Adopt **Apache License 2.0** repository-wide.

### Rationale

1. **Consistency with Existing Code:** `src/App.tsx` already declares `SPDX-License-Identifier: Apache-2.0`. Adopting Apache-2.0 avoids relicensing existing code or introducing mixed-license friction.
2. **Patent Grant & Enterprise/Academic Adoption:** Apache-2.0 provides an explicit patent license and defensive termination clause, making it suitable for universities, teaching hospitals, and open-source contributors.
3. **Permissive & Ecosystem-Aligned:** Compatible with `MIT` and `ISC` dependencies while allowing both open-source and downstream institutional extensions, subject to notice and disclaimer preservation.
4. **Warranty & Liability Disclaimer:** Includes strong standard warranty/liability disclaimers (which complement—though do not replace—our explicit medical-education disclaimer).

---

## 4. Actions Pending Maintainer Approval

Once the maintainer confirms `Apache-2.0` (or selects an alternative such as `MIT`), the following changes should be applied in a follow-up commit:

1. Add the full standard `LICENSE` text at the repository root.
2. Add `"license": "Apache-2.0"` to `package.json`.
3. Add consistent `SPDX-License-Identifier: Apache-2.0` headers (or document repository-wide license coverage) across source files.
4. Update the "Licensing Status" section of `README.md`.
5. Optionally add a `THIRD_PARTY_NOTICES.md` / automated license-check step if distributing compiled release artifacts.
