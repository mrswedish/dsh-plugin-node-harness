# Routing & Flödesnoder (Routing & Flöde)

[← Alla noder (SV)](./README.md) · [🇬🇧 English version](../en/routing-flow.md) · [Dokumentationsnav](../../README.md)

> Den här sidan är automatiskt synkad från pluginets live-register (`6` noder i kategorin **Routing & Flöde**). Klicka på **`?`** direkt på valfritt nodkort i canvasen för att se samma dokumentation inuti DeepSeek Harness.

- **Router: Lexikal Nyckelordsrouter** (`router.lexical`) — 2 in / 5 out / 8 inställningar
- **Modell: Embedding kNN-klassificerare** (`model.embedding_classifier`) — 2 in / 4 out / 7 inställningar
- **Beslut: Policy- & Eskaleringsmodell** (`router.decision_model`) — 2 in / 8 out / 6 inställningar
- **Flöde: Slå ihop grenar (Merge)** (`flow.branch_merge`) — 4 in / 2 out / 2 inställningar
- **Flöde: Per-fil-loop (Mappbatch)** (`flow.for_each_file`) — 2 in / 5 out / 5 inställningar
- **Flöde: Map-Reduce på textblock** (`flow.map_reduce_chunks`) — 2 in / 2 out / 5 inställningar

---

### Router: Lexikal Nyckelordsrouter (`router.lexical`)

0-token regelbaserad router som skickar vidare till route_a, route_b, route_c eller fallback.

**Teknisk specifikation:** Zero-token deterministic classifier that scores keyword/regex rules and activates only the matching branch (route_a, route_b, route_c, or fallback).

#### Ingångar (Inputs)

| Port-ID | Namn | Datatyp | Krävs | Beskrivning |
| --- | --- | --- | --- | --- |
| `document` | Document | `DOCUMENT` | Nej | Document to inspect and route. |
| `text` | Text | `TEXT` | Nej | Plain text fallback when Document is unconnected. |

#### Utgångar (Outputs)

| Port-ID | Namn | Datatyp | Beskrivning |
| --- | --- | --- | --- |
| `route_a` | Route A | `DOCUMENT` | Activated when Route A wins. |
| `route_b` | Route B | `DOCUMENT` | Activated when Route B wins. |
| `route_c` | Route C | `DOCUMENT` | Activated when Route C wins. |
| `fallback` | Fallback | `DOCUMENT` | Activated when no route meets minMatchCount. |
| `decision` | Decision | `JSON` | Always emitted routing breakdown with rule hit counts. |

#### Inställningar (Widgets)

| Nyckel | Fält | Typ | Standard | Val / Gränser | Avancerat | Beskrivning |
| --- | --- | --- | --- | --- | --- | --- |
| `routeALabel` | Route A label | `text` | `Möte / Protokoll` | — | Nej | — |
| `routeAKeywords` | Route A keywords / /regex/ | `text` | `möte, beslut, deltagare, åtgärd, protokoll, a...` | — | Nej | Comma-separated keywords or /regex/ |
| `routeBLabel` | Route B label | `text` | `Avtal / Policy / Juridik` | — | Nej | — |
| `routeBKeywords` | Route B keywords / /regex/ | `text` | `avtal, paragraf, gdpr, personuppgift, policy,...` | — | Nej | Comma-separated keywords or /regex/ |
| `routeCLabel` | Route C label | `text` | `Kundärende / Incident` | — | Ja | — |
| `routeCKeywords` | Route C keywords / /regex/ | `text` | `felanmälan, incident, bugg, kundärende, suppo...` | — | Ja | — |
| `minMatchCount` | Minimum keyword hits to match | `number` | `1` | Range: 1..50; Step: 1 | Ja | — |
| `caseSensitive` | Case-sensitive matching | `boolean` | `false` | — | Ja | — |

---

### Modell: Embedding kNN-klassificerare (`model.embedding_classifier`)

0 LLM-tokens (~20ms): klassificerar med centroider/kNN och ger konfidens, marginal och draftLabel.

