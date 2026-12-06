/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {useEffect, useRef, useState} from 'react';
import {detectPotentialPatientIdentifiers} from '@medforge/core';
import {
  EvidenceReference,
  IngestionResult,
  KnowledgeEnrichmentOutput,
  KnowledgeObject,
  KnowledgeValidationResult,
  RetrievalResult,
} from '@medforge/schemas';
import {motion} from 'motion/react';
import {
  AlertTriangle,
  Brain,
  ChevronRight,
  FileText,
  HelpCircle,
  Loader2,
  Search,
  ShieldAlert,
  Sparkles,
  Square,
  Stethoscope,
  Upload,
  Zap,
} from 'lucide-react';
import {StatusBadge} from '../../components/StatusBadge';
import {LAB_DEMO_SECTIONS} from '../../fixtures/prototypeFixtures';
import {LabPreviewSection} from '../../types';
import {AssessmentPanel} from './AssessmentPanel';
import {
  ingestLabDocument,
  LabApiError,
  retrieveLabChunks,
  runMockKnowledgeEnrichment,
} from './labClient';

const MAX_LAB_UPLOAD_BYTES = 2 * 1024 * 1024;
const SUPPORTED_EXTENSIONS = ['.txt', '.md', '.markdown', '.pdf'];

const SYNTHETIC_SAMPLE_MARKDOWN = [
  '# Acute Cholecystitis Study Outline (Provisional Synthetic Educational Sample)',
  '',
  '## Pathophysiology of Cystic Duct Obstruction',
  'Cystic duct obstruction by an impacted gallstone elevates intraluminal gallbladder pressure and initiates acute mucosal inflammation. Persistent biliary outflow obstruction impairs venous and lymphatic drainage across the gallbladder wall, promoting progressive edema, local ischemia, and release of inflammatory mediators such as prostaglandins and lysolecithin. Over time, secondary bacterial colonization with enteric organisms such as Escherichia coli, Klebsiella, or Enterococcus may complicate the initially sterile inflammatory cascade. Provisional synthetic educational note only — not medically reviewed or clinically validated.',
  '',
  '## Clinical Presentation and Murphy Sign',
  'Murphy sign presents with focal right upper quadrant tenderness and abrupt inspiratory arrest during deep subcostal palpation. Patients in textbook presentations typically describe steady, severe right upper quadrant or epigastric pain lasting longer than six hours that may radiate toward the right scapula or interscapular region, frequently accompanied by fever, nausea, anorexia, and vomiting. Careful history distinguishes sustained inflammatory pain from transient self-limited biliary colic and screens for red-flag features of ascending cholangitis or perforation. Provisional synthetic educational note only — not medically reviewed.',
  '',
  '## Ultrasound Investigation Principles',
  'Right upper quadrant ultrasonography evaluates gallbladder wall thickening exceeding 3 mm, pericholecystic fluid, gallstones, and a sonographic Murphy sign. Ultrasonography is widely taught as the first-line non-invasive imaging modality because it avoids ionizing radiation, rapidly identifies cholelithiasis and impacted neck stones, and assesses common bile duct caliber for concurrent choledocholithiasis. When ultrasound findings remain equivocal despite strong clinical suspicion, hepatobiliary iminodiacetic acid (HIDA) cholescintigraphy may demonstrate non-visualization of the gallbladder due to cystic duct occlusion. Provisional educational note.',
  '',
  '## Laboratory Findings and Differential Diagnosis',
  'Acute cholecystitis commonly features peripheral leukocytosis with mild elevation of alkaline phosphatase or serum bilirubin, whereas marked hyperbilirubinemia warrants evaluation for common bile duct obstruction. Mild transaminase elevations can occur from adjacent hepatic parenchymal inflammation, while significant amylase or lipase elevation points toward concurrent gallstone pancreatitis. Structured differential reasoning also considers acute cholangitis, peptic ulcer disease, acute hepatitis, right lower lobe pneumonia, and myocardial ischemia in atypical presentations. Provisional synthetic educational note only.',
  '',
  '## Initial Management and Surgical Principles',
  'Initial supportive management includes intravenous crystalloid hydration, analgesia, appropriate antimicrobial therapy, and timely laparoscopic cholecystectomy. Early surgical source control during the index presentation is widely discussed in surgical education to reduce recurrent biliary episodes and length of stay, while percutaneous cholecystostomy drainage is reserved for critically ill patients who are unsuitable for operative intervention. Intraoperative anatomical safety emphasizes achieving the critical view of safety within the hepatocystic triangle prior to clipping or dividing ductal structures. Provisional synthetic educational note only.',
].join('\n');

