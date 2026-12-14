# Routing & Flow Nodes

[← All Nodes (EN)](./README.md) · [🇸🇪 Svensk version](../sv/routing-flow.md) · [Documentation Hub](../../README.md)

> Auto-generated from the live plugin registry (`6` nodes in **Routing & Flow**). Click **`?`** on any canvas node card to open this exact port & setting reference inside DeepSeek Harness.

- **Router: Lexical / Keyword Router** (`router.lexical`) — 2 in / 5 out / 8 settings
- **Model: Embedding kNN Classifier** (`model.embedding_classifier`) — 2 in / 4 out / 7 settings
- **Decision: Policy & Confidence Escalation** (`router.decision_model`) — 2 in / 8 out / 6 settings
- **Flow: Branch Merge** (`flow.branch_merge`) — 4 in / 2 out / 2 settings
- **Flow: For-Each File (Folder Batch)** (`flow.for_each_file`) — 2 in / 5 out / 5 settings
- **Flow: Map-Reduce Chunks** (`flow.map_reduce_chunks`) — 2 in / 2 out / 5 settings

---

### Router: Lexical / Keyword Router (`router.lexical`)

Zero-token deterministic router activating route_a, route_b, route_c, or fallback.

**Technical behavior:** Zero-token deterministic classifier that scores keyword/regex rules and activates only the matching branch (route_a, route_b, route_c, or fallback).

#### Inputs

| Port ID | Label | Data Type | Required | Description |
| --- | --- | --- | --- | --- |
| `document` | Document | `DOCUMENT` | No | Document to inspect and route. |
| `text` | Text | `TEXT` | No | Plain text fallback when Document is unconnected. |

#### Outputs

| Port ID | Label | Data Type | Description |
| --- | --- | --- | --- |
| `route_a` | Route A | `DOCUMENT` | Activated when Route A wins. |
| `route_b` | Route B | `DOCUMENT` | Activated when Route B wins. |
| `route_c` | Route C | `DOCUMENT` | Activated when Route C wins. |
| `fallback` | Fallback | `DOCUMENT` | Activated when no route meets minMatchCount. |
| `decision` | Decision | `JSON` | Always emitted routing breakdown with rule hit counts. |

#### Settings (Widgets)

| Key | Label | Control | Default | Options / Range | Advanced | Description |
| --- | --- | --- | --- | --- | --- | --- |
| `routeALabel` | Route A label | `text` | `Möte / Protokoll` | — | No | — |
| `routeAKeywords` | Route A keywords / /regex/ | `text` | `möte, beslut, deltagare, åtgärd, protokoll, a...` | — | No | Comma-separated keywords or /regex/ |
| `routeBLabel` | Route B label | `text` | `Avtal / Policy / Juridik` | — | No | — |
| `routeBKeywords` | Route B keywords / /regex/ | `text` | `avtal, paragraf, gdpr, personuppgift, policy,...` | — | No | Comma-separated keywords or /regex/ |
| `routeCLabel` | Route C label | `text` | `Kundärende / Incident` | — | Yes | — |
| `routeCKeywords` | Route C keywords / /regex/ | `text` | `felanmälan, incident, bugg, kundärende, suppo...` | — | Yes | — |
| `minMatchCount` | Minimum keyword hits to match | `number` | `1` | Range: 1..50; Step: 1 | Yes | — |
| `caseSensitive` | Case-sensitive matching | `boolean` | `false` | — | Yes | — |

---

### Model: Embedding kNN Classifier (`model.embedding_classifier`)

Zero-LLM prototype/kNN classifier (~20ms) returning predictedLabel, confidence, margin, and draftLabel.

**Technical behavior:** Classifies documents with 0 generative LLM tokens (~20ms) via local embeddings (centroid + weighted kNN), emitting predictedLabel, confidence, margin (top1 - top2), and draftLabel.

#### Inputs

| Port ID | Label | Data Type | Required | Description |
| --- | --- | --- | --- | --- |
| `document` | Document | `DOCUMENT` | No | Document to classify. |
| `text` | Text | `TEXT` | No | Plain text fallback. |

#### Outputs

| Port ID | Label | Data Type | Description |
| --- | --- | --- | --- |
| `prediction` | Prediction JSON | `JSON` | Structured class probabilities, confidence, margin, and nearest neighbors. |
| `draftLabel` | Draft Label | `TEXT` | Winning class label (wire to confirm_challenge or Decision Model). |
| `summary` | Summary (MD) | `TEXT` | Readable Markdown breakdown of class probabilities and nearest examples. |
| `metrics` | Metrics | `METRICS` | Predicted label, confidence, margin, and embedding latency. |

#### Settings (Widgets)

