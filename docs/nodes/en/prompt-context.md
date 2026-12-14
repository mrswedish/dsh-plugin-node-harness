# Prompt & Context Nodes

[← All Nodes (EN)](./README.md) · [🇸🇪 Svensk version](../sv/prompt-context.md) · [Documentation Hub](../../README.md)

> Auto-generated from the live plugin registry (`5` nodes in **Prompt & Context**). Click **`?`** on any canvas node card to open this exact port & setting reference inside DeepSeek Harness.

- **Transform: Text Cleaner & Chunker** (`transform.text_preprocessor`) — 2 in / 3 out / 5 settings
- **Transform: Clinical SV Terminology Bridge** (`transform.clinical_sv_bridge`) — 2 in / 4 out / 4 settings
- **Context: TF-IDF Few-Shot Retriever** (`context.tfidf_retriever`) — 3 in / 4 out / 11 settings
- **Context: Hybrid Embedding + TF-IDF Retriever** (`context.embedding_retriever`) — 3 in / 4 out / 14 settings
- **Context: Prompt & Structure Builder** (`context.prompt_builder`) — 3 in / 2 out / 5 settings

---

### Transform: Text Cleaner & Chunker (`transform.text_preprocessor`)

Zero-token cleaner that strips timestamps, normalizes whitespace, or chunks long text.

**Technical behavior:** Deterministically cleans raw transcripts (timestamps, broken whitespace), caps length if needed, and splits long documents into overlapping chunks.

#### Inputs

| Port ID | Label | Data Type | Required | Description |
| --- | --- | --- | --- | --- |
| `document` | Document | `DOCUMENT` | No | Structured document from Input node. |
| `text` | Text | `TEXT` | No | Plain text fallback when Document is unconnected. |

#### Outputs

| Port ID | Label | Data Type | Description |
| --- | --- | --- | --- |
| `document` | Clean Document | `DOCUMENT` | Cleaned document with updated counts and metadata. |
| `text` | Clean Text | `TEXT` | Cleaned plain text. |
| `chunks` | Chunks | `JSON` | Array of text chunks with character and approximate token counts. |

#### Settings (Widgets)

| Key | Label | Control | Default | Options / Range | Advanced | Description |
| --- | --- | --- | --- | --- | --- | --- |
| `stripTimestamps` | Strip transcript timestamps ([00:12:34] / 00:12) | `boolean` | `true` | — | No | — |
| `collapseWhitespace` | Normalize whitespace and excess blank lines | `boolean` | `true` | — | No | — |
| `maxChars` | Max characters (0 = unlimited) | `number` | `0` | Range: 0..200000; Step: 500 | No | — |
| `chunkSizeChars` | Chunk size in chars (0 = single block) | `number` | `0` | Range: 0..50000; Step: 500 | Yes | — |
| `chunkOverlapChars` | Chunk overlap in chars | `number` | `200` | Range: 0..5000; Step: 50 | Yes | — |

---

### Transform: Clinical SV Terminology Bridge (`transform.clinical_sv_bridge`)

0-token bridge disambiguating Swedish clinical abbreviations (AF, HF, AT, BT, POX, u.a.) and SI units (mmol/L, g/L, µmol/L) without altering verbatim source tokens.

**Technical behavior:** 0-token bridge disambiguating Swedish clinical abbreviations (AF, HF, AT, BT, POX, u.a., dunkömhet) and SI units (mmol/L, g/L, µmol/L) without breaking source quotes.

#### Inputs

| Port ID | Label | Data Type | Required | Description |
| --- | --- | --- | --- | --- |
| `document` | Document | `DOCUMENT` | No | Clinical journal vignette document payload. |
| `text` | Source Text | `TEXT` | No | Plain text clinical note fallback if Document is unconnected. |

#### Outputs

| Port ID | Label | Data Type | Description |
| --- | --- | --- | --- |
| `annotatedText` | Annotated Text | `TEXT` | Source journal with non-destructive Swedish/English clinical glossary or inline clarifications. |
| `glossaryNote` | Glossary Block | `TEXT` | Standalone [SVENSK KLINISK ORDLISTA FÖR DETTA FALL] block for {{extra}}. |
| `detectedTerms` | Detected Terms | `JSON` | Structured list of matched abbreviations, SI units, and false-friend warnings. |
| `document` | Annotated Document | `DOCUMENT` | Updated DocumentPayload containing annotatedText and preserved source metadata. |

#### Settings (Widgets)

