# Utdata-noder (Utdata)

[← Alla noder (SV)](./README.md) · [🇬🇧 English version](../en/output.md) · [Dokumentationsnav](../../README.md)

> Den här sidan är automatiskt synkad från pluginets live-register (`2` noder i kategorin **Utdata**). Klicka på **`?`** direkt på valfritt nodkort i canvasen för att se samma dokumentation inuti DeepSeek Harness.

- **Utdata: Resultatvisare & Filsparare** (`output.result_viewer`) — 3 in / 1 out / 3 inställningar
- **Utdata: Formaterad Förhandsvisare** (`output.rich_viewer`) — 3 in / 1 out / 2 inställningar

---

### Utdata: Resultatvisare & Filsparare (`output.result_viewer`)

Levererar färdigt resultat eller felrapport och kan spara till fil i workspace.

**Teknisk specifikation:** Displays the finished workflow output in the UI and optionally writes it to a file inside the active workspace.

#### Ingångar (Inputs)

| Port-ID | Namn | Datatyp | Krävs | Beskrivning |
| --- | --- | --- | --- | --- |
| `content` | Content | `TEXT` | Nej | Final Markdown or plain-text result. |
| `validation` | Validation / Fail | `VALIDATION` | Nej | Optional validation report (e.g. connected to a Gate fail port). |
| `any` | Any Data | `ANY` | Nej | Fallback input accepting any structured value. |

#### Utgångar (Outputs)

| Port-ID | Namn | Datatyp | Beskrivning |
| --- | --- | --- | --- |
| `result` | Delivered Output | `TEXT` | Final rendered text content. |

#### Inställningar (Widgets)

| Nyckel | Fält | Typ | Standard | Val / Gränser | Avancerat | Beskrivning |
| --- | --- | --- | --- | --- | --- | --- |
| `saveToFile` | Save output to workspace file | `boolean` | `false` | — | Nej | — |
| `outputPath` | Output file path | `save-file` | `output/motessammanfattning.md` | — | Nej | Workspace-relative file path when Save output is enabled. |
| `includeMetadataHeader` | Prepend run metadata frontmatter | `boolean` | `false` | — | Nej | — |

---

### Utdata: Formaterad Förhandsvisare (`output.rich_viewer`)

Renderar formaterad Markdown, JSON eller bilder direkt inuti nodkortet på canvasen.

**Teknisk specifikation:** Renders formatted Markdown, pretty JSON, or images directly inside the resizable node card on the canvas (connect after Output Saver or any node).

#### Ingångar (Inputs)

| Port-ID | Namn | Datatyp | Krävs | Beskrivning |
| --- | --- | --- | --- | --- |
| `content` | Text / Markdown | `TEXT` | Nej | Formatted Markdown, plain text, or image URL/data-URI. |
| `json` | JSON / Media | `JSON` | Nej | Structured JSON object or media payload (`{ imageUrl, caption }`). |
| `any` | Any | `ANY` | Nej | Fallback input accepting any data type. |

#### Utgångar (Outputs)

| Port-ID | Namn | Datatyp | Beskrivning |
| --- | --- | --- | --- |
| `passthrough` | Passthrough | `TEXT` | Forwards rendered text unchanged to any downstream node. |

#### Inställningar (Widgets)

| Nyckel | Fält | Typ | Standard | Val / Gränser | Avancerat | Beskrivning |
| --- | --- | --- | --- | --- | --- | --- |
| `renderMode` | Display format | `select` | `auto` | Options: `auto` (Auto-detect (Markdown / JSON / Image)), `markdown` (Formatted Markdown), `json` (Pretty JSON), `image` (Image preview (URL / base64)), `text` (Plain text) | Nej | — |
| `caption` | Preview title / caption (optional) | `text` | *(empty)* | — | Nej | e.g. Färdig mötessammanfattning |
