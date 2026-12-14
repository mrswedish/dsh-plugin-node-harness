# Nodreferens — Alla 31 Noder (Svenska)

[🇬🇧 Switch to English](./../en/README.md) · [← Dokumentationsnav](../../README.md) · [Filformat & JSON-guide](../../file-formats.sv.md) · [Exempelflöden](../../workflows/sv/README.md)

---

## [Indata-noder (Indata) — 1 noder](./input.md)

| Nod-ID | Titel | In | Ut | Inställningar | Sammanfattning |
|---|---|---:|---:|---:|---|
| `input.document` | **Indata: Text / Dokumentkälla** | 0 | 3 | 6 | Läser inklistrad text, fil (.docx, .pdf, .xlsx, .pptx, .csv, .vtt, .srt, .html, .md, .txt, .json…) eller en hel mapp i workspace. |

## [Prompt & Kontext-noder (Prompt & Kontext) — 5 noder](./prompt-context.md)

| Nod-ID | Titel | In | Ut | Inställningar | Sammanfattning |
|---|---|---:|---:|---:|---|
| `transform.text_preprocessor` | **Städare & Chunkare (0 tokens)** | 2 | 3 | 5 | Deterministisk textstädning: tar bort tidsstämplar, normaliserar blanksteg eller delar upp lång text. |
| `transform.clinical_sv_bridge` | **Transform: Klinisk SV-Terminologibrygga (0 tokens)** | 2 | 4 | 4 | 0-token ordlista som avambiguiserar svenska journalförkortningar (AF, HF, AT, BT, POX, u.a.) och SI-enheter (mmol/L, g/L, µmol/L) utan att ändra källorden. |
| `context.tfidf_retriever` | **Kontext: TF-IDF Exempelhämtare** | 3 | 4 | 11 | 0-token TF-IDF-sökning i lägena top_k, label_primed_contrastive eller confirm_challenge. |
| `context.embedding_retriever` | **Kontext: Hybrid Embedding + TF-IDF** | 3 | 4 | 14 | Kombinerar lokala embeddings (Ollama /api/embed + cache) med TF-IDF via RRF eller viktad cosinus. |
| `context.prompt_builder` | **Kontext: Prompt & Strukturbyggare** | 3 | 2 | 5 | Bygger system- och användarprompt med {{source}}, {{guidelines}}, {{sections}}, {{metadata}} och {{extra}}. |

## [Routing & Flödesnoder (Routing & Flöde) — 6 noder](./routing-flow.md)

| Nod-ID | Titel | In | Ut | Inställningar | Sammanfattning |
|---|---|---:|---:|---:|---|
| `router.lexical` | **Router: Lexikal Nyckelordsrouter** | 2 | 5 | 8 | 0-token regelbaserad router som skickar vidare till route_a, route_b, route_c eller fallback. |
| `model.embedding_classifier` | **Modell: Embedding kNN-klassificerare** | 2 | 4 | 7 | 0 LLM-tokens (~20ms): klassificerar med centroider/kNN och ger konfidens, marginal och draftLabel. |
| `router.decision_model` | **Beslut: Policy- & Eskaleringsmodell** | 2 | 8 | 6 | 0-token beslutsmodell (regex + konfidens/marginal) som routar till auto_accept, escalate_llm eller human_review. |
| `flow.branch_merge` | **Flöde: Slå ihop grenar (Merge)** | 4 | 2 | 2 | Slår ihop villkorliga grenar (t.ex. pass/repair eller auto_accept/LLM) till en ren ström. |
| `flow.for_each_file` | **Flöde: Per-fil-loop (Mappbatch)** | 2 | 5 | 5 | Kör ett sparat flöde en gång per fil i en mapp och samlar allt i Markdown-rapport, CSV och JSON. |
| `flow.map_reduce_chunks` | **Flöde: Map-Reduce på textblock** | 2 | 2 | 5 | Bearbetar långa uppdelade dokument del för del och väver ihop en samlad sammanfattning. |

## [LLM-noder (LLM) — 2 noder](./llm.md)

| Nod-ID | Titel | In | Ut | Inställningar | Sammanfattning |
|---|---|---:|---:|---:|---|
| `llm.model_runner` | **LLM: Modellkörare** | 2 | 2 | 7 | Kör sammansatt prompt via DeepSeek Harness LLM-runtime med modell-, temperatur- och thinking-styrning. |
| `llm.self_repair` | **LLM: Guidad Självlagning** | 3 | 2 | 6 | Triggas på en gates fail-port och rättar endast de angivna format- eller källfelen. |

## [Kontroller & Kod-noder (Kontroller & Kod) — 6 noder](./gates-code.md)

