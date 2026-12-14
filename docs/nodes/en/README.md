# Node Reference — All 31 Nodes (English)

[🇸🇪 Byt till svenska](./../sv/README.md) · [← Documentation Hub](../../README.md) · [File Formats & JSON Guide](../../file-formats.md) · [Workflow Guides](../../workflows/en/README.md)

---

## [Input Nodes — 1 nodes](./input.md)

| Node Type | Title | In | Out | Settings | Summary |
|---|---|---:|---:|---:|---|
| `input.document` | **Input: Text / Document Source** | 0 | 3 | 6 | Reads inline text, a multi-format file (.docx, .pdf, .xlsx, .pptx, .csv, .vtt, .srt, .html, .md, .txt, .json...), or a workspace folder. |

## [Prompt & Context Nodes — 5 nodes](./prompt-context.md)

| Node Type | Title | In | Out | Settings | Summary |
|---|---|---:|---:|---:|---|
| `transform.text_preprocessor` | **Transform: Text Cleaner & Chunker** | 2 | 3 | 5 | Zero-token cleaner that strips timestamps, normalizes whitespace, or chunks long text. |
| `transform.clinical_sv_bridge` | **Transform: Clinical SV Terminology Bridge** | 2 | 4 | 4 | 0-token bridge disambiguating Swedish clinical abbreviations (AF, HF, AT, BT, POX, u.a.) and SI units (mmol/L, g/L, µmol/L) without altering verbatim source tokens. |
| `context.tfidf_retriever` | **Context: TF-IDF Few-Shot Retriever** | 3 | 4 | 11 | Zero-token TF-IDF retrieval in top_k, label_primed_contrastive, or confirm_challenge mode. |
| `context.embedding_retriever` | **Context: Hybrid Embedding + TF-IDF Retriever** | 3 | 4 | 14 | Fuses local dense embeddings (Ollama /api/embed + cache) with TF-IDF via RRF or weighted cosine. |
| `context.prompt_builder` | **Context: Prompt & Structure Builder** | 3 | 2 | 5 | Composes system and user prompts with {{source}}, {{guidelines}}, {{sections}}, {{metadata}}, and {{extra}}. |

## [Routing & Flow Nodes — 6 nodes](./routing-flow.md)

| Node Type | Title | In | Out | Settings | Summary |
|---|---|---:|---:|---:|---|
| `router.lexical` | **Router: Lexical / Keyword Router** | 2 | 5 | 8 | Zero-token deterministic router activating route_a, route_b, route_c, or fallback. |
| `model.embedding_classifier` | **Model: Embedding kNN Classifier** | 2 | 4 | 7 | Zero-LLM prototype/kNN classifier (~20ms) returning predictedLabel, confidence, margin, and draftLabel. |
| `router.decision_model` | **Decision: Policy & Confidence Escalation** | 2 | 8 | 6 | Zero-token policy & confidence gate routing to auto_accept (0 LLM tokens), escalate_llm, or human_review. |
| `flow.branch_merge` | **Flow: Branch Merge** | 4 | 2 | 2 | Rejoins conditional or pass/repair branches into one clean downstream output. |
| `flow.for_each_file` | **Flow: For-Each File (Folder Batch)** | 2 | 5 | 5 | Runs a saved workflow once per file from a workspace folder and compiles Markdown, CSV, and JSON results. |
| `flow.map_reduce_chunks` | **Flow: Map-Reduce Chunks** | 2 | 2 | 5 | Processes chunked long documents in map passes and synthesizes one reduced output. |

## [LLM Nodes — 2 nodes](./llm.md)

| Node Type | Title | In | Out | Settings | Summary |
|---|---|---:|---:|---:|---|
| `llm.model_runner` | **LLM: Model Runner** | 2 | 2 | 7 | Runs the composed prompt through DeepSeek Harness LLM runtime with per-node model/thinking controls. |
| `llm.self_repair` | **LLM: Guided Gate-Repair** | 3 | 2 | 6 | Triggered on a gate fail branch; fixes exact validation or grounding errors in one pass. |

## [Gates & Code Nodes — 6 nodes](./gates-code.md)