**Teknisk specifikation:** Classifies documents with 0 generative LLM tokens (~20ms) via local embeddings (centroid + weighted kNN), emitting predictedLabel, confidence, margin (top1 - top2), and draftLabel.

#### Ingångar (Inputs)

| Port-ID | Namn | Datatyp | Krävs | Beskrivning |
| --- | --- | --- | --- | --- |
| `document` | Document | `DOCUMENT` | Nej | Document to classify. |
| `text` | Text | `TEXT` | Nej | Plain text fallback. |

#### Utgångar (Outputs)

| Port-ID | Namn | Datatyp | Beskrivning |
| --- | --- | --- | --- |
| `prediction` | Prediction JSON | `JSON` | Structured class probabilities, confidence, margin, and nearest neighbors. |
| `draftLabel` | Draft Label | `TEXT` | Winning class label (wire to confirm_challenge or Decision Model). |
| `summary` | Summary (MD) | `TEXT` | Readable Markdown breakdown of class probabilities and nearest examples. |
| `metrics` | Metrics | `METRICS` | Predicted label, confidence, margin, and embedding latency. |

#### Inställningar (Widgets)

| Nyckel | Fält | Typ | Standard | Val / Gränser | Avancerat | Beskrivning |
| --- | --- | --- | --- | --- | --- | --- |
| `embeddingModel` | Local embedding model (Ollama) | `text` | `embeddinggemma-2:latest` | — | Nej | embeddinggemma-2:latest or bge-m3 |
| `examplesFile` | Labeled example bank JSON | `file` | `.dsh-examples/doc_classification_seed.json` | — | Nej | .dsh-examples/doc_classification_seed.json |
| `method` | Classification algorithm | `select` | `hybrid_centroid_knn` | Options: `hybrid_centroid_knn` (Hybrid Centroid + Weighted kNN (recommended)), `weighted_knn` (Weighted k-Nearest Neighbors (kNN)), `nearest_centroid` (Nearest Class Centroid (Prototype)) | Nej | — |
| `kNeighbors` | k Neighbors | `number` | `5` | Range: 1..25; Step: 1 | Nej | — |
| `temperature` | Softmax calibration temperature | `number` | `0.15` | Range: 0.01..2; Step: 0.02 | Ja | — |
| `useDiskCache` | Cache embeddings on disk (sha256) | `boolean` | `true` | — | Ja | — |
| `fallbackToTfidf` | Fallback to TF-IDF prototype if embedding fails | `boolean` | `true` | — | Ja | — |

---

### Beslut: Policy- & Eskaleringsmodell (`router.decision_model`)

0-token beslutsmodell (regex + konfidens/marginal) som routar till auto_accept, escalate_llm eller human_review.

**Teknisk specifikation:** Zero-token deterministic decision model combining classifier confidence/margin with governance regex policies. Routes to auto_accept (0 LLM tokens), escalate_llm (confirm_challenge), or human_review.

#### Ingångar (Inputs)

| Port-ID | Namn | Datatyp | Krävs | Beskrivning |
| --- | --- | --- | --- | --- |
| `document` | Document | `DOCUMENT` | Nej | Source document scanned by deterministic policy rules. |
| `prediction` | Classifier Prediction | `JSON` | Ja | Prediction JSON from Model: Embedding kNN Classifier (confidence, margin, predictedLabel). |

#### Utgångar (Outputs)

| Port-ID | Namn | Datatyp | Beskrivning |
| --- | --- | --- | --- |
| `auto_accept` | Auto-Accept (JSON) | `JSON` | Emitted ONLY when confidence & margin exceed thresholds with no blocking policy rules (0 LLM tokens!). |
| `autoAcceptText` | Auto-Accept (Text) | `TEXT` | Pretty JSON string of auto_accept ready for Branch Merge. |
| `escalate_llm` | Escalate to LLM | `JSON` | Emitted when ambiguous or policy-flagged; carries draftLabel + conflict reasons. |
| `escalateDoc` | Escalate Doc | `DOCUMENT` | Source document forwarded ONLY on escalate_llm so downstream LLM nodes stay skipped on auto_accept. |
| `draftLabel` | Draft Label (Escalate) | `TEXT` | Preliminary label emitted ONLY on escalate_llm (wire to confirm_challenge retriever). |
| `human_review` | Human Review | `VALIDATION` | Emitted when confidence is too low or a mandatory human_review policy triggered. |
| `verdict` | Verdict (Always) | `JSON` | Always-emitted structured DecisionVerdict for auditability. |
| `metrics` | Metrics | `METRICS` | Decision outcome, llmBypassed flag, confidence, margin, and triggered rule count. |

