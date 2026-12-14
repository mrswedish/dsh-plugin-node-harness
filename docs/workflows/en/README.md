# Reference Workflows Guide (English)

[← Documentation Hub](../../README.md) · [🇸🇪 Svensk version](../sv/README.md) · [Node Reference](../../nodes/en/README.md) · [File Formats](../../file-formats.md)

Node Harness seeds **12 ready-to-run reference workflows** into `.dsh-workflows/` on first launch (and safely upgrades built-in presets on plugin updates without overwriting custom user edits or model overrides).

> **Note on Swedish Clinical Testbed Docs:** The 3 clinical diagnosis workflows (`medgemma2-vs-gemma4-ab.json`, `medgemma2-sv-harness.json`, and `sv-clinical-benchmark-suite.json`) validate against official Swedish **Socialstyrelsen `ICD-10-SE`** codes and Swedish clinical terminology, so their detailed guides are intentionally published in Swedish only: **[Klinisk Testbädd — Översikt (SV)](../sv/klinisk-oversikt.md)**.

---

## General & Meta-Harness Workflows

### 1. `transparent-meeting-summarizer.json` — **Starter Meeting Summarizer**
- **Best for:** Seeing the core "zero black-box" pattern in seconds.
- **Chain:** `input.document` → `context.prompt_builder` → `llm.model_runner` → `gate.format_source_check` → (`pass` / `fail` `output.result_viewer`)
- **What it teaches:** Every required heading (*Syfte & Kontent*, *Fattade beslut*, *Åtgärdspunkter med ansvarig*, *Öppna frågor*) is checked deterministically at **0 LLM tokens**. Missing headings route visibly to the `fail` viewer with a structured error report.

### 2. `simple-assistant-router.json` — **Minimal 3-Node Template**
- **Best for:** Rapid prototyping and testing workflow switching / `manifest.targetModel` mismatch indicators.
- **Chain:** `input.document` → `context.prompt_builder` → `llm.model_runner` → `output.result_viewer`

### 3. `meta-harness-meeting-pipeline.json` — **Self-Repairing Meeting Pipeline**
- **Best for:** Understanding how a deterministic gate pairs with `llm.self_repair` and `gate.hallucination_check`.
- **Chain:** `input.document` → `transform.text_preprocessor` → `context.tfidf_retriever` → `context.prompt_builder` → `llm.model_runner` → `gate.format_source_check` (`fail` → `llm.self_repair` → `flow.branch_merge`) → `gate.hallucination_check` → `eval.deterministic_scorer` → `output.result_viewer`

### 4. `doc-triage-classifier.json` — **Zero-Token Lexical Router + JSON Schema Gate**
- **Best for:** Routing documents before invoking an LLM so small specialized prompts outperform one giant system prompt.
- **Chain:** `input.document` → `router.lexical` (`route_a` / `route_b` / `fallback`) → specialized `context.prompt_builder`s → `flow.branch_merge` → `llm.model_runner` → `gate.schema_landing` → `output.result_viewer`

### 5. `doc-classify-contrastive-baseline.json` — **Label-Primed Contrastive Classifier**
- **Best for:** High-accuracy 4-class + Swedish security-level (`ÖPPEN` / `GUL` / `RÖD`) classification using 0-token contrastive retrieval.
- **Chain:** `input.document` → `context.tfidf_retriever` (`mode: "label_primed_contrastive"`, reading `.dsh-examples/doc_classification_seed.json`) → `context.prompt_builder` → `llm.model_runner` → `gate.schema_landing` (`fail` → `llm.self_repair` → `flow.branch_merge`) → `output.result_viewer`

### 6. `doc-classify-benchmark-suite.json` — **3-Trial Multi-Case Document Benchmark**
- **Best for:** Measuring true end-to-end accuracy across repeated runs instead of eyeballing one prompt output.
- **Target workflow:** `.dsh-workflows/doc-classify-contrastive-baseline.json` against `.dsh-evals/doc_classification_dev.jsonl` (`trialsPerCase: 3`).
- **Outputs:** Inline Markdown scorecard in `output.rich_viewer` + `failedTraces` piped to `meta.trace_analyzer`.

### 7. `doc-classify-hybrid-cascade.json` — **3-Tier Hybrid Cascade (0 LLM Tokens on Clear Cases)**
- **Best for:** Combining local Ollama embeddings with policy rules so routine documents never touch an LLM.
- **Tier 1 (`model.embedding_classifier`):** Local kNN/centroid classification (~20 ms, **0 LLM tokens**).
- **Tier 2 (`router.decision_model`):** Enforces confidence threshold (`minConfidence`), margin (`minMargin`), and high-risk patterns (`RÖD`, Swedish `personnummer`):
  - Clear & safe → `auto_accept` (**0 LLM tokens**) → `gate.schema_landing`
  - Borderline → `escalate_llm` → `context.tfidf_retriever` (`confirm_challenge` w/ `draftLabel`) → `llm.model_runner`
  - High-risk policy trigger → `human_review` → `gate.human_review`

### 8. `embedding-ab-compare.json` — **Local Embedding Head-to-Head (`embeddinggemma-2` vs `bge-m3`)**
- **Best for:** Comparing two local Ollama embedding models at **0 LLM tokens** using `eval.pareto_compare` (accuracy, separation margin, cache speed).

### 9. `llm-model-ab-compare.json` — **Sequential LLM Side-by-Side A/B Compare**
- **Best for:** Running two LLM models (or thinking efforts) sequentially on the exact same input and inspecting pass rates, token cost, and side-by-side output in `flow.ab_compare` + `output.rich_viewer`.

---

## Swedish Clinical Workflows (Swedish Documentation)
- **[Klinisk Testbädd — Översikt (MedGemma 2 vs. Gemma 4)](../sv/klinisk-oversikt.md)**
- [`medgemma2-vs-gemma4-ab.md`](../sv/medgemma2-vs-gemma4-ab.md)
- [`medgemma2-sv-harness.md`](../sv/medgemma2-sv-harness.md)
- [`sv-clinical-benchmark-suite.md`](../sv/sv-clinical-benchmark-suite.md)
