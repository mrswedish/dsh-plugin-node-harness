# Exempelflöden & Arbetsflöden (Svenska)

[← Dokumentationsnav](../../README.md) · [🇬🇧 English guide](../en/README.md) · [Nodreferens (SV)](../../nodes/sv/README.md) · [Filformat & JSON](../../file-formats.sv.md)

Node Harness lägger automatiskt in **12 färdiga referensflöden** i `.dsh-workflows/` vid uppstart (och uppgraderar officiella mallar varsamt vid ny pluginversion utan att skriva över dina egna flöden eller modellval).

---

## Kliniska flöden (Svensk diagnossättning — MedGemma 2 vs. Gemma 4)

Dessa tre flöden bildar en komplett, fiktiv svensk testbädd mot **Socialstyrelsens `ICD-10-SE`**. Börja gärna med översikten nedan!

- **[Klinisk Testbädd — Översikt & Vanliga frågor](./klinisk-oversikt.md)** *(inklusive hur du skalar upp från 149 till ~33 000 koder)*
- **[1. `medgemma2-vs-gemma4-ab.json`](./medgemma2-vs-gemma4-ab.md)** — Interaktiv A/B-jämförelse på vårdspråk med blind granskning och utskriftsvänligt HTML-blad.
- **[2. `medgemma2-sv-harness.json`](./medgemma2-sv-harness.md)** — Den fulla svenska Uplift-kedjan (terminologibrygga, kontrastiv hämtning, `ICD-10-SE`-gate + självreparation).
- **[3. `sv-clinical-benchmark-suite.json`](./sv-clinical-benchmark-suite.md)** — 1-klicks 12-fallsbenchmark direkt mot `clinical-scenarios/scenarios.csv`.

---

## Generella & Meta-Harness-flöden (Övriga 9 flöden)

| Fil i `.dsh-workflows/` | Vad flödet demonstrerar | Nyckelnoder |
|---|---|---|
| `transparent-meeting-summarizer.json` | Ren 5-noders startmall för källtrogna mötessammanfattningar. | `input.document` → `context.prompt_builder` → `llm.model_runner` → `gate.format_source_check` → `output.result_viewer` |
| `simple-assistant-router.json` | Minimal 3-nodersmall för att snabbt testa byten mellan flöden och `manifest.targetModel`. | `input.document`, `context.prompt_builder`, `llm.model_runner` |
| `meta-harness-meeting-pipeline.json` | Full möteskedja med städning, TF-IDF-exempel, självreparation på misslyckad gate och hallucineringskontroll. | `transform.text_preprocessor`, `context.tfidf_retriever`, `gate.format_source_check`, `llm.self_repair`, `gate.hallucination_check`, `eval.deterministic_scorer` |
| `doc-triage-classifier.json` | 0-token nyckelordsrouter till specialiserade promptar och strikt JSON-schema-gate. | `router.lexical`, `flow.branch_merge`, `gate.schema_landing` |
| `doc-classify-contrastive-baseline.json` | Svensk 4-klass + säkerhetsklass (`ÖPPEN`/`GUL`/`RÖD`) med `label_primed_contrastive`-hämtning och självreparation. | `context.tfidf_retriever` (`label_primed_contrastive`), `gate.schema_landing`, `llm.self_repair` |
| `doc-classify-benchmark-suite.json` | 3-trial end-to-end-benchmark av `doc-classify-contrastive-baseline.json` mot `doc_classification_dev.jsonl`. | `eval.workflow_benchmark`, `output.rich_viewer`, `meta.trace_analyzer` |
| `doc-classify-hybrid-cascade.json` | 3-stegs hybridkaskad: Embedding kNN (0 LLM-tokens) → Policy-/konfidensrouter → Auto-accept / Confirm-Challenge LLM / Mänsklig granskning. | `model.embedding_classifier`, `router.decision_model`, `context.tfidf_retriever` (`confirm_challenge`), `gate.human_review` |
| `embedding-ab-compare.json` | Jämför två lokala Ollama-embeddingmodeller (`embeddinggemma-2` vs `bge-m3`) på 0 LLM-tokens. | `eval.pareto_compare`, `output.rich_viewer` |
| `llm-model-ab-compare.json` | Sekventiell A/B-jämförelse av två LLM-modeller (eller två `Thinking`-nivåer) på identisk prompt. | `llm.model_runner` × 2, `flow.ab_compare`, `output.rich_viewer` |
