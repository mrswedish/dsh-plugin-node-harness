/**
 * Typed multi-language dictionaries (`en`, `sv`, `zh`, etc.) for the Node Harness
 * browser workspace, covering toolbar copy, Trace Inspector, all 7 node categories,
 * all 26 node types, and built-in workflow preset labels.
 */

import type { NodeCategory } from '../types.ts'

export const en = {
  panel: 'Node Harness',
  loading: 'Loading Node Harness workspace…',
  retry: 'Retry',
  workflowSelectLabel: 'Workflow library',
  save: 'Save',
  saveAs: 'Save as copy',
  saving: 'Saving…',
  savedNotice: 'Saved to .dsh-workflows/{id}.json',
  importJson: 'Import JSON',
  exportJson: 'Export JSON',
  addNode: 'Add node',
  runWorkflow: 'Run workflow',
  stopRun: 'Stop',
  running: 'Running…',
  runHistory: 'Runs',
  noRunsYet: 'No recorded runs yet',
  optimizedFor: 'Optimized for {model}',
  runningWith: 'Active model: {model}',
  modelMismatch: 'Optimized for {expected} — currently running with {actual}',
  optimizationNotesTitle: 'Model optimization notes',
  compatibleFamilies: 'Compatible families',
  unsavedChanges: 'Unsaved changes',
  searchNodesPlaceholder: 'Search nodes by name, category, or description…',
  noMatchingNodes: 'No matching nodes',
  inspectorTitle: 'Trace Inspector',
  inspectorTabTrace: 'Node trace',
  inspectorTabManifest: 'Manifest & model',
  inspectorTabOutput: 'Final output',
  selectNodeHint: 'Click any node on the canvas to inspect its raw inputs, composed prompt, raw model response, and parsed output.',
  noTraceForNode: 'No execution trace for this node yet. Click "Run workflow" to capture a full trace.',
  statusIdle: 'Ready',
  statusRunning: 'Running',
  statusSuccess: 'Done',
  statusFail: 'Failed',
  statusSkipped: 'Skipped (inactive branch)',
  sectionInputs: 'Raw inputs',
  sectionComposedPrompt: 'Exact composed prompt',
  sectionSystemPrompt: 'System prompt',
  sectionUserPrompt: 'User prompt',
  sectionRawResponse: 'Raw model response',
  sectionReasoning: 'Model reasoning',
  sectionParsedOutput: 'Parsed output & validation',
  sectionValidationErrors: 'Validation errors',
  sectionNotes: 'Execution notes',
  sectionSavedFile: 'Saved workspace file',
  sectionTracePath: 'Disk trace directory',
  sectionTokens: 'Tokens',
  sectionLatency: 'Duration',
  sectionModelUsed: 'Model used',
  sectionActivePorts: 'Activated output ports',
  manifestName: 'Workflow name',
  manifestVersion: 'Version',
  manifestAuthor: 'Author',
  manifestDescription: 'Description',
  manifestTargetModel: 'Optimized for model',
  manifestFamilies: 'Compatible model families (comma-separated)',
  manifestNotes: 'Optimization notes',
  saveAsPrompt: 'Enter a name for the workflow copy:',
  copyLabel: 'Copy',
  deleteNode: 'Delete node',
  disconnectWire: 'Disconnect wire',
  disconnectAllWires: 'Disconnect all wires',
  inspectNode: 'Inspect trace',
  traceButton: 'Trace',
  advancedLabel: 'Advanced',
  inheritActiveModel: 'Inherit active DSH model ({model})',
  toggleInspector: 'Inspector',
  toggleNotes: 'Model notes',
  fitView: 'Fit view',
  workspaceLabel: 'Workspace',
  runStatusSummary: 'Run {status} · {duration}ms · {tokens} tokens',
  noFinalOutputYet: 'Run the workflow to view the final output here.',
  wireHint: 'Drag a wire end to reconnect or drop on empty canvas to disconnect · Double-click or press Delete to remove.',
  browseButton: 'Browse…',
  pickerTitleFile: 'Select workspace file',
  pickerTitleFolder: 'Select workspace folder',
  pickerTitleSave: 'Choose output file path',
  pickerUpFolder: '↑ Up',
  pickerSelectFolder: 'Select this folder',
  pickerConfirmFile: 'Select file',
  pickerConfirmSave: 'Use path',
  pickerFileNameLabel: 'File name (subfolders created automatically)',
  pickerEmptyFolder: 'Empty folder',
  pickerFilterPlaceholder: 'Filter files…',
} as const

