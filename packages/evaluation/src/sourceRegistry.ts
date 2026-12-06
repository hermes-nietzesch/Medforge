/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  MedicalSourceEntry,
  MedicalSourceEntrySchema,
  MedicalSourceRegistry,
  MedicalSourceRegistrySchema,
  VALIDATION_BOUNDARY_NOTE,
} from '@medforge/schemas';

export const MEDICAL_SOURCE_REGISTRY_VERSION = '1.0.0-provisional' as const;

export const MEDICAL_SOURCE_REDISTRIBUTION_POLICY =
  'MedForge stores canonical source metadata, license/reuse terms, and original synthetic educational summaries only. Copyrighted medical textbooks, proprietary question banks, subscription-only clinical databases, and protected licensing exam items are strictly forbidden from redistribution.';

/**
 * Reproducible registry of candidate reputable medical education reference sources.
 * NOTE: Listing an organization as a candidate reference does NOT imply that MedForge
 * content has been reviewed, endorsed, or clinically validated by that organization.
 */
export function createReferenceMedicalSourceRegistry(): MedicalSourceRegistry {
  const sources: MedicalSourceEntry[] = [
    {
      id: 'src-openstax-ap-heart',
      title: 'Anatomy and Physiology 2e — Chapter 19: The Cardiovascular System: The Heart',
      publishingOrganization: 'OpenStax (Rice University)',
      authors: ['J. Gordon Betts', 'Kelly A. Young', 'James A. Wise'],
      publicationOrRevisionDate: '2022-04-20',
      canonicalUrl: 'https://openstax.org/books/anatomy-and-physiology-2e/pages/19-1-heart-anatomy',
      licenseOrReuseConditions: 'CC BY 4.0 (attribution required; link-only metadata stored in registry)',
      retrievalDate: '2026-12-06',
      specialty: 'Basic Medical Sciences',
      topicId: 'cardiac-anatomy',
      relevantSectionOrPage: 'Sections 19.1–19.3 (Chambers, Valves, Cardiac Cycle)',
      evidenceLimitations: [
        'Undergraduate foundational textbook; not a clinical practice guideline.',
        'Reference metadata only; full excerpts not redistributed in repository.',
      ],
      verificationStatus: 'license-checked-reference',
      medicallyReviewed: false,
      clinicallyValidated: false,
    },
    {
      id: 'src-aha-acc-hf-2022',
      title: '2022 AHA/ACC/HFSA Guideline for the Management of Heart Failure',
      publishingOrganization: 'American Heart Association / American College of Cardiology',
      authors: ['Paul A. Heidenreich et al.'],
      publicationOrRevisionDate: '2022-05-03',
      canonicalUrl: 'https://www.ahajournals.org/doi/10.1161/CIR.0000000000001063',
      licenseOrReuseConditions: 'Copyrighted society guideline — canonical link and factual metadata only; no bulk text redistribution.',
      retrievalDate: '2026-12-06',
      specialty: 'Internal Medicine',
      topicId: 'hf-management',
      relevantSectionOrPage: 'Sections 1–7 (Classification, Stages, GDMT overview)',
      evidenceLimitations: [
        'Candidate guideline link only; requires independent educator verification before teaching use.',
        'Clinical guidelines evolve and must not be used for patient-specific management via this prototype.',
      ],
      verificationStatus: 'unverified-candidate',
      medicallyReviewed: false,
      clinicallyValidated: false,
    },
    {
      id: 'src-who-hypertension-2021',
      title: 'Guideline for the Pharmacological Treatment of Hypertension in Adults',
      publishingOrganization: 'World Health Organization (WHO)',
      authors: ['World Health Organization'],
      publicationOrRevisionDate: '2021-08-24',
      canonicalUrl: 'https://www.who.int/publications/i/item/9789240033986',
      licenseOrReuseConditions: 'CC BY-NC-SA 3.0 IGO (non-commercial attribution share-alike; metadata link only).',
      retrievalDate: '2026-12-06',
      specialty: 'Internal Medicine',
      topicId: 'hypertension',
      relevantSectionOrPage: 'Executive Summary & Diagnostic Thresholds',
      evidenceLimitations: [
        'Global public-health guideline; regional thresholds may differ.',
        'Not independently verified for specific curriculum alignment.',
      ],
      verificationStatus: 'license-checked-reference',
      medicallyReviewed: false,
      clinicallyValidated: false,
    },
    {
      id: 'src-cdc-sepsis-2024',
      title: 'Clinical Safety & Sepsis Educational Resources (Get Ahead of Sepsis)',
      publishingOrganization: 'Centers for Disease Control and Prevention (CDC)',
      authors: ['CDC Division of Healthcare Quality Promotion'],
      publicationOrRevisionDate: '2024-03-01',
      canonicalUrl: 'https://www.cdc.gov/sepsis/index.html',
      licenseOrReuseConditions: 'U.S. Government Public Domain (17 U.S.C. § 105); attribution recommended.',
      retrievalDate: '2026-12-06',
      specialty: 'Internal Medicine',
      topicId: 'sepsis-recognition',
      relevantSectionOrPage: 'Sepsis Overview & Clinical Recognition',
      evidenceLimitations: [
        'Public health educational overview; not a substitute for institutional sepsis protocols.',
      ],
      verificationStatus: 'license-checked-reference',
      medicallyReviewed: false,
      clinicallyValidated: false,
    },
    {
      id: 'src-nih-statpearls-cholecystitis',
      title: 'Acute Cholecystitis — StatPearls (NCBI Bookshelf)',
      publishingOrganization: 'National Library of Medicine / NIH (StatPearls Publishing)',
      authors: ['Mark W. Jones', 'Rafaella Genova', 'Maria C. O’Rourke'],
      publicationOrRevisionDate: '2023-05-22',
      canonicalUrl: 'https://www.ncbi.nlm.nih.gov/books/NBK459171/',
      licenseOrReuseConditions: 'CC BY-NC-ND 4.0 (attribution, non-commercial, no derivatives; canonical link only — no text redistribution).',
      retrievalDate: '2026-12-06',
      specialty: 'General Surgery',
      topicId: 'biliary-surgery',
      relevantSectionOrPage: 'Evaluation, Tokyo Guidelines Summary, Management Overview',
      evidenceLimitations: [
        'Open-access educational summary; requires faculty verification against primary surgical guidelines.',
      ],
      verificationStatus: 'license-checked-reference',
      medicallyReviewed: false,
      clinicallyValidated: false,
    },
    {
      id: 'src-nice-appendicitis-cks',
      title: 'Appendicitis — Clinical Knowledge Summaries (NICE)',
      publishingOrganization: 'National Institute for Health and Care Excellence (NICE)',
      authors: ['NICE Clinical Knowledge Summaries'],
      publicationOrRevisionDate: '2024-01-15',
      canonicalUrl: 'https://cks.nice.org.uk/topics/appendicitis/',
      licenseOrReuseConditions: 'UK NICE content — canonical link only; no redistribution of NICE text.',
      retrievalDate: '2026-12-06',
      specialty: 'General Surgery',
      topicId: 'acute-appendicitis',
      relevantSectionOrPage: 'Diagnosis & Red-Flag Assessment',
      evidenceLimitations: [
        'UK-specific guidance; link-only candidate reference.',
      ],
      verificationStatus: 'unverified-candidate',
      medicallyReviewed: false,
      clinicallyValidated: false,
    },
    {
      id: 'src-who-pediatric-dehydration',
      title: 'The Treatment of Diarrhoea: A Manual for Physicians and Other Senior Health Workers',
      publishingOrganization: 'World Health Organization (WHO)',
      authors: ['World Health Organization'],
      publicationOrRevisionDate: '2005-01-01',
      canonicalUrl: 'https://www.who.int/publications/i/item/9241593180',
      licenseOrReuseConditions: 'WHO publication — canonical metadata and link only.',
      retrievalDate: '2026-12-06',
      specialty: 'Pediatrics',
      topicId: 'pediatric-dehydration',
      relevantSectionOrPage: 'Assessment of Dehydration & ORS Classification',
      evidenceLimitations: [
        'Foundational pediatric hydration reference; verify current local pediatric emergency protocols.',
      ],
      verificationStatus: 'unverified-candidate',
      medicallyReviewed: false,
      clinicallyValidated: false,
    },
    {
      id: 'src-cdc-immunization-schedule',
      title: 'Child and Adolescent Immunization Schedule by Age',
      publishingOrganization: 'Centers for Disease Control and Prevention (CDC)',
      authors: ['Advisory Committee on Immunization Practices (ACIP)'],
      publicationOrRevisionDate: '2025-01-01',
      canonicalUrl: 'https://www.cdc.gov/vaccines/hcp/imz-schedules/child-adolescent-age.html',
      licenseOrReuseConditions: 'U.S. Government Public Domain; metadata link only.',
      retrievalDate: '2026-12-06',
      specialty: 'Pediatrics',
      topicId: 'pediatric-immunization',
      relevantSectionOrPage: 'Routine Schedule & Contraindications Overview',
      evidenceLimitations: [
        'Updated annually; country-specific schedules vary substantially.',
      ],
      verificationStatus: 'license-checked-reference',
      medicallyReviewed: false,
      clinicallyValidated: false,
    },
    {
      id: 'src-who-preeclampsia-2011',
      title: 'WHO Recommendations for Prevention and Treatment of Pre-eclampsia and Eclampsia',
      publishingOrganization: 'World Health Organization (WHO)',
      authors: ['World Health Organization'],
      publicationOrRevisionDate: '2011-01-01',
      canonicalUrl: 'https://www.who.int/publications/i/item/9789241548335',
      licenseOrReuseConditions: 'WHO publication — canonical link and metadata only.',
      retrievalDate: '2026-12-06',
      specialty: 'Obstetrics and Gynecology',
      topicId: 'hypertensive-disorders-pregnancy',
      relevantSectionOrPage: 'Diagnostic Concepts & Severe Features Overview',
      evidenceLimitations: [
        'Candidate reference only; local obstetric guidelines (e.g., ACOG/NICE) should be cross-checked by educators.',
      ],
      verificationStatus: 'unverified-candidate',
      medicallyReviewed: false,
      clinicallyValidated: false,
    },
    {
      id: 'src-who-pph-2012',
      title: 'WHO Recommendations for the Prevention and Treatment of Postpartum Haemorrhage',
      publishingOrganization: 'World Health Organization (WHO)',
      authors: ['World Health Organization'],
      publicationOrRevisionDate: '2012-01-01',
      canonicalUrl: 'https://www.who.int/publications/i/item/9789241548502',
      licenseOrReuseConditions: 'WHO publication — canonical link and metadata only.',
      retrievalDate: '2026-12-06',
      specialty: 'Obstetrics and Gynecology',
      topicId: 'postpartum-hemorrhage',
      relevantSectionOrPage: 'Four Ts Etiology & Active Management Concepts',
      evidenceLimitations: [
        'Educational summary reference; not a substitute for obstetric emergency protocols.',
      ],
      verificationStatus: 'unverified-candidate',
      medicallyReviewed: false,
      clinicallyValidated: false,
    },
    {
      id: 'src-openstax-ap-renal',
      title: 'Anatomy and Physiology 2e — Chapter 25: The Urinary System',
      publishingOrganization: 'OpenStax (Rice University)',
      authors: ['J. Gordon Betts', 'Kelly A. Young', 'James A. Wise'],
      publicationOrRevisionDate: '2022-04-20',
      canonicalUrl: 'https://openstax.org/books/anatomy-and-physiology-2e/pages/25-1-physical-characteristics-of-urine',
      licenseOrReuseConditions: 'CC BY 4.0 (attribution required; link-only metadata stored in registry).',
      retrievalDate: '2026-12-06',
      specialty: 'Basic Medical Sciences',
      topicId: 'renal-physiology',
      relevantSectionOrPage: 'Sections 25.3–25.6 (Glomerular Filtration & Tubular Reabsorption)',
      evidenceLimitations: [
        'Foundational basic-science textbook; not a clinical nephrology guideline.',
      ],
      verificationStatus: 'license-checked-reference',
      medicallyReviewed: false,
      clinicallyValidated: false,
    },
    {
      id: 'src-calgary-cambridge-comm',
      title: 'Calgary-Cambridge Guide to the Medical Interview (Educational Reference)',
      publishingOrganization: 'Skills Cascade / Academic Clinical Communication Literature',
      authors: ['Suzanne Kurtz', 'Jonathan Silverman', 'Juliet Draper'],
      publicationOrRevisionDate: '2005-01-01',
      canonicalUrl: 'https://www.skillscascade.com/models.htm',
      licenseOrReuseConditions: 'Academic reference — canonical link and high-level concepts only; no copyrighted rubric text redistributed.',
      retrievalDate: '2026-12-06',
      specialty: 'Clinical Reasoning and Communication',
      topicId: 'clinical-communication',
      relevantSectionOrPage: 'Initiating the Session, Gathering Information, Shared Decision-Making',
      evidenceLimitations: [
        'Educational communication framework; requires faculty OSCE calibration.',
      ],
      verificationStatus: 'unverified-candidate',
      medicallyReviewed: false,
      clinicallyValidated: false,
    },
  ];

  return MedicalSourceRegistrySchema.parse({
    registryId: 'medforge-reference-source-registry',
    registryVersion: MEDICAL_SOURCE_REGISTRY_VERSION,
    sources,
    redistributionPolicy: MEDICAL_SOURCE_REDISTRIBUTION_POLICY,
    disclaimer: VALIDATION_BOUNDARY_NOTE,
  });
}

