# Prompt & Kontext-noder (Prompt & Kontext)

[← Alla noder (SV)](./README.md) · [🇬🇧 English version](../en/prompt-context.md) · [Dokumentationsnav](../../README.md)

> Den här sidan är automatiskt synkad från pluginets live-register (`5` noder i kategorin **Prompt & Kontext**). Klicka på **`?`** direkt på valfritt nodkort i canvasen för att se samma dokumentation inuti DeepSeek Harness.

- **Städare & Chunkare (0 tokens)** (`transform.text_preprocessor`) — 2 in / 3 out / 5 inställningar
- **Transform: Klinisk SV-Terminologibrygga (0 tokens)** (`transform.clinical_sv_bridge`) — 2 in / 4 out / 4 inställningar
- **Kontext: TF-IDF Exempelhämtare** (`context.tfidf_retriever`) — 3 in / 4 out / 11 inställningar
- **Kontext: Hybrid Embedding + TF-IDF** (`context.embedding_retriever`) — 3 in / 4 out / 14 inställningar
- **Kontext: Prompt & Strukturbyggare** (`context.prompt_builder`) — 3 in / 2 out / 5 inställningar

---

### Städare & Chunkare (0 tokens) (`transform.text_preprocessor`)

Deterministisk textstädning: tar bort tidsstämplar, normaliserar blanksteg eller delar upp lång text.

**Teknisk specifikation:** Deterministically cleans raw transcripts (timestamps, broken whitespace), caps length if needed, and splits long documents into overlapping chunks.

#### Ingångar (Inputs)

| Port-ID | Namn | Datatyp | Krävs | Beskrivning |
| --- | --- | --- | --- | --- |
| `document` | Document | `DOCUMENT` | Nej | Structured document from Input node. |
| `text` | Text | `TEXT` | Nej | Plain text fallback when Document is unconnected. |

#### Utgångar (Outputs)

| Port-ID | Namn | Datatyp | Beskrivning |
| --- | --- | --- | --- |
| `document` | Clean Document | `DOCUMENT` | Cleaned document with updated counts and metadata. |
| `text` | Clean Text | `TEXT` | Cleaned plain text. |
| `chunks` | Chunks | `JSON` | Array of text chunks with character and approximate token counts. |

#### Inställningar (Widgets)

| Nyckel | Fält | Typ | Standard | Val / Gränser | Avancerat | Beskrivning |
| --- | --- | --- | --- | --- | --- | --- |
| `stripTimestamps` | Strip transcript timestamps ([00:12:34] / 00:12) | `boolean` | `true` | — | Nej | — |
| `collapseWhitespace` | Normalize whitespace and excess blank lines | `boolean` | `true` | — | Nej | — |
| `maxChars` | Max characters (0 = unlimited) | `number` | `0` | Range: 0..200000; Step: 500 | Nej | — |
| `chunkSizeChars` | Chunk size in chars (0 = single block) | `number` | `0` | Range: 0..50000; Step: 500 | Ja | — |
| `chunkOverlapChars` | Chunk overlap in chars | `number` | `200` | Range: 0..5000; Step: 50 | Ja | — |

---

### Transform: Klinisk SV-Terminologibrygga (0 tokens) (`transform.clinical_sv_bridge`)

0-token ordlista som avambiguiserar svenska journalförkortningar (AF, HF, AT, BT, POX, u.a.) och SI-enheter (mmol/L, g/L, µmol/L) utan att ändra källorden.

**Teknisk specifikation:** 0-token bridge disambiguating Swedish clinical abbreviations (AF, HF, AT, BT, POX, u.a., dunkömhet) and SI units (mmol/L, g/L, µmol/L) without breaking source quotes.

#### Ingångar (Inputs)

| Port-ID | Namn | Datatyp | Krävs | Beskrivning |
| --- | --- | --- | --- | --- |
| `document` | Document | `DOCUMENT` | Nej | Clinical journal vignette document payload. |
| `text` | Source Text | `TEXT` | Nej | Plain text clinical note fallback if Document is unconnected. |

#### Utgångar (Outputs)

| Port-ID | Namn | Datatyp | Beskrivning |
| --- | --- | --- | --- |
| `annotatedText` | Annotated Text | `TEXT` | Source journal with non-destructive Swedish/English clinical glossary or inline clarifications. |
| `glossaryNote` | Glossary Block | `TEXT` | Standalone [SVENSK KLINISK ORDLISTA FÖR DETTA FALL] block for {{extra}}. |
| `detectedTerms` | Detected Terms | `JSON` | Structured list of matched abbreviations, SI units, and false-friend warnings. |
| `document` | Annotated Document | `DOCUMENT` | Updated DocumentPayload containing annotatedText and preserved source metadata. |

#### Inställningar (Widgets)