export type NodeHarnessLocaleKey = keyof typeof en
export type NodeHarnessDictionary = Record<NodeHarnessLocaleKey, string>

export const sv: NodeHarnessDictionary = {
  panel: 'Node Harness',
  loading: 'Laddar Node Harness-arbetsyta…',
  retry: 'Försök igen',
  workflowSelectLabel: 'Flödesbibliotek',
  save: 'Spara',
  saveAs: 'Spara som kopia',
  saving: 'Sparar…',
  savedNotice: 'Sparad till .dsh-workflows/{id}.json',
  importJson: 'Importera JSON',
  exportJson: 'Exportera JSON',
  addNode: 'Lägg till nod',
  runWorkflow: 'Kör flöde',
  stopRun: 'Stoppa',
  running: 'Kör…',
  runHistory: 'Körningar',
  noRunsYet: 'Inga sparade körningar ännu',
  optimizedFor: 'Optimerat för {model}',
  runningWith: 'Aktiv modell: {model}',
  modelMismatch: 'Optimerat för {expected} — körs nu med {actual}',
  optimizationNotesTitle: 'Modell-optimeringsanteckningar',
  compatibleFamilies: 'Kompatibla modellfamiljer',
  unsavedChanges: 'Osparade ändringar',
  searchNodesPlaceholder: 'Sök noder efter namn, kategori eller beskrivning…',
  noMatchingNodes: 'Inga matchande noder',
  inspectorTitle: 'Spårningsinspektör',
  inspectorTabTrace: 'Nodspår',
  inspectorTabManifest: 'Manifest & modell',
  inspectorTabOutput: 'Slutresultat',
  selectNodeHint: 'Klicka på valfri nod i grafen för att inspektera rå input, exakt prompt, rått modellsvar och valideringsresultat.',
  noTraceForNode: 'Inget körningsspår för denna nod ännu. Klicka på "Kör flöde" för att spela in ett fullständigt spår.',
  statusIdle: 'Redo',
  statusRunning: 'Kör',
  statusSuccess: 'Klar',
  statusFail: 'Misslyckades',
  statusSkipped: 'Hoppades över (inaktiv gren)',
  sectionInputs: 'Rå indata',
  sectionComposedPrompt: 'Exakt sammansatt prompt',
  sectionSystemPrompt: 'Systemprompt',
  sectionUserPrompt: 'Användarprompt',
  sectionRawResponse: 'Rått modellsvar',
  sectionReasoning: 'Modellens resonemang',
  sectionParsedOutput: 'Parsat resultat & validering',
  sectionValidationErrors: 'Valideringsfel',
  sectionNotes: 'Körningsnoteringar',
  sectionSavedFile: 'Sparad fil i workspace',
  sectionTracePath: 'Körningsmapp på disk',
  sectionTokens: 'Tokens',
  sectionLatency: 'Tid',
  sectionModelUsed: 'Använd modell',
  sectionActivePorts: 'Aktiverade utgångsportar',
  manifestName: 'Flödesnamn',
  manifestVersion: 'Version',
  manifestAuthor: 'Författare',
  manifestDescription: 'Beskrivning',
  manifestTargetModel: 'Optimerat för modell',
  manifestFamilies: 'Kompatibla modellfamiljer (kommaseparerade)',
  manifestNotes: 'Optimeringsinstruktioner',
  saveAsPrompt: 'Ange namn på den nya flödeskopian:',
  copyLabel: 'Kopia',
  deleteNode: 'Radera nod',
  disconnectWire: 'Koppla bort tråd',
  disconnectAllWires: 'Koppla bort alla trådar',
  inspectNode: 'Inspektera spår',
  traceButton: 'Spår',
  advancedLabel: 'Avancerat',
  inheritActiveModel: 'Ärv aktiv DSH-modell ({model})',
  toggleInspector: 'Inspektör',
  toggleNotes: 'Modellnoter',
  fitView: 'Anpassa vy',
  workspaceLabel: 'Arbetsyta',
  runStatusSummary: 'Körning {status} · {duration}ms · {tokens} tokens',
  noFinalOutputYet: 'Kör flödet för att se slutresultatet här.',
  wireHint: 'Dra en trådände för att koppla om eller släpp på tom yta för att koppla bort · Dubbelklicka eller tryck Delete för att radera.',
  browseButton: 'Bläddra…',
  pickerTitleFile: 'Välj fil i workspace',
  pickerTitleFolder: 'Välj mapp i workspace',
  pickerTitleSave: 'Välj sökväg för utdatafil',
  pickerUpFolder: '↑ Upp',
  pickerSelectFolder: 'Välj denna mapp',
  pickerConfirmFile: 'Välj fil',
  pickerConfirmSave: 'Använd sökväg',
  pickerFileNameLabel: 'Filnamn (undermappar skapas automatiskt)',
  pickerEmptyFolder: 'Tom mapp',
  pickerFilterPlaceholder: 'Filtrera filer…',
}

