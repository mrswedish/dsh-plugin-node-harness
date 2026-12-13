# Node Harness (`@deepseek-ai/dsh-plugin-node-harness`)

**A ComfyUI-inspired visual node workflow engine and Meta-Harness optimization studio built as a standalone Cordis plugin for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness).**

Design, inspect, debug, and empirically benchmark multi-step AI pipelines directly inside the DeepSeek Harness Web UI — with **zero modifications to DeepSeek Harness core** and **zero black boxes**.

![Contrastive Classification Pipeline on Canvas](docs/images/contrastive-classifier-graph.png)

---

## Inspiration & Background

This plugin was directly inspired by the Hugging Face YouTube video **["Don't Train the Model, Evolve the Harness"](https://www.youtube.com/watch?v=yZS9o1nhwBw)** and the Meta-Harness methodology: instead of fine-tuning opaque model weights, you treat the surrounding *harness* (retrieval, routing, deterministic code gates, structured landing, and empirical multi-trial evaluation) as an inspectable, evolvable artifact backed by raw uncompressed execution traces.

---

## Purpose & Vision

Production AI pipelines rarely fail because a single prompt is slightly imperfect — they fail because prompt assembly, retrieval, routing, formatting, and validation are hidden inside opaque scripts where nobody can see *what* entered a model, *why* a gate tripped, or *whether* a change actually improved accuracy across repeated trials.

**Node Harness** combines two ideas into one transparent visual workspace:

1. **ComfyUI-style Visual Transparency:** Build declarative DAG workflows with color-coded typed ports (`TEXT`, `DOCUMENT`, `PROMPT`, `JSON`, `VALIDATION`, `METRICS`, `ANY`), conditional `pass` / `fail` branching, live streaming (`Thinking…` / `Generating…` + active red border + 30s stall watchdog), resizable nodes, and a side-by-side **Trace Inspector** showing exact inputs, composed prompts, raw model output, reasoning traces, and gate diagnostics for every single node.
2. **Meta-Harness Engineering & Empirical Optimization:** Separate **portable 0-token deterministic code** (cleaning, lexical routing, TF-IDF & contrastive retrieval, JSON schema landing, grounding/hallucination checks) from **model-specific prompts & parameters** (tracked per workflow in `manifest.targetModel`). Every run writes complete, uncompressed trace folders to `.dsh-harness-runs/`, enabling end-to-end multi-trial ground-truth benchmarking (`allPassRate`, `pooledCriterionPassRate`, token cost, P95 latency) and systematic iterative refinement.

---

## Key Highlights

- **100% Standalone Cordis Plugin:** Mounts cleanly into DeepSeek Harness via `sidebar.panellist`, the `main` workspace slot, `ctx.connection.rpc`, and `ctx.llm` — zero edits to `packages/core`, `packages/llm`, `packages/session`, or `apps/`.
- **28 Built-in Nodes across 7 Categories:** Covering input (including multi-format + folder batch + scanned-PDF OCR), preprocessing, PII redaction & local restoration, per-file folder batch loops, class-aware/contrastive TF-IDF & Hybrid Embedding retrieval, zero-LLM embedding kNN classification, deterministic policy & confidence escalation, lexical routing, map-reduce chunking, LLM execution, guided self-repair, deterministic format/schema/grounding gates, human-in-the-loop review, self-updating few-shot harvesting, multi-trial end-to-end workflow benchmarking, model/embedding Pareto comparison, trace analysis, and inline rich previewing.
- **3-Tier Hybrid Cascade (Embeddings + Decision Model + LLM):** Combine local Ollama embeddings (`embeddinggemma-2:latest`, `bge-m3`, etc. with `sha256` disk cache), zero-LLM kNN/centroid classification (`model.embedding_classifier`), and deterministic policy/confidence escalation (`router.decision_model`) so clear cases resolve in ~20 ms at **0 LLM tokens** while ambiguous or high-risk (`RÖD` / personal-ID) cases automatically escalate to `confirm_challenge` + LLM + Schema Gate or Human Review.
- **Class-Aware & Contrastive Zero-Token Retrieval:** Both `context.tfidf_retriever` and `context.embedding_retriever` (Hybrid RRF) support three modes — `top_k`, `label_primed_contrastive` (*Label Primer + 1-per-class Coverage Block + Query-Anchored Contrastive Boundary Pairs*), and `confirm_challenge` (*Draft Verification with Confirmers vs. Challengers*).
- **End-to-End Multi-Trial Workflow Benchmark & Model Comparator:** `eval.workflow_benchmark` executes any saved `.dsh-workflows/*.json` graph in full across `N` trials per ground-truth case (default `3`, with strict cycle/recursion guards), while `eval.pareto_compare` benchmarks two embedding models (0 LLM tokens) or two full workflows/LLMs head-to-head on accuracy, margin, 0-LLM bypass rate, tokens, and latency.
- **Workflow Manifest & Model-Mismatch Indicator:** Every saved `.dsh-workflows/*.json` declares `optimizedForModel`, `compatibleFamilies`, and `optimizationNotes`, displaying a clear non-blocking warning badge whenever the active DSH model differs from the workflow's target model.
- **Workspace File & Folder Picker + Multi-Format Document & Scanned-PDF OCR Reader (0 extra deps):** Pick input files, input folders (batch read), example banks, datasets, or output save paths directly from an in-app workspace file/folder browser modal. Built-in zero-dependency parsing extracts clean text from **`.docx`**, **`.pptx`**, **`.xlsx`**, **`.pdf`** (with automatic local `pdftoppm` + `tesseract` OCR fallback for scanned image-only PDFs), **`.png`/`.jpg`/`.webp`/`.tiff`** (local OCR), **`.csv`**, **`.tsv`**, **`.vtt`**, **`.srt`**, **`.html`**, **`.xml`**, **`.rtf`**, **`.json`**, **`.jsonl`**, **`.yaml`**, **`.md`**, and **`.txt`**.
- **Multilingual UI (`EN | SV`), Undo/Redo, Inline Rename & Run-to-Run Diff:** Switch UI language between English and Swedish, undo/redo graph edits (`Cmd+Z` / `Cmd+Shift+Z` + toolbar buttons), double-click any node title to rename it inline, compare any two runs side-by-side in the Trace Inspector's **Diff** tab (latency/token/metric deltas, per-node status changes, and line-by-line output diff), drag wire ends to reconnect or drop on empty canvas to disconnect, delete nodes reliably, and navigate with a live category-colored MiniMap.
- **1-Click Export Standalone Module (CLI + REST API + Library, 0 npm deps):** Click **Export module** in the toolbar to compile any winning workflow + its referenced `.dsh-examples/` / sub-workflows into a portable Node.js ≥ 22 folder (`runtime.mjs`, `index.mjs`, `cli.mjs`, `server.mjs` with built-in browser test UI, `workflow.json`, `assets/`, `README.md`) that runs anywhere completely outside DeepSeek Harness with **zero `npm install`**.
- **First-Class Local Model Support (Ollama / MLX):** Includes native Ollama `/api/chat` `think: false` handling when `Thinking: Off` is selected on an Ollama route, plus a 1-second live elapsed timer, 30-second stall warning banner, and optional per-node `firstTokenTimeoutSec`.

---

## Screenshots

### 1. Live Execution & Reasoning Transparency
Watch the active node pulse in real time as it streams reasoning (`Thinking…`) and response tokens (`Generating…`), with full prompt/output inspection in the Trace Inspector.

![Live Thinking and Active Red Border](docs/images/live-thinking-red-border.png)

### 2. End-to-End 3-Trial Meta-Harness Benchmark Suite
Evaluate a full saved workflow graph across repeated trials against a `.jsonl` ground-truth dataset, render the Markdown scorecard inline with `Output: Rich Preview Viewer`, and pipe `failedTraces` directly into `Meta: Trace Analyzer & Proposer`.

![3-Trial Benchmark Suite on Canvas](docs/images/benchmark-suite-canvas.png)

### 3. Deterministic Routing, Schema Landing & Eval Metrics
Zero-token `Lexical Router` branches documents to specialized prompts, validates structured JSON via `Gate: JSON Schema / Landing`, and logs scalar metrics into `eval_metrics.json`.

![Completed Triage Pipeline with Eval Metrics](docs/images/completed-triage-eval-metrics.png)

### 4. Meta-Harness Pipeline with Grounding Gate & Guided Self-Repair
Combine `Text Preprocessor`, `TF-IDF Few-Shot Retriever`, `Format Gate`, `Hallucination / Grounding Gate`, `Guided Self-Repair`, `Branch Merge`, and `Deterministic Scorer`.

![Meta-Harness Meeting Pipeline](docs/images/meta-harness-meeting-pipeline.png)

### 5. Searchable 22-Node Palette
Right-click anywhere on the canvas or click **+ Add node** to browse all 22 typed nodes grouped by category.

| Routing, Gates & Core Nodes | Eval, Learning Loop & Benchmark Nodes |
| :---: | :---: |
| ![Node Palette Categories](docs/images/node-palette-meta-harness.png) | ![Eval and Meta-Harness Nodes](docs/images/node-palette-eval-benchmark.png) |

---

## Architecture

```mermaid
flowchart LR
  subgraph Client["Browser Client (React 19 + @xyflow/react)"]
    Canvas["Visual DAG Canvas\n(22 Typed Nodes, Resizable Cards)"]
    Inspector["Trace Inspector\n(Live Stream, Prompts, Metrics, Manifest)"]
    Library["Workflow Library\n(Load / Save / Import / Export / Runs)"]
  end

  subgraph Host["Host Cordis Service (ctx.nodeHarness)"]
    RPC["Authenticated RPC Channel\n(/node-harness)"]
    Engine["DAG Workflow Engine\n(Topological + Conditional pass/fail\n+ Sub-Workflow Recursion Guard)"]
    Registry["Typed Node Registry\n(22 NodeDefinitions)"]
    Storage["Workspace-Contained Storage"]
  end

  subgraph DSH["DeepSeek Harness Runtime"]
    LLM["ctx.llm.stream()\n(+ Ollama native think:false + 30s Watchdog)"]
    Model["ctx.agentDefaultModel"]
  end

  subgraph Disk["Uncompressed Meta-Harness Workspace Artifacts"]
    WF[".dsh-workflows/*.json"]
    Runs[".dsh-harness-runs/{slug}/{run_id}/\n(workflow.snapshot.json, run_summary.json,\neval_metrics.json, traces/*.json)"]
    Banks[".dsh-examples/*.json & .dsh-evals/*.jsonl"]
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

Every single run (including every trial executed by `eval.workflow_benchmark`) writes a self-contained, human- and agent-readable directory inside your active workspace:

```text
.dsh-harness-runs/<workflow_slug>/<YYYYMMDD-HHMMSSZ_hex>/
├── workflow.snapshot.json   # Exact graph, manifest, and active model at run time
├── run_summary.json         # Status, latency, token totals, saved files, failed nodes
├── eval_metrics.json        # Aggregated scalar Meta-Harness metrics (when present)
└── traces/
    ├── 01_input-doc_input-document.json
    ├── 02_contrastive-retriever_context-tfidf-retriever.json
    ├── 03_prompt-classifier_context-prompt-builder.json
    └── ...
```

---

## Complete Node Catalog (28 Nodes)

| # | Category | Node Type | Cost | Purpose |
|---:|---|---|---|---|
| 1 | Input | `input.document` | 0 tokens | Loads inline text, a local workspace file (`.docx`, `.pptx`, `.xlsx`, `.pdf` incl. scanned-PDF OCR, images `.png`/`.jpg` OCR, `.csv`, `.tsv`, `.vtt`, `.srt`, `.html`, `.xml`, `.rtf`, `.json`, `.jsonl`, `.yaml`, `.md`, `.txt`), or a whole workspace folder (`sourceMode: "folder"`), emitting `document`, `text`, and `files` (JSON array). |
| 2 | Prompt & Context | `transform.text_preprocessor` | 0 tokens | Strips timestamps, collapses whitespace, truncates safely, or splits long transcripts into overlapping chunks. |
| 3 | Prompt & Context | `context.tfidf_retriever` | 0 tokens | Deterministic TF-IDF retrieval in 3 modes: `top_k`, `label_primed_contrastive` (Label Primer + Coverage + Contrastive Pairs), and `confirm_challenge` (Draft Verification). |
| 4 | Prompt & Context | `context.embedding_retriever` | Local Embed | Hybrid Dense Embedding (Ollama `/api/embed` + `sha256` cache) + TF-IDF retriever (RRF / weighted cosine) supporting all 3 modes with automatic TF-IDF fallback. |
| 5 | Prompt & Context | `context.prompt_builder` | 0 tokens | Composes `system` + `user` prompts with `{{source}}`, `{{guidelines}}`, `{{sections}}`, `{{metadata}}`, and `{{extra}}`. |
| 6 | Routing & Flow | `router.lexical` | 0 tokens | Routes documents deterministically to `route_a`, `route_b`, `route_c`, or `fallback` via keyword/regex rules. |
| 7 | Routing & Flow | `model.embedding_classifier` | Local Embed (0 LLM) | Zero-LLM prototype/kNN classifier (~20 ms) emitting `predictedLabel`, calibrated `confidence`, `margin` (`top1 - top2`), nearest neighbors, and `draftLabel`. |
| 8 | Routing & Flow | `router.decision_model` | 0 tokens | Deterministic policy & confidence escalation engine (regex rules + confidence/margin thresholds) routing to `auto_accept` (0 LLM tokens), `escalate_llm`, or `human_review`. |
| 9 | Routing & Flow | `flow.branch_merge` | 0 tokens | Rejoins conditional or `pass`/repair branches (`first_active`, `combine_text`, or `combine_json`). |
| 10 | Routing & Flow | `flow.for_each_file` | Sub-DAG | Per-file folder batch loop: executes any saved `.dsh-workflows/*.json` graph independently for every file in `files` and compiles a Markdown report, RFC-4180 CSV table (with optional auto-save), and JSON array. |
| 11 | Routing & Flow | `flow.map_reduce_chunks` | LLM | Processes long chunked documents in map passes and synthesizes one reduced output. |
| 12 | LLM | `llm.model_runner` | LLM | Invokes DeepSeek Harness `ctx.llm` with per-node model override, temperature, `maxTokens`, `reasoningEffort`, stop sequences, 30s stall warning, and optional `firstTokenTimeoutSec`. |
| 13 | LLM | `llm.self_repair` | LLM | Triggered on a gate's `fail` port; receives exact validation/grounding errors + source doc to perform targeted single-pass repair. |
| 14 | Gates & Code | `gate.format_source_check` | 0 tokens | Repairs Markdown fences, checks required headings (supports `\|` heading aliases) and keywords, routes to `pass` or `fail`. |
| 15 | Gates & Code | `gate.schema_landing` | 0 tokens | Extracts JSON from prose/fences, fixes trailing commas, validates required fields/types/enums, routes to `pass` or `fail`. |
| 16 | Gates & Code | `gate.hallucination_check` | 0 tokens | Deterministic grounding check comparing numbers, dates, capitalized entities, and quoted spans against the source document. |
| 17 | Gates & Code | `gate.pii_redactor` | 0 tokens | Privacy redactor & local restorer: masks Swedish `personnummer`, emails, phone numbers, IBAN/Bankgiro/PlusGiro accounts, and custom regex rules before cloud LLM calls — with optional local restore or strict blocking. |
| 18 | Gates & Code | `gate.human_review` | 0 tokens | Human-in-the-loop approval gate (`pending_review` / `approved` / `rejected`) with editable reviewer notes. |
| 19 | Eval & Meta-Harness | `eval.deterministic_scorer` | 0 tokens | Aggregates gate reports, keyword coverage, and length bounds into a reproducible `overallScore`. |
| 20 | Eval & Meta-Harness | `eval.llm_judge` | LLM | Scores output on 1–5 rubrics (faithfulness, completeness, clarity) with structured JSON rationale. |
| 21 | Eval & Meta-Harness | `eval.dataset_batch_runner` | LLM | Runs a prompt template across a `.json`/`.jsonl` suite and computes term-based pass rate and token cost. |
| 22 | Eval & Meta-Harness | `eval.workflow_benchmark` | Sub-DAG + 0-token scoring | Runs an **entire saved `.dsh-workflows/*.json` graph end-to-end** in `N` trials/case (default `3`) against ground-truth `expected` fields; outputs `allPassRate`, `pooledCriterionPassRate`, Pareto stats, Markdown report, and `failedTraces`. |
| 23 | Eval & Meta-Harness | `eval.pareto_compare` | Embed / Sub-DAG | Compares 2 embedding models (e.g. `embeddinggemma-2:latest` vs `bge-m3` at 0 LLM tokens) or 2 workflows/LLMs head-to-head on accuracy, margin, 0-LLM bypass %, tokens, and latency. |
| 24 | Eval & Meta-Harness | `flow.ab_compare` | LLM | Side-by-side A/B model or prompt comparison reporting gate pass, term coverage, and winning text. |
| 25 | Eval & Meta-Harness | `memory.example_harvester` | 0 tokens | Self-updating few-shot learning loop: extracts class `label` (via port or `labelJsonPath`) and saves deduplicated (`sha256`) high-scoring examples into `.dsh-examples/*.json`. |
| 26 | Eval & Meta-Harness | `meta.trace_analyzer` | LLM | Inspects recent `.dsh-harness-runs/` logs or `failedTraces` from `eval.workflow_benchmark` to diagnose recurring errors and propose concrete prompt/gate improvements. |
| 27 | Output | `output.result_viewer` | 0 tokens | Delivers final output, formats validation error reports, and optionally saves the artifact to a workspace file. |
| 28 | Output | `output.rich_viewer` | 0 tokens | Renders formatted Markdown (tables, headings, code), pretty JSON, or images directly inside the canvas node card. |

---

## Included Reference Workflows & Datasets

When bootstrapped in any workspace, Node Harness non-destructively seeds ready-to-run workflows, labeled examples, and ground-truth dev datasets (also browsable under [`examples/`](examples/)):

- **Workflows (`examples/workflows/` — 9 ready-to-run graphs):**
  - `embedding-ab-compare.json` — Head-to-head 0-LLM-token benchmark comparing `embeddinggemma-2:latest` vs `bge-m3` on the Swedish dev suite.
  - `llm-model-ab-compare.json` — Side-by-side sequential A/B comparison of two LLM models (or thinking modes) on the exact same prompt & JSON Schema Gate.
  - `doc-classify-hybrid-cascade.json` — Full 3-tier cascade: Embedding kNN → Deterministic Policy & Confidence Escalation → Auto-Accept (0 LLM tokens) / Confirm-Challenge LLM / Human Review.
  - `doc-classify-contrastive-baseline.json` — Swedish 4-class + security-level (`ÖPPEN`/`GUL`/`RÖD`) classifier using `label_primed_contrastive` retrieval + `gate.schema_landing` + `llm.self_repair`.
  - `doc-classify-benchmark-suite.json` — Ready-to-click 3-trial Meta-Harness benchmark evaluating `doc-classify-contrastive-baseline.json` against `doc_classification_dev.jsonl` and piping `failedTraces` into `meta.trace_analyzer`.
  - `transparent-meeting-summarizer.json` — Clean 5-node starter workflow for grounded meeting summaries.
  - `meta-harness-meeting-pipeline.json` — Full pipeline with preprocessor, TF-IDF few-shot, Format Gate, Hallucination Gate, Guided Self-Repair, Branch Merge, and Deterministic Scorer.
  - `doc-triage-classifier.json` — Zero-token `Lexical Router` → specialized JSON prompts → `Branch Merge` → `Schema Landing Gate`.
  - `simple-assistant-router.json` — Minimal 3-node starter template illustrating workflow switching and manifest metadata.
- **Example Banks (`examples/example-banks/`):**
  - `doc_classification_seed.json` — 12 labeled Swedish documents across 4 classes with deliberate boundary pairs (e.g. *individual employment contract* vs. *vendor DPA*, *APT meeting mentioning an IT outage* vs. *IT security incident*).
  - `meeting-examples.json` — Reference meeting summary examples for `top_k` TF-IDF retrieval.
- **Evaluation Suite (`examples/evals/`):**
  - `doc_classification_dev.jsonl` — 7 tricky ground-truth classification cases with `metadata.currentPath` and deterministic `expected` objects.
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
3. DSH Desktop installs the prebuilt Host + Client bundle (`lib/index.js` + `lib/client.js`, with `@xyflow/react` bundled inside and `engines.dsh: ">=0.2.0-alpha.0 <1.0.0"`) and activates `cordis.patch.yml` automatically.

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
2. *(Optional)* Copy `examples/workflows/*` → `.dsh-workflows/`, `examples/example-banks/*` → `.dsh-examples/`, `examples/evals/*` → `.dsh-evals/`, and `skills/meta-harness-optimizer/` → `.agents/skills/meta-harness-optimizer/`.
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
- For fast multi-trial classification benchmarks on local reasoning models (such as Gemma 4 on Ollama), expand **Advanced** on `LLM: Model Runner` and set **Thinking / reasoning effort → `Off (no thinking)`** (Node Harness automatically calls Ollama's native `/api/chat` with `think: false`) and optionally set `First-token timeout` (e.g. `90s`).

---

## Testing & Verification

Inside a wired `deepseek-harness` workspace:

```bash
# Run all Node Harness unit & integration tests (DAG engine, gates, multi-format document parser, contrastive TF-IDF, hybrid embeddings, 3-trial benchmark)
npx vitest run packages/workflow/plugin-node-harness/tests/

# Build Host + Client bundles and Web app
pnpm run build:artifacts

# Run full strict TypeScript aggregate checks
pnpm run build:check
```

---

## License

[MIT](LICENSE)