| Key | Label | Control | Default | Options / Range | Advanced | Description |
| --- | --- | --- | --- | --- | --- | --- |
| `mode` | Annotation mode | `select` | `glossary_header` | Options: `glossary_header` (Glossary header above verbatim text (recommended)), `inline_annotate` (Non-destructive inline clarification [=...]) | No | — |
| `includeReferenceRanges` | Include Swedish SI reference ranges | `boolean` | `true` | — | No | — |
| `includeEnglishDisambiguation` | Include English disambiguation (AF/HF/SI traps) | `boolean` | `true` | — | No | — |
| `customGlossary` | Custom clinical abbreviations (TERM=Explanation per line) | `textarea` | *(empty)* | — | Yes | EKG=Elektrokardiogram UVI=Urinvägsinfektion |

---

### Context: TF-IDF Few-Shot Retriever (`context.tfidf_retriever`)

Zero-token TF-IDF retrieval in top_k, label_primed_contrastive, or confirm_challenge mode.

**Technical behavior:** Ranks few-shot examples via TF-IDF (0 tokens) in three modes: top_k (default), label_primed_contrastive (Label Primer + Coverage + Contrastive Pairs), or confirm_challenge (Draft Verification).

#### Inputs

| Port ID | Label | Data Type | Required | Description |
| --- | --- | --- | --- | --- |
| `document` | Document | `DOCUMENT` | No | Query document to match examples against. |
| `text` | Query Text | `TEXT` | No | Plain text query fallback. |
| `draftLabel` | Draft Label | `ANY` | No | Optional preliminary class label (string or JSON) used in confirm_challenge mode. |

#### Outputs

| Port ID | Label | Data Type | Description |
| --- | --- | --- | --- |
| `examples` | Few-Shot Block | `TEXT` | Formatted examples ready to wire into Prompt Builder (Extra Context / {{extra}}). |
| `matches` | Ranked Matches | `JSON` | Detailed TF-IDF similarity scores, labels, roles, and overlapping terms per example. |
| `labelPrimer` | Label Primer | `TEXT` | Overview list of all unique valid classes discovered in the bank (or validLabels widget). |
| `contrastivePairs` | Contrastive Pairs | `JSON` | Structured boundary pairs of similar texts that have different class labels. |

#### Settings (Widgets)

| Key | Label | Control | Default | Options / Range | Advanced | Description |
| --- | --- | --- | --- | --- | --- | --- |
| `mode` | Retrieval strategy | `select` | `top_k` | Options: `top_k` (Top-K similarity (default)), `label_primed_contrastive` (Label-Primed + Contrastive Pairs (0 tokens)), `confirm_challenge` (Confirm / Challenge Draft Verification (0 tokens)) | No | — |
| `examplesFile` | Workspace examples JSON path | `file` | `.dsh-examples/meeting-examples.json` | — | No | .dsh-examples/doc-classification-examples.json |
| `topK` | Top-K examples (top_k mode) | `number` | `2` | Range: 1..10; Step: 1 | No | — |
| `validLabels` | Valid labels override (optional) | `text` | *(empty)* | — | No | Optional comma-separated class list for Label Primer (auto-detected from bank when blank). |
| `pairCount` | Contrastive pairs (P) | `number` | `2` | Range: 1..8; Step: 1 | Yes | — |
| `confirmCount` | Confirmers count (K_conf) | `number` | `3` | Range: 1..10; Step: 1 | Yes | — |
| `challengeCount` | Challengers count (K_chal) | `number` | `3` | Range: 1..10; Step: 1 | Yes | — |
| `draftLabelOverride` | Draft label override (for testing confirm_challenge) | `text` | *(empty)* | — | Yes | Used only if Draft Label port is unconnected |
| `minScore` | Minimum TF-IDF cosine score (top_k) | `number` | `0.01` | Range: 0..1; Step: 0.01 | Yes | — |
| `maxCharsPerExample` | Max chars per example | `number` | `1200` | Range: 100..10000; Step: 100 | Yes | — |
| `inlineExamplesJson` | Inline fallback examples JSON (optional) | `textarea` | *(empty)* | — | Yes | [{"title":"...","label":"Avtal","input":"...","output":"..."}] |

---

### Context: Hybrid Embedding + TF-IDF Retriever (`context.embedding_retriever`)

Fuses local dense embeddings (Ollama /api/embed + cache) with TF-IDF via RRF or weighted cosine.

**Technical behavior:** Combines local dense embeddings (Ollama /api/embed + disk cache) with TF-IDF via RRF or weighted cosine. Supports top_k, label_primed_contrastive, and confirm_challenge with automatic TF-IDF fallback.

#### Inputs

| Port ID | Label | Data Type | Required | Description |
| --- | --- | --- | --- | --- |
| `document` | Document | `DOCUMENT` | No | Query document to match examples against. |
| `text` | Query Text | `TEXT` | No | Plain text query fallback. |
| `draftLabel` | Draft Label | `ANY` | No | Optional preliminary class label (string or Decision/Classifier JSON) used in confirm_challenge mode. |

#### Outputs