const ACCENT_MAP: Record<
  LabPreviewSection['accent'],
  {icon: typeof FileText; color: string; bg: string}
> = {
  primary: {icon: FileText, color: 'text-primary', bg: 'bg-primary/10'},
  amber: {icon: Zap, color: 'text-amber-400', bg: 'bg-amber-500/10'},
  blue: {icon: HelpCircle, color: 'text-blue-400', bg: 'bg-blue-500/10'},
  red: {icon: Stethoscope, color: 'text-red-400', bg: 'bg-red-500/10'},
};

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function readFileAsBytes(file: File): Promise<Uint8Array> {
  if (typeof file.arrayBuffer === 'function') {
    return new Uint8Array(await file.arrayBuffer());
  }
  return new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(new Uint8Array(reader.result));
      } else {
        reject(new Error('Failed to read selected file buffer.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsArrayBuffer(file);
  });
}

function formatEvidencePageLabel(ref: EvidenceReference): string {
  if (
    ref.pageStart !== undefined &&
    ref.pageEnd !== undefined &&
    ref.pageEnd > ref.pageStart
  ) {
    return `Pages ${ref.pageStart}-${ref.pageEnd}`;
  }
  return `Page ${ref.pageNumber ?? ref.pageStart ?? 1}`;
}

export const LabScreen = () => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [titleInput, setTitleInput] = useState<string>('');
  const [specialtyInput, setSpecialtyInput] = useState<string>('Surgery');
  const [ingestion, setIngestion] = useState<IngestionResult | null>(null);
  const [knowledgeObject, setKnowledgeObject] = useState<KnowledgeObject | null>(null);
  const [validation, setValidation] = useState<KnowledgeValidationResult | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('Murphy sign ultrasound');
  const [retrievalResult, setRetrievalResult] = useState<RetrievalResult | null>(null);
  const [mockEnrichment, setMockEnrichment] = useState<KnowledgeEnrichmentOutput | null>(null);
  const [labMode, setLabMode] = useState<'knowledge' | 'assessment'>('knowledge');

  const [isIngesting, setIsIngesting] = useState<boolean>(false);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [isEnriching, setIsEnriching] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const ingestAbortRef = useRef<AbortController | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const enrichAbortRef = useRef<AbortController | null>(null);
  const ingestSeqRef = useRef<number>(0);
  const searchSeqRef = useRef<number>(0);
  const enrichSeqRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      ingestSeqRef.current += 1;
      searchSeqRef.current += 1;
      enrichSeqRef.current += 1;
      ingestAbortRef.current?.abort();
      searchAbortRef.current?.abort();
      enrichAbortRef.current?.abort();
    };
  }, []);

  const clearDownstreamState = () => {
    searchSeqRef.current += 1;
    enrichSeqRef.current += 1;
    searchAbortRef.current?.abort();
    enrichAbortRef.current?.abort();
    setRetrievalResult(null);
    setMockEnrichment(null);
    setIsSearching(false);
    setIsEnriching(false);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setErrorMessage(null);
    setStatusMessage(null);

    if (!file) {
      setSelectedFile(null);
      return;
    }

    const lowerName = file.name.toLowerCase();
    const validExt = SUPPORTED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
    if (!validExt) {
      setSelectedFile(null);
      setErrorMessage(
        `Unsupported file "${file.name}". Supported document types: .txt, .md, .markdown, and text-based .pdf.`,
      );
      return;
    }

    if (file.size > MAX_LAB_UPLOAD_BYTES) {
      setSelectedFile(null);
      setErrorMessage(
        `Selected file exceeds the 2 MB browser upload limit (${file.size} bytes).`,
      );
      return;
    }

    setSelectedFile(file);
    if (!titleInput.trim()) {
      setTitleInput(file.name.replace(/\.[^.]+$/, ''));
    }
  };

  const runIngestion = async (requestPayload: {
    fileName?: string;
    mimeType?: string;
    title?: string;
    specialty?: string;
    contentText?: string;
    contentBase64?: string;
  }) => {
    const seq = ingestSeqRef.current + 1;
    ingestSeqRef.current = seq;
    ingestAbortRef.current?.abort();
    const controller = new AbortController();
    ingestAbortRef.current = controller;

    clearDownstreamState();
    setErrorMessage(null);
    setStatusMessage(null);
    setIngestion(null);
    setKnowledgeObject(null);
    setValidation(null);
    setIsIngesting(true);

    try {
      const result = await ingestLabDocument(requestPayload, controller.signal);
      if (ingestSeqRef.current !== seq) return;

      setIngestion(result.ingestion);
      setKnowledgeObject(result.knowledgeObject ?? null);
      setValidation(result.validation ?? null);

      if (result.ingestion.status !== 'ok') {
        setErrorMessage(`${result.ingestion.code}: ${result.ingestion.message}`);
      } else {
        setStatusMessage(
          `Ingested deterministically (${result.ingestion.chunks.length} chunk(s); zero external AI calls made).`,
        );
      }
    } catch (err) {
      if (ingestSeqRef.current !== seq) return;
      if ((err as {name?: string})?.name === 'AbortError') {
        setStatusMessage('Document ingestion cancelled.');
      } else if (err instanceof LabApiError) {
        setErrorMessage(`${err.structured.code}: ${err.structured.message}`);
      } else {
        setErrorMessage('Failed to reach knowledge ingestion API.');
      }
    } finally {
      if (ingestSeqRef.current === seq) {
        ingestAbortRef.current = null;
        setIsIngesting(false);
      }
    }
  };

  const handleIngestSelectedFile = async () => {
    if (!selectedFile || isIngesting) return;

    try {
      const bytes = await readFileAsBytes(selectedFile);
      const isPdf =
        selectedFile.name.toLowerCase().endsWith('.pdf') ||
        selectedFile.type === 'application/pdf';

      await runIngestion({
        fileName: selectedFile.name,
        mimeType: selectedFile.type || (isPdf ? 'application/pdf' : 'text/markdown'),
        title: titleInput.trim() || selectedFile.name,
        specialty: specialtyInput.trim() || undefined,
        contentBase64: uint8ArrayToBase64(bytes),
      });
    } catch {
      setErrorMessage('Unable to read the selected file.');
    }
  };

  const handleIngestSyntheticSample = async () => {
    if (isIngesting) return;
    await runIngestion({
      fileName: 'acute-cholecystitis-note.md',
      mimeType: 'text/markdown',
      title: 'Acute Cholecystitis Study Outline',
      specialty: specialtyInput.trim() || 'Surgery',
      contentText: SYNTHETIC_SAMPLE_MARKDOWN,
    });
  };

  const handleCancelIngest = () => {
    ingestSeqRef.current += 1;
    ingestAbortRef.current?.abort();
    ingestAbortRef.current = null;
    setIsIngesting(false);
    setStatusMessage('Document ingestion cancelled.');
  };

  const handleSearchChunks = async (e: React.FormEvent) => {
    e.preventDefault();
    const doc = ingestion?.document;
    if (!doc || !searchQuery.trim() || isSearching) return;

    const seq = searchSeqRef.current + 1;
    searchSeqRef.current = seq;
    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;

    setErrorMessage(null);
    setIsSearching(true);
    setRetrievalResult(null);

    try {
      const res = await retrieveLabChunks(
        {
          documents: [doc],
          chunks: ingestion.chunks,
          query: searchQuery.trim(),
          limit: 5,
        },
        controller.signal,
      );
      if (searchSeqRef.current !== seq) return;
      setRetrievalResult(res);
    } catch (err) {
      if (searchSeqRef.current !== seq) return;
      if ((err as {name?: string})?.name !== 'AbortError') {
        setErrorMessage(
          err instanceof LabApiError
            ? `${err.structured.code}: ${err.structured.message}`
            : 'Chunk retrieval failed.',
        );
      }
    } finally {
      if (searchSeqRef.current === seq) {
        searchAbortRef.current = null;
        setIsSearching(false);
      }
    }
  };

  const handleRunMockEnrichment = async () => {
    const doc = ingestion?.document;
    if (!doc || isEnriching) return;

    const phiCheck = detectPotentialPatientIdentifiers(doc.normalizedText);
    if (phiCheck.hasPotentialIdentifiers) {
      setErrorMessage(
        `Potential patient identifier detected (${phiCheck.matchedCategories.join(', ')}). Remove identifiable text before requesting enrichment.`,
      );
      return;
    }

    const seq = enrichSeqRef.current + 1;
    enrichSeqRef.current = seq;
    enrichAbortRef.current?.abort();
    const controller = new AbortController();
    enrichAbortRef.current = controller;

    setErrorMessage(null);
    setIsEnriching(true);
    setMockEnrichment(null);

    try {
      const res = await runMockKnowledgeEnrichment(
        doc,
        ingestion.chunks,
        controller.signal,
      );
      if (enrichSeqRef.current !== seq) return;
      setMockEnrichment(res);
    } catch (err) {
      if (enrichSeqRef.current !== seq) return;
      if ((err as {name?: string})?.name === 'AbortError') {
        setStatusMessage('Mock enrichment cancelled.');
      } else {
        setErrorMessage(
          err instanceof LabApiError
            ? `${err.structured.code}: ${err.structured.message}`
            : 'Mock enrichment failed.',
        );
      }
    } finally {
      if (enrichSeqRef.current === seq) {
        enrichAbortRef.current = null;
        setIsEnriching(false);
      }
    }
  };

  const handleCancelEnrichment = () => {
    enrichSeqRef.current += 1;
    enrichAbortRef.current?.abort();
    enrichAbortRef.current = null;
    setIsEnriching(false);
    setStatusMessage('Mock enrichment cancelled.');
  };

  const activeDoc = ingestion?.document;

  return (
    <motion.div
      initial={{opacity: 0, x: 20}}
      animate={{opacity: 1, x: 0}}
      exit={{opacity: 0, x: -20}}
      className="max-w-4xl mx-auto px-6 pt-8 space-y-8 pb-40"
    >
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-4xl font-extrabold tracking-tight text-white">AI Lab</h1>
            <StatusBadge
              label={
                labMode === 'knowledge'
                  ? 'Deterministic Knowledge Engine'
                  : 'Source-Grounded Assessment Studio'
              }
            />
          </div>
          <div
            role="tablist"
            aria-label="AI Lab mode switcher"
            className="inline-flex rounded-full bg-surface-container-high p-1 border border-white/10"
          >
            <button
              type="button"
              role="tab"
              aria-selected={labMode === 'knowledge'}
              onClick={() => setLabMode('knowledge')}
              className={`px-4 py-1.5 rounded-full text-xs font-bold transition-colors ${
                labMode === 'knowledge'
                  ? 'bg-primary text-on-primary'
                  : 'text-on-surface-variant hover:text-white'
              }`}
            >
              Knowledge Engine
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={labMode === 'assessment'}
              onClick={() => setLabMode('assessment')}
              className={`px-4 py-1.5 rounded-full text-xs font-bold transition-colors ${
                labMode === 'assessment'
                  ? 'bg-primary text-on-primary'
                  : 'text-on-surface-variant hover:text-white'
              }`}
            >
              Assessment Studio
            </button>
          </div>
        </div>
        <p className="text-on-surface-variant text-lg">
          {labMode === 'knowledge'
            ? 'Ingest educational Plain Text, Markdown, or text-based PDFs deterministically without external AI credentials or automatic third-party transmission.'
            : 'Build, preview, and administer source-grounded MCQ, SEQ, and OSCE draft assessments with server-side answer-key isolation.'}
        </p>
      </section>

      {labMode === 'assessment' && (
        <AssessmentPanel
          activeDocument={activeDoc ?? null}
          chunks={ingestion?.chunks ?? []}
          knowledgeObject={knowledgeObject}
          isIngesting={isIngesting}
          onIngestSyntheticSample={handleIngestSyntheticSample}
        />
      )}

      {labMode === 'knowledge' && (
        <>

      <div
        role="alert"
        aria-label="Document privacy notice"
        className="rounded-3xl bg-amber-500/10 border border-amber-400/25 p-5 flex items-start gap-3"
      >
        <ShieldAlert size={20} className="text-amber-300 shrink-0 mt-0.5" />
        <div className="text-xs text-on-surface-variant leading-relaxed space-y-1">
          <p>
            <span className="font-bold text-amber-200">Medical Privacy &amp; Boundary Notice:</span>{' '}
            Do not upload real patient records, medical record numbers, dates of birth, or
            identifiable clinical notes. Supported types: <code>.txt</code>, <code>.md</code>,{' '}
            <code>.markdown</code>, and text-based <code>.pdf</code> (max 2 MB; OCR is outside Sprint
            2).
          </p>
          <p>
            Uploaded documents stay in memory for deterministic ingestion/search only and are{' '}
            <span className="font-semibold text-white">never</span> automatically sent to external
            AI providers. Live browser AI execution remains disabled until authenticated sessions
            exist.
          </p>
        </div>
      </div>

      <section className="bg-surface-container-low/60 rounded-[2.5rem] border border-primary/25 p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-primary/20 flex items-center justify-center text-primary">
              <Upload size={24} />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">Intentional Document Ingestion</h2>
              <p className="text-xs text-on-surface-variant">
                Stateless server extraction • Text-based PDF, Markdown, Plain Text (≤ 2 MB)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleIngestSyntheticSample}
            disabled={isIngesting}
            className="px-4 py-2 rounded-full bg-surface-container-high text-xs font-semibold text-primary border border-primary/30 hover:bg-surface-container-highest disabled:opacity-50"
          >
            Load &amp; Ingest Synthetic Sample
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="flex flex-col gap-1.5 text-xs text-on-surface-variant">
            <span>Select Educational File (.txt, .md, .markdown, .pdf)</span>
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.md,.markdown,.pdf"
              aria-label="Select educational document"
              onChange={handleFileChange}
              disabled={isIngesting}
              className="text-xs text-white file:mr-3 file:py-2 file:px-4 file:rounded-full file:border-0 file:bg-primary/20 file:text-primary file:font-semibold"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5 text-xs text-on-surface-variant">
              <span>Document Title</span>
              <input
                type="text"
                value={titleInput}
                onChange={(e) => setTitleInput(e.target.value)}
                placeholder="Optional study title"
                disabled={isIngesting}
                className="rounded-xl bg-surface-container-high border border-white/10 px-3 py-2 text-xs text-white"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-xs text-on-surface-variant">
              <span>Specialty</span>
              <input
                type="text"
                value={specialtyInput}
                onChange={(e) => setSpecialtyInput(e.target.value)}
                placeholder="Surgery"
                disabled={isIngesting}
                className="rounded-xl bg-surface-container-high border border-white/10 px-3 py-2 text-xs text-white"
              />
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleIngestSelectedFile}
            disabled={!selectedFile || isIngesting}
            className="px-5 py-2.5 rounded-full bg-primary text-on-primary text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2"
          >
            {isIngesting && <Loader2 size={14} className="animate-spin" />}
            <span>{isIngesting ? 'Extracting Document...' : 'Ingest Selected Document'}</span>
          </button>

          {isIngesting && (
            <button
              type="button"
              onClick={handleCancelIngest}
              className="px-4 py-2 rounded-full bg-red-500/15 text-red-200 border border-red-400/30 text-xs font-bold flex items-center gap-1.5"
            >
              <Square size={12} className="fill-current" />
              <span>Cancel Ingestion</span>
            </button>
          )}

          {selectedFile && !isIngesting && (
            <span className="text-xs text-on-surface-variant">
              Ready: <strong className="text-white">{selectedFile.name}</strong> ({selectedFile.size}{' '}
              bytes)
            </span>
          )}
        </div>
      </section>

      {statusMessage && (
        <div
          role="status"
          className="rounded-2xl bg-primary/10 border border-primary/25 px-4 py-3 text-xs text-on-surface-variant"
        >
          {statusMessage}
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="rounded-2xl bg-red-500/10 border border-red-400/30 px-4 py-3 text-xs text-red-200 flex items-start gap-2.5"
        >
          <AlertTriangle size={16} className="text-red-300 shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}

      {activeDoc && ingestion && (
        <section className="space-y-6" data-testid="ingested-knowledge-workspace">
          <div className="bg-surface-container-low/80 rounded-3xl border border-white/10 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-xl font-bold text-white">{activeDoc.metadata.title}</h2>
                <p className="text-xs text-on-surface-variant">
                  Type: {activeDoc.metadata.sourceType} • Pages: {activeDoc.metadata.pageCount} •
                  Chunks: {ingestion.chunks.length} • Hash:{' '}
                  <code>{activeDoc.contentHash.slice(0, 12)}...</code>
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <span className="px-3 py-1 rounded-full bg-primary/15 text-primary text-[11px] font-bold">
                  All Claims Verified:{' '}
                  {validation?.allClaimsEvidenceVerified ? 'Yes (Text Match)' : 'No'}
                </span>
                {validation && (
                  <span className="px-3 py-1 rounded-full bg-surface-container-high text-on-surface text-[11px] font-bold">
                    Coverage: {validation.evidenceCoverage.verifiedExcerptClaims}/
                    {validation.evidenceCoverage.totalClaims} (
                    {validation.evidenceCoverage.coveragePercent}%)
                  </span>
                )}
                <span className="px-3 py-1 rounded-full bg-amber-500/15 text-amber-200 text-[11px] font-bold">
                  Clinically Validated: No
                </span>
              </div>
            </div>

            {ingestion.privacyFlags.length > 0 && (
              <div
                role="alert"
                className="rounded-2xl bg-amber-500/15 border border-amber-400/30 px-4 py-2.5 text-xs text-amber-200"
              >
                Privacy heuristic flagged potential identifiers:{' '}
                {ingestion.privacyFlags.join(', ')}. Automated detection never guarantees
                anonymization.
              </div>
            )}

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-primary mb-2">
                Normalized Text Preview
              </h3>
              <pre className="text-xs text-on-surface-variant bg-black/25 rounded-2xl p-4 whitespace-pre-wrap max-h-48 overflow-y-auto border border-white/5">
                {activeDoc.normalizedText.slice(0, 1200)}
              </pre>
            </div>

            {knowledgeObject && (
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-primary">
                  Deterministic Source-Grounded Claims ({knowledgeObject.claims.length})
                </h3>
                <ul className="space-y-2">
                  {knowledgeObject.claims.map((claim) => (
                    <li
                      key={claim.id}
                      className="rounded-2xl bg-surface-container-high/60 border border-white/5 p-3 text-xs space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-white">{claim.claimText}</span>
                        <span className="px-2 py-0.5 rounded bg-primary/15 text-primary text-[10px] font-bold">
                          {claim.evidenceVerificationStatus}
                        </span>
                      </div>
                      {claim.evidenceReferences[0] && (
                        <p className="text-[11px] text-on-surface-variant">
                          {formatEvidencePageLabel(claim.evidenceReferences[0])} • Chunk{' '}
                          <code>{claim.evidenceReferences[0].chunkId}</code> • Offsets{' '}
                          {claim.evidenceReferences[0].span.startOffset}..
                          {claim.evidenceReferences[0].span.endOffset}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <form
            onSubmit={handleSearchChunks}
            className="bg-surface-container-low/80 rounded-3xl border border-white/10 p-6 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Search size={18} className="text-primary" />
                <span>Source-Aware Retrieval (Offline BM25)</span>
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleRunMockEnrichment}
                  disabled={isEnriching}
                  className="px-4 py-1.5 rounded-full bg-surface-container-high border border-primary/30 text-xs font-semibold text-primary flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Sparkles size={13} />
                  <span>
                    {isEnriching ? 'Running Mock Enrichment...' : 'Run Mock Enrichment (Simulated)'}
                  </span>
                </button>
                {isEnriching && (
                  <button
                    type="button"
                    onClick={handleCancelEnrichment}
                    className="px-3 py-1.5 rounded-full bg-red-500/15 text-red-200 border border-red-400/30 text-xs font-semibold"
                  >
                    Cancel Enrichment
                  </button>
                )}
              </div>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Knowledge retrieval query"
                placeholder="Search ingested chunks (e.g. Murphy sign ultrasound)..."
                className="flex-grow rounded-full bg-surface-container-high border border-white/10 px-4 py-2 text-xs text-white"
              />
              <button
                type="submit"
                disabled={isSearching || !searchQuery.trim()}
                className="px-5 py-2 rounded-full bg-primary text-on-primary text-xs font-bold disabled:opacity-40"
              >
                {isSearching ? 'Searching...' : 'Search'}
              </button>
            </div>

            {retrievalResult && (
              <div className="space-y-2" data-testid="retrieval-results">
                <p className="text-xs text-on-surface-variant">
                  Returned {retrievalResult.returnedCount} of {retrievalResult.totalCandidateChunks}{' '}
                  chunk(s) ({retrievalResult.rankingMethod}):
                </p>
                {retrievalResult.matches.map((match) => (
                  <div
                    key={match.chunk.id}
                    className="rounded-2xl bg-surface-container-high/70 border border-white/10 p-3.5 text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-[11px] text-primary font-bold">
                      <span>
                        Rank #{match.rank} • Page {match.chunk.pageStart}
                        {match.chunk.pageEnd !== match.chunk.pageStart
                          ? `-${match.chunk.pageEnd}`
                          : ''}
                      </span>
                      <span>BM25 Score: {match.score.toFixed(3)}</span>
                    </div>
                    <p className="text-on-surface/90 leading-relaxed">{match.evidenceReference.excerpt}</p>
                  </div>
                ))}
              </div>
            )}

            {mockEnrichment && (
              <div
                data-testid="mock-enrichment-card"
                className="rounded-2xl bg-primary/10 border border-primary/25 p-4 text-xs space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-primary uppercase tracking-wider">
                    Mock Knowledge Enrichment ({mockEnrichment.modelId})
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    <span className="px-2 py-0.5 rounded bg-primary/20 text-primary text-[10px] font-bold">
                      {mockEnrichment.simulated ? 'Simulated Mock Output' : 'Live AI'}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-surface-container-high text-white text-[10px] font-bold">
                      Coverage: {mockEnrichment.validation.evidenceCoverage.verifiedExcerptClaims}/
                      {mockEnrichment.validation.evidenceCoverage.totalClaims} (
                      {mockEnrichment.validation.evidenceCoverage.coveragePercent}%)
                    </span>
                    <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-200 text-[10px] font-bold">
                      Clinically Validated: No
                    </span>
                  </div>
                </div>
                <p className="text-white">{mockEnrichment.knowledgeObject.summary}</p>
                <ul className="space-y-1.5">
                  {mockEnrichment.knowledgeObject.claims.map((claim) => (
                    <li
                      key={claim.id}
                      className="rounded-xl bg-black/20 border border-white/5 px-3 py-2 text-[11px]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-on-surface">{claim.claimText}</span>
                        <span className="text-primary font-semibold shrink-0">
                          {claim.evidenceVerificationStatus}
                        </span>
                      </div>
                      {claim.evidenceReferences[0] && (
                        <p className="text-on-surface-variant text-[10px] mt-1">
                          {formatEvidencePageLabel(claim.evidenceReferences[0])} • Offsets{' '}
                          {claim.evidenceReferences[0].span.startOffset}..
                          {claim.evidenceReferences[0].span.endOffset}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </form>
        </section>
      )}

      {!activeDoc && (
        <section className="space-y-4">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-2xl font-bold tracking-tight text-white">Sample Analysis Output</h2>
            <StatusBadge label="Demo Data" />
          </div>

          <div className="space-y-3">
            {LAB_DEMO_SECTIONS.map((item) => {
              const accent = ACCENT_MAP[item.accent];
              const Icon = accent.icon;
              return (
                <details
                  key={item.id}
                  className="group bg-surface-container-low/50 rounded-3xl border border-white/5 overflow-hidden"
                  open={item.defaultOpen}
                >
                  <summary className="flex items-center justify-between p-6 cursor-pointer hover:bg-surface-container-high/50 transition-colors list-none">
                    <div className="flex items-center gap-4">
                      <div
                        className={`w-10 h-10 rounded-2xl ${accent.bg} flex items-center justify-center ${accent.color}`}
                      >
                        <Icon size={20} />
                      </div>
                      <div className="flex flex-col">
                        <span className="text-lg font-bold text-white">{item.title}</span>
                        {item.subtitle && (
                          <span className="text-xs text-on-surface-variant">{item.subtitle}</span>
                        )}
                      </div>
                    </div>
                    <ChevronRight
                      size={20}
                      className="text-on-surface-variant group-open:rotate-90 transition-transform"
                    />
                  </summary>
                  {item.content && (
                    <div className="px-6 pb-8 pt-2">
                      <ul className="space-y-3 text-on-surface-variant text-sm list-disc pl-5 marker:text-primary">
                        {item.content.map((line, j) => (
                          <li key={j}>{line}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </details>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-3 pt-4">
            <div className="py-3 px-4 bg-surface-container-high text-on-surface-variant text-xs rounded-2xl border border-white/5 flex items-center gap-2">
              <Brain size={16} className="text-primary shrink-0" />
              <span>
                Ingest a document above or click Load &amp; Ingest Synthetic Sample to inspect real
                deterministic chunks, source offsets, and offline BM25 retrieval.
              </span>
            </div>
          </div>
        </section>
      )}
        </>
      )}
    </motion.div>
  );
};