#### Inställningar (Widgets)

| Nyckel | Fält | Typ | Standard | Val / Gränser | Avancerat | Beskrivning |
| --- | --- | --- | --- | --- | --- | --- |
| `autoAcceptMinConfidence` | Auto-accept min confidence (0.0 – 1.0) | `number` | `0.78` | Range: 0..1; Step: 0.02 | Nej | — |
| `autoAcceptMinMargin` | Auto-accept min margin top1-top2 (0.0 – 1.0) | `number` | `0.2` | Range: 0..1; Step: 0.02 | Nej | — |
| `humanReviewMaxConfidence` | Human-review below confidence (0.0 – 1.0) | `number` | `0.42` | Range: 0..1; Step: 0.02 | Nej | — |
| `requireLlmForRedSecurity` | Never auto-accept RÖD security class without LLM | `boolean` | `true` | — | Nej | — |
| `policyRulesJson` | Deterministic policy rules JSON | `textarea` | `[   {     "id": "swedish_personnummer",     "...` | — | Ja | — |
| `defaultFieldMapJson` | Default class -> landing fields JSON | `textarea` | `{   "Avtal & Juridik": {     "securityClass":...` | — | Ja | — |

---

### Flöde: Slå ihop grenar (Merge) (`flow.branch_merge`)

Slår ihop villkorliga grenar (t.ex. pass/repair eller auto_accept/LLM) till en ren ström.

**Teknisk specifikation:** Rejoins routed or pass/repair branches into one output (first active branch, concatenated text, or merged JSON object).

#### Ingångar (Inputs)

| Port-ID | Namn | Datatyp | Krävs | Beskrivning |
| --- | --- | --- | --- | --- |
| `branch_a` | Branch A | `ANY` | Nej | Highest-priority branch (e.g. Gate Pass or Route A). |
| `branch_b` | Branch B | `ANY` | Nej | Secondary branch (e.g. Guided Repair or Route B). |
| `branch_c` | Branch C | `ANY` | Nej | Third branch (e.g. Route C). |
| `fallback` | Fallback | `ANY` | Nej | Fallback branch. |

#### Utgångar (Outputs)

| Port-ID | Namn | Datatyp | Beskrivning |
| --- | --- | --- | --- |
| `merged` | Merged Value | `ANY` | Selected or combined value. |
| `text` | Merged Text | `TEXT` | String projection of the merged output. |

#### Inställningar (Widgets)

| Nyckel | Fält | Typ | Standard | Val / Gränser | Avancerat | Beskrivning |
| --- | --- | --- | --- | --- | --- | --- |
| `mergeMode` | Merge mode | `select` | `first_active` | Options: `first_active` (First active branch (A → B → C → Fallback)), `combine_text` (Concatenate all active branches as text), `combine_json` (Combine all active branches as JSON object) | Nej | — |
| `separator` | Text separator (combine_text mode) | `text` | `---` | — | Ja | — |

---

### Flöde: Per-fil-loop (Mappbatch) (`flow.for_each_file`)

Kör ett sparat flöde en gång per fil i en mapp och samlar allt i Markdown-rapport, CSV och JSON.

**Teknisk specifikation:** Executes a saved workflow graph once per file from Input: Document Source (folder mode) and aggregates every file outcome into Markdown, CSV, and JSON.

#### Ingångar (Inputs)

