# MedForge Medical Source Policy

> **Non-Redistribution & Non-Endorsement Notice:** Listing a reputable medical organization or textbook in MedForge's candidate source registry stores canonical metadata and license terms only. It does **not** imply that MedForge content has been reviewed, endorsed, or clinically validated by that organization.

## 1. Source Registry Architecture

`packages/evaluation/src/sourceRegistry.ts` maintains a structured `MedicalSourceRegistry` containing **12 candidate medical education reference sources** spanning foundational sciences, internal medicine, general surgery, pediatrics, OBGYN, and clinical communication (e.g., OpenStax Anatomy & Physiology, WHO guidelines, CDC resources, NIH StatPearls, NICE CKS, AHA/ACC/HFSA, Calgary-Cambridge).

Each entry records:
- `id`, `title`, `publishingOrganization`, `authors`, `publicationOrRevisionDate`, `canonicalUrl`
- `licenseOrReuseConditions`, `retrievalDate`, optional `contentHash`
- `specialty`, `topicId`, `relevantSectionOrPage`
- `evidenceLimitations` (mandatory non-empty list)
- `verificationStatus` (`unverified-candidate` | `license-checked-reference` | `educator-verified-source`)
- `medicallyReviewed: false` and `clinicallyValidated: false`

## 2. Copyright & Reuse Rules

1. **Zero copyrighted bulk redistribution:** Copyrighted medical textbooks, proprietary question banks (e.g., USMLE/NBME/UWorld/AMBOSS), and subscription-only clinical databases are strictly forbidden from redistribution in the repository.
2. **Metadata-only pointers for restricted sources:** When referencing copyrighted society guidelines, MedForge stores canonical links, attribution metadata, and original synthetic educational summaries only.
3. **Open-license attribution:** Openly licensed sources (such as OpenStax CC BY 4.0 or WHO CC BY-NC-SA 3.0 IGO) must retain accurate license and attribution metadata.
4. **No real patient records:** All clinical vignettes and scenarios must be fictional and screened for PHI-like patterns (`detectPotentialPatientIdentifiers`).

## 3. Automated Registry Integrity Verification

`validateMedicalSourceRegistry` enforces:
- Schema conformance (`MedicalSourceRegistrySchema`)
- Unique source identifiers
- Presence of license/reuse conditions and evidence limitations
- Explicit `medicallyReviewed: false` and `clinicallyValidated: false` flags until genuine external review occurs.