| Nyckel | Fält | Typ | Standard | Val / Gränser | Avancerat | Beskrivning |
| --- | --- | --- | --- | --- | --- | --- |
| `mode` | Annotation mode | `select` | `glossary_header` | Options: `glossary_header` (Glossary header above verbatim text (recommended)), `inline_annotate` (Non-destructive inline clarification [=...]) | Nej | — |
| `includeReferenceRanges` | Include Swedish SI reference ranges | `boolean` | `true` | — | Nej | — |
| `includeEnglishDisambiguation` | Include English disambiguation (AF/HF/SI traps) | `boolean` | `true` | — | Nej | — |
| `customGlossary` | Custom clinical abbreviations (TERM=Explanation per line) | `textarea` | *(empty)* | — | Ja | EKG=Elektrokardiogram UVI=Urinvägsinfektion |

---

### Kontext: TF-IDF Exempelhämtare (`context.tfidf_retriever`)

0-token TF-IDF-sökning i lägena top_k, label_primed_contrastive eller confirm_challenge.

**Teknisk specifikation:** Ranks few-shot examples via TF-IDF (0 tokens) in three modes: top_k (default), label_primed_contrastive (Label Primer + Coverage + Contrastive Pairs), or confirm_challenge (Draft Verification).

#### Ingångar (Inputs)

| Port-ID | Namn | Datatyp | Krävs | Beskrivning |
| --- | --- | --- | --- | --- |
| `document` | Document | `DOCUMENT` | Nej | Query document to match examples against. |
| `text` | Query Text | `TEXT` | Nej | Plain text query fallback. |
| `draftLabel` | Draft Label | `ANY` | Nej | Optional preliminary class label (string or JSON) used in confirm_challenge mode. |

#### Utgångar (Outputs)

| Port-ID | Namn | Datatyp | Beskrivning |
| --- | --- | --- | --- |
| `examples` | Few-Shot Block | `TEXT` | Formatted examples ready to wire into Prompt Builder (Extra Context / {{extra}}). |
| `matches` | Ranked Matches | `JSON` | Detailed TF-IDF similarity scores, labels, roles, and overlapping terms per example. |
| `labelPrimer` | Label Primer | `TEXT` | Overview list of all unique valid classes discovered in the bank (or validLabels widget). |
| `contrastivePairs` | Contrastive Pairs | `JSON` | Structured boundary pairs of similar texts that have different class labels. |

#### Inställningar (Widgets)

| Nyckel | Fält | Typ | Standard | Val / Gränser | Avancerat | Beskrivning |
| --- | --- | --- | --- | --- | --- | --- |
| `mode` | Retrieval strategy | `select` | `top_k` | Options: `top_k` (Top-K similarity (default)), `label_primed_contrastive` (Label-Primed + Contrastive Pairs (0 tokens)), `confirm_challenge` (Confirm / Challenge Draft Verification (0 tokens)) | Nej | — |
| `examplesFile` | Workspace examples JSON path | `file` | `.dsh-examples/meeting-examples.json` | — | Nej | .dsh-examples/doc-classification-examples.json |
| `topK` | Top-K examples (top_k mode) | `number` | `2` | Range: 1..10; Step: 1 | Nej | — |
| `validLabels` | Valid labels override (optional) | `text` | *(empty)* | — | Nej | Optional comma-separated class list for Label Primer (auto-detected from bank when blank). |
| `pairCount` | Contrastive pairs (P) | `number` | `2` | Range: 1..8; Step: 1 | Ja | — |
| `confirmCount` | Confirmers count (K_conf) | `number` | `3` | Range: 1..10; Step: 1 | Ja | — |
| `challengeCount` | Challengers count (K_chal) | `number` | `3` | Range: 1..10; Step: 1 | Ja | — |
| `draftLabelOverride` | Draft label override (for testing confirm_challenge) | `text` | *(empty)* | — | Ja | Used only if Draft Label port is unconnected |
| `minScore` | Minimum TF-IDF cosine score (top_k) | `number` | `0.01` | Range: 0..1; Step: 0.01 | Ja | — |
| `maxCharsPerExample` | Max chars per example | `number` | `1200` | Range: 100..10000; Step: 100 | Ja | — |
| `inlineExamplesJson` | Inline fallback examples JSON (optional) | `textarea` | *(empty)* | — | Ja | [{"title":"...","label":"Avtal","input":"...","output":"..."}] |

---

### Kontext: Hybrid Embedding + TF-IDF (`context.embedding_retriever`)

Kombinerar lokala embeddings (Ollama /api/embed + cache) med TF-IDF via RRF eller viktad cosinus.

**Teknisk specifikation:** Combines local dense embeddings (Ollama /api/embed + disk cache) with TF-IDF via RRF or weighted cosine. Supports top_k, label_primed_contrastive, and confirm_challenge with automatic TF-IDF fallback.

#### Ingångar (Inputs)

| Port-ID | Namn | Datatyp | Krävs | Beskrivning |
| --- | --- | --- | --- | --- |
| `document` | Document | `DOCUMENT` | Nej | Query document to match examples against. |
| `text` | Query Text | `TEXT` | Nej | Plain text query fallback. |
| `draftLabel` | Draft Label | `ANY` | Nej | Optional preliminary class label (string or Decision/Classifier JSON) used in confirm_challenge mode. |

#### Utgångar (Outputs)