export const zh: NodeHarnessDictionary = {
  ...en,
  panel: '节点工作流',
  loading: '正在加载节点工作流…',
  retry: '重试',
  workflowSelectLabel: '工作流库',
  save: '保存',
  saveAs: '另存为副本',
  saving: '保存中…',
  importJson: '导入 JSON',
  exportJson: '导出 JSON',
  addNode: '添加节点',
  runWorkflow: '运行工作流',
  stopRun: '停止',
  running: '运行中…',
  runHistory: '运行记录',
  inspectorTitle: '透明追踪检查器',
  inspectorTabTrace: '节点追踪',
  inspectorTabManifest: '清单与模型',
  inspectorTabOutput: '最终输出',
  optimizedFor: '优化目标：{model}',
  runningWith: '当前模型：{model}',
  modelMismatch: '针对 {expected} 优化 — 当前使用 {actual}',
  deleteNode: '删除节点',
  disconnectWire: '断开连线',
  disconnectAllWires: '断开所有连线',
}

export const ja: NodeHarnessDictionary = { ...en }
export const es: NodeHarnessDictionary = { ...en }
export const fr: NodeHarnessDictionary = { ...en }
export const de: NodeHarnessDictionary = { ...en }
export const ru: NodeHarnessDictionary = { ...en }
export const pt: NodeHarnessDictionary = { ...en }

/** Active UI language choice exposed in the Node Harness toolbar. */
export type NodeHarnessUiLang = 'en' | 'sv'

/** Localized category names for canvas headers and `+ Add node` palette. */
export const CATEGORY_LABELS: Readonly<Record<NodeHarnessUiLang, Readonly<Record<NodeCategory, string>>>> = {
  en: {
    Input: 'Input',
    'Prompt & Context': 'Prompt & Context',
    'Routing & Flow': 'Routing & Flow',
    LLM: 'LLM',
    'Gates & Code': 'Gates & Code',
    'Eval & Meta-Harness': 'Eval & Meta-Harness',
    Output: 'Output',
  },
  sv: {
    Input: 'Indata',
    'Prompt & Context': 'Prompt & Kontext',
    'Routing & Flow': 'Routing & Flöde',
    LLM: 'LLM',
    'Gates & Code': 'Kontroller & Kod',
    'Eval & Meta-Harness': 'Utvärdering & Meta-Harness',
    Output: 'Utdata',
  },
}

