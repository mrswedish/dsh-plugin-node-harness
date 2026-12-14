# Utvärdering & Meta-Harness-noder (Utvärdering & Meta-Harness)

[← Alla noder (SV)](./README.md) · [🇬🇧 English version](../en/eval-meta.md) · [Dokumentationsnav](../../README.md)

> Den här sidan är automatiskt synkad från pluginets live-register (`9` noder i kategorin **Utvärdering & Meta-Harness**). Klicka på **`?`** direkt på valfritt nodkort i canvasen för att se samma dokumentation inuti DeepSeek Harness.

- **Utvärdering: Deterministisk Poängsättare** (`eval.deterministic_scorer`) — 4 in / 2 out / 4 inställningar
- **Utvärdering: LLM-domare** (`eval.llm_judge`) — 2 in / 3 out / 5 inställningar
- **Utvärdering: Dataset Batch-körare** (`eval.dataset_batch_runner`) — 1 in / 3 out / 6 inställningar
- **Utvärdering: Multi-Trial Workflow Benchmark** (`eval.workflow_benchmark`) — 2 in / 4 out / 12 inställningar
- **Utvärdering: Modell- & Pareto-jämförare** (`eval.pareto_compare`) — 1 in / 4 out / 12 inställningar
- **Utvärdering: A/B-jämförare** (`flow.ab_compare`) — 4 in / 4 out / 3 inställningar
- **Utvärdering: Klinisk A/B-Granskare (SV)** (`eval.clinical_ab_report`) — 6 in / 4 out / 8 inställningar
- **Minne: Självuppdaterande Exempelskördare** (`memory.example_harvester`) — 4 in / 3 out / 6 inställningar
- **Meta: Spåranalys & Promptförslag** (`meta.trace_analyzer`) — 2 in / 3 out / 5 inställningar

---

### Utvärdering: Deterministisk Poängsättare (`eval.deterministic_scorer`)

0-token Meta-Harness-poäng som väger ihop gaterapporter, nyckelord och längd.

**Teknisk specifikation:** Zero-token Meta-Harness scorer aggregating gate reports, keyword coverage, and length bounds into a reproducible overallScore logged in eval_metrics.json.

#### Ingångar (Inputs)

| Port-ID | Namn | Datatyp | Krävs | Beskrivning |
| --- | --- | --- | --- | --- |
| `content` | Output | `ANY` | Nej | Final delivered content to score. |
| `formatReport` | Format Gate | `VALIDATION` | Nej | Optional Format Gate report. |
| `groundingReport` | Grounding Gate | `VALIDATION` | Nej | Optional Grounding / Hallucination Gate report. |
| `schemaReport` | Schema Gate | `VALIDATION` | Nej | Optional JSON Schema Gate report. |

#### Utgångar (Outputs)

| Port-ID | Namn | Datatyp | Beskrivning |
| --- | --- | --- | --- |
| `metrics` | Metrics | `METRICS` | Structured numeric and boolean metrics for Meta-Harness comparison. |
| `summary` | Scorecard | `TEXT` | Human-readable Markdown evaluation scorecard. |

#### Inställningar (Widgets)

| Nyckel | Fält | Typ | Standard | Val / Gränser | Avancerat | Beskrivning |
| --- | --- | --- | --- | --- | --- | --- |
| `expectedKeywords` | Expected reference terms / facts (optional) | `text` | *(empty)* | — | Nej | Comma-separated key terms expected in a good answer |
| `targetMinWords` | Target minimum words | `number` | `30` | Range: 0..10000; Step: 10 | Nej | — |
| `targetMaxWords` | Target maximum words | `number` | `1200` | Range: 10..50000; Step: 50 | Nej | — |
| `passThreshold` | Minimum overallScore for pass (0.0 – 1.0) | `number` | `0.75` | Range: 0..1; Step: 0.05 | Ja | — |

---

### Utvärdering: LLM-domare (`eval.llm_judge`)

Betygsätter utdata (1–5) på källtrohet, fullständighet och tydlighet med JSON-motivering.

**Teknisk specifikation:** Independent LLM judge scoring faithfulness, completeness, and clarity (1–5) against the source document with structured rationale and metrics.

#### Ingångar (Inputs)

