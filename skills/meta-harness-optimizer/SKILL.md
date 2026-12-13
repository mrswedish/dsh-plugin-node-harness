---
name: meta-harness-optimizer
description: Outer Meta-Harness optimization loop for @deepseek-ai/dsh-plugin-node-harness workflows. Reads .dsh-workflows/*.json and raw uncompressed logs in .dsh-harness-runs/ to diagnose gate/grounding failures, propose targeted prompt or gate edits, and compare trials objectively.
---

# Meta-Harness Optimizer Loop

Use this skill when optimizing a visual workflow created in **Node Harness** (`.dsh-workflows/<slug>.json`) using empirical evidence from its uncompressed execution logs in `.dsh-harness-runs/<slug>/`.

## Core Meta-Harness Principle

1. **Preserve deterministic code steps across models:** Keep cleaners (`transform.text_preprocessor`), routers (`router.lexical`), TF-IDF retrievers (`context.tfidf_retriever` in `top_k`, `label_primed_contrastive`, or `confirm_challenge` mode), and deterministic gates (`gate.format_source_check`, `gate.schema_landing`, `gate.hallucination_check`) portable and zero-token.
2. **Tune model-specific prompts & parameters per target model:** Record model-specific findings in `manifest.targetModel.optimizedForModel`, `compatibleFamilies`, and `optimizationNotes`.
3. **Never overwrite a baseline blindly:** Save candidate revisions as `.dsh-workflows/<slug>-v<next>.json` (or bump `manifest.version`) and verify improvements against `eval_metrics.json`.

## Procedure

1. **Inspect the workflow graph:** Read `.dsh-workflows/<slug>.json` to understand nodes, edges, required sections/schemas, and `manifest.targetModel`.
2. **Read raw run traces:** Inspect the latest runs under `.dsh-harness-runs/<slug>/<run_id>/`:
   - `run_summary.json` (status, duration, token usage, aggregated `metrics`, `failedNodes`)
   - `eval_metrics.json` (if present: `overallScore`, `groundingScore`, `schemaPassed`, `judgeAverage`, `batchPassRate`, `benchmarkAllPassRate`, `benchmarkPooledCriterionPassRate`)
   - `traces/*.json` (exact `composedPrompt`, `rawModelResponse`, `reasoning`, `validationErrors`, `notes`)
3. **Diagnose root causes:**
   - **High latency / token burn:** Check `reasoning` character length vs `rawModelResponse`; consider `reasoningEffort: "off"` or `"low"`, or adding `transform.text_preprocessor` + `flow.map_reduce_chunks` for long transcripts.
   - **Format / schema drift:** Tighten `Prompt Builder` format instructions, add heading aliases (`A | B`), or attach `llm.self_repair` + `flow.branch_merge` on the gate's `fail` port.
   - **Hallucinations / low groundingScore:** Inspect `unsupportedItems` in `gate.hallucination_check` trace, add stricter negative constraints in `systemPrompt`, and feed high-scoring verified runs into `.dsh-examples/` via `memory.example_harvester`.
   - **Class boundary confusion:** Switch `context.tfidf_retriever` to `label_primed_contrastive` (Label Primer + 1-per-class Coverage + Contrastive Pairs) or add a two-step Draft Verification pass using `confirm_challenge`, and harvest labeled ground-truth examples via `memory.example_harvester` (`labelJsonPath`).
4. **Propose & benchmark:** Write the candidate workflow JSON, run full-graph multi-trial evaluation via `eval.workflow_benchmark` (default 3 trials/case against `.dsh-evals/*.jsonl` ground truth), feed `failedTraces` into `meta.trace_analyzer`, and promote only when `allPassRate` / `pooledCriterionPassRate` exceeds `minPromotionDelta` on the Pareto frontier.