export interface SourceRegistryValidationResult {
  valid: boolean;
  sourceCount: number;
  errors: string[];
  warnings: string[];
}

export function validateMedicalSourceRegistry(
  rawRegistry: MedicalSourceRegistry,
): SourceRegistryValidationResult {
  const parsed = MedicalSourceRegistrySchema.safeParse(rawRegistry);
  if (!parsed.success) {
    return {
      valid: false,
      sourceCount: 0,
      errors: parsed.error.issues.map((i) => `${i.path.join('.') || 'registry'}: ${i.message}`),
      warnings: [],
    };
  }

  const registry = parsed.data;
  const errors: string[] = [];
  const warnings: string[] = [];
  const seenIds = new Set<string>();
  const seenUrls = new Set<string>();

  for (const src of registry.sources) {
    MedicalSourceEntrySchema.parse(src);
    if (seenIds.has(src.id)) {
      errors.push(`Duplicate source identifier "${src.id}".`);
    }
    seenIds.add(src.id);

    if (seenUrls.has(src.canonicalUrl)) {
      warnings.push(`Duplicate canonicalUrl "${src.canonicalUrl}" referenced by "${src.id}".`);
    }
    seenUrls.add(src.canonicalUrl);

    if (!src.canonicalUrl.startsWith('https://')) {
      errors.push(`Source "${src.id}" must use an HTTPS canonicalUrl.`);
    }
    if (src.verificationStatus === 'unverified-candidate') {
      warnings.push(
        `Source "${src.id}" is an unverified-candidate reference and requires educator review before curriculum deployment.`,
      );
    }
  }

  return {
    valid: errors.length === 0,
    sourceCount: registry.sources.length,
    errors,
    warnings,
  };
}
