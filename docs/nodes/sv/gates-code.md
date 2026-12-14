# Kontroller & Kod-noder (Kontroller & Kod)

[← Alla noder (SV)](./README.md) · [🇬🇧 English version](../en/gates-code.md) · [Dokumentationsnav](../../README.md)

> Den här sidan är automatiskt synkad från pluginets live-register (`6` noder i kategorin **Kontroller & Kod**). Klicka på **`?`** direkt på valfritt nodkort i canvasen för att se samma dokumentation inuti DeepSeek Harness.

- **Gate: Format- & Rubrikkontroll** (`gate.format_source_check`) — 3 in / 3 out / 6 inställningar
- **Gate: JSON Schema-landning** (`gate.schema_landing`) — 2 in / 5 out / 5 inställningar
- **Gate: ICD-10-SE & Klinisk Säkerhetskoll** (`gate.icd10_se_validator`) — 2 in / 5 out / 5 inställningar
- **Gate: Källtrohet & Hallucinationskoll** (`gate.hallucination_check`) — 2 in / 4 out / 6 inställningar
- **Gate: PII-tvätt & Återställare (0 tokens)** (`gate.pii_redactor`) — 3 in / 6 out / 8 inställningar
- **Gate: Mänsklig Granskning (HITL)** (`gate.human_review`) — 2 in / 2 out / 5 inställningar

---

### Gate: Format- & Rubrikkontroll (`gate.format_source_check`)

0-token reparation av kodblock samt kontroll av obligatoriska rubriker (stöder |-alias) och nyckelord.

**Teknisk specifikation:** Zero-token deterministic code gate that repairs broken fences, checks required headings/fields and keywords, and routes to pass or fail.

#### Ingångar (Inputs)

| Port-ID | Namn | Datatyp | Krävs | Beskrivning |
| --- | --- | --- | --- | --- |
| `content` | Content | `TEXT` | Ja | Model output text to repair and validate. |
| `source` | Source Doc | `DOCUMENT` | Nej | Optional original source document for sanity cross-checks. |
| `prompt` | Prompt Spec | `PROMPT` | Nej | Optional upstream Prompt Builder payload to inherit required sections from. |

#### Utgångar (Outputs)

| Port-ID | Namn | Datatyp | Beskrivning |
| --- | --- | --- | --- |
| `pass` | Pass | `TEXT` | Emitted ONLY when all deterministic checks pass (cleaned output). |
| `fail` | Fail | `VALIDATION` | Emitted ONLY when validation fails (structured error report). |
| `report` | Report | `VALIDATION` | Always emitted structured validation report for logging or auditing. |

#### Inställningar (Widgets)

| Nyckel | Fält | Typ | Standard | Val / Gränser | Avancerat | Beskrivning |
| --- | --- | --- | --- | --- | --- | --- |
| `requiredHeadings` | Required headings / keys (use \| for aliases) | `textarea` | *(empty)* | — | Nej | One heading per line (e.g. Syfte & Kontext \| Syfte & Kontent) |
| `requiredKeywords` | Required keywords (optional) | `text` | *(empty)* | — | Nej | Comma-separated keywords that must appear in output |
| `minLength` | Minimum characters | `number` | `40` | Range: 0..10000; Step: 10 | Ja | — |
| `autoRepairFences` | Auto-repair broken markdown/JSON fences | `boolean` | `true` | — | Ja | — |
| `requireNonEmpty` | Require non-empty output | `boolean` | `true` | — | Ja | — |
| `failureMode` | On check mismatch | `select` | `fail` | Options: `fail` (Hard fail (route to fail port)), `warn` (Warn only (pass with warnings)) | Ja | — |

---

### Gate: JSON Schema-landning (`gate.schema_landing`)

0-token JSON-extraktion, syntaxreparation och strikt fält-/typ-/enum-validering.

**Teknisk specifikation:** Zero-token JSON extractor, syntax repairer, and schema validator. Routes valid structured objects to pass and malformed payloads to fail.

