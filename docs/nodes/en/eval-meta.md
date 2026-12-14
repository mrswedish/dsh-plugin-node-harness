# Eval & Meta-Harness Nodes

[← All Nodes (EN)](./README.md) · [🇸🇪 Svensk version](../sv/eval-meta.md) · [Documentation Hub](../../README.md)

> Auto-generated from the live plugin registry (`9` nodes in **Eval & Meta-Harness**). Click **`?`** on any canvas node card to open this exact port & setting reference inside DeepSeek Harness.

- **Eval: Deterministic Scorer** (`eval.deterministic_scorer`) — 4 in / 2 out / 4 settings
- **Eval: LLM Judge** (`eval.llm_judge`) — 2 in / 3 out / 5 settings
- **Eval: Multi-Trial Dataset Runner** (`eval.dataset_batch_runner`) — 1 in / 3 out / 6 settings
- **Eval: Workflow Multi-Trial Benchmark** (`eval.workflow_benchmark`) — 2 in / 4 out / 12 settings
- **Eval: Model & Workflow Pareto Comparator** (`eval.pareto_compare`) — 1 in / 4 out / 12 settings
- **Eval: A/B Comparator** (`flow.ab_compare`) — 4 in / 4 out / 3 settings
- **Eval: Clinical A/B Reviewer (SV)** (`eval.clinical_ab_report`) — 6 in / 4 out / 8 settings
- **Memory: Few-Shot Harvester** (`memory.example_harvester`) — 4 in / 3 out / 6 settings
- **Meta: Trace Analyzer & Proposer** (`meta.trace_analyzer`) — 2 in / 3 out / 5 settings

---

### Eval: Deterministic Scorer (`eval.deterministic_scorer`)

Zero-token Meta-Harness scorecard aggregating gate reports, keyword coverage, and length bounds.

**Technical behavior:** Zero-token Meta-Harness scorer aggregating gate reports, keyword coverage, and length bounds into a reproducible overallScore logged in eval_metrics.json.

#### Inputs

| Port ID | Label | Data Type | Required | Description |
| --- | --- | --- | --- | --- |
| `content` | Output | `ANY` | No | Final delivered content to score. |
| `formatReport` | Format Gate | `VALIDATION` | No | Optional Format Gate report. |
| `groundingReport` | Grounding Gate | `VALIDATION` | No | Optional Grounding / Hallucination Gate report. |
| `schemaReport` | Schema Gate | `VALIDATION` | No | Optional JSON Schema Gate report. |

#### Outputs

| Port ID | Label | Data Type | Description |
| --- | --- | --- | --- |
| `metrics` | Metrics | `METRICS` | Structured numeric and boolean metrics for Meta-Harness comparison. |
| `summary` | Scorecard | `TEXT` | Human-readable Markdown evaluation scorecard. |

#### Settings (Widgets)

| Key | Label | Control | Default | Options / Range | Advanced | Description |
| --- | --- | --- | --- | --- | --- | --- |
| `expectedKeywords` | Expected reference terms / facts (optional) | `text` | *(empty)* | — | No | Comma-separated key terms expected in a good answer |
| `targetMinWords` | Target minimum words | `number` | `30` | Range: 0..10000; Step: 10 | No | — |
| `targetMaxWords` | Target maximum words | `number` | `1200` | Range: 10..50000; Step: 50 | No | — |
| `passThreshold` | Minimum overallScore for pass (0.0 – 1.0) | `number` | `0.75` | Range: 0..1; Step: 0.05 | Yes | — |

---

### Eval: LLM Judge (`eval.llm_judge`)

Scores output on 1–5 rubrics (faithfulness, completeness, clarity) with structured JSON rationale.

**Technical behavior:** Independent LLM judge scoring faithfulness, completeness, and clarity (1–5) against the source document with structured rationale and metrics.

#### Inputs