| Key | Label | Control | Default | Options / Range | Advanced | Description |
| --- | --- | --- | --- | --- | --- | --- |
| `embeddingModel` | Local embedding model (Ollama) | `text` | `embeddinggemma-2:latest` | — | No | embeddinggemma-2:latest or bge-m3 |
| `examplesFile` | Labeled example bank JSON | `file` | `.dsh-examples/doc_classification_seed.json` | — | No | .dsh-examples/doc_classification_seed.json |
| `method` | Classification algorithm | `select` | `hybrid_centroid_knn` | Options: `hybrid_centroid_knn` (Hybrid Centroid + Weighted kNN (recommended)), `weighted_knn` (Weighted k-Nearest Neighbors (kNN)), `nearest_centroid` (Nearest Class Centroid (Prototype)) | No | — |
| `kNeighbors` | k Neighbors | `number` | `5` | Range: 1..25; Step: 1 | No | — |
| `temperature` | Softmax calibration temperature | `number` | `0.15` | Range: 0.01..2; Step: 0.02 | Yes | — |
| `useDiskCache` | Cache embeddings on disk (sha256) | `boolean` | `true` | — | Yes | — |
| `fallbackToTfidf` | Fallback to TF-IDF prototype if embedding fails | `boolean` | `true` | — | Yes | — |

---

### Decision: Policy & Confidence Escalation (`router.decision_model`)

Zero-token policy & confidence gate routing to auto_accept (0 LLM tokens), escalate_llm, or human_review.

**Technical behavior:** Zero-token deterministic decision model combining classifier confidence/margin with governance regex policies. Routes to auto_accept (0 LLM tokens), escalate_llm (confirm_challenge), or human_review.

#### Inputs

| Port ID | Label | Data Type | Required | Description |
| --- | --- | --- | --- | --- |
| `document` | Document | `DOCUMENT` | No | Source document scanned by deterministic policy rules. |
| `prediction` | Classifier Prediction | `JSON` | Yes | Prediction JSON from Model: Embedding kNN Classifier (confidence, margin, predictedLabel). |

#### Outputs

| Port ID | Label | Data Type | Description |
| --- | --- | --- | --- |
| `auto_accept` | Auto-Accept (JSON) | `JSON` | Emitted ONLY when confidence & margin exceed thresholds with no blocking policy rules (0 LLM tokens!). |
| `autoAcceptText` | Auto-Accept (Text) | `TEXT` | Pretty JSON string of auto_accept ready for Branch Merge. |
| `escalate_llm` | Escalate to LLM | `JSON` | Emitted when ambiguous or policy-flagged; carries draftLabel + conflict reasons. |
| `escalateDoc` | Escalate Doc | `DOCUMENT` | Source document forwarded ONLY on escalate_llm so downstream LLM nodes stay skipped on auto_accept. |
| `draftLabel` | Draft Label (Escalate) | `TEXT` | Preliminary label emitted ONLY on escalate_llm (wire to confirm_challenge retriever). |
| `human_review` | Human Review | `VALIDATION` | Emitted when confidence is too low or a mandatory human_review policy triggered. |
| `verdict` | Verdict (Always) | `JSON` | Always-emitted structured DecisionVerdict for auditability. |
| `metrics` | Metrics | `METRICS` | Decision outcome, llmBypassed flag, confidence, margin, and triggered rule count. |

#### Settings (Widgets)

| Key | Label | Control | Default | Options / Range | Advanced | Description |
| --- | --- | --- | --- | --- | --- | --- |
| `autoAcceptMinConfidence` | Auto-accept min confidence (0.0 – 1.0) | `number` | `0.78` | Range: 0..1; Step: 0.02 | No | — |
| `autoAcceptMinMargin` | Auto-accept min margin top1-top2 (0.0 – 1.0) | `number` | `0.2` | Range: 0..1; Step: 0.02 | No | — |
| `humanReviewMaxConfidence` | Human-review below confidence (0.0 – 1.0) | `number` | `0.42` | Range: 0..1; Step: 0.02 | No | — |
| `requireLlmForRedSecurity` | Never auto-accept RÖD security class without LLM | `boolean` | `true` | — | No | — |
| `policyRulesJson` | Deterministic policy rules JSON | `textarea` | `[   {     "id": "swedish_personnummer",     "...` | — | Yes | — |
| `defaultFieldMapJson` | Default class -> landing fields JSON | `textarea` | `{   "Avtal & Juridik": {     "securityClass":...` | — | Yes | — |

---

### Flow: Branch Merge (`flow.branch_merge`)

Rejoins conditional or pass/repair branches into one clean downstream output.

**Technical behavior:** Rejoins routed or pass/repair branches into one output (first active branch, concatenated text, or merged JSON object).

#### Inputs

| Port ID | Label | Data Type | Required | Description |
| --- | --- | --- | --- | --- |
| `branch_a` | Branch A | `ANY` | No | Highest-priority branch (e.g. Gate Pass or Route A). |
| `branch_b` | Branch B | `ANY` | No | Secondary branch (e.g. Guided Repair or Route B). |
| `branch_c` | Branch C | `ANY` | No | Third branch (e.g. Route C). |
| `fallback` | Fallback | `ANY` | No | Fallback branch. |