| Port-ID | Namn | Datatyp | Krävs | Beskrivning |
| --- | --- | --- | --- | --- |
| `content` | Candidate Output | `TEXT` | Ja | Generated output to grade. |
| `source` | Source Doc | `DOCUMENT` | Nej | Original source document for faithfulness verification. |

#### Utgångar (Outputs)

| Port-ID | Namn | Datatyp | Beskrivning |
| --- | --- | --- | --- |
| `metrics` | Metrics | `METRICS` | Numeric 1–5 judge scores. |
| `verdict` | Verdict JSON | `JSON` | Structured judge verdict with rationale. |
| `summary` | Summary | `TEXT` | Readable judge report. |

#### Inställningar (Widgets)

| Nyckel | Fält | Typ | Standard | Val / Gränser | Avancerat | Beskrivning |
| --- | --- | --- | --- | --- | --- | --- |
| `rubric` | Evaluation rubric | `textarea` | `Betygsätt 1–5 på: (1) faithfulness – inga påh...` | — | Nej | — |
| `modelOverride` | Judge model override | `model` | *(empty)* | — | Nej | Inherit active DSH model (or pick a stronger judge model) |
| `temperature` | Temperature | `number` | `0` | Range: 0..1; Step: 0.05 | Ja | — |
| `reasoningEffort` | Thinking / reasoning effort | `select` | `inherit` | Options: `inherit` (Model default), `off` (Off), `low` (Low), `medium` (Medium), `high` (High) | Ja | — |
| `passThreshold` | Minimum average score (1.0 – 5.0) | `number` | `3.5` | Range: 1..5; Step: 0.1 | Ja | — |

---

### Utvärdering: Dataset Batch-körare (`eval.dataset_batch_runner`)

Kör en promptmall över en .json/.jsonl-svit och räknar ut pass-rate, tid och tokens.

**Teknisk specifikation:** Runs multiple test cases from a .json/.jsonl suite (or inline cases) through a prompt + model and computes aggregate pass rate, latency, and token metrics.

#### Ingångar (Inputs)

| Port-ID | Namn | Datatyp | Krävs | Beskrivning |
| --- | --- | --- | --- | --- |
| `promptTemplate` | Prompt Spec | `PROMPT` | Nej | Optional system/user template ({{source}} replaced per test case). |

#### Utgångar (Outputs)

| Port-ID | Namn | Datatyp | Beskrivning |
| --- | --- | --- | --- |
| `report` | Benchmark JSON | `JSON` | Per-case pass/fail breakdown and aggregate benchmark stats. |
| `summary` | Report (MD) | `TEXT` | Formatted Markdown benchmark table. |
| `metrics` | Metrics | `METRICS` | Batch passRate, meanDurationMs, and totalTokens. |

#### Inställningar (Widgets)

| Nyckel | Fält | Typ | Standard | Val / Gränser | Avancerat | Beskrivning |
| --- | --- | --- | --- | --- | --- | --- |
| `datasetFile` | Workspace dataset (.json / .jsonl, optional) | `file` | *(empty)* | — | Nej | .dsh-examples/eval-suite.jsonl |
| `inlineDatasetJson` | Inline test cases JSON | `textarea` | `[   {     "id": "case_1_meeting",     "input"...` | — | Nej | — |
| `promptInstruction` | Prompt template ({{source}}) | `textarea` | `Sammanfatta kort på svenska med beslut, åtgär...` | — | Nej | — |
| `modelOverride` | Model override | `model` | *(empty)* | — | Nej | — |
| `maxCases` | Max cases to run | `number` | `5` | Range: 1..50; Step: 1 | Ja | — |
| `reasoningEffort` | Thinking / reasoning effort | `select` | `inherit` | Options: `inherit` (Model default), `off` (Off), `low` (Low), `medium` (Medium), `high` (High) | Ja | — |

---

### Utvärdering: Multi-Trial Workflow Benchmark (`eval.workflow_benchmark`)

Kör en hel sparad nodgraf end-to-end i N trials/dokument mot facit (0 LLM-tokens för poängsättning).