| Port ID | Label | Data Type | Required | Description |
| --- | --- | --- | --- | --- |
| `content` | Candidate Output | `TEXT` | Yes | Generated output to grade. |
| `source` | Source Doc | `DOCUMENT` | No | Original source document for faithfulness verification. |

#### Outputs

| Port ID | Label | Data Type | Description |
| --- | --- | --- | --- |
| `metrics` | Metrics | `METRICS` | Numeric 1–5 judge scores. |
| `verdict` | Verdict JSON | `JSON` | Structured judge verdict with rationale. |
| `summary` | Summary | `TEXT` | Readable judge report. |

#### Settings (Widgets)

| Key | Label | Control | Default | Options / Range | Advanced | Description |
| --- | --- | --- | --- | --- | --- | --- |
| `rubric` | Evaluation rubric | `textarea` | `Betygsätt 1–5 på: (1) faithfulness – inga påh...` | — | No | — |
| `modelOverride` | Judge model override | `model` | *(empty)* | — | No | Inherit active DSH model (or pick a stronger judge model) |
| `temperature` | Temperature | `number` | `0` | Range: 0..1; Step: 0.05 | Yes | — |
| `reasoningEffort` | Thinking / reasoning effort | `select` | `inherit` | Options: `inherit` (Model default), `off` (Off), `low` (Low), `medium` (Medium), `high` (High) | Yes | — |
| `passThreshold` | Minimum average score (1.0 – 5.0) | `number` | `3.5` | Range: 1..5; Step: 0.1 | Yes | — |

---

### Eval: Multi-Trial Dataset Runner (`eval.dataset_batch_runner`)

Runs a prompt template across a .json/.jsonl suite and computes aggregate pass rate and latency.

**Technical behavior:** Runs multiple test cases from a .json/.jsonl suite (or inline cases) through a prompt + model and computes aggregate pass rate, latency, and token metrics.

#### Inputs

| Port ID | Label | Data Type | Required | Description |
| --- | --- | --- | --- | --- |
| `promptTemplate` | Prompt Spec | `PROMPT` | No | Optional system/user template ({{source}} replaced per test case). |

#### Outputs

| Port ID | Label | Data Type | Description |
| --- | --- | --- | --- |
| `report` | Benchmark JSON | `JSON` | Per-case pass/fail breakdown and aggregate benchmark stats. |
| `summary` | Report (MD) | `TEXT` | Formatted Markdown benchmark table. |
| `metrics` | Metrics | `METRICS` | Batch passRate, meanDurationMs, and totalTokens. |

#### Settings (Widgets)

| Key | Label | Control | Default | Options / Range | Advanced | Description |
| --- | --- | --- | --- | --- | --- | --- |
| `datasetFile` | Workspace dataset (.json / .jsonl, optional) | `file` | *(empty)* | — | No | .dsh-examples/eval-suite.jsonl |
| `inlineDatasetJson` | Inline test cases JSON | `textarea` | `[   {     "id": "case_1_meeting",     "input"...` | — | No | — |
| `promptInstruction` | Prompt template ({{source}}) | `textarea` | `Sammanfatta kort på svenska med beslut, åtgär...` | — | No | — |
| `modelOverride` | Model override | `model` | *(empty)* | — | No | — |
| `maxCases` | Max cases to run | `number` | `5` | Range: 1..50; Step: 1 | Yes | — |
| `reasoningEffort` | Thinking / reasoning effort | `select` | `inherit` | Options: `inherit` (Model default), `off` (Off), `low` (Low), `medium` (Medium), `high` (High) | Yes | — |

---

### Eval: Workflow Multi-Trial Benchmark (`eval.workflow_benchmark`)

Runs a full saved workflow graph end-to-end across N trials/case against ground-truth expected fields.