#### Ingångar (Inputs)

| Port-ID | Namn | Datatyp | Krävs | Beskrivning |
| --- | --- | --- | --- | --- |
| `content` | Raw Text | `TEXT` | Nej | Raw model text containing JSON (may include Markdown fences or surrounding prose). |
| `json` | JSON Input | `JSON` | Nej | Pre-parsed JSON object if already available. |

#### Utgångar (Outputs)

| Port-ID | Namn | Datatyp | Beskrivning |
| --- | --- | --- | --- |
| `pass` | Pass (JSON) | `JSON` | Validated and optionally normalized JSON object. |
| `passText` | Pass (Text) | `TEXT` | Pretty-printed JSON string when passed. |
| `fail` | Fail | `VALIDATION` | Structured validation error report when schema checks fail. |
| `report` | Report | `VALIDATION` | Always emitted validation report. |
| `metrics` | Metrics | `METRICS` | Schema validation metrics for Meta-Harness evaluation. |

#### Inställningar (Widgets)

| Nyckel | Fält | Typ | Standard | Val / Gränser | Avancerat | Beskrivning |
| --- | --- | --- | --- | --- | --- | --- |
| `schemaSpec` | JSON schema contract | `textarea` | `{   "required": [     "category",     "summar...` | — | Nej | {"required":["..."],"properties":{"field":{"type":"string"}}} |
| `extractFromMarkdown` | Extract JSON from Markdown fences / prose | `boolean` | `true` | — | Nej | — |
| `repairTrailingCommas` | Repair trailing commas | `boolean` | `true` | — | Ja | — |
| `stripUnknownFields` | Strip undeclared fields not in properties | `boolean` | `false` | — | Ja | — |
| `failureMode` | On schema violation | `select` | `fail` | Options: `fail` (Hard fail (route to fail port)), `warn` (Warn only (pass with warnings)) | Ja | — |

---

### Gate: ICD-10-SE & Klinisk Säkerhetskoll (`gate.icd10_se_validator`)

0-token svensk klinisk gate: validerar ICD-10-SE (fångar US ICD-10-CM med förslag), svensk prosa, >=2 diffdiagnoser, redFlags & triagenivå.

**Teknisk specifikation:** 0-token Swedish clinical gate validating ICD-10-SE codes (catching US ICD-10-CM drift and suggesting valid Swedish codes), Swedish language, >=2 differentials, non-empty redFlags, and triageLevel.

#### Ingångar (Inputs)

| Port-ID | Namn | Datatyp | Krävs | Beskrivning |
| --- | --- | --- | --- | --- |
| `content` | Raw Text / JSON | `TEXT` | Nej | Clinical JSON response text from an LLM node. |
| `json` | JSON Input | `JSON` | Nej | Pre-parsed JSON object (e.g. from gate.schema_landing). |

#### Utgångar (Outputs)

| Port-ID | Namn | Datatyp | Beskrivning |
| --- | --- | --- | --- |
| `pass` | Pass (JSON) | `JSON` | Validated and normalized clinical JSON object. |
| `passText` | Pass (Text) | `TEXT` | Pretty-printed JSON string when clinical checks pass. |
| `fail` | Fail | `VALIDATION` | Validation failure report with Swedish ICD-10-SE candidate suggestions for llm.self_repair. |
| `report` | Report | `VALIDATION` | Always emitted clinical validation report. |
| `metrics` | Metrics | `METRICS` | Clinical gate metrics (ICD-10-SE validity, US drift detection, language check). |

#### Inställningar (Widgets)

