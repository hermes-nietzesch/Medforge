# MedForge Developer Examples

These standalone TypeScript examples demonstrate that `@medforge/schemas` and `@medforge/core` work independently of the React frontend and without any AI provider credentials or network calls.

All data in these examples is synthetic educational data.

## Prerequisites

From the repository root:

```bash
npm ci
npm run build:packages
```

## Run All Examples

```bash
npm run examples
```

## Run Individual Examples

1. **Study Time Calculator (`examples/study-time-calculator.ts`):**

   Normalizes synthetic medical study topics and calculates available study blocks around clinical posting commitments.

   ```bash
   npx tsx examples/study-time-calculator.ts
   ```

2. **Assessment Validator & Scorer (`examples/assessment-scorer.ts`):**

   Validates synthetic multiple-choice questions and learner responses against `@medforge/schemas` and computes the deterministic score breakdown via `@medforge/core`.

   ```bash
   npx tsx examples/assessment-scorer.ts
   ```
