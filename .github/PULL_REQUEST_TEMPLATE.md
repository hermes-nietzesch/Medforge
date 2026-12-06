## Summary

<!-- Briefly describe what this pull request changes and why. -->

## Affected Workspaces

- [ ] `@medforge/schemas`
- [ ] `@medforge/core`
- [ ] `@medforge/knowledge` / `@medforge/knowledge-server`
- [ ] `@medforge/assessment` / `@medforge/assessment-server`
- [ ] `@medforge/adaptive` / `@medforge/adaptive-server`
- [ ] `@medforge/evaluation`
- [ ] `@medforge/providers` / `@medforge/providers-server`
- [ ] `@medforge/api`
- [ ] `@medforge/web`
- [ ] Documentation / Examples / CI

## Verification Checklist

- [ ] `npm run typecheck` passes
- [ ] `npm test` passes
- [ ] `npm run build` passes
- [ ] `npm run examples` passes (offline, zero credentials)
- [ ] `npm run evaluate` passes (offline, zero billable calls)
- [ ] Zero real patient data (PHI), zero API secrets, and zero copyrighted medical textbooks added
- [ ] Package dependency boundaries respected (`packages/core/src/boundaries.test.ts`)
- [ ] Medical prototype disclaimers & `clinicallyValidated: false` / `medicallyReviewed: false` flags preserved
