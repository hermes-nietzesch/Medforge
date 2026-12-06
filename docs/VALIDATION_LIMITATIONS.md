# MedForge Validation Limitations

This document explicitly enumerates what MedForge's Sprint 5 evaluation suite **does** and **does not** prove.

## 1. What Offline Automated Evaluation Establishes

- **Schema validity** across all 13 workspace packages and evaluation contracts (`@medforge/schemas`, `@medforge/evaluation`).
- **Deterministic software correctness** for source ingestion, chunking, BM25 retrieval, assessment scoring/authorization isolation, Beta-Bernoulli mastery replay, SM-2 scheduling, and evaluation report reproducibility.
- **Internal source consistency & exact excerpt verification** (document/chunk ownership, UTF-16 span slicing, page resolution, and fabricated-citation rejection).
- **Offline workflow guardrails** (blocking learner/maintainer/synthetic promotion to `reviewed-by-educator`, invalidating prior reviews upon content fingerprint change, and preventing live/billable AI calls in offline CI).

## 2. What MedForge Has NOT Established

1. **Zero external medical-educator reviews completed (`0/64` dataset cases):** All 64 reference evaluation cases remain `provisional-unverified` with `medicallyReviewed: false`.
2. **Zero live AI provider benchmarks:** `anthropic`, `openai`, and `gemini` are explicitly `not-run` in offline evaluation with `null` latency, token, and cost metrics.
3. **Zero psychometric validation:** No real student cohort item-difficulty, discrimination, or reliability (e.g., Cronbach's alpha) statistics exist.
4. **Zero human learning efficacy proof:** `humanLearningEfficacyProven: false`. No controlled study has tested whether MedForge improves exam scores or clinical knowledge retention.
5. **Zero clinical validation:** `clinicallyValidated: false`. MedForge is strictly an educational software prototype and must never be used for patient care.
6. **Zero external participant usability testing:** Only an internal maintainer local browser walkthrough has been executed (see [Usability Evaluation](./USABILITY_EVALUATION.md), which also documents 4 real UI/sample-data defects discovered).
7. **Heuristic limits:** Automated claim checks (negation polarity, case-sensitive units, missing-unit ambiguity) and PHI screening (`detectPotentialPatientIdentifiers`) are deterministic friction controls, never substitutes for logical entailment review or legal de-identification.