/** Localized titles and descriptions for all 26 registered node types. */
export const NODE_TYPE_I18N: Readonly<Record<NodeHarnessUiLang, Readonly<Record<string, { readonly title: string; readonly description: string }>>>> = {
  en: {
    'input.document': { title: 'Input: Text / Document Source', description: 'Reads inline text, a multi-format file (.docx, .pdf, .xlsx, .pptx, .csv, .vtt, .srt, .html, .md, .txt, .json...), or a workspace folder.' },
    'transform.text_preprocessor': { title: 'Transform: Text Cleaner & Chunker', description: 'Zero-token cleaner that strips timestamps, normalizes whitespace, or chunks long text.' },
    'context.tfidf_retriever': { title: 'Context: TF-IDF Few-Shot Retriever', description: 'Zero-token TF-IDF retrieval in top_k, label_primed_contrastive, or confirm_challenge mode.' },
    'context.embedding_retriever': { title: 'Context: Hybrid Embedding + TF-IDF Retriever', description: 'Fuses local dense embeddings (Ollama /api/embed + cache) with TF-IDF via RRF or weighted cosine.' },
    'context.prompt_builder': { title: 'Context: Prompt & Structure Builder', description: 'Composes system and user prompts with {{source}}, {{guidelines}}, {{sections}}, {{metadata}}, and {{extra}}.' },
    'router.lexical': { title: 'Router: Lexical / Keyword Router', description: 'Zero-token deterministic router activating route_a, route_b, route_c, or fallback.' },
    'model.embedding_classifier': { title: 'Model: Embedding kNN Classifier', description: 'Zero-LLM prototype/kNN classifier (~20ms) returning predictedLabel, confidence, margin, and draftLabel.' },
    'router.decision_model': { title: 'Decision: Policy & Confidence Escalation', description: 'Zero-token policy & confidence gate routing to auto_accept (0 LLM tokens), escalate_llm, or human_review.' },
    'flow.branch_merge': { title: 'Flow: Branch Merge', description: 'Rejoins conditional or pass/repair branches into one clean downstream output.' },
    'flow.map_reduce_chunks': { title: 'Flow: Map-Reduce Chunks', description: 'Processes chunked long documents in map passes and synthesizes one reduced output.' },
    'llm.model_runner': { title: 'LLM: Model Runner', description: 'Runs the composed prompt through DeepSeek Harness LLM runtime with per-node model/thinking controls.' },
    'llm.self_repair': { title: 'LLM: Guided Gate-Repair', description: 'Triggered on a gate fail branch; fixes exact validation or grounding errors in one pass.' },
    'gate.format_source_check': { title: 'Gate: Deterministic Format & Source Check', description: 'Zero-token Markdown fence repair, heading check (supports | aliases), and keyword check.' },
    'gate.schema_landing': { title: 'Gate: JSON Schema / Landing', description: 'Zero-token JSON extraction, syntax repair, and strict required-field/type/enum validation.' },
    'gate.hallucination_check': { title: 'Gate: Hallucination / Grounding Check', description: 'Zero-token check verifying numbers, dates, capitalized entities, and quotes against source text.' },
    'gate.human_review': { title: 'Gate: Human Review Checkpoint', description: 'Human-in-the-loop approval checkpoint with editable reviewer notes.' },
    'eval.deterministic_scorer': { title: 'Eval: Deterministic Scorer', description: 'Zero-token Meta-Harness scorecard aggregating gate reports, keyword coverage, and length bounds.' },
    'eval.llm_judge': { title: 'Eval: LLM Judge', description: 'Scores output on 1–5 rubrics (faithfulness, completeness, clarity) with structured JSON rationale.' },
    'eval.dataset_batch_runner': { title: 'Eval: Multi-Trial Dataset Runner', description: 'Runs a prompt template across a .json/.jsonl suite and computes aggregate pass rate and latency.' },
    'eval.workflow_benchmark': { title: 'Eval: Workflow Multi-Trial Benchmark', description: 'Runs a full saved workflow graph end-to-end across N trials/case against ground-truth expected fields.' },
    'eval.pareto_compare': { title: 'Eval: Model & Workflow Pareto Comparator', description: 'Compares 2 embedding models (0 LLM tokens) or 2 workflows/LLMs head-to-head on accuracy, margin, and cost.' },
    'flow.ab_compare': { title: 'Eval: A/B Comparator', description: 'Compares Variant A vs Variant B side-by-side on gate pass, term coverage, and length.' },
    'memory.example_harvester': { title: 'Memory: Few-Shot Harvester', description: 'Zero-token self-updating learning loop saving deduplicated (sha256) labeled examples to .dsh-examples/.' },
    'meta.trace_analyzer': { title: 'Meta: Trace Analyzer & Proposer', description: 'Inspects recent .dsh-harness-runs/ or failedTraces and proposes concrete prompt/gate improvements.' },
    'output.result_viewer': { title: 'Output: Result Viewer & File Saver', description: 'Delivers final output or validation failure reports and optionally writes to a workspace file.' },
    'output.rich_viewer': { title: 'Output: Rich Preview Viewer', description: 'Renders formatted Markdown, pretty JSON, or images directly inside the canvas node card.' },
  },
  sv: {
    'input.document': { title: 'Indata: Text / Dokumentkälla', description: 'Läser inklistrad text, fil (.docx, .pdf, .xlsx, .pptx, .csv, .vtt, .srt, .html, .md, .txt, .json…) eller en hel mapp i workspace.' },
    'transform.text_preprocessor': { title: 'Städare & Chunkare (0 tokens)', description: 'Deterministisk textstädning: tar bort tidsstämplar, normaliserar blanksteg eller delar upp lång text.' },
    'context.tfidf_retriever': { title: 'Kontext: TF-IDF Exempelhämtare', description: '0-token TF-IDF-sökning i lägena top_k, label_primed_contrastive eller confirm_challenge.' },
    'context.embedding_retriever': { title: 'Kontext: Hybrid Embedding + TF-IDF', description: 'Kombinerar lokala embeddings (Ollama /api/embed + cache) med TF-IDF via RRF eller viktad cosinus.' },
    'context.prompt_builder': { title: 'Kontext: Prompt & Strukturbyggare', description: 'Bygger system- och användarprompt med {{source}}, {{guidelines}}, {{sections}}, {{metadata}} och {{extra}}.' },
    'router.lexical': { title: 'Router: Lexikal Nyckelordsrouter', description: '0-token regelbaserad router som skickar vidare till route_a, route_b, route_c eller fallback.' },
    'model.embedding_classifier': { title: 'Modell: Embedding kNN-klassificerare', description: '0 LLM-tokens (~20ms): klassificerar med centroider/kNN och ger konfidens, marginal och draftLabel.' },
    'router.decision_model': { title: 'Beslut: Policy- & Eskaleringsmodell', description: '0-token beslutsmodell (regex + konfidens/marginal) som routar till auto_accept, escalate_llm eller human_review.' },
    'flow.branch_merge': { title: 'Flöde: Slå ihop grenar (Merge)', description: 'Slår ihop villkorliga grenar (t.ex. pass/repair eller auto_accept/LLM) till en ren ström.' },
    'flow.map_reduce_chunks': { title: 'Flöde: Map-Reduce på textblock', description: 'Bearbetar långa uppdelade dokument del för del och väver ihop en samlad sammanfattning.' },
    'llm.model_runner': { title: 'LLM: Modellkörare', description: 'Kör sammansatt prompt via DeepSeek Harness LLM-runtime med modell-, temperatur- och thinking-styrning.' },
    'llm.self_repair': { title: 'LLM: Guidad Självlagning', description: 'Triggas på en gates fail-port och rättar endast de angivna format- eller källfelen.' },
    'gate.format_source_check': { title: 'Gate: Format- & Rubrikkontroll', description: '0-token reparation av kodblock samt kontroll av obligatoriska rubriker (stöder |-alias) och nyckelord.' },
    'gate.schema_landing': { title: 'Gate: JSON Schema-landning', description: '0-token JSON-extraktion, syntaxreparation och strikt fält-/typ-/enum-validering.' },
    'gate.hallucination_check': { title: 'Gate: Källtrohet & Hallucinationskoll', description: '0-token kontroll av siffror, datum, egennamn och citat mot källtexten.' },
    'gate.human_review': { title: 'Gate: Mänsklig Granskning (HITL)', description: 'Godkännandesteg för mänsklig kontroll med egna granskningsnoteringar.' },
    'eval.deterministic_scorer': { title: 'Utvärdering: Deterministisk Poängsättare', description: '0-token Meta-Harness-poäng som väger ihop gaterapporter, nyckelord och längd.' },
    'eval.llm_judge': { title: 'Utvärdering: LLM-domare', description: 'Betygsätter utdata (1–5) på källtrohet, fullständighet och tydlighet med JSON-motivering.' },
    'eval.dataset_batch_runner': { title: 'Utvärdering: Dataset Batch-körare', description: 'Kör en promptmall över en .json/.jsonl-svit och räknar ut pass-rate, tid och tokens.' },
    'eval.workflow_benchmark': { title: 'Utvärdering: Multi-Trial Workflow Benchmark', description: 'Kör en hel sparad nodgraf end-to-end i N trials/dokument mot facit (0 LLM-tokens för poängsättning).' },
    'eval.pareto_compare': { title: 'Utvärdering: Modell- & Pareto-jämförare', description: 'Jämför 2 embeddingmodeller (0 LLM-tokens) eller 2 workflows/LLM-modeller på träffsäkerhet, marginal och kostnad.' },
    'flow.ab_compare': { title: 'Utvärdering: A/B-jämförare', description: 'Jämför Variant A mot Variant B sida vid sida på gate-utfall, nyckelord och längd.' },
    'memory.example_harvester': { title: 'Minne: Självuppdaterande Exempelskördare', description: '0-token lärandeloop som sparar deduplicerade (sha256) klassmärkta exempel i .dsh-examples/.' },
    'meta.trace_analyzer': { title: 'Meta: Spåranalys & Promptförslag', description: 'Läser .dsh-harness-runs/ eller failedTraces och föreslår konkreta prompt- och gate-förbättringar.' },
    'output.result_viewer': { title: 'Utdata: Resultatvisare & Filsparare', description: 'Levererar färdigt resultat eller felrapport och kan spara till fil i workspace.' },
    'output.rich_viewer': { title: 'Utdata: Formaterad Förhandsvisare', description: 'Renderar formaterad Markdown, JSON eller bilder direkt inuti nodkortet på canvasen.' },
  },
}