| Node Type | Title | In | Out | Settings | Summary |
|---|---|---:|---:|---:|---|
| `gate.format_source_check` | **Gate: Deterministic Format & Source Check** | 3 | 3 | 6 | Zero-token Markdown fence repair, heading check (supports \| aliases), and keyword check. |
| `gate.schema_landing` | **Gate: JSON Schema / Landing** | 2 | 5 | 5 | Zero-token JSON extraction, syntax repair, and strict required-field/type/enum validation. |
| `gate.icd10_se_validator` | **Gate: ICD-10-SE & Clinical Safety Check** | 2 | 5 | 5 | 0-token Swedish clinical gate validating ICD-10-SE codes (catching US ICD-10-CM drift), Swedish prose, >=2 differentials, redFlags, and triageLevel. |
| `gate.hallucination_check` | **Gate: Hallucination / Grounding Check** | 2 | 4 | 6 | Zero-token check verifying numbers, dates, capitalized entities, and quotes against source text. |
| `gate.pii_redactor` | **Gate: PII Redactor & Restorer** | 3 | 6 | 8 | Zero-token scrubber masking Swedish personnummer, emails, phones, and bank/IBAN accounts before cloud LLMs — with local restore. |
| `gate.human_review` | **Gate: Human Review Checkpoint** | 2 | 2 | 5 | Human-in-the-loop approval checkpoint with editable reviewer notes. |

## [Eval & Meta-Harness Nodes — 9 nodes](./eval-meta.md)

| Node Type | Title | In | Out | Settings | Summary |
|---|---|---:|---:|---:|---|
| `eval.deterministic_scorer` | **Eval: Deterministic Scorer** | 4 | 2 | 4 | Zero-token Meta-Harness scorecard aggregating gate reports, keyword coverage, and length bounds. |
| `eval.llm_judge` | **Eval: LLM Judge** | 2 | 3 | 5 | Scores output on 1–5 rubrics (faithfulness, completeness, clarity) with structured JSON rationale. |
| `eval.dataset_batch_runner` | **Eval: Multi-Trial Dataset Runner** | 1 | 3 | 6 | Runs a prompt template across a .json/.jsonl suite and computes aggregate pass rate and latency. |
| `eval.workflow_benchmark` | **Eval: Workflow Multi-Trial Benchmark** | 2 | 4 | 12 | Runs a full saved workflow graph end-to-end across N trials/case against ground-truth expected fields. |
| `eval.pareto_compare` | **Eval: Model & Workflow Pareto Comparator** | 1 | 4 | 12 | Compares 2 embedding models (0 LLM tokens) or 2 workflows/LLMs head-to-head on accuracy, margin, and cost. |
| `flow.ab_compare` | **Eval: A/B Comparator** | 4 | 4 | 3 | Compares Variant A vs Variant B side-by-side on gate pass, term coverage, and length. |
| `eval.clinical_ab_report` | **Eval: Clinical A/B Reviewer (SV)** | 6 | 4 | 8 | 0-token clinician-readable Swedish side-by-side comparison card (diagnosis, Socialstyrelsen ICD-10-SE text, triage, red flags, blind review, printable HTML report). |
| `memory.example_harvester` | **Memory: Few-Shot Harvester** | 4 | 3 | 6 | Zero-token self-updating learning loop saving deduplicated (sha256) labeled examples to .dsh-examples/. |
| `meta.trace_analyzer` | **Meta: Trace Analyzer & Proposer** | 2 | 3 | 5 | Inspects recent .dsh-harness-runs/ or failedTraces and proposes concrete prompt/gate improvements. |

## [Output Nodes — 2 nodes](./output.md)

| Node Type | Title | In | Out | Settings | Summary |
|---|---|---:|---:|---:|---|
| `output.result_viewer` | **Output: Result Viewer & File Saver** | 3 | 1 | 3 | Delivers final output or validation failure reports and optionally writes to a workspace file. |
| `output.rich_viewer` | **Output: Rich Preview Viewer** | 3 | 1 | 2 | Renders formatted Markdown, pretty JSON, or images directly inside the canvas node card. |