| Nyckel | Fält | Typ | Standard | Val / Gränser | Avancerat | Beskrivning |
| --- | --- | --- | --- | --- | --- | --- |
| `icd10File` | ICD-10-SE subset file | `file` | `.dsh-data/icd10_se_subset.json` | — | Nej | .dsh-data/icd10_se_subset.json |
| `minDifferentials` | Minimum differential diagnoses | `number` | `2` | Range: 0..10; Step: 1 | Nej | — |
| `minRedFlags` | Minimum red flags | `number` | `1` | Range: 0..10; Step: 1 | Ja | — |
| `enforceSwedishLanguage` | Enforce Swedish in diagnosisSv & reasoningSv | `boolean` | `true` | — | Nej | — |
| `failureMode` | On validation failure | `select` | `fail` | Options: `fail` (Hard fail (route to fail port)), `warn_pass` (Warn only (pass with warnings)) | Nej | — |

---

### Gate: Källtrohet & Hallucinationskoll (`gate.hallucination_check`)

0-token kontroll av siffror, datum, egennamn och citat mot källtexten.

**Teknisk specifikation:** Zero-token deterministic source-grounding check. Verifies numbers, dates, quoted spans, and named entities against the source document and computes a grounding score.

#### Ingångar (Inputs)

| Port-ID | Namn | Datatyp | Krävs | Beskrivning |
| --- | --- | --- | --- | --- |
| `content` | Model Output | `TEXT` | Ja | Generated text to verify against the source. |
| `source` | Source Doc | `DOCUMENT` | Ja | Ground-truth source document. |

#### Utgångar (Outputs)

| Port-ID | Namn | Datatyp | Beskrivning |
| --- | --- | --- | --- |
| `pass` | Pass | `TEXT` | Emitted ONLY when groundingScore >= minGroundingScore. |
| `fail` | Fail | `VALIDATION` | Emitted ONLY when grounding check fails. |
| `report` | Report | `VALIDATION` | Full grounding breakdown with unsupported claims. |
| `metrics` | Metrics | `METRICS` | Grounding score and unsupported count for Meta-Harness. |

#### Inställningar (Widgets)

| Nyckel | Fält | Typ | Standard | Val / Gränser | Avancerat | Beskrivning |
| --- | --- | --- | --- | --- | --- | --- |
| `minGroundingScore` | Minimum grounding score (0.0 – 1.0) | `number` | `0.85` | Range: 0..1; Step: 0.05 | Nej | — |
| `checkNumbersAndDates` | Verify numbers, dates, and percentages | `boolean` | `true` | — | Nej | — |
| `checkCapitalizedEntities` | Verify named entities and acronyms | `boolean` | `true` | — | Nej | — |
| `checkQuotedSpans` | Verify quoted spans ("...") | `boolean` | `true` | — | Nej | — |
| `ignoredTerms` | Allowed / ignored terms (comma-separated) | `text` | `Framgår ej av underlaget, AI, Q1, Steg 1, Steg 2` | — | Ja | — |
| `failureMode` | On grounding failure | `select` | `fail` | Options: `fail` (Hard fail (route to fail port)), `warn` (Warn only (pass with warnings)) | Ja | — |

---

### Gate: PII-tvätt & Återställare (0 tokens) (`gate.pii_redactor`)

Maskerar svenska personnummer, e-post, telefon och konton/IBAN före moln-LLM — och kan återställa dem lokalt efteråt.

**Teknisk specifikation:** Zero-token privacy guard that masks Swedish personnummer, emails, phone numbers, IBAN/Bankgiro/PlusGiro accounts, and custom patterns before cloud LLM calls — and can restore them locally afterward.

#### Ingångar (Inputs)

| Port-ID | Namn | Datatyp | Krävs | Beskrivning |
| --- | --- | --- | --- | --- |
| `document` | Document | `DOCUMENT` | Nej | Source document to scrub before prompting. |
| `text` | Text | `TEXT` | Nej | Plain text input (or LLM response text when mode = restore). |
| `redactionMap` | Redaction Map | `JSON` | Nej | Redaction vault from an upstream PII Redactor (required in restore mode). |

#### Utgångar (Outputs)