| Port ID | Label | Data Type | Description |
| --- | --- | --- | --- |
| `examples` | Few-Shot Block | `TEXT` | Formatted examples ready to wire into Prompt Builder ({{extra}}). |
| `matches` | Ranked Matches | `JSON` | Hybrid, dense, and TF-IDF similarity scores per selected example. |
| `labelPrimer` | Label Primer | `TEXT` | Overview list of all unique valid classes. |
| `contrastivePairs` | Contrastive Pairs | `JSON` | Structured boundary pairs of semantically similar texts with different class labels. |

#### Settings (Widgets)

| Key | Label | Control | Default | Options / Range | Advanced | Description |
| --- | --- | --- | --- | --- | --- | --- |
| `mode` | Retrieval strategy | `select` | `label_primed_contrastive` | Options: `label_primed_contrastive` (Label-Primed + Contrastive Pairs), `confirm_challenge` (Confirm / Challenge Draft Verification), `top_k` (Top-K Hybrid Similarity) | No | — |
| `embeddingModel` | Local embedding model (Ollama) | `text` | `embeddinggemma-2:latest` | — | No | embeddinggemma-2:latest or bge-m3 |
| `fusionMethod` | Fusion method | `select` | `rrf` | Options: `rrf` (Hybrid RRF (Dense + TF-IDF)), `weighted_cosine` (Weighted Cosine (Dense + TF-IDF)), `dense_only` (Dense Embeddings Only) | No | — |
| `examplesFile` | Workspace examples JSON path | `file` | `.dsh-examples/doc_classification_seed.json` | — | No | .dsh-examples/doc_classification_seed.json |
| `denseWeight` | Dense weight (0.0 – 1.0) | `number` | `0.65` | Range: 0..1; Step: 0.05 | Yes | — |
| `topK` | Top-K examples (top_k mode) | `number` | `3` | Range: 1..10; Step: 1 | Yes | — |
| `pairCount` | Contrastive pairs (P) | `number` | `2` | Range: 1..8; Step: 1 | Yes | — |
| `confirmCount` | Confirmers count (K_conf) | `number` | `3` | Range: 1..10; Step: 1 | Yes | — |
| `challengeCount` | Challengers count (K_chal) | `number` | `3` | Range: 1..10; Step: 1 | Yes | — |
| `validLabels` | Valid labels override (optional) | `text` | *(empty)* | — | Yes | Auto-detected from bank when blank |
| `draftLabelOverride` | Draft label override (optional) | `text` | *(empty)* | — | Yes | — |
| `useDiskCache` | Cache embeddings on disk (sha256) | `boolean` | `true` | — | Yes | — |
| `fallbackToTfidf` | Fallback to pure TF-IDF if embedding fails | `boolean` | `true` | — | Yes | — |
| `maxCharsPerExample` | Max chars per example | `number` | `1000` | Range: 100..10000; Step: 100 | Yes | — |

---

### Context: Prompt & Structure Builder (`context.prompt_builder`)

Composes system and user prompts with {{source}}, {{guidelines}}, {{sections}}, {{metadata}}, and {{extra}}.

**Technical behavior:** Builds system and user prompts with {{source}}, {{guidelines}}, {{sections}}, and {{metadata}} placeholders plus required output sections.

#### Inputs

| Port ID | Label | Data Type | Required | Description |
| --- | --- | --- | --- | --- |
| `document` | Document | `DOCUMENT` | No | Structured document payload from Input node. |
| `source` | Source Text | `TEXT` | No | Plain source text (used if Document input is unconnected). |
| `extraContext` | Extra Context | `ANY` | No | Optional extra context injected as {{extra}}. |

#### Outputs

| Port ID | Label | Data Type | Description |
| --- | --- | --- | --- |
| `prompt` | Prompt | `PROMPT` | Structured prompt object carrying system prompt, user prompt, required sections, and format. |
| `text` | Preview Text | `TEXT` | Human-readable combined prompt preview. |

#### Settings (Widgets)

| Key | Label | Control | Default | Options / Range | Advanced | Description |
| --- | --- | --- | --- | --- | --- | --- |
| `systemPrompt` | System prompt | `textarea` | `Du är en noggrann och källtrogen assistent. H...` | — | No | — |
| `userTemplate` | User prompt template | `textarea` | `Riktlinjer: {{guidelines}}  Obligatoriska rub...` | — | No | Use {{source}}, {{guidelines}}, {{sections}}, {{metadata}}, {{extra}} |
| `guidelines` | Guidelines ({{guidelines}}) | `textarea` | `Var koncis, saklig och följ exakt den efterfr...` | — | No | — |
| `requiredSections` | Required sections / keys | `textarea` | *(empty)* | — | No | One heading per line (e.g. Syfte & Kontent) |
| `outputFormat` | Expected format | `select` | `markdown` | Options: `markdown` (Markdown sections), `json` (JSON object) | No | — |
