# Node Harness (`@deepseek-ai/dsh-plugin-node-harness`)

> 🇸🇪 **[Läs på svenska (README.sv.md)](README.sv.md)** · 📚 **[Documentation Hub (`docs/`)](docs/README.md)** · 🧩 **[Node Reference (EN)](docs/nodes/en/README.md)** · 🩺 **[Klinisk Testbädd (SV)](docs/workflows/sv/klinisk-oversikt.md)**

**A ComfyUI-inspired visual node workflow engine, Meta-Harness optimization studio, and Swedish Clinical AI Evaluation Testbed built as a standalone Cordis plugin for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness).**

Design, inspect, debug, and empirically benchmark multi-step AI pipelines directly inside DeepSeek Harness Web & Desktop — with **zero modifications to DeepSeek Harness core** and **zero black boxes**.

![Contrastive Classification Pipeline on Canvas](docs/images/contrastive-classifier-graph.png)

---

## Inspiration & Background

This plugin was directly inspired by the Hugging Face YouTube video **["Don't Train the Model, Evolve the Harness"](https://www.youtube.com/watch?v=yZS9o1nhwBw)** and the Meta-Harness methodology: instead of fine-tuning opaque model weights, you treat the surrounding *harness* (terminology disambiguation, retrieval, routing, deterministic code gates, structured landing, and empirical multi-trial evaluation) as an inspectable, evolvable artifact backed by raw uncompressed execution traces.

---

## Purpose & Vision

Production AI pipelines rarely fail because a single prompt is slightly imperfect — they fail because prompt assembly, retrieval, routing, formatting, and validation are hidden inside opaque scripts where nobody can see *what* entered a model, *why* a gate tripped, or *whether* a change actually improved accuracy across repeated trials.

**Node Harness** combines two ideas into one transparent visual workspace:

1. **ComfyUI-style Visual Transparency:** Build declarative DAG workflows with color-coded typed ports (`TEXT`, `DOCUMENT`, `PROMPT`, `JSON`, `VALIDATION`, `METRICS`, `ANY`), conditional `pass` / `fail` branching, live streaming (`Thinking…` / `Generating…` + active red border + 30s stall watchdog), resizable nodes, Duplicate Node (`⧉` / right-click / `Cmd+D`), and a side-by-side **Trace Inspector** showing exact inputs, composed prompts, raw model output, reasoning traces, and gate diagnostics for every single node.
2. **Meta-Harness Engineering & Empirical Optimization:** Separate **portable 0-token deterministic code** (cleaning, clinical terminology bridge, lexical routing, TF-IDF & contrastive retrieval, JSON schema & ICD-10-SE gates, grounding/hallucination checks) from **model-specific prompts & parameters** (tracked per workflow in `manifest.targetModel`). Every run writes complete, uncompressed trace folders to `.dsh-harness-runs/`, enabling end-to-end multi-trial `.csv` / `.jsonl` / `.json` ground-truth benchmarking (`allPassRate`, `pooledCriterionPassRate`, token cost, P95 latency) and systematic iterative refinement.

---

## Key Highlights

- **100% Standalone Cordis Plugin (`31` Nodes, `12` Workflows):** Mounts cleanly into DeepSeek Harness Web & Desktop via `sidebar.panellist`, the `main` workspace slot, `ctx.connection.rpc`, and `ctx.llm` — zero edits to `packages/core`, `packages/llm`, `packages/session`, or `apps/`.
- **Built-in Node Help (`?`) & Trace Inspector Help Tab:** Click **`?`** on any node card (or switch to the **Help / Hjälp** tab in the Trace Inspector) to read full bilingual EN/SV descriptions of all inputs, outputs, and settings directly inside the UI.
- **Swedish Clinical Diagnosis Testbed (MedGemma 2 vs. Gemma 4):**
  - Includes a **149-code Swedish Socialstyrelsen `ICD-10-SE` subset registry** (`.dsh-data/icd10_se_subset.json`, plus tabular `.tsv`/`.csv` support ready for all ~33,000 official codes) with US `ICD-10-CM` drift detection and Swedish sibling resolution (e.g. catching `G43.909` → suggesting `G43.9`, or cross-chapter `I82.401` → `I80.2`).
  - **Two clinical 0-token guardrail nodes:** `transform.clinical_sv_bridge` (disambiguates `AF`, `HF`, `AT`, `BT`, `POX`, `u.a.`, `dunkömhet`, `släppömhet` and SI units `mmol/L`, `g/L`, `µmol/L` without mutating source text) and `gate.icd10_se_validator` (validates Swedish `ICD-10-SE`, Swedish clinical prose, `>=2` differentials, non-empty `redFlags`, and `triageLevel`, feeding valid candidates directly into `llm.self_repair`).
  - **Clinician-Friendly A/B Reviewer (`eval.clinical_ab_report`):** Translates raw JSON from two models into a plain-Swedish side-by-side comparison card showing diagnosis, official Socialstyrelsen `ICD-10-SE` label, triage urgency (`AKUT` / `SKYNDSAMT` / `PRIMÄRVÅRD` with patient-safety mismatch alerts), optional **blind review** (`Modell X` / `Modell Y`), and a printable standalone **HTML report** (`output/klinisk-jamforelse.html`).
  - **Visible Editable Scenario Library (`clinical-scenarios/`):** 12 fictitious Swedish clinical vignettes under `clinical-scenarios/cases/01–12*.md` (zero ICD/triage leakage inside `.md` files) paired with Excel/Numbers-friendly `clinical-scenarios/scenarios.csv`.
- **3-Tier Hybrid Cascade (Embeddings + Decision Model + LLM):** Combine local Ollama embeddings (`embeddinggemma-2:latest`, `bge-m3`, etc. with `sha256` disk cache), zero-LLM kNN/centroid classification (`model.embedding_classifier`), and deterministic policy/confidence escalation (`router.decision_model`) so clear cases resolve in ~20 ms at **0 LLM tokens** while ambiguous or high-risk (`RÖD` / personal-ID) cases automatically escalate to `confirm_challenge` + LLM + Schema Gate or Human Review.
- **Class-Aware & Contrastive Zero-Token Retrieval:** Both `context.tfidf_retriever` and `context.embedding_retriever` (Hybrid RRF) support `top_k`, `label_primed_contrastive`, and `confirm_challenge`.
- **End-to-End Multi-Trial Workflow Benchmark & Model Selector:** `eval.workflow_benchmark` executes any saved `.dsh-workflows/*.json` graph in full across `N` trials per case against `.csv`, `.jsonl`, or `.json` datasets (with per-benchmark `modelOverride`, strict recursion guards, `requiredKeywords`/`redFlagsKeywords` matching, and optional printable HTML summary export).
- **Streamlined UX (`EN | SV`), Duplicate Node, Undo/Redo & Run Diff:** Compact 2-row header with grouped `File ▾` / `Arkiv ▾` menu and collapsible `ⓘ` manifest drawer; Duplicate Node (`⧉`, right-click, `Cmd+D`/`Ctrl+D`), Undo/Redo (`Cmd+Z`), inline title rename, Trace Inspector **Diff** tab, wire reconnection, MiniMap, and workspace file/folder browser modal.
- **Multi-Format Document & Scanned-PDF OCR Reader (0 extra deps):** Extracts text from **`.docx`**, **`.pptx`**, **`.xlsx`**, **`.pdf`** (with automatic local `pdftoppm` + `tesseract` OCR fallback for scanned image PDFs), **`.png`/`.jpg`/`.webp`/`.tiff`**, **`.csv`**, **`.tsv`**, **`.vtt`**, **`.srt`**, **`.html`**, **`.xml`**, **`.rtf`**, **`.json`**, **`.jsonl`**, **`.yaml`**, **`.md`**, and **`.txt`**.
- **1-Click Export Standalone Module (CLI + REST API + Library, 0 npm deps):** Click **File → Export module…** to compile any workflow + its referenced `.dsh-examples/`, `.dsh-data/`, or sub-workflows into a portable Node.js ≥ 22 folder (`runtime.mjs`, `index.mjs`, `cli.mjs`, `server.mjs`, `workflow.json`, `assets/`, `README.md`) that runs outside DeepSeek Harness with **zero `npm install`**.
- **First-Class Local Model Support (Ollama / MLX):** Includes native Ollama `/api/chat` `think: false` handling when `Thinking: Off` is selected on an Ollama route, plus a 1-second live elapsed timer, 30-second stall warning banner, and optional per-node `firstTokenTimeoutSec`.

---

## Documentation Subpages (`docs/`)

| Guide | English | Svenska |
|---|---|---|
| **Documentation Hub** | [docs/README.md](docs/README.md) | [docs/README.md](docs/README.md) |
| **Complete 31-Node Reference (Inputs, Outputs & Settings)** | [Node Reference (EN)](docs/nodes/en/README.md) | [Nodreferens (SV)](docs/nodes/sv/README.md) |
| **File Formats (When JSON vs CSV / MD / TSV)** | [File Formats Guide](docs/file-formats.md) | [Filformat & JSON-guide](docs/file-formats.sv.md) |
| **Workflow Guides** | [General Workflows (EN)](docs/workflows/en/README.md) | [Alla 12 Arbetsflöden (SV)](docs/workflows/sv/README.md) |
| **Swedish Clinical Testbed (MedGemma 2 vs. Gemma 4)** | *(Swedish-only against Swedish `ICD-10-SE`)* | [**Klinisk Testbädd — Översikt & 33 000 koder**](docs/workflows/sv/klinisk-oversikt.md) |

---

## Screenshots

### 1. Live Execution & Reasoning Transparency
Watch the active node pulse in real time as it streams reasoning (`Thinking…`) and response tokens (`Generating…`), with full prompt/output inspection in the Trace Inspector.

![Live Thinking and Active Red Border](docs/images/live-thinking-red-border.png)

### 2. End-to-End 3-Trial Meta-Harness Benchmark Suite
Evaluate a full saved workflow graph across repeated trials against a `.csv` or `.jsonl` ground-truth dataset, render the Markdown scorecard inline with `Output: Rich Preview Viewer`, and pipe `failedTraces` directly into `Meta: Trace Analyzer & Proposer`.

![3-Trial Benchmark Suite on Canvas](docs/images/benchmark-suite-canvas.png)

### 3. Deterministic Routing, Schema Landing & Eval Metrics
Zero-token `Lexical Router` branches documents to specialized prompts, validates structured JSON via `Gate: JSON Schema / Landing`, and logs scalar metrics into `eval_metrics.json`.

![Completed Triage Pipeline with Eval Metrics](docs/images/completed-triage-eval-metrics.png)

### 4. Meta-Harness Pipeline with Grounding Gate & Guided Self-Repair
Combine `Text Preprocessor`, `TF-IDF Few-Shot Retriever`, `Format Gate`, `Hallucination / Grounding Gate`, `Guided Self-Repair`, `Branch Merge`, and `Deterministic Scorer`.

![Meta-Harness Meeting Pipeline](docs/images/meta-harness-meeting-pipeline.png)

### 5. Searchable 31-Node Palette
Right-click anywhere on the canvas or click **+ Add node** to browse all 31 typed nodes grouped across 7 categories.

| Routing, Gates & Core Nodes | Eval, Learning Loop & Benchmark Nodes |
| :---: | :---: |
| ![Node Palette Categories](docs/images/node-palette-meta-harness.png) | ![Eval and Meta-Harness Nodes](docs/images/node-palette-eval-benchmark.png) |

---

## Architecture

```mermaid
flowchart LR
  subgraph Client["Browser Client (React 19 + @xyflow/react)"]
    Canvas["Visual DAG Canvas\n(31 Typed Nodes, Duplicate & Resize)"]
    Inspector["Trace Inspector\n(Live Stream, Prompts, Diff, Manifest)"]
    Library["Workflow Library\n(Load / Save / File Menu / Runs)"]
  end

  subgraph Host["Host Cordis Service (ctx.nodeHarness)"]
    RPC["Authenticated RPC Channel\n(/node-harness)"]
    Engine["DAG Workflow Engine\n(Topological + Conditional pass/fail\n+ Sub-Workflow Recursion Guard)"]
    Registry["Typed Node Registry\n(31 NodeDefinitions)"]
    Storage["Workspace-Contained Storage\n(Auto-Seeds & Safe Preset Upgrades)"]
  end

  subgraph DSH["DeepSeek Harness Runtime"]
    LLM["ctx.llm.stream()\n(+ Ollama native think:false + 30s Watchdog)"]
    Model["ctx.agentDefaultModel"]
  end

  subgraph Disk["Uncompressed Meta-Harness Workspace Artifacts"]
    WF[".dsh-workflows/*.json"]
    Runs[".dsh-harness-runs/{slug}/{run_id}/\n(workflow.snapshot.json, run_summary.json,\neval_metrics.json, traces/*.json)"]
    Banks[".dsh-examples/*.json, .dsh-evals/*.jsonl,\n.dsh-data/*.json & clinical-scenarios/"]
  end

  Canvas <--> RPC
  Inspector <--> RPC
  Library <--> RPC
  RPC --> Engine
  RPC --> Storage
  Engine --> Registry
  Engine --> LLM
  Host --> Model
  Engine --> Runs
  Storage <--> WF
  Storage <--> Banks
  Runs -. "Meta-Harness Outer Loop\n(meta.trace_analyzer / SKILL.md)" .-> WF
```

### Uncompressed Filesystem Trace Layout

Every single run (including every trial executed by `eval.workflow_benchmark`) writes a self-contained directory inside your active workspace:

```text
.dsh-harness-runs/<workflow_slug>/<YYYYMMDD-HHMMSSZ_hex>/
├── workflow.snapshot.json   # Exact graph, manifest, and active model at run time
├── run_summary.json         # Status, latency, token totals, saved files, failed nodes
├── eval_metrics.json        # Aggregated scalar Meta-Harness metrics (when present)
└── traces/
    ├── 01_input-doc_input-document.json
    ├── 02_sv-bridge_transform-clinical-sv-bridge.json
    ├── 03_contrastive-retriever_context-tfidf-retriever.json
    └── ...
```

---

## Complete Node Catalog (31 Nodes)

| # | Category | Node Type | Cost | Purpose |
|---:|---|---|---|---|
| 1 | Input | `input.document` | 0 tokens | Loads inline text, a local workspace file (`.docx`, `.pptx`, `.xlsx`, `.pdf` incl. scanned-PDF OCR, images `.png`/`.jpg` OCR, `.csv`, `.tsv`, `.vtt`, `.srt`, `.html`, `.xml`, `.rtf`, `.json`, `.jsonl`, `.yaml`, `.md`, `.txt`), or a whole workspace folder (`sourceMode: "folder"`), emitting `document`, `text`, and `files`. |
| 2 | Prompt & Context | `transform.text_preprocessor` | 0 tokens | Strips timestamps, collapses whitespace, truncates safely, or splits long transcripts into overlapping chunks. |
| 3 | Prompt & Context | `transform.clinical_sv_bridge` | 0 tokens | Disambiguates Swedish clinical journal abbreviations (`AF`, `HF`, `AT`, `BT`, `POX`, `Cor`, `Pulm`, `Buk`, `u.a.`, `dunkömhet`, `släppömhet`) and SI units (`mmol/L`, `g/L`, `mg/L`, `mm`, `×10^9/L`, `µmol/L`) via glossary header or inline annotation without altering verbatim source text. |
| 4 | Prompt & Context | `context.tfidf_retriever` | 0 tokens | Deterministic TF-IDF retrieval in 3 modes: `top_k`, `label_primed_contrastive` (Label Primer + Coverage + Contrastive Pairs), and `confirm_challenge` (Draft Verification). |
| 5 | Prompt & Context | `context.embedding_retriever` | Local Embed | Hybrid Dense Embedding (Ollama `/api/embed` + `sha256` cache) + TF-IDF retriever (RRF / weighted cosine) supporting all 3 modes with automatic TF-IDF fallback. |
| 6 | Prompt & Context | `context.prompt_builder` | 0 tokens | Composes `system` + `user` prompts with `{{source}}`, `{{guidelines}}`, `{{sections}}`, `{{metadata}}`, and `{{extra}}`. |
| 7 | Routing & Flow | `router.lexical` | 0 tokens | Routes documents deterministically to `route_a`, `route_b`, `route_c`, or `fallback` via keyword/regex rules. |
| 8 | Routing & Flow | `model.embedding_classifier` | Local Embed (0 LLM) | Zero-LLM prototype/kNN classifier (~20 ms) emitting `predictedLabel`, calibrated `confidence`, `margin` (`top1 - top2`), nearest neighbors, and `draftLabel`. |
| 9 | Routing & Flow | `router.decision_model` | 0 tokens | Deterministic policy & confidence escalation engine routing to `auto_accept` (0 LLM tokens), `escalate_llm`, or `human_review`. |
| 10 | Routing & Flow | `flow.branch_merge` | 0 tokens | Rejoins conditional or `pass`/repair branches (`first_active`, `combine_text`, or `combine_json`). |
| 11 | Routing & Flow | `flow.for_each_file` | Sub-DAG | Per-file folder batch loop: executes any saved `.dsh-workflows/*.json` graph independently for every file in `files` and compiles Markdown, RFC-4180 CSV, and JSON results. |
| 12 | Routing & Flow | `flow.map_reduce_chunks` | LLM | Processes long chunked documents in map passes and synthesizes one reduced output. |
| 13 | LLM | `llm.model_runner` | LLM | Invokes DeepSeek Harness `ctx.llm` with per-node model override, temperature, `maxTokens`, `reasoningEffort`, stop sequences, 30s stall warning, and optional `firstTokenTimeoutSec`. |
| 14 | LLM | `llm.self_repair` | LLM | Triggered on a gate's `fail` port; receives validation/grounding errors + candidate `report.suggestions` + source doc to perform targeted single-pass repair. |
| 15 | Gates & Code | `gate.format_source_check` | 0 tokens | Repairs Markdown fences, checks required headings (supports `\|` heading aliases) and keywords, routes to `pass` or `fail`. |
| 16 | Gates & Code | `gate.schema_landing` | 0 tokens | Extracts JSON from prose/fences, fixes trailing commas, validates required fields/types/enums, routes to `pass` or `fail`. |
| 17 | Gates & Code | `gate.icd10_se_validator` | 0 tokens | Validates Swedish Socialstyrelsen `ICD-10-SE` codes (catching US `ICD-10-CM` codes and injecting valid Swedish candidates into `report.suggestions`), checks Swedish clinical prose, `>=2` differentials, non-empty `redFlags`, and `triageLevel` (`AKUT` / `SKYNDSAMT` / `PRIMÄRVÅRD`). |
| 18 | Gates & Code | `gate.hallucination_check` | 0 tokens | Deterministic grounding check comparing numbers, dates, capitalized entities, and quoted spans against the source document. |
| 19 | Gates & Code | `gate.pii_redactor` | 0 tokens | Privacy redactor & local restorer: masks Swedish `personnummer`, emails, phone numbers, IBAN/Bankgiro/PlusGiro accounts, and custom regex rules before cloud LLM calls — with optional local restore or strict blocking. |
| 20 | Gates & Code | `gate.human_review` | 0 tokens | Human-in-the-loop approval gate (`pending_review` / `approved` / `rejected`) with editable reviewer notes. |
| 21 | Eval & Meta-Harness | `eval.deterministic_scorer` | 0 tokens | Aggregates gate reports, keyword coverage, and length bounds into a reproducible `overallScore`. |
| 22 | Eval & Meta-Harness | `eval.llm_judge` | LLM | Scores output on 1–5 rubrics (faithfulness, completeness, clarity) with structured JSON rationale. |
| 23 | Eval & Meta-Harness | `eval.dataset_batch_runner` | LLM | Runs a prompt template across a `.json`/`.jsonl` suite and computes term-based pass rate and token cost. |
| 24 | Eval & Meta-Harness | `eval.workflow_benchmark` | Sub-DAG + 0-token scoring | Runs an **entire saved `.dsh-workflows/*.json` graph end-to-end** in `N` trials/case against `.csv`, `.jsonl`, or `.json` datasets, with selectable `modelOverride`, `requiredKeywords`/`redFlagsKeywords` grading, `allPassRate`, `pooledCriterionPassRate`, Pareto stats, Markdown + optional printable HTML report, and `failedTraces`. |
| 25 | Eval & Meta-Harness | `eval.pareto_compare` | Embed / Sub-DAG | Compares 2 embedding models (0 LLM tokens) or 2 workflows/LLMs head-to-head on accuracy, margin, 0-LLM bypass %, tokens, and latency. |
| 26 | Eval & Meta-Harness | `flow.ab_compare` | 0 tokens | Side-by-side A/B comparator reporting gate pass, term coverage, scorecard table, and winning text. |
| 27 | Eval & Meta-Harness | `eval.clinical_ab_report` | 0 tokens | Clinician-friendly side-by-side reviewer in plain Swedish: shows diagnosis, official Socialstyrelsen `ICD-10-SE` text, triage urgency + safety alerts, differentials, red flags, reasoning, optional blind review (`Modell X` / `Modell Y`), and saves a standalone printable HTML report (`output/klinisk-jamforelse.html`). |
| 28 | Eval & Meta-Harness | `memory.example_harvester` | 0 tokens | Self-updating few-shot learning loop: extracts class `label` (via port or `labelJsonPath`) and saves deduplicated (`sha256`) high-scoring examples into `.dsh-examples/*.json`. |
| 29 | Eval & Meta-Harness | `meta.trace_analyzer` | LLM | Inspects recent `.dsh-harness-runs/` logs or `failedTraces` from `eval.workflow_benchmark` to diagnose recurring errors and propose concrete prompt/gate improvements. |
| 30 | Output | `output.result_viewer` | 0 tokens | Delivers final output, formats validation error/suggestion reports, and optionally saves the artifact to a workspace file. |
| 31 | Output | `output.rich_viewer` | 0 tokens | Renders formatted Markdown (tables, headings, code), pretty JSON, or images directly inside the canvas node card. |

---

## Swedish Clinical Diagnosis Testbed (MedGemma 2 vs. Gemma 4)

Node Harness ships with a ready-to-use **100% fictitious** clinical evaluation lab demonstrating how a zero-token deterministic Meta-Harness can uplift English-trained medical models (such as **MedGemma 2**) on Swedish clinical vignettes without retraining weights:

1. **Interactive Clinician A/B View (`medgemma2-vs-gemma4-ab.json`):**
   - Loads any case from `clinical-scenarios/cases/*.md` (clickable via **Browse…** in Node 1), runs **MedGemma 2** and **Gemma 4** on the exact same clinical JSON schema, validates both through `gate.icd10_se_validator`, and renders a plain-Swedish comparison card + printable `output/klinisk-jamforelse.html` via `eval.clinical_ab_report`.
2. **Full Uplift Harness (`medgemma2-sv-harness.json`):**
   - `input.document` → `transform.clinical_sv_bridge` → `context.tfidf_retriever` (`label_primed_contrastive`) → `context.prompt_builder` (allows English internal reasoning while enforcing Swedish JSON) → `llm.model_runner` → `gate.schema_landing` → `gate.icd10_se_validator` (routes US `ICD-10-CM` codes or English prose + `report.suggestions` into `llm.self_repair` → `flow.branch_merge`) → `gate.hallucination_check` → `output.result_viewer`.
3. **1-Click 12-Case Benchmark (`sv-clinical-benchmark-suite.json`):**
   - Runs all **12 fictitious Swedish clinical vignettes** listed in `clinical-scenarios/scenarios.csv` through `medgemma2-sv-harness.json`.
   - Select **Model to benchmark** directly on the `12-falls Klinisk Benchmark` node to benchmark MedGemma 2 vs. Gemma 4 sequentially on the exact same 12 cases, inspect clinician accuracy (% valid `ICD-10-SE` & % correct triage) in the canvas preview, and save `output/klinisk-benchmark-rapport.md` + `output/klinisk-benchmark-rapport.html`.

---

## Included Reference Workflows & Datasets

When bootstrapped in any workspace, Node Harness non-destructively seeds (and safely upgrades outdated official presets without overwriting user model selections):

- **Workflows (`examples/workflows/` — 12 ready-to-run graphs):**
  - `transparent-meeting-summarizer.json` — Clean 5-node starter workflow for grounded meeting summaries.
  - `medgemma2-vs-gemma4-ab.json` — Clinician-friendly A/B comparison (MedGemma 2 vs. Gemma 4) with `ICD-10-SE` gates and printable HTML review report.
  - `medgemma2-sv-harness.json` — Full Swedish clinical Meta-Harness pipeline with terminology bridge, contrastive retrieval, `ICD-10-SE` safety gate, and guided self-repair.
  - `sv-clinical-benchmark-suite.json` — 1-click multi-case clinical benchmark evaluating `medgemma2-sv-harness.json` against `clinical-scenarios/scenarios.csv`.
  - `embedding-ab-compare.json` — Head-to-head 0-LLM-token benchmark comparing `embeddinggemma-2:latest` vs `bge-m3`.
  - `llm-model-ab-compare.json` — Side-by-side sequential A/B comparison of two LLM models or thinking modes.
  - `doc-classify-hybrid-cascade.json` — Full 3-tier cascade: Embedding kNN → Deterministic Policy & Confidence Escalation → Auto-Accept (0 LLM tokens) / Confirm-Challenge LLM / Human Review.
  - `doc-classify-contrastive-baseline.json` — Swedish 4-class + security-level (`ÖPPEN`/`GUL`/`RÖD`) classifier using `label_primed_contrastive` retrieval + `gate.schema_landing` + `llm.self_repair`.
  - `doc-classify-benchmark-suite.json` — Ready-to-click 3-trial benchmark evaluating `doc-classify-contrastive-baseline.json` against `doc_classification_dev.jsonl`.
  - `meta-harness-meeting-pipeline.json` — Full pipeline with preprocessor, TF-IDF few-shot, Format Gate, Hallucination Gate, Guided Self-Repair, Branch Merge, and Deterministic Scorer.
  - `doc-triage-classifier.json` — Zero-token `Lexical Router` → specialized JSON prompts → `Branch Merge` → `Schema Landing Gate`.
  - `simple-assistant-router.json` — Minimal 3-node starter template illustrating workflow switching and manifest metadata.
- **Visible Editable Clinical Scenarios (`clinical-scenarios/` & `examples/clinical-scenarios/`):**
  - `cases/01–12*.md` — 12 fictitious clinical vignettes with zero ground-truth leakage inside `.md` files.
  - `scenarios.csv` — Excel/Numbers-editable facit mapping (`expectedIcd10Se`, `expectedTriage`, `requiredKeywords`, `redFlagsKeywords`).
- **Clinical & Document Seed Data (`.dsh-data/`, `.dsh-examples/`, `.dsh-evals/`):**
  - `.dsh-data/icd10_se_subset.json` — 149 Swedish Socialstyrelsen `ICD-10-SE` primary-care and acute-medicine codes (plus `parseIcd10SeTabular` `.tsv`/`.csv` support for scaling to the full ~33,000-code official registry).
  - `.dsh-examples/sv_clinical_guidelines_seed.json` — 12 contrastive clinical reference examples (`N30.0` vs `N10.9`, `G44.2` vs `I60.9`, `J20.9` vs `J18.9`, `I21.9` vs `R07.8`, `I26.9` vs `J44.1`, `I63.9` vs `G45.9`).
  - `.dsh-evals/sv_clinical_diagnos_dev.jsonl` — 8-case JSONL clinical evaluation set (supersetted in `clinical-scenarios/` to 12 cases).
  - `doc_classification_seed.json`, `meeting-examples.json`, and `doc_classification_dev.jsonl` — Document classification & meeting starter banks.
- **Outer Meta-Harness Skill (`skills/meta-harness-optimizer/SKILL.md`):**
  - Guides coding agents to read `.dsh-workflows/*.json` and raw `.dsh-harness-runs/` logs, diagnose root causes, and promote candidate revisions only when empirical multi-trial metrics beat baseline on the Pareto frontier.

---

## Installation into DeepSeek Harness

Node Harness is designed to drop cleanly into any local clone of [`deepseek-harness`](https://github.com/deepseek-ai/deepseek-harness) without touching DeepSeek Harness core packages.

### Prerequisites
- Node.js `^24.22.3 || >=26.13.1`
- `pnpm` (`11.x`)
- A local clone of `deepseek-harness`

### Option 0 — DeepSeek Harness Desktop App (1-Click `.tgz` Bundle)

Want to install Node Harness directly into an already-installed **DeepSeek Harness Desktop** app (macOS / Windows / Linux) without cloning `deepseek-harness`?

1. Download `deepseek-ai-dsh-plugin-node-harness-<version>.tgz` from [GitHub Releases](https://github.com/mrswedish/dsh-plugin-node-harness/releases) (or copy its direct `.tgz` download URL).
2. Open DeepSeek Harness Desktop → **Plugins** → **Install**, and paste either:
   - the direct `https://.../*.tgz` release URL, **or**
   - the absolute local path to the downloaded `.tgz` file.
3. DSH Desktop installs the prebuilt Host + Client bundle (`lib/index.js`, `lib/client.js`, and `lib/standalone-runtime.js`, with `@xyflow/react` and `zod` bundled cleanly and `engines.dsh: ">=0.2.0-alpha.0 <1.0.0"`) and activates `cordis.patch.yml` automatically.

### Option A — One-Command Install Script (Source Monorepo)

```bash
git clone https://github.com/mrswedish/dsh-plugin-node-harness.git
cd dsh-plugin-node-harness
./scripts/install-into-dsh.sh /path/to/deepseek-harness
```

Then build and launch DeepSeek Harness Web UI:

```bash
cd /path/to/deepseek-harness
pnpm install
pnpm run build:artifacts
pnpm run dev:web
```

### Option B — Manual Installation (6 tiny wiring edits)

1. Copy this plugin into `packages/workflow/plugin-node-harness/` inside your `deepseek-harness` clone.
2. *(Optional)* Copy `examples/workflows/*` → `.dsh-workflows/`, `examples/clinical-scenarios/` → `clinical-scenarios/`, `examples/example-banks/*` → `.dsh-examples/`, `examples/evals/*` → `.dsh-evals/`, and `skills/meta-harness-optimizer/` → `.agents/skills/meta-harness-optimizer/`.
3. Add the package to `packages/bundle/web-app/package.json`:
   ```json
   "@deepseek-ai/dsh-plugin-node-harness": "workspace:*"
   ```
4. Enable it in `packages/bundle/web-app/cordis.patch.yml` under `plugins:`:
   ```yaml
   '@deepseek-ai/dsh-plugin-node-harness': {}
   ```
5. Register the workspace path and project references:
   - `tsconfig.base.json` (`compilerOptions.paths`):
     ```json
     "@deepseek-ai/dsh-plugin-node-harness": ["./packages/workflow/plugin-node-harness/src/index.ts"],
     "@deepseek-ai/dsh-plugin-node-harness/client": ["./packages/workflow/plugin-node-harness/src/client/index.ts"]
     ```
   - `tsconfig.host.json` (`references`): `{ "path": "./packages/workflow/plugin-node-harness/tsconfig.host.json" }`
   - `tsconfig.client.json` (`references`): `{ "path": "./packages/workflow/plugin-node-harness/tsconfig.client.json" }`
6. Run `pnpm install && pnpm run build:artifacts && pnpm run dev:web` and click the **Node Harness** icon in the left sidebar.

### Local Models (Ollama / MLX) Tip
- You do **not** need a cloud `DEEPSEEK_API_KEY` to run local workflows — configure your local Ollama OpenAI-compatible provider (e.g. `http://localhost:11434/v1`) in DeepSeek Harness **Settings → Models**.
- For fast multi-trial benchmarks on local reasoning models (such as Gemma 4 on Ollama), expand **Advanced** on `LLM: Model Runner` and set **Thinking / reasoning effort → `Off (no thinking)`** (Node Harness automatically calls Ollama's native `/api/chat` with `think: false`) and optionally set `First-token timeout` (e.g. `90s`).

---

## Testing & Verification

Inside a wired `deepseek-harness` workspace:

```bash
# Run all Node Harness unit & integration tests (DAG engine, gates, document parser, OCR, clinical ICD-10-SE testbed, CSV/JSONL benchmark, standalone exporter)
npx vitest run packages/workflow/plugin-node-harness/tests/

# Build Host + Client + Standalone bundles and Web app
pnpm run build:artifacts

# Run full strict TypeScript aggregate checks
pnpm run build:check
```

---

## License

[MIT](LICENSE)
