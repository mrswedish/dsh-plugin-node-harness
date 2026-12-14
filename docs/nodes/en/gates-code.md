# Gates & Code Nodes

[← All Nodes (EN)](./README.md) · [🇸🇪 Svensk version](../sv/gates-code.md) · [Documentation Hub](../../README.md)

> Auto-generated from the live plugin registry (`6` nodes in **Gates & Code**). Click **`?`** on any canvas node card to open this exact port & setting reference inside DeepSeek Harness.

- **Gate: Deterministic Format & Source Check** (`gate.format_source_check`) — 3 in / 3 out / 6 settings
- **Gate: JSON Schema / Landing** (`gate.schema_landing`) — 2 in / 5 out / 5 settings
- **Gate: ICD-10-SE & Clinical Safety Check** (`gate.icd10_se_validator`) — 2 in / 5 out / 5 settings
- **Gate: Hallucination / Grounding Check** (`gate.hallucination_check`) — 2 in / 4 out / 6 settings
- **Gate: PII Redactor & Restorer** (`gate.pii_redactor`) — 3 in / 6 out / 8 settings
- **Gate: Human Review Checkpoint** (`gate.human_review`) — 2 in / 2 out / 5 settings

---

### Gate: Deterministic Format & Source Check (`gate.format_source_check`)

Zero-token Markdown fence repair, heading check (supports | aliases), and keyword check.

**Technical behavior:** Zero-token deterministic code gate that repairs broken fences, checks required headings/fields and keywords, and routes to pass or fail.

#### Inputs

| Port ID | Label | Data Type | Required | Description |
| --- | --- | --- | --- | --- |
| `content` | Content | `TEXT` | Yes | Model output text to repair and validate. |
| `source` | Source Doc | `DOCUMENT` | No | Optional original source document for sanity cross-checks. |
| `prompt` | Prompt Spec | `PROMPT` | No | Optional upstream Prompt Builder payload to inherit required sections from. |

#### Outputs

| Port ID | Label | Data Type | Description |
| --- | --- | --- | --- |
| `pass` | Pass | `TEXT` | Emitted ONLY when all deterministic checks pass (cleaned output). |
| `fail` | Fail | `VALIDATION` | Emitted ONLY when validation fails (structured error report). |
| `report` | Report | `VALIDATION` | Always emitted structured validation report for logging or auditing. |

#### Settings (Widgets)

| Key | Label | Control | Default | Options / Range | Advanced | Description |
| --- | --- | --- | --- | --- | --- | --- |
| `requiredHeadings` | Required headings / keys (use \| for aliases) | `textarea` | *(empty)* | — | No | One heading per line (e.g. Syfte & Kontext \| Syfte & Kontent) |
| `requiredKeywords` | Required keywords (optional) | `text` | *(empty)* | — | No | Comma-separated keywords that must appear in output |
| `minLength` | Minimum characters | `number` | `40` | Range: 0..10000; Step: 10 | Yes | — |
| `autoRepairFences` | Auto-repair broken markdown/JSON fences | `boolean` | `true` | — | Yes | — |
| `requireNonEmpty` | Require non-empty output | `boolean` | `true` | — | Yes | — |
| `failureMode` | On check mismatch | `select` | `fail` | Options: `fail` (Hard fail (route to fail port)), `warn` (Warn only (pass with warnings)) | Yes | — |

---

### Gate: JSON Schema / Landing (`gate.schema_landing`)

Zero-token JSON extraction, syntax repair, and strict required-field/type/enum validation.

**Technical behavior:** Zero-token JSON extractor, syntax repairer, and schema validator. Routes valid structured objects to pass and malformed payloads to fail.

#### Inputs

| Port ID | Label | Data Type | Required | Description |
| --- | --- | --- | --- | --- |
| `content` | Raw Text | `TEXT` | No | Raw model text containing JSON (may include Markdown fences or surrounding prose). |
| `json` | JSON Input | `JSON` | No | Pre-parsed JSON object if already available. |

#### Outputs

| Port ID | Label | Data Type | Description |
| --- | --- | --- | --- |
| `pass` | Pass (JSON) | `JSON` | Validated and optionally normalized JSON object. |
| `passText` | Pass (Text) | `TEXT` | Pretty-printed JSON string when passed. |
| `fail` | Fail | `VALIDATION` | Structured validation error report when schema checks fail. |
| `report` | Report | `VALIDATION` | Always emitted validation report. |
| `metrics` | Metrics | `METRICS` | Schema validation metrics for Meta-Harness evaluation. |

#### Settings (Widgets)