| Port-ID | Namn | Datatyp | Krävs | Beskrivning |
| --- | --- | --- | --- | --- |
| `files` | Files List | `JSON` | Ja | Array of extracted files from Input: Text / Document Source (Files List port). |
| `workflowOverride` | Workflow Override | `JSON` | Nej | Optional dynamic workflow JSON object overriding targetWorkflowPath. |

#### Utgångar (Outputs)

| Port-ID | Namn | Datatyp | Beskrivning |
| --- | --- | --- | --- |
| `report` | Summary Report (MD) | `TEXT` | Markdown summary table across all processed files (ready for Rich Preview Viewer). |
| `csv` | CSV Table | `TEXT` | RFC-4180 CSV spreadsheet of every file result (connect to Output: File Saver as .csv). |
| `results` | Results JSON | `JSON` | Complete per-file execution array with runDir pointers and extracted fields. |
| `failedFiles` | Failed Files | `JSON` | Subset of files whose sub-workflow run failed (wire to Meta: Trace Analyzer or review). |
| `metrics` | Metrics | `METRICS` | Batch file count, passRate, totalTokens, and totalDurationMs. |

#### Inställningar (Widgets)

| Nyckel | Fält | Typ | Standard | Val / Gränser | Avancerat | Beskrivning |
| --- | --- | --- | --- | --- | --- | --- |
| `targetWorkflowPath` | Per-file workflow (.dsh-workflows/*.json) | `workflow` | `.dsh-workflows/doc-classify-contrastive-basel...` | — | Nej | .dsh-workflows/doc-classify-contrastive-baseline.json |
| `maxFiles` | Max files to process | `number` | `25` | Range: 1..200; Step: 1 | Nej | — |
| `continueOnError` | Continue remaining files if one fails | `boolean` | `true` | — | Nej | — |
| `extractFields` | JSON columns to extract (comma-separated, blank = auto) | `text` | `documentType, securityClass, retentionYears, ...` | — | Ja | documentType, securityClass, summary |
| `saveCsvPath` | Auto-save CSV to workspace path (optional) | `save-file` | *(empty)* | — | Ja | output/folder-batch-results.csv |

---

### Flöde: Map-Reduce på textblock (`flow.map_reduce_chunks`)

Bearbetar långa uppdelade dokument del för del och väver ihop en samlad sammanfattning.

**Teknisk specifikation:** Runs a Map LLM extraction over each chunk from Cleaner & Chunker and synthesizes them in a final Reduce pass — ideal for very long transcripts.

#### Ingångar (Inputs)

| Port-ID | Namn | Datatyp | Krävs | Beskrivning |
| --- | --- | --- | --- | --- |
| `chunks` | Chunks | `JSON` | Nej | Chunk array from Transform: Cleaner & Chunker. |
| `text` | Fallback Text | `TEXT` | Nej | Single text block if Chunks is unconnected. |

#### Utgångar (Outputs)

| Port-ID | Namn | Datatyp | Beskrivning |
| --- | --- | --- | --- |
| `reduced` | Synthesized Output | `TEXT` | Final unified output after Reduce pass. |
| `mapOutputs` | Map Extracts | `JSON` | Per-chunk intermediate summaries for full transparency. |

#### Inställningar (Widgets)

| Nyckel | Fält | Typ | Standard | Val / Gränser | Avancerat | Beskrivning |
| --- | --- | --- | --- | --- | --- | --- |
| `mapPrompt` | Map instruction (per chunk) | `textarea` | `Extrahera sakligt nyckelpunkter, beslut, ansv...` | — | Nej | — |
| `reducePrompt` | Reduce instruction (final merge) | `textarea` | `Slå ihop följande delsammanfattningar till en...` | — | Nej | — |
| `modelOverride` | Model override | `model` | *(empty)* | — | Nej | — |
| `maxChunks` | Max chunks to process | `number` | `8` | Range: 1..50; Step: 1 | Ja | — |
| `reasoningEffort` | Thinking / reasoning effort | `select` | `inherit` | Options: `inherit` (Model default), `off` (Off), `low` (Low), `medium` (Medium), `high` (High) | Ja | — |