| Nod-ID | Titel | In | Ut | Inställningar | Sammanfattning |
|---|---|---:|---:|---:|---|
| `gate.format_source_check` | **Gate: Format- & Rubrikkontroll** | 3 | 3 | 6 | 0-token reparation av kodblock samt kontroll av obligatoriska rubriker (stöder \|-alias) och nyckelord. |
| `gate.schema_landing` | **Gate: JSON Schema-landning** | 2 | 5 | 5 | 0-token JSON-extraktion, syntaxreparation och strikt fält-/typ-/enum-validering. |
| `gate.icd10_se_validator` | **Gate: ICD-10-SE & Klinisk Säkerhetskoll** | 2 | 5 | 5 | 0-token svensk klinisk gate: validerar ICD-10-SE (fångar US ICD-10-CM med förslag), svensk prosa, >=2 diffdiagnoser, redFlags & triagenivå. |
| `gate.hallucination_check` | **Gate: Källtrohet & Hallucinationskoll** | 2 | 4 | 6 | 0-token kontroll av siffror, datum, egennamn och citat mot källtexten. |
| `gate.pii_redactor` | **Gate: PII-tvätt & Återställare (0 tokens)** | 3 | 6 | 8 | Maskerar svenska personnummer, e-post, telefon och konton/IBAN före moln-LLM — och kan återställa dem lokalt efteråt. |
| `gate.human_review` | **Gate: Mänsklig Granskning (HITL)** | 2 | 2 | 5 | Godkännandesteg för mänsklig kontroll med egna granskningsnoteringar. |

## [Utvärdering & Meta-Harness-noder (Utvärdering & Meta-Harness) — 9 noder](./eval-meta.md)

| Nod-ID | Titel | In | Ut | Inställningar | Sammanfattning |
|---|---|---:|---:|---:|---|
| `eval.deterministic_scorer` | **Utvärdering: Deterministisk Poängsättare** | 4 | 2 | 4 | 0-token Meta-Harness-poäng som väger ihop gaterapporter, nyckelord och längd. |
| `eval.llm_judge` | **Utvärdering: LLM-domare** | 2 | 3 | 5 | Betygsätter utdata (1–5) på källtrohet, fullständighet och tydlighet med JSON-motivering. |
| `eval.dataset_batch_runner` | **Utvärdering: Dataset Batch-körare** | 1 | 3 | 6 | Kör en promptmall över en .json/.jsonl-svit och räknar ut pass-rate, tid och tokens. |
| `eval.workflow_benchmark` | **Utvärdering: Multi-Trial Workflow Benchmark** | 2 | 4 | 12 | Kör en hel sparad nodgraf end-to-end i N trials/dokument mot facit (0 LLM-tokens för poängsättning). |
| `eval.pareto_compare` | **Utvärdering: Modell- & Pareto-jämförare** | 1 | 4 | 12 | Jämför 2 embeddingmodeller (0 LLM-tokens) eller 2 workflows/LLM-modeller på träffsäkerhet, marginal och kostnad. |
| `flow.ab_compare` | **Utvärdering: A/B-jämförare** | 4 | 4 | 3 | Jämför Variant A mot Variant B sida vid sida på gate-utfall, nyckelord och längd. |
| `eval.clinical_ab_report` | **Utvärdering: Klinisk A/B-Granskare (SV)** | 6 | 4 | 8 | 0-token vårdspråklig sida-vid-sida-rapport: diagnos, Socialstyrelsens ICD-10-SE-text, triagenivå, röda flaggor, valfri blindning & HTML-utskrift. |
| `memory.example_harvester` | **Minne: Självuppdaterande Exempelskördare** | 4 | 3 | 6 | 0-token lärandeloop som sparar deduplicerade (sha256) klassmärkta exempel i .dsh-examples/. |
| `meta.trace_analyzer` | **Meta: Spåranalys & Promptförslag** | 2 | 3 | 5 | Läser .dsh-harness-runs/ eller failedTraces och föreslår konkreta prompt- och gate-förbättringar. |

## [Utdata-noder (Utdata) — 2 noder](./output.md)

| Nod-ID | Titel | In | Ut | Inställningar | Sammanfattning |
|---|---|---:|---:|---:|---|
| `output.result_viewer` | **Utdata: Resultatvisare & Filsparare** | 3 | 1 | 3 | Levererar färdigt resultat eller felrapport och kan spara till fil i workspace. |
| `output.rich_viewer` | **Utdata: Formaterad Förhandsvisare** | 3 | 1 | 2 | Renderar formaterad Markdown, JSON eller bilder direkt inuti nodkortet på canvasen. |