| Port-ID | Namn | Datatyp | Beskrivning |
| --- | --- | --- | --- |
| `examples` | Few-Shot Block | `TEXT` | Formatted examples ready to wire into Prompt Builder ({{extra}}). |
| `matches` | Ranked Matches | `JSON` | Hybrid, dense, and TF-IDF similarity scores per selected example. |
| `labelPrimer` | Label Primer | `TEXT` | Overview list of all unique valid classes. |
| `contrastivePairs` | Contrastive Pairs | `JSON` | Structured boundary pairs of semantically similar texts with different class labels. |

#### Inställningar (Widgets)

| Nyckel | Fält | Typ | Standard | Val / Gränser | Avancerat | Beskrivning |
| --- | --- | --- | --- | --- | --- | --- |
| `mode` | Retrieval strategy | `select` | `label_primed_contrastive` | Options: `label_primed_contrastive` (Label-Primed + Contrastive Pairs), `confirm_challenge` (Confirm / Challenge Draft Verification), `top_k` (Top-K Hybrid Similarity) | Nej | — |
| `embeddingModel` | Local embedding model (Ollama) | `text` | `embeddinggemma-2:latest` | — | Nej | embeddinggemma-2:latest or bge-m3 |
| `fusionMethod` | Fusion method | `select` | `rrf` | Options: `rrf` (Hybrid RRF (Dense + TF-IDF)), `weighted_cosine` (Weighted Cosine (Dense + TF-IDF)), `dense_only` (Dense Embeddings Only) | Nej | — |
| `examplesFile` | Workspace examples JSON path | `file` | `.dsh-examples/doc_classification_seed.json` | — | Nej | .dsh-examples/doc_classification_seed.json |
| `denseWeight` | Dense weight (0.0 – 1.0) | `number` | `0.65` | Range: 0..1; Step: 0.05 | Ja | — |
| `topK` | Top-K examples (top_k mode) | `number` | `3` | Range: 1..10; Step: 1 | Ja | — |
| `pairCount` | Contrastive pairs (P) | `number` | `2` | Range: 1..8; Step: 1 | Ja | — |
| `confirmCount` | Confirmers count (K_conf) | `number` | `3` | Range: 1..10; Step: 1 | Ja | — |
| `challengeCount` | Challengers count (K_chal) | `number` | `3` | Range: 1..10; Step: 1 | Ja | — |
| `validLabels` | Valid labels override (optional) | `text` | *(empty)* | — | Ja | Auto-detected from bank when blank |
| `draftLabelOverride` | Draft label override (optional) | `text` | *(empty)* | — | Ja | — |
| `useDiskCache` | Cache embeddings on disk (sha256) | `boolean` | `true` | — | Ja | — |
| `fallbackToTfidf` | Fallback to pure TF-IDF if embedding fails | `boolean` | `true` | — | Ja | — |
| `maxCharsPerExample` | Max chars per example | `number` | `1000` | Range: 100..10000; Step: 100 | Ja | — |

---

### Kontext: Prompt & Strukturbyggare (`context.prompt_builder`)

Bygger system- och användarprompt med {{source}}, {{guidelines}}, {{sections}}, {{metadata}} och {{extra}}.

**Teknisk specifikation:** Builds system and user prompts with {{source}}, {{guidelines}}, {{sections}}, and {{metadata}} placeholders plus required output sections.

#### Ingångar (Inputs)

| Port-ID | Namn | Datatyp | Krävs | Beskrivning |
| --- | --- | --- | --- | --- |
| `document` | Document | `DOCUMENT` | Nej | Structured document payload from Input node. |
| `source` | Source Text | `TEXT` | Nej | Plain source text (used if Document input is unconnected). |
| `extraContext` | Extra Context | `ANY` | Nej | Optional extra context injected as {{extra}}. |

#### Utgångar (Outputs)

| Port-ID | Namn | Datatyp | Beskrivning |
| --- | --- | --- | --- |
| `prompt` | Prompt | `PROMPT` | Structured prompt object carrying system prompt, user prompt, required sections, and format. |
| `text` | Preview Text | `TEXT` | Human-readable combined prompt preview. |

#### Inställningar (Widgets)

| Nyckel | Fält | Typ | Standard | Val / Gränser | Avancerat | Beskrivning |
| --- | --- | --- | --- | --- | --- | --- |
| `systemPrompt` | System prompt | `textarea` | `Du är en noggrann och källtrogen assistent. H...` | — | Nej | — |
| `userTemplate` | User prompt template | `textarea` | `Riktlinjer: {{guidelines}}  Obligatoriska rub...` | — | Nej | Use {{source}}, {{guidelines}}, {{sections}}, {{metadata}}, {{extra}} |
| `guidelines` | Guidelines ({{guidelines}}) | `textarea` | `Var koncis, saklig och följ exakt den efterfr...` | — | Nej | — |
| `requiredSections` | Required sections / keys | `textarea` | *(empty)* | — | Nej | One heading per line (e.g. Syfte & Kontent) |
| `outputFormat` | Expected format | `select` | `markdown` | Options: `markdown` (Markdown sections), `json` (JSON object) | Nej | — |