| Port-ID | Namn | Datatyp | Beskrivning |
| --- | --- | --- | --- |
| `clean` | Clean / Restored Text | `TEXT` | Scrubbed text safe for cloud LLMs (or restored text in restore mode). |
| `document` | Clean Document | `DOCUMENT` | Updated DocumentPayload with scrubbed/restored text. |
| `redactionMap` | Redaction Map | `JSON` | Local placeholder-to-original map (wire to a downstream restore node). |
| `report` | Audit Report | `VALIDATION` | Deterministic PII audit report listing counts per category. |
| `fail` | Blocked (PII Found) | `VALIDATION` | Activated only when "Block if PII detected" is enabled and PII was found. |
| `metrics` | Metrics | `METRICS` | PII redaction/restoration counts for eval_metrics.json. |

#### Inställningar (Widgets)

| Nyckel | Fält | Typ | Standard | Val / Gränser | Avancerat | Beskrivning |
| --- | --- | --- | --- | --- | --- | --- |
| `mode` | Mode | `select` | `redact` | Options: `redact` (Redact PII before LLM (0 tokens)), `restore` (Restore placeholders locally (0 tokens)) | Nej | — |
| `redactPersonnummer` | Mask Swedish personnummer / samordningsnummer | `boolean` | `true` | — | Nej | — |
| `redactEmail` | Mask email addresses ([EPOST_N]) | `boolean` | `true` | — | Nej | — |
| `redactPhone` | Mask phone numbers ([TELEFON_N]) | `boolean` | `true` | — | Nej | — |
| `redactBankAccount` | Mask IBAN / Bankgiro / PlusGiro / bank accounts ([KONTO_N]) | `boolean` | `true` | — | Nej | — |
| `strictPersonnummerLuhn` | Require valid Luhn checksum for 10/12-digit personnummer | `boolean` | `false` | — | Ja | — |
| `customRegex` | Custom rules (one TAG=regex per line) | `textarea` | *(empty)* | — | Ja | KUNDNR=KND-\d{6} ORGNR=\b55\d{4}-\d{4}\b |
| `blockIfPiiDetected` | Strict compliance gate: block on fail port if PII found | `boolean` | `false` | — | Ja | — |

---

### Gate: Mänsklig Granskning (HITL) (`gate.human_review`)

Godkännandesteg för mänsklig kontroll med egna granskningsnoteringar.

**Teknisk specifikation:** Zero-token governance gate before file delivery or example harvesting. Supports manual Approve/Reject, human text edits, or optional auto-approval above an eval threshold.

#### Ingångar (Inputs)

| Port-ID | Namn | Datatyp | Krävs | Beskrivning |
| --- | --- | --- | --- | --- |
| `content` | Candidate | `TEXT` | Ja | Content awaiting human review. |
| `metrics` | Eval Metrics | `METRICS` | Nej | Optional metrics used for auto-approve threshold. |

#### Utgångar (Outputs)

| Port-ID | Namn | Datatyp | Beskrivning |
| --- | --- | --- | --- |
| `approved` | Approved | `TEXT` | Emitted ONLY when approved (human-edited override if supplied). |
| `rejected` | Rejected / Pending | `VALIDATION` | Emitted when pending human review or rejected. |

#### Inställningar (Widgets)

| Nyckel | Fält | Typ | Standard | Val / Gränser | Avancerat | Beskrivning |
| --- | --- | --- | --- | --- | --- | --- |
| `decision` | Reviewer decision | `select` | `pending` | Options: `pending` (Pending review (block downstream)), `approved` (Approved (release downstream)), `rejected` (Rejected (route to rejected)) | Nej | — |
| `reviewerNote` | Reviewer note | `text` | *(empty)* | — | Nej | Optional audit note explaining approval or rejection |
| `autoApproveAboveScore` | Auto-approve when eval score >= threshold | `boolean` | `false` | — | Ja | — |
| `autoApproveThreshold` | Auto-approve threshold (0.0 – 1.0) | `number` | `0.92` | Range: 0..1; Step: 0.02 | Ja | — |
| `editedOverride` | Human-edited replacement text (optional) | `textarea` | *(empty)* | — | Ja | Leave blank to forward upstream candidate unchanged |