**Technical behavior:** Runs an entire saved .dsh-workflows/*.json graph end-to-end against a ground-truth .jsonl/.json dataset across N trials per case (0 tokens for scoring), logging raw traces and Pareto metrics.

#### Inputs

| Port ID | Label | Data Type | Required | Description |
| --- | --- | --- | --- | --- |
| `workflowOverride` | Workflow JSON | `JSON` | No | Optional dynamic workflow graph JSON overriding targetWorkflowPath. |
| `datasetOverride` | Dataset Override | `ANY` | No | Optional JSON array or JSONL string overriding datasetPath. |

#### Outputs

| Port ID | Label | Data Type | Description |
| --- | --- | --- | --- |
| `report` | Benchmark Report (MD) | `TEXT` | Markdown benchmark report ready for output.rich_viewer (case table, trial stability, field accuracy, error analysis). |
| `frontierMetrics` | Frontier Metrics | `JSON` | Structured aggregate metrics, field accuracies, Pareto frontier stats, and baseline delta. |
| `failedTraces` | Failed Traces | `JSON` | List of raw trace folder pointers for failed trials — wire directly into Meta: Trace Analyzer. |
| `metrics` | Metrics | `METRICS` | Scalar metrics persisted into eval_metrics.json and run_summary.json. |

#### Settings (Widgets)

| Key | Label | Control | Default | Options / Range | Advanced | Description |
| --- | --- | --- | --- | --- | --- | --- |
| `targetWorkflowPath` | Target workflow (.dsh-workflows/*.json) | `workflow` | `.dsh-workflows/doc-classify-contrastive-basel...` | — | No | .dsh-workflows/doc-classify-contrastive-baseline.json |
| `datasetPath` | Ground-truth dataset (.csv / .jsonl / .json) | `file` | `.dsh-evals/doc_classification_dev.jsonl` | — | No | .dsh-evals/doc_classification_dev.jsonl |
| `modelOverride` | Model to benchmark (blank = inherit active DSH model) | `model` | *(empty)* | — | No | Inherit active DSH model (or choose MedGemma 2 / Gemma 4) |
| `trialsPerCase` | Trials per case (1–10) | `number` | `3` | Range: 1..10; Step: 1 | No | — |
| `saveHtmlReport` | Save printable HTML report to workspace | `boolean` | `false` | — | No | — |
| `htmlOutputPath` | HTML report output path | `save-file` | `output/klinisk-benchmark-rapport.html` | — | No | output/klinisk-benchmark-rapport.html |
| `outputNodeId` | Target output node ID (blank = auto) | `text` | *(empty)* | — | No | Auto: primary output.* or last gate.schema_landing |
| `minPromotionDelta` | Min promotion delta (percentage points) | `number` | `1` | Range: 0..100; Step: 0.5 | No | — |
| `inlineDatasetJsonl` | Inline JSONL / JSON dataset (optional fallback) | `textarea` | *(empty)* | — | Yes | {"id":"doc_001","input":"...","expected":{"documentType":"Avtal","securityClass":"GUL"}} |
| `baselineMetricsPath` | Baseline metrics JSON path (optional) | `save-file` | *(empty)* | — | Yes | .dsh-evals/baseline-metrics.json |
| `saveBaselineOnPromote` | Update baseline JSON when promoted | `boolean` | `false` | — | Yes | — |
| `maxCases` | Max dataset cases to run | `number` | `20` | Range: 1..200; Step: 1 | Yes | — |

---

### Eval: Model & Workflow Pareto Comparator (`eval.pareto_compare`)

Compares 2 embedding models (0 LLM tokens) or 2 workflows/LLMs head-to-head on accuracy, margin, and cost.

**Technical behavior:** Compares two embedding models (e.g. embeddinggemma-2 vs bge-m3 at 0 LLM tokens) or two full workflows/LLMs head-to-head on the exact same .jsonl ground-truth suite with Pareto metrics.

#### Inputs

| Port ID | Label | Data Type | Required | Description |
| --- | --- | --- | --- | --- |
| `datasetOverride` | Dataset Override | `ANY` | No | Optional JSON array or JSONL ground-truth dataset. |

#### Outputs

| Port ID | Label | Data Type | Description |
| --- | --- | --- | --- |
| `report` | Comparison Report (MD) | `TEXT` | Side-by-side Markdown comparison & Pareto table ready for output.rich_viewer. |
| `comparison` | Comparison JSON | `JSON` | Structured per-candidate and per-case metrics. |
| `winner` | Winner | `TEXT` | Name of the winning candidate on the Pareto frontier. |
| `metrics` | Metrics | `METRICS` | Key scalar accuracies, deltas, and latencies for eval_metrics.json. |

#### Settings (Widgets)

| Key | Label | Control | Default | Options / Range | Advanced | Description |
| --- | --- | --- | --- | --- | --- | --- |
| `compareMode` | Comparison mode | `select` | `embedding_models` | Options: `embedding_models` (Compare 2 Embedding Models (0 LLM tokens)), `workflow_ab` (Compare 2 Workflows / LLM Models (End-to-End)) | No | — |
| `datasetPath` | Ground-truth dataset (.jsonl / .json) | `file` | `.dsh-evals/doc_classification_dev.jsonl` | — | No | — |
| `examplesFile` | Labeled example bank JSON (embedding mode) | `file` | `.dsh-examples/doc_classification_seed.json` | — | No | — |
| `candidateALabel` | Candidate A name | `text` | `EmbeddingGemma 2` | — | No | — |
| `candidateAModel` | Candidate A model (Ollama embed or provider/llm) | `text` | `embeddinggemma-2:latest` | — | No | — |
| `candidateBLabel` | Candidate B name | `text` | `BGE-M3` | — | No | — |
| `candidateBModel` | Candidate B model (Ollama embed or provider/llm) | `text` | `bge-m3` | — | No | — |
| `workflowAPath` | Workflow A (workflow_ab mode) | `workflow` | `.dsh-workflows/doc-classify-contrastive-basel...` | — | Yes | — |
| `workflowBPath` | Workflow B (workflow_ab mode) | `workflow` | `.dsh-workflows/doc-classify-hybrid-cascade.json` | — | Yes | — |
| `trialsPerCase` | Trials per case (workflow_ab mode) | `number` | `1` | Range: 1..5; Step: 1 | Yes | — |
| `classifierMethod` | Embedding classifier method | `select` | `hybrid_centroid_knn` | Options: `hybrid_centroid_knn` (Hybrid Centroid + Weighted kNN), `weighted_knn` (Weighted kNN), `nearest_centroid` (Nearest Centroid) | Yes | — |
| `useDiskCache` | Cache embeddings on disk (sha256) | `boolean` | `true` | — | Yes | — |

---

### Eval: A/B Comparator (`flow.ab_compare`)

Compares Variant A vs Variant B side-by-side on gate pass, term coverage, and length.

**Technical behavior:** Compares Variant A vs Variant B (two models or two prompts) side-by-side on expected terms, gate reports, and length, outputting a scorecard and winning text.

#### Inputs

| Port ID | Label | Data Type | Required | Description |
| --- | --- | --- | --- | --- |
| `variant_a` | Variant A | `ANY` | Yes | Output from Branch A. |
| `variant_b` | Variant B | `ANY` | Yes | Output from Branch B. |
| `report_a` | Gate Report A | `VALIDATION` | No | Optional Gate report for A. |
| `report_b` | Gate Report B | `VALIDATION` | No | Optional Gate report for B. |

#### Outputs

| Port ID | Label | Data Type | Description |
| --- | --- | --- | --- |
| `winnerText` | Winner Output | `TEXT` | Text of the higher-scoring variant. |
| `summary` | Comparison (MD) | `TEXT` | Markdown side-by-side comparison table. |
| `comparison` | Details JSON | `JSON` | Structured scores for Variant A and Variant B. |
| `metrics` | Metrics | `METRICS` | Winner and A/B scores for Meta-Harness. |

#### Settings (Widgets)

| Key | Label | Control | Default | Options / Range | Advanced | Description |
| --- | --- | --- | --- | --- | --- | --- |
| `labelA` | Label for Variant A | `text` | `Variant A` | — | No | — |
| `labelB` | Label for Variant B | `text` | `Variant B` | — | No | — |
| `expectedTerms` | Expected key terms (optional) | `text` | *(empty)* | — | No | Comma-separated facts both variants are graded on |

---

### Eval: Clinical A/B Reviewer (SV) (`eval.clinical_ab_report`)

0-token clinician-readable Swedish side-by-side comparison card (diagnosis, Socialstyrelsen ICD-10-SE text, triage, red flags, blind review, printable HTML report).

**Technical behavior:** Translates two model JSON outputs into a clinician-readable Swedish side-by-side assessment card (diagnosis, Socialstyrelsen ICD-10-SE text, triage, red flags, reasoning, optional blind review & printable HTML).

#### Inputs

| Port ID | Label | Data Type | Required | Description |
| --- | --- | --- | --- | --- |
| `caseDoc` | Journalvignett | `DOCUMENT` | No | Optional patient vignette document. |
| `caseText` | Falltext | `TEXT` | No | Plain text patient vignette fallback. |
| `variant_a` | Modell A Svar | `ANY` | Yes | Response from Model A (e.g. MedGemma 2). |
| `variant_b` | Modell B Svar | `ANY` | Yes | Response from Model B (e.g. Gemma 4). |
| `report_a` | ICD-Gate Rapport A | `VALIDATION` | No | Optional ICD-10-SE gate report for Model A. |
| `report_b` | ICD-Gate Rapport B | `VALIDATION` | No | Optional ICD-10-SE gate report for Model B. |

#### Outputs

| Port ID | Label | Data Type | Description |
| --- | --- | --- | --- |
| `markdownReport` | Kliniskt Jämförelseblad (MD) | `TEXT` | Readable Swedish Markdown clinical comparison card. |
| `htmlReport` | Utskriftsvänlig HTML-rapport | `TEXT` | Standalone HTML report for clinical review. |
| `comparisonJson` | Strukturerad Jämförelse (JSON) | `JSON` | Parsed clinical verdicts for both branches. |
| `metrics` | Metrics | `METRICS` | Agreement and ICD-10-SE safety metrics. |

#### Settings (Widgets)

| Key | Label | Control | Default | Options / Range | Advanced | Description |
| --- | --- | --- | --- | --- | --- | --- |
| `labelA` | Namn på Modell A | `text` | `MedGemma 2` | — | No | — |
| `labelB` | Namn på Modell B | `text` | `Gemma 4` | — | No | — |
| `blindReview` | Blindad granskning (dölj modellnamn som Modell X / Y) | `boolean` | `false` | — | No | — |
| `expectedIcd10Se` | Facit ICD-10-SE (valfritt) | `text` | *(empty)* | — | No | t.ex. J18.9 |
| `expectedTriage` | Facit Triagenivå (valfritt) | `text` | *(empty)* | — | No | AKUT \| SKYNDSAMT \| PRIMÄRVÅRD |
| `saveHtmlReport` | Spara fristående HTML-rapport i workspace | `boolean` | `true` | — | No | — |
| `htmlOutputPath` | Sökväg för HTML-rapport | `save-file` | `output/klinisk-jamforelse.html` | — | No | — |
| `icd10File` | ICD-10-SE registerfil | `file` | `.dsh-data/icd10_se_subset.json` | — | Yes | — |

---

### Memory: Few-Shot Harvester (`memory.example_harvester`)

Zero-token self-updating learning loop saving deduplicated (sha256) labeled examples to .dsh-examples/.

**Technical behavior:** Self-updating learning loop (0 tokens): saves high-scoring (input, output, label) examples with sha256 deduplication into .dsh-examples/*.json for future class-aware TF-IDF retrieval.

#### Inputs

| Port ID | Label | Data Type | Required | Description |
| --- | --- | --- | --- | --- |
| `source` | Source Doc | `DOCUMENT` | Yes | Original source input text. |
| `output` | Approved Output | `TEXT` | Yes | Verified output text or JSON to harvest. |
| `label` | Label / Class | `ANY` | No | Optional class label (string or JSON object) stored on the harvested example. |
| `metrics` | Eval Metrics | `METRICS` | No | Optional evaluation metrics used to gate harvesting. |

#### Outputs

| Port ID | Label | Data Type | Description |
| --- | --- | --- | --- |
| `saved` | Harvested | `JSON` | Emitted when the example was saved (or already present). |
| `skipped` | Below Threshold | `VALIDATION` | Emitted when the score did not meet minScoreToHarvest. |
| `metrics` | Metrics | `METRICS` | Harvest status, extracted label, and updated bank size. |

#### Settings (Widgets)

| Key | Label | Control | Default | Options / Range | Advanced | Description |
| --- | --- | --- | --- | --- | --- | --- |
| `examplesFile` | Target examples JSON file | `save-file` | `.dsh-examples/meeting-examples.json` | — | No | .dsh-examples/meeting-examples.json |
| `labelJsonPath` | Label JSON path (optional) | `text` | *(empty)* | — | No | Dot-path used to extract class label automatically when output or label input is JSON. |
| `minScoreToHarvest` | Minimum normalized score (0.0 – 1.0) | `number` | `0.85` | Range: 0..1; Step: 0.05 | No | — |
| `tags` | Tags for harvested example | `text` | `harvested, verified` | — | No | Comma-separated tags |
| `maxBankSize` | Max examples kept in bank | `number` | `50` | Range: 5..500; Step: 5 | Yes | — |
| `dryRun` | Dry run (preview without writing to disk) | `boolean` | `false` | — | Yes | — |

---

### Meta: Trace Analyzer & Proposer (`meta.trace_analyzer`)

Inspects recent .dsh-harness-runs/ or failedTraces and proposes concrete prompt/gate improvements.

**Technical behavior:** Reads recent .dsh-harness-runs/ logs, diagnoses recurring gate or grounding failures, and proposes concrete prompt/gate improvements without blindly overwriting workflows.

#### Inputs

| Port ID | Label | Data Type | Required | Description |
| --- | --- | --- | --- | --- |
| `focusNotes` | Focus Goal | `TEXT` | No | Optional optimization objective (e.g. reduce latency or improve grounding). |
| `failedTraces` | Failed Traces | `JSON` | No | Optional failedTraces output from Eval: Workflow Multi-Trial Benchmark. |

#### Outputs

| Port ID | Label | Data Type | Description |
| --- | --- | --- | --- |
| `proposal` | Proposal (MD) | `TEXT` | Structured diagnosis and concrete prompt/rule improvement proposal. |
| `analysis` | Run Stats JSON | `JSON` | Structured aggregate stats from inspected historical runs. |
| `metrics` | Metrics | `METRICS` | Historical pass rate and analyzed run count. |

#### Settings (Widgets)

| Key | Label | Control | Default | Options / Range | Advanced | Description |
| --- | --- | --- | --- | --- | --- | --- |
| `targetWorkflowSlug` | Workflow slug to analyze (blank = current) | `text` | *(empty)* | — | No | transparent-meeting-summarizer |
| `maxRuns` | Recent runs to inspect | `number` | `5` | Range: 1..25; Step: 1 | No | — |
| `modelOverride` | Optimizer model override | `model` | *(empty)* | — | No | Inherit active DSH model |
| `saveProposalPath` | Save proposal file (optional) | `save-file` | `output/meta-harness-proposal.md` | — | Yes | — |
| `reasoningEffort` | Thinking / reasoning effort | `select` | `inherit` | Options: `inherit` (Model default), `off` (Off), `low` (Low), `medium` (Medium), `high` (High) | Yes | — |