**Teknisk specifikation:** Runs an entire saved .dsh-workflows/*.json graph end-to-end against a ground-truth .jsonl/.json dataset across N trials per case (0 tokens for scoring), logging raw traces and Pareto metrics.

#### Ingångar (Inputs)

| Port-ID | Namn | Datatyp | Krävs | Beskrivning |
| --- | --- | --- | --- | --- |
| `workflowOverride` | Workflow JSON | `JSON` | Nej | Optional dynamic workflow graph JSON overriding targetWorkflowPath. |
| `datasetOverride` | Dataset Override | `ANY` | Nej | Optional JSON array or JSONL string overriding datasetPath. |

#### Utgångar (Outputs)

| Port-ID | Namn | Datatyp | Beskrivning |
| --- | --- | --- | --- |
| `report` | Benchmark Report (MD) | `TEXT` | Markdown benchmark report ready for output.rich_viewer (case table, trial stability, field accuracy, error analysis). |
| `frontierMetrics` | Frontier Metrics | `JSON` | Structured aggregate metrics, field accuracies, Pareto frontier stats, and baseline delta. |
| `failedTraces` | Failed Traces | `JSON` | List of raw trace folder pointers for failed trials — wire directly into Meta: Trace Analyzer. |
| `metrics` | Metrics | `METRICS` | Scalar metrics persisted into eval_metrics.json and run_summary.json. |

#### Inställningar (Widgets)

| Nyckel | Fält | Typ | Standard | Val / Gränser | Avancerat | Beskrivning |
| --- | --- | --- | --- | --- | --- | --- |
| `targetWorkflowPath` | Target workflow (.dsh-workflows/*.json) | `workflow` | `.dsh-workflows/doc-classify-contrastive-basel...` | — | Nej | .dsh-workflows/doc-classify-contrastive-baseline.json |
| `datasetPath` | Ground-truth dataset (.csv / .jsonl / .json) | `file` | `.dsh-evals/doc_classification_dev.jsonl` | — | Nej | .dsh-evals/doc_classification_dev.jsonl |
| `modelOverride` | Model to benchmark (blank = inherit active DSH model) | `model` | *(empty)* | — | Nej | Inherit active DSH model (or choose MedGemma 2 / Gemma 4) |
| `trialsPerCase` | Trials per case (1–10) | `number` | `3` | Range: 1..10; Step: 1 | Nej | — |
| `saveHtmlReport` | Save printable HTML report to workspace | `boolean` | `false` | — | Nej | — |
| `htmlOutputPath` | HTML report output path | `save-file` | `output/klinisk-benchmark-rapport.html` | — | Nej | output/klinisk-benchmark-rapport.html |
| `outputNodeId` | Target output node ID (blank = auto) | `text` | *(empty)* | — | Nej | Auto: primary output.* or last gate.schema_landing |
| `minPromotionDelta` | Min promotion delta (percentage points) | `number` | `1` | Range: 0..100; Step: 0.5 | Nej | — |
| `inlineDatasetJsonl` | Inline JSONL / JSON dataset (optional fallback) | `textarea` | *(empty)* | — | Ja | {"id":"doc_001","input":"...","expected":{"documentType":"Avtal","securityClass":"GUL"}} |
| `baselineMetricsPath` | Baseline metrics JSON path (optional) | `save-file` | *(empty)* | — | Ja | .dsh-evals/baseline-metrics.json |
| `saveBaselineOnPromote` | Update baseline JSON when promoted | `boolean` | `false` | — | Ja | — |
| `maxCases` | Max dataset cases to run | `number` | `20` | Range: 1..200; Step: 1 | Ja | — |

---

### Utvärdering: Modell- & Pareto-jämförare (`eval.pareto_compare`)

Jämför 2 embeddingmodeller (0 LLM-tokens) eller 2 workflows/LLM-modeller på träffsäkerhet, marginal och kostnad.

**Teknisk specifikation:** Compares two embedding models (e.g. embeddinggemma-2 vs bge-m3 at 0 LLM tokens) or two full workflows/LLMs head-to-head on the exact same .jsonl ground-truth suite with Pareto metrics.

#### Ingångar (Inputs)

| Port-ID | Namn | Datatyp | Krävs | Beskrivning |
| --- | --- | --- | --- | --- |
| `datasetOverride` | Dataset Override | `ANY` | Nej | Optional JSON array or JSONL ground-truth dataset. |

#### Utgångar (Outputs)

| Port-ID | Namn | Datatyp | Beskrivning |
| --- | --- | --- | --- |
| `report` | Comparison Report (MD) | `TEXT` | Side-by-side Markdown comparison & Pareto table ready for output.rich_viewer. |
| `comparison` | Comparison JSON | `JSON` | Structured per-candidate and per-case metrics. |
| `winner` | Winner | `TEXT` | Name of the winning candidate on the Pareto frontier. |
| `metrics` | Metrics | `METRICS` | Key scalar accuracies, deltas, and latencies for eval_metrics.json. |

#### Inställningar (Widgets)

| Nyckel | Fält | Typ | Standard | Val / Gränser | Avancerat | Beskrivning |
| --- | --- | --- | --- | --- | --- | --- |
| `compareMode` | Comparison mode | `select` | `embedding_models` | Options: `embedding_models` (Compare 2 Embedding Models (0 LLM tokens)), `workflow_ab` (Compare 2 Workflows / LLM Models (End-to-End)) | Nej | — |
| `datasetPath` | Ground-truth dataset (.jsonl / .json) | `file` | `.dsh-evals/doc_classification_dev.jsonl` | — | Nej | — |
| `examplesFile` | Labeled example bank JSON (embedding mode) | `file` | `.dsh-examples/doc_classification_seed.json` | — | Nej | — |
| `candidateALabel` | Candidate A name | `text` | `EmbeddingGemma 2` | — | Nej | — |
| `candidateAModel` | Candidate A model (Ollama embed or provider/llm) | `text` | `embeddinggemma-2:latest` | — | Nej | — |
| `candidateBLabel` | Candidate B name | `text` | `BGE-M3` | — | Nej | — |
| `candidateBModel` | Candidate B model (Ollama embed or provider/llm) | `text` | `bge-m3` | — | Nej | — |
| `workflowAPath` | Workflow A (workflow_ab mode) | `workflow` | `.dsh-workflows/doc-classify-contrastive-basel...` | — | Ja | — |
| `workflowBPath` | Workflow B (workflow_ab mode) | `workflow` | `.dsh-workflows/doc-classify-hybrid-cascade.json` | — | Ja | — |
| `trialsPerCase` | Trials per case (workflow_ab mode) | `number` | `1` | Range: 1..5; Step: 1 | Ja | — |
| `classifierMethod` | Embedding classifier method | `select` | `hybrid_centroid_knn` | Options: `hybrid_centroid_knn` (Hybrid Centroid + Weighted kNN), `weighted_knn` (Weighted kNN), `nearest_centroid` (Nearest Centroid) | Ja | — |
| `useDiskCache` | Cache embeddings on disk (sha256) | `boolean` | `true` | — | Ja | — |

---

### Utvärdering: A/B-jämförare (`flow.ab_compare`)

Jämför Variant A mot Variant B sida vid sida på gate-utfall, nyckelord och längd.

**Teknisk specifikation:** Compares Variant A vs Variant B (two models or two prompts) side-by-side on expected terms, gate reports, and length, outputting a scorecard and winning text.

#### Ingångar (Inputs)

| Port-ID | Namn | Datatyp | Krävs | Beskrivning |
| --- | --- | --- | --- | --- |
| `variant_a` | Variant A | `ANY` | Ja | Output from Branch A. |
| `variant_b` | Variant B | `ANY` | Ja | Output from Branch B. |
| `report_a` | Gate Report A | `VALIDATION` | Nej | Optional Gate report for A. |
| `report_b` | Gate Report B | `VALIDATION` | Nej | Optional Gate report for B. |

#### Utgångar (Outputs)

| Port-ID | Namn | Datatyp | Beskrivning |
| --- | --- | --- | --- |
| `winnerText` | Winner Output | `TEXT` | Text of the higher-scoring variant. |
| `summary` | Comparison (MD) | `TEXT` | Markdown side-by-side comparison table. |
| `comparison` | Details JSON | `JSON` | Structured scores for Variant A and Variant B. |
| `metrics` | Metrics | `METRICS` | Winner and A/B scores for Meta-Harness. |

#### Inställningar (Widgets)

| Nyckel | Fält | Typ | Standard | Val / Gränser | Avancerat | Beskrivning |
| --- | --- | --- | --- | --- | --- | --- |
| `labelA` | Label for Variant A | `text` | `Variant A` | — | Nej | — |
| `labelB` | Label for Variant B | `text` | `Variant B` | — | Nej | — |
| `expectedTerms` | Expected key terms (optional) | `text` | *(empty)* | — | Nej | Comma-separated facts both variants are graded on |

---

### Utvärdering: Klinisk A/B-Granskare (SV) (`eval.clinical_ab_report`)

0-token vårdspråklig sida-vid-sida-rapport: diagnos, Socialstyrelsens ICD-10-SE-text, triagenivå, röda flaggor, valfri blindning & HTML-utskrift.

**Teknisk specifikation:** Translates two model JSON outputs into a clinician-readable Swedish side-by-side assessment card (diagnosis, Socialstyrelsen ICD-10-SE text, triage, red flags, reasoning, optional blind review & printable HTML).

#### Ingångar (Inputs)

| Port-ID | Namn | Datatyp | Krävs | Beskrivning |
| --- | --- | --- | --- | --- |
| `caseDoc` | Journalvignett | `DOCUMENT` | Nej | Optional patient vignette document. |
| `caseText` | Falltext | `TEXT` | Nej | Plain text patient vignette fallback. |
| `variant_a` | Modell A Svar | `ANY` | Ja | Response from Model A (e.g. MedGemma 2). |
| `variant_b` | Modell B Svar | `ANY` | Ja | Response from Model B (e.g. Gemma 4). |
| `report_a` | ICD-Gate Rapport A | `VALIDATION` | Nej | Optional ICD-10-SE gate report for Model A. |
| `report_b` | ICD-Gate Rapport B | `VALIDATION` | Nej | Optional ICD-10-SE gate report for Model B. |

#### Utgångar (Outputs)

| Port-ID | Namn | Datatyp | Beskrivning |
| --- | --- | --- | --- |
| `markdownReport` | Kliniskt Jämförelseblad (MD) | `TEXT` | Readable Swedish Markdown clinical comparison card. |
| `htmlReport` | Utskriftsvänlig HTML-rapport | `TEXT` | Standalone HTML report for clinical review. |
| `comparisonJson` | Strukturerad Jämförelse (JSON) | `JSON` | Parsed clinical verdicts for both branches. |
| `metrics` | Metrics | `METRICS` | Agreement and ICD-10-SE safety metrics. |

#### Inställningar (Widgets)

| Nyckel | Fält | Typ | Standard | Val / Gränser | Avancerat | Beskrivning |
| --- | --- | --- | --- | --- | --- | --- |
| `labelA` | Namn på Modell A | `text` | `MedGemma 2` | — | Nej | — |
| `labelB` | Namn på Modell B | `text` | `Gemma 4` | — | Nej | — |
| `blindReview` | Blindad granskning (dölj modellnamn som Modell X / Y) | `boolean` | `false` | — | Nej | — |
| `expectedIcd10Se` | Facit ICD-10-SE (valfritt) | `text` | *(empty)* | — | Nej | t.ex. J18.9 |
| `expectedTriage` | Facit Triagenivå (valfritt) | `text` | *(empty)* | — | Nej | AKUT \| SKYNDSAMT \| PRIMÄRVÅRD |
| `saveHtmlReport` | Spara fristående HTML-rapport i workspace | `boolean` | `true` | — | Nej | — |
| `htmlOutputPath` | Sökväg för HTML-rapport | `save-file` | `output/klinisk-jamforelse.html` | — | Nej | — |
| `icd10File` | ICD-10-SE registerfil | `file` | `.dsh-data/icd10_se_subset.json` | — | Ja | — |

---

### Minne: Självuppdaterande Exempelskördare (`memory.example_harvester`)

0-token lärandeloop som sparar deduplicerade (sha256) klassmärkta exempel i .dsh-examples/.

**Teknisk specifikation:** Self-updating learning loop (0 tokens): saves high-scoring (input, output, label) examples with sha256 deduplication into .dsh-examples/*.json for future class-aware TF-IDF retrieval.

#### Ingångar (Inputs)

| Port-ID | Namn | Datatyp | Krävs | Beskrivning |
| --- | --- | --- | --- | --- |
| `source` | Source Doc | `DOCUMENT` | Ja | Original source input text. |
| `output` | Approved Output | `TEXT` | Ja | Verified output text or JSON to harvest. |
| `label` | Label / Class | `ANY` | Nej | Optional class label (string or JSON object) stored on the harvested example. |
| `metrics` | Eval Metrics | `METRICS` | Nej | Optional evaluation metrics used to gate harvesting. |

#### Utgångar (Outputs)

| Port-ID | Namn | Datatyp | Beskrivning |
| --- | --- | --- | --- |
| `saved` | Harvested | `JSON` | Emitted when the example was saved (or already present). |
| `skipped` | Below Threshold | `VALIDATION` | Emitted when the score did not meet minScoreToHarvest. |
| `metrics` | Metrics | `METRICS` | Harvest status, extracted label, and updated bank size. |

#### Inställningar (Widgets)

| Nyckel | Fält | Typ | Standard | Val / Gränser | Avancerat | Beskrivning |
| --- | --- | --- | --- | --- | --- | --- |
| `examplesFile` | Target examples JSON file | `save-file` | `.dsh-examples/meeting-examples.json` | — | Nej | .dsh-examples/meeting-examples.json |
| `labelJsonPath` | Label JSON path (optional) | `text` | *(empty)* | — | Nej | Dot-path used to extract class label automatically when output or label input is JSON. |
| `minScoreToHarvest` | Minimum normalized score (0.0 – 1.0) | `number` | `0.85` | Range: 0..1; Step: 0.05 | Nej | — |
| `tags` | Tags for harvested example | `text` | `harvested, verified` | — | Nej | Comma-separated tags |
| `maxBankSize` | Max examples kept in bank | `number` | `50` | Range: 5..500; Step: 5 | Ja | — |
| `dryRun` | Dry run (preview without writing to disk) | `boolean` | `false` | — | Ja | — |

---

### Meta: Spåranalys & Promptförslag (`meta.trace_analyzer`)

Läser .dsh-harness-runs/ eller failedTraces och föreslår konkreta prompt- och gate-förbättringar.

**Teknisk specifikation:** Reads recent .dsh-harness-runs/ logs, diagnoses recurring gate or grounding failures, and proposes concrete prompt/gate improvements without blindly overwriting workflows.

#### Ingångar (Inputs)

| Port-ID | Namn | Datatyp | Krävs | Beskrivning |
| --- | --- | --- | --- | --- |
| `focusNotes` | Focus Goal | `TEXT` | Nej | Optional optimization objective (e.g. reduce latency or improve grounding). |
| `failedTraces` | Failed Traces | `JSON` | Nej | Optional failedTraces output from Eval: Workflow Multi-Trial Benchmark. |

#### Utgångar (Outputs)

| Port-ID | Namn | Datatyp | Beskrivning |
| --- | --- | --- | --- |
| `proposal` | Proposal (MD) | `TEXT` | Structured diagnosis and concrete prompt/rule improvement proposal. |
| `analysis` | Run Stats JSON | `JSON` | Structured aggregate stats from inspected historical runs. |
| `metrics` | Metrics | `METRICS` | Historical pass rate and analyzed run count. |

#### Inställningar (Widgets)

| Nyckel | Fält | Typ | Standard | Val / Gränser | Avancerat | Beskrivning |
| --- | --- | --- | --- | --- | --- | --- |
| `targetWorkflowSlug` | Workflow slug to analyze (blank = current) | `text` | *(empty)* | — | Nej | transparent-meeting-summarizer |
| `maxRuns` | Recent runs to inspect | `number` | `5` | Range: 1..25; Step: 1 | Nej | — |
| `modelOverride` | Optimizer model override | `model` | *(empty)* | — | Nej | Inherit active DSH model |
| `saveProposalPath` | Save proposal file (optional) | `save-file` | `output/meta-harness-proposal.md` | — | Ja | — |
| `reasoningEffort` | Thinking / reasoning effort | `select` | `inherit` | Options: `inherit` (Model default), `off` (Off), `low` (Low), `medium` (Medium), `high` (High) | Ja | — |
