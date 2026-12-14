# File Formats & Data Folders Guide

[← Documentation Hub](./README.md) · [🇸🇪 Svensk version](./file-formats.sv.md) · [Node Reference](./nodes/en/README.md)

Node Harness stores all workspace artifacts as plain, human-inspectable files inside your active project folder—never in hidden binary databases. Understanding **when and why a file uses JSON vs. JSONL vs. CSV vs. Markdown vs. TSV** makes it easy to inspect runs, edit test cases in Excel/Numbers, or scale up registries without touching code.

---

## Folder Overview

| Workspace Folder | Purpose | Required Format(s) |
|---|---|---|
| `.dsh-workflows/` | Saved workflow DAG graphs + `manifest.targetModel` | **`.json`** (required) |
| `.dsh-examples/` | Few-shot example banks for TF-IDF & embedding retrieval | **`.json`** (required) |
| `.dsh-data/` | Code tables such as `icd10_se_subset.json` or full Socialstyrelsen `icd10_se_full.tsv` | **`.json`**, **`.tsv`**, **`.csv`**, or **`.txt`** |
| `.dsh-evals/` | Ground-truth benchmark suites (`doc_classification_dev.jsonl`, `sv_clinical_diagnos_dev.jsonl`) | **`.jsonl`**, **`.json`**, or **`.csv`** |
| `clinical-scenarios/` | Human-editable clinical vignettes (`cases/*.md`) + ground-truth sheet (`scenarios.csv`) | **`.md`** + **`.csv`** |
| `.dsh-harness-runs/` | Raw uncompressed execution traces, `workflow.snapshot.json`, `run_summary.json`, `eval_metrics.json` | **`.json`** (auto-written) |
| `output/` | Saved Markdown summaries, CSV tables, JSON results, and printable `.html` reports | **`.md`**, **`.html`**, **`.csv`**, **`.json`** |

---

## Why Must Some Files Be `.json`?

### 1. Workflow Graphs (`.dsh-workflows/*.json`) — **Strict `.json`**
A workflow graph holds nested structure that cannot live cleanly in a flat spreadsheet:
- `schemaVersion` & `manifest` (name, description, `optimizedForModel`, `compatibleFamilies`, `optimizationNotes`)
- `nodes[]` (ID, node `type`, `{ x, y }` position, `{ width, height }`, and typed `params`)
- `edges[]` (typed port connections `{ source, sourceHandle, target, targetHandle }`)

JSON guarantees deterministic round-tripping in Git, standalone module export (`File → Export module…`), and strict topological execution in both the Host engine and the 0-dependency standalone CLI/HTTP server.

### 2. Few-Shot Example Banks (`.dsh-examples/*.json`) — **Strict `.json`**
When `context.tfidf_retriever` or `context.embedding_retriever` searches examples, or when `memory.example_harvester` saves new verified cases, each entry carries structured metadata:
- `id` & `sha256` content hash (to prevent duplicate examples)
- `label` (class or `ICD-10-SE` code for `label_primed_contrastive` and `confirm_challenge` modes)
- `input` (source text) & `output` (gold answer or JSON object)
- optional `score`, `metadata`, and `createdAt`

Because `memory.example_harvester` atomically deduplicates and appends records programmatically, `.json` preserves nested `output` objects and array ordering reliably.

### 3. Execution Traces (`.dsh-harness-runs/<slug>/<run_id>/traces/*.json`) — **Auto-written `.json`**
Every node trace stores exact raw `inputs`, `composedPrompt`, `rawResponse`, `reasoningText`, parsed `outputs`, `validation` errors/suggestions, latency, and token usage so `meta.trace_analyzer` and outer Meta-Harness loops can read failures without re-running models.

---

## Where You Do NOT Need `.json` (CSV, TSV & Markdown Work Directly)

### 1. Ground-Truth Eval Datasets (`.dsh-evals/*` or `clinical-scenarios/scenarios.csv`) — **`.csv`, `.jsonl`, or `.json`**
Both `eval.workflow_benchmark` and `eval.dataset_batch_runner` accept:
- **`.csv` (RFC-4180):** Open directly in Excel, Numbers, or Google Sheets. Column headers such as `id`, `caseFile` (loads clean `.md` vignettes), `expectedIcd10Se`, `expectedTriage`, `requiredKeywords`, `redFlagsKeywords` map straight into `expected` grading fields—zero escaping headaches.
- **`.jsonl` (JSON Lines):** Ideal for general nested `expected` objects (`expected.documentType`, `expected.securityClass`, etc.), one compact JSON object per line.
- **`.json`:** Array of test objects (`{ cases: [...] }` or `[...]`).

### 2. Clinical Vignettes (`clinical-scenarios/cases/*.md`) — **Plain Markdown (`.md`)**
Keep patient vignettes completely separate from expected labels so no ground-truth label ever leaks into the model prompt. Simply edit the `.md` text or pick a `.docx` / `.pdf` / `.txt` file using **Browse…** in `input.document`.

### 3. Scaling Swedish `ICD-10-SE` From 149 Codes to the Full ~33,000-Code Registry — **`.tsv` / `.csv` / `.json`**
`src/icd10-se.ts` (`parseIcd10SeTabular`) auto-detects tab-separated (`.tsv` / `.txt`), semicolon-separated (Swedish Excel `.csv`), or comma-separated (`.csv`) exports from **Socialstyrelsen** and caches an O(1) lookup index (`WeakMap<entries, index>`). Drop the official tabular file into `.dsh-data/icd10_se_full.tsv` and set **ICD-10-SE file** on `gate.icd10_se_validator` (and `eval.clinical_ab_report`) to `.dsh-data/icd10_se_full.tsv`—zero code edits required.

### 4. Source Documents in `input.document` — **20+ Document & Image Formats**
`input.document` parses `.txt`, `.md`, `.csv`, `.tsv`, `.json`, `.jsonl`, `.yaml`/`.yml`, `.html`, `.xml`, `.rtf`, `.vtt`, `.srt`, `.docx`, `.pptx`, `.xlsx`, `.pdf` (including scanned image PDFs via local `pdftoppm` + `tesseract` OCR), and raster images (`.png`, `.jpg`, `.jpeg`, `.webp`, `.tiff`, `.bmp`) directly—no manual conversion needed.