| Key | Label | Control | Default | Options / Range | Advanced | Description |
| --- | --- | --- | --- | --- | --- | --- |
| `schemaSpec` | JSON schema contract | `textarea` | `{   "required": [     "category",     "summar...` | — | No | {"required":["..."],"properties":{"field":{"type":"string"}}} |
| `extractFromMarkdown` | Extract JSON from Markdown fences / prose | `boolean` | `true` | — | No | — |
| `repairTrailingCommas` | Repair trailing commas | `boolean` | `true` | — | Yes | — |
| `stripUnknownFields` | Strip undeclared fields not in properties | `boolean` | `false` | — | Yes | — |
| `failureMode` | On schema violation | `select` | `fail` | Options: `fail` (Hard fail (route to fail port)), `warn` (Warn only (pass with warnings)) | Yes | — |

---

### Gate: ICD-10-SE & Clinical Safety Check (`gate.icd10_se_validator`)

0-token Swedish clinical gate validating ICD-10-SE codes (catching US ICD-10-CM drift), Swedish prose, >=2 differentials, redFlags, and triageLevel.

**Technical behavior:** 0-token Swedish clinical gate validating ICD-10-SE codes (catching US ICD-10-CM drift and suggesting valid Swedish codes), Swedish language, >=2 differentials, non-empty redFlags, and triageLevel.

#### Inputs

| Port ID | Label | Data Type | Required | Description |
| --- | --- | --- | --- | --- |
| `content` | Raw Text / JSON | `TEXT` | No | Clinical JSON response text from an LLM node. |
| `json` | JSON Input | `JSON` | No | Pre-parsed JSON object (e.g. from gate.schema_landing). |

#### Outputs

| Port ID | Label | Data Type | Description |
| --- | --- | --- | --- |
| `pass` | Pass (JSON) | `JSON` | Validated and normalized clinical JSON object. |
| `passText` | Pass (Text) | `TEXT` | Pretty-printed JSON string when clinical checks pass. |
| `fail` | Fail | `VALIDATION` | Validation failure report with Swedish ICD-10-SE candidate suggestions for llm.self_repair. |
| `report` | Report | `VALIDATION` | Always emitted clinical validation report. |
| `metrics` | Metrics | `METRICS` | Clinical gate metrics (ICD-10-SE validity, US drift detection, language check). |

#### Settings (Widgets)

| Key | Label | Control | Default | Options / Range | Advanced | Description |
| --- | --- | --- | --- | --- | --- | --- |
| `icd10File` | ICD-10-SE subset file | `file` | `.dsh-data/icd10_se_subset.json` | — | No | .dsh-data/icd10_se_subset.json |
| `minDifferentials` | Minimum differential diagnoses | `number` | `2` | Range: 0..10; Step: 1 | No | — |
| `minRedFlags` | Minimum red flags | `number` | `1` | Range: 0..10; Step: 1 | Yes | — |
| `enforceSwedishLanguage` | Enforce Swedish in diagnosisSv & reasoningSv | `boolean` | `true` | — | No | — |
| `failureMode` | On validation failure | `select` | `fail` | Options: `fail` (Hard fail (route to fail port)), `warn_pass` (Warn only (pass with warnings)) | No | — |

---

### Gate: Hallucination / Grounding Check (`gate.hallucination_check`)

Zero-token check verifying numbers, dates, capitalized entities, and quotes against source text.

**Technical behavior:** Zero-token deterministic source-grounding check. Verifies numbers, dates, quoted spans, and named entities against the source document and computes a grounding score.

#### Inputs

| Port ID | Label | Data Type | Required | Description |
| --- | --- | --- | --- | --- |
| `content` | Model Output | `TEXT` | Yes | Generated text to verify against the source. |
| `source` | Source Doc | `DOCUMENT` | Yes | Ground-truth source document. |

#### Outputs

| Port ID | Label | Data Type | Description |
| --- | --- | --- | --- |
| `pass` | Pass | `TEXT` | Emitted ONLY when groundingScore >= minGroundingScore. |
| `fail` | Fail | `VALIDATION` | Emitted ONLY when grounding check fails. |
| `report` | Report | `VALIDATION` | Full grounding breakdown with unsupported claims. |
| `metrics` | Metrics | `METRICS` | Grounding score and unsupported count for Meta-Harness. |

#### Settings (Widgets)

| Key | Label | Control | Default | Options / Range | Advanced | Description |
| --- | --- | --- | --- | --- | --- | --- |
| `minGroundingScore` | Minimum grounding score (0.0 – 1.0) | `number` | `0.85` | Range: 0..1; Step: 0.05 | No | — |
| `checkNumbersAndDates` | Verify numbers, dates, and percentages | `boolean` | `true` | — | No | — |
| `checkCapitalizedEntities` | Verify named entities and acronyms | `boolean` | `true` | — | No | — |
| `checkQuotedSpans` | Verify quoted spans ("...") | `boolean` | `true` | — | No | — |
| `ignoredTerms` | Allowed / ignored terms (comma-separated) | `text` | `Framgår ej av underlaget, AI, Q1, Steg 1, Steg 2` | — | Yes | — |
| `failureMode` | On grounding failure | `select` | `fail` | Options: `fail` (Hard fail (route to fail port)), `warn` (Warn only (pass with warnings)) | Yes | — |