#### Outputs

| Port ID | Label | Data Type | Description |
| --- | --- | --- | --- |
| `merged` | Merged Value | `ANY` | Selected or combined value. |
| `text` | Merged Text | `TEXT` | String projection of the merged output. |

#### Settings (Widgets)

| Key | Label | Control | Default | Options / Range | Advanced | Description |
| --- | --- | --- | --- | --- | --- | --- |
| `mergeMode` | Merge mode | `select` | `first_active` | Options: `first_active` (First active branch (A → B → C → Fallback)), `combine_text` (Concatenate all active branches as text), `combine_json` (Combine all active branches as JSON object) | No | — |
| `separator` | Text separator (combine_text mode) | `text` | `---` | — | Yes | — |

---

### Flow: For-Each File (Folder Batch) (`flow.for_each_file`)

Runs a saved workflow once per file from a workspace folder and compiles Markdown, CSV, and JSON results.

**Technical behavior:** Executes a saved workflow graph once per file from Input: Document Source (folder mode) and aggregates every file outcome into Markdown, CSV, and JSON.

#### Inputs

| Port ID | Label | Data Type | Required | Description |
| --- | --- | --- | --- | --- |
| `files` | Files List | `JSON` | Yes | Array of extracted files from Input: Text / Document Source (Files List port). |
| `workflowOverride` | Workflow Override | `JSON` | No | Optional dynamic workflow JSON object overriding targetWorkflowPath. |

#### Outputs

| Port ID | Label | Data Type | Description |
| --- | --- | --- | --- |
| `report` | Summary Report (MD) | `TEXT` | Markdown summary table across all processed files (ready for Rich Preview Viewer). |
| `csv` | CSV Table | `TEXT` | RFC-4180 CSV spreadsheet of every file result (connect to Output: File Saver as .csv). |
| `results` | Results JSON | `JSON` | Complete per-file execution array with runDir pointers and extracted fields. |
| `failedFiles` | Failed Files | `JSON` | Subset of files whose sub-workflow run failed (wire to Meta: Trace Analyzer or review). |
| `metrics` | Metrics | `METRICS` | Batch file count, passRate, totalTokens, and totalDurationMs. |

#### Settings (Widgets)

| Key | Label | Control | Default | Options / Range | Advanced | Description |
| --- | --- | --- | --- | --- | --- | --- |
| `targetWorkflowPath` | Per-file workflow (.dsh-workflows/*.json) | `workflow` | `.dsh-workflows/doc-classify-contrastive-basel...` | — | No | .dsh-workflows/doc-classify-contrastive-baseline.json |
| `maxFiles` | Max files to process | `number` | `25` | Range: 1..200; Step: 1 | No | — |
| `continueOnError` | Continue remaining files if one fails | `boolean` | `true` | — | No | — |
| `extractFields` | JSON columns to extract (comma-separated, blank = auto) | `text` | `documentType, securityClass, retentionYears, ...` | — | Yes | documentType, securityClass, summary |
| `saveCsvPath` | Auto-save CSV to workspace path (optional) | `save-file` | *(empty)* | — | Yes | output/folder-batch-results.csv |

---

### Flow: Map-Reduce Chunks (`flow.map_reduce_chunks`)

Processes chunked long documents in map passes and synthesizes one reduced output.

**Technical behavior:** Runs a Map LLM extraction over each chunk from Cleaner & Chunker and synthesizes them in a final Reduce pass — ideal for very long transcripts.

#### Inputs

| Port ID | Label | Data Type | Required | Description |
| --- | --- | --- | --- | --- |
| `chunks` | Chunks | `JSON` | No | Chunk array from Transform: Cleaner & Chunker. |
| `text` | Fallback Text | `TEXT` | No | Single text block if Chunks is unconnected. |

#### Outputs

| Port ID | Label | Data Type | Description |
| --- | --- | --- | --- |
| `reduced` | Synthesized Output | `TEXT` | Final unified output after Reduce pass. |
| `mapOutputs` | Map Extracts | `JSON` | Per-chunk intermediate summaries for full transparency. |

#### Settings (Widgets)

| Key | Label | Control | Default | Options / Range | Advanced | Description |
| --- | --- | --- | --- | --- | --- | --- |
| `mapPrompt` | Map instruction (per chunk) | `textarea` | `Extrahera sakligt nyckelpunkter, beslut, ansv...` | — | No | — |
| `reducePrompt` | Reduce instruction (final merge) | `textarea` | `Slå ihop följande delsammanfattningar till en...` | — | No | — |
| `modelOverride` | Model override | `model` | *(empty)* | — | No | — |
| `maxChunks` | Max chunks to process | `number` | `8` | Range: 1..50; Step: 1 | Yes | — |
| `reasoningEffort` | Thinking / reasoning effort | `select` | `inherit` | Options: `inherit` (Model default), `off` (Off), `low` (Low), `medium` (Medium), `high` (High) | Yes | — |
