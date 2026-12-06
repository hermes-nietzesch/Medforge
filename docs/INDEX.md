# MedForge Documentation Index

Welcome to the MedForge AI technical documentation hub (`v0.1.0-alpha.1`).

> **Educational Prototype Notice:** MedForge AI is an open-source medical education software framework. It is **not** a medical device, **not** clinically validated, and **not** intended for patient care.

## Getting Started
- [README](../README.md) — Project overview, screenshots, quickstart, and capabilities
- [Developer Quickstart](./DEVELOPER_QUICKSTART.md) — Local setup, offline workflow, and troubleshooting
- [Release Demonstration & Video Script](./RELEASE_DEMONSTRATION.md) — Complete reproducible offline cardiology feedback loop
- [Release Notes (v0.1.0-alpha.1)](../RELEASE_NOTES.md) — Alpha release summary, test counts, and limitations
- [Support](../SUPPORT.md) — Troubleshooting and responsible reporting channels

## Architecture & Contracts
- [Architecture Overview](./ARCHITECTURE.md) — 13-workspace monorepo structure and dependency graph
- [Package Boundaries](./PACKAGE_BOUNDARIES.md) — Enforced client/server and SDK isolation rules
- [API Reference](./API_REFERENCE.md) — `@medforge/api` HTTP endpoints, schemas, and auth boundaries
- [Architecture Decision Records (ADRs)](./decisions/0001-monorepo-architecture.md) — ADRs 0001–0006:
  - [0001 — Monorepo Architecture](./decisions/0001-monorepo-architecture.md)
  - [0002 — Server-Only Provider Architecture](./decisions/0002-server-only-provider-architecture.md)
  - [0003 — Source-Grounded Knowledge Engine](./decisions/0003-source-grounded-knowledge-engine.md)
  - [0004 — Source-Grounded Assessment Engine](./decisions/0004-source-grounded-assessment-engine.md)
  - [0005 — Explainable Adaptive Learning Engine](./decisions/0005-explainable-adaptive-learning-engine.md)
  - [0006 — Reproducible Medical & Educational Evaluation](./decisions/0006-reproducible-medical-educational-evaluation.md)

## Core Engines
- **Knowledge Engine:** [Knowledge Engine](./KNOWLEDGE_ENGINE.md) · [Document Ingestion](./DOCUMENT_INGESTION.md) · [Evidence & Provenance](./EVIDENCE_AND_PROVENANCE.md) · [Retrieval Benchmarks](./RETRIEVAL_BENCHMARKS.md)
- **Assessment Engine:** [Assessment Engine](./ASSESSMENT_ENGINE.md) · [Assessment Blueprints](./ASSESSMENT_BLUEPRINTS.md) · [MCQ Generation & Validation](./MCQ_GENERATION_AND_VALIDATION.md) · [SEQ & OSCE Rubrics](./SEQ_AND_OSCE_RUBRICS.md) · [Assessment Scoring](./ASSESSMENT_SCORING.md) · [Assessment Quality Benchmarks](./ASSESSMENT_QUALITY_BENCHMARKS.md) · [Assessment Security](./ASSESSMENT_SECURITY.md)
- **Adaptive Learning Engine:** [Adaptive Learning Engine](./ADAPTIVE_LEARNING_ENGINE.md) · [Learner Knowledge Model](./LEARNER_KNOWLEDGE_MODEL.md) · [Mastery Estimation](./MASTERY_ESTIMATION.md) · [Learning Prerequisites](./LEARNING_PREREQUISITES.md) · [Spaced Repetition](./SPACED_REPETITION.md) · [Learning Prioritization](./LEARNING_PRIORITIZATION.md) · [Personalized Study Planning](./PERSONALIZED_STUDY_PLANNING.md) · [Adaptive Benchmarks](./ADAPTIVE_LEARNING_BENCHMARKS.md) · [Learner Data Security](./LEARNER_DATA_SECURITY.md)
- **AI Providers:** [AI Provider Guide](./AI_PROVIDER_GUIDE.md) · [Provider Implementation Guide](./PROVIDER_IMPLEMENTATION_GUIDE.md)

## Evaluation, Governance & Release Evidence
- [Evaluation Framework](./EVALUATION_FRAMEWORK.md) · [Release Evaluation Report](./RELEASE_EVALUATION_REPORT.md)
- [Medical Source Policy](./MEDICAL_SOURCE_POLICY.md) · [Medical Evaluation Dataset](./MEDICAL_EVALUATION_DATASET.md) · [Medical Review Guidelines](./MEDICAL_REVIEW_GUIDELINES.md)
- [Assessment Quality Evaluation](./ASSESSMENT_QUALITY_EVALUATION.md) · [Hallucination & Abstention Evaluation](./HALLUCINATION_AND_ABSTENTION_EVALUATION.md) · [Provider Evaluation](./PROVIDER_EVALUATION.md) · [Educational Pathway Evaluation](./EDUCATIONAL_PATHWAY_EVALUATION.md)
- [Usability Evaluation (Internal Walkthrough)](./USABILITY_EVALUATION.md) · [Pilot Testing Protocol](./PILOT_TESTING_PROTOCOL.md) · [Validation Limitations](./VALIDATION_LIMITATIONS.md)
- [Anthropic Application Evidence (Draft)](./ANTHROPIC_APPLICATION_EVIDENCE.md)

## Security, Privacy, Licensing & Contributing
- [Security Policy](../SECURITY.md) · [Medical Privacy Threat Model](./MEDICAL_PRIVACY_THREAT_MODEL.md)
- [License (Apache-2.0)](../LICENSE) · [Third-Party Notices & License Inventory](../THIRD_PARTY_NOTICES.md)
- [Contributing](../CONTRIBUTING.md) · [Good First Issues](./GOOD_FIRST_ISSUES.md) · [Code of Conduct](../CODE_OF_CONDUCT.md) · [Contributors](../CONTRIBUTORS.md) · [Roadmap](./ROADMAP.md) · [Changelog](../CHANGELOG.md)
