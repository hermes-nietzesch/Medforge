# MedForge Voluntary Pilot Testing Protocol

> **Status:** Planning protocol only. **Zero** external participants have been recruited, enrolled, or tested, and **zero** participant data has been collected in Sprint 5.

## 1. Purpose & Strict Non-Clinical Scope

This protocol defines the governance, ethical boundaries, and data-minimization rules required before conducting any future voluntary pilot with medical students or medical educators.

- **Educational prototype only:** MedForge must never be used for patient care, clinical decision support, diagnosis, prescribing, or high-stakes graded summative examinations.
- **No real patient data:** Participants must be explicitly instructed never to upload, paste, or enter Protected Health Information (PHI), patient names, MRNs, or identifiable clinical cases.

## 2. Informed Consent & Voluntary Participation

Before any future pilot session begins, participants must receive and acknowledge a plain-language consent notice stating:
1. MedForge is an unvalidated open-source educational prototype; content may contain errors and has not been clinically validated.
2. Participation is strictly voluntary and carries zero academic, grading, or employment consequences for declining or withdrawing.
3. Which data are collected (pseudonymous session feedback and non-identifiable usability observations only) and what is explicitly NOT collected (no patient data, no academic grades, no invasive behavioral tracking).
4. How to withdraw immediately and request complete deletion of local/pilot session records at any time.

## 3. Data Minimization & Withdrawal

- Use pseudonymous participant codes (`pilot-p01`, etc.) rather than real names or institutional IDs.
- Store pilot artifacts locally with restricted access and clear retention/deletion dates.
- Honor withdrawal and deletion requests immediately without requiring a reason.

## 4. Planned Pilot Evaluation Dimensions (Future Work)

When formally initiated, future pilot sessions will evaluate:
- Task completion clarity across onboarding, adaptive study sequencing, and grounded assessment review
- Comprehension of uncertainty intervals (`±%`), `Unknown` mastery states, and self-reported SM-2 disclaimers
- Educator review workflow ergonomics using the blank templates in [Medical Review Guidelines](./MEDICAL_REVIEW_GUIDELINES.md).