/** Built-in preset Swedish labels mapped cleanly to English when UI language is `en`. */
const PRESET_LABEL_TO_EN: Readonly<Record<string, string>> = {
  'Mötesanteckningar (Källa)': 'Meeting Notes (Source)',
  'Prompt & Strukturbyggare': 'Prompt & Structure Builder',
  'LLM: Sammanfattare': 'LLM: Summarizer',
  'Gate: Rubrik- & Källkontroll': 'Gate: Heading & Source Check',
  'Godkänd Mötessammanfattning': 'Approved Meeting Summary',
  'Stoppad i Gate (Felrapport)': 'Stopped in Gate (Error Report)',
  'Städa transkript (0 tokens)': 'Clean Transcript (0 tokens)',
  'TF-IDF Few-Shot (0 tokens)': 'TF-IDF Few-Shot (0 tokens)',
  'Gate 1: Format & Rubriker': 'Gate 1: Format & Headings',
  'Gate 2: Grounding / Hallucination': 'Gate 2: Grounding / Hallucination',
  'Merge: Pass / Repaired': 'Merge: Pass / Repaired',
  'Slutlig Mötessammanfattning': 'Final Meeting Summary',
  'Inkommande dokument': 'Incoming Document',
  'Normalisera text (0 tokens)': 'Normalize Text (0 tokens)',
  'TF-IDF Kontrastiv Retrieval (0 tokens)': 'TF-IDF Contrastive Retrieval (0 tokens)',
  'Prompt: Kontrastiv Klassificering': 'Prompt: Contrastive Classification',
  'LLM: Dokumentklassificerare': 'LLM: Document Classifier',
  'Merge: Landad JSON': 'Merge: Landed JSON',
  'Klassificeringsresultat (JSON)': 'Classification Result (JSON)',
  'Förhandsvisning (JSON)': 'Preview (JSON)',
  'Benchmark-rapport (Markdown)': 'Benchmark Report (Markdown)',
  'Meta: Felanalys & Promptförslag': 'Meta: Failure Analysis & Prompt Proposer',
  'Jämförelsetabell (EmbeddingGemma 2 vs BGE-M3)': 'Comparison Table (EmbeddingGemma 2 vs BGE-M3)',
  'Testdokument (Samma input)': 'Test Document (Shared Input)',
  'Gemensam Prompt (A & B)': 'Shared Prompt (A & B)',
  'LLM: Modell A (t.ex. Thinking Off)': 'LLM: Model A (e.g. Thinking Off)',
  'LLM: Modell B (t.ex. annan modell / Thinking On)': 'LLM: Model B (e.g. Other Model / Thinking On)',
  'Eval: A/B Jämförare': 'Eval: A/B Comparator',
  'A/B Resultattabell': 'A/B Results Table',
  'Embedding kNN Classifier (0 LLM-tokens)': 'Embedding kNN Classifier (0 LLM tokens)',
  'Besluts- & Eskaleringsmodell (0 tokens)': 'Decision & Escalation Model (0 tokens)',
  'Hybrid Confirm/Challenge (Eskalerat)': 'Hybrid Confirm/Challenge (Escalated)',
  'LLM: Verifiering (Endast vid eskalering)': 'LLM: Verification (Escalated Only)',
  'Human Review Queue (Låg konfidens)': 'Human Review Queue (Low Confidence)',
  'Merge: Auto-Accept / LLM-Verifierad': 'Merge: Auto-Accept / LLM Verified',
  'Slutlig Klassificering (JSON)': 'Final Classification (JSON)',
  'Prompt A: Mötes-JSON': 'Prompt A: Meeting JSON',
  'Prompt B: Juridik/GDPR-JSON': 'Prompt B: Legal/GDPR JSON',
  'Merge Aktiv Prompt': 'Merge Active Prompt',
  'LLM: JSON-Extraktor': 'LLM: JSON Extractor',
  'Validerad JSON-Leverans': 'Validated JSON Output',
  'Felgren: Schema-rapport': 'Fail Branch: Schema Report',
}