---

### Gate: PII Redactor & Restorer (`gate.pii_redactor`)

Zero-token scrubber masking Swedish personnummer, emails, phones, and bank/IBAN accounts before cloud LLMs — with local restore.

**Technical behavior:** Zero-token privacy guard that masks Swedish personnummer, emails, phone numbers, IBAN/Bankgiro/PlusGiro accounts, and custom patterns before cloud LLM calls — and can restore them locally afterward.

#### Inputs

| Port ID | Label | Data Type | Required | Description |
| --- | --- | --- | --- | --- |
| `document` | Document | `DOCUMENT` | No | Source document to scrub before prompting. |
| `text` | Text | `TEXT` | No | Plain text input (or LLM response text when mode = restore). |
| `redactionMap` | Redaction Map | `JSON` | No | Redaction vault from an upstream PII Redactor (required in restore mode). |

#### Outputs

| Port ID | Label | Data Type | Description |
| --- | --- | --- | --- |
| `clean` | Clean / Restored Text | `TEXT` | Scrubbed text safe for cloud LLMs (or restored text in restore mode). |
| `document` | Clean Document | `DOCUMENT` | Updated DocumentPayload with scrubbed/restored text. |
| `redactionMap` | Redaction Map | `JSON` | Local placeholder-to-original map (wire to a downstream restore node). |
| `report` | Audit Report | `VALIDATION` | Deterministic PII audit report listing counts per category. |
| `fail` | Blocked (PII Found) | `VALIDATION` | Activated only when "Block if PII detected" is enabled and PII was found. |
| `metrics` | Metrics | `METRICS` | PII redaction/restoration counts for eval_metrics.json. |

#### Settings (Widgets)

| Key | Label | Control | Default | Options / Range | Advanced | Description |
| --- | --- | --- | --- | --- | --- | --- |
| `mode` | Mode | `select` | `redact` | Options: `redact` (Redact PII before LLM (0 tokens)), `restore` (Restore placeholders locally (0 tokens)) | No | — |
| `redactPersonnummer` | Mask Swedish personnummer / samordningsnummer | `boolean` | `true` | — | No | — |
| `redactEmail` | Mask email addresses ([EPOST_N]) | `boolean` | `true` | — | No | — |
| `redactPhone` | Mask phone numbers ([TELEFON_N]) | `boolean` | `true` | — | No | — |
| `redactBankAccount` | Mask IBAN / Bankgiro / PlusGiro / bank accounts ([KONTO_N]) | `boolean` | `true` | — | No | — |
| `strictPersonnummerLuhn` | Require valid Luhn checksum for 10/12-digit personnummer | `boolean` | `false` | — | Yes | — |
| `customRegex` | Custom rules (one TAG=regex per line) | `textarea` | *(empty)* | — | Yes | KUNDNR=KND-\d{6} ORGNR=\b55\d{4}-\d{4}\b |
| `blockIfPiiDetected` | Strict compliance gate: block on fail port if PII found | `boolean` | `false` | — | Yes | — |

---

### Gate: Human Review Checkpoint (`gate.human_review`)

Human-in-the-loop approval checkpoint with editable reviewer notes.

**Technical behavior:** Zero-token governance gate before file delivery or example harvesting. Supports manual Approve/Reject, human text edits, or optional auto-approval above an eval threshold.

#### Inputs

| Port ID | Label | Data Type | Required | Description |
| --- | --- | --- | --- | --- |
| `content` | Candidate | `TEXT` | Yes | Content awaiting human review. |
| `metrics` | Eval Metrics | `METRICS` | No | Optional metrics used for auto-approve threshold. |

#### Outputs

| Port ID | Label | Data Type | Description |
| --- | --- | --- | --- |
| `approved` | Approved | `TEXT` | Emitted ONLY when approved (human-edited override if supplied). |
| `rejected` | Rejected / Pending | `VALIDATION` | Emitted when pending human review or rejected. |

#### Settings (Widgets)

| Key | Label | Control | Default | Options / Range | Advanced | Description |
| --- | --- | --- | --- | --- | --- | --- |
| `decision` | Reviewer decision | `select` | `pending` | Options: `pending` (Pending review (block downstream)), `approved` (Approved (release downstream)), `rejected` (Rejected (route to rejected)) | No | — |
| `reviewerNote` | Reviewer note | `text` | *(empty)* | — | No | Optional audit note explaining approval or rejection |
| `autoApproveAboveScore` | Auto-approve when eval score >= threshold | `boolean` | `false` | — | Yes | — |
| `autoApproveThreshold` | Auto-approve threshold (0.0 – 1.0) | `number` | `0.92` | Range: 0..1; Step: 0.02 | Yes | — |
| `editedOverride` | Human-edited replacement text (optional) | `textarea` | *(empty)* | — | Yes | Leave blank to forward upstream candidate unchanged |