/** Resolve the localized display label for a node instance on the canvas. */
export function resolveLocalizedNodeTitle(
  nodeType: string,
  instanceLabel: string | undefined,
  fallbackTitle: string,
  lang: NodeHarnessUiLang,
): string {
  const catalogEntry = NODE_TYPE_I18N[lang][nodeType]
  if (instanceLabel === undefined || instanceLabel.trim().length === 0) {
    return catalogEntry?.title ?? fallbackTitle
  }
  const trimmed = instanceLabel.trim()
  if (lang === 'en') {
    const mapped = PRESET_LABEL_TO_EN[trimmed]
    if (mapped !== undefined) return mapped
    if (trimmed === NODE_TYPE_I18N.sv[nodeType]?.title) {
      return catalogEntry?.title ?? fallbackTitle
    }
    return trimmed
  }
  // When `sv`: if the instance label is the default English definition title, show Swedish catalog title.
  if (trimmed === fallbackTitle || trimmed === NODE_TYPE_I18N.en[nodeType]?.title) {
    return catalogEntry?.title ?? trimmed
  }
  return trimmed
}

/** Format a localized string from the active UI dictionary (`en` / `sv`). */
export function translateUi(
  lang: NodeHarnessUiLang,
  key: NodeHarnessLocaleKey,
  vars?: Readonly<Record<string, string>>,
): string {
  const dict = lang === 'sv' ? sv : en
  let text = dict[key]
  if (vars !== undefined) {
    for (const [k, v] of Object.entries(vars)) {
      text = text.replaceAll(`{${k}}`, v)
    }
  }
  return text
}
