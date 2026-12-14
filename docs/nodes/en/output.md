# Output Nodes

[← All Nodes (EN)](./README.md) · [🇸🇪 Svensk version](../sv/output.md) · [Documentation Hub](../../README.md)

> Auto-generated from the live plugin registry (`2` nodes in **Output**). Click **`?`** on any canvas node card to open this exact port & setting reference inside DeepSeek Harness.

- **Output: Result Viewer & File Saver** (`output.result_viewer`) — 3 in / 1 out / 3 settings
- **Output: Rich Preview Viewer** (`output.rich_viewer`) — 3 in / 1 out / 2 settings

---

### Output: Result Viewer & File Saver (`output.result_viewer`)

Delivers final output or validation failure reports and optionally writes to a workspace file.

**Technical behavior:** Displays the finished workflow output in the UI and optionally writes it to a file inside the active workspace.

#### Inputs

| Port ID | Label | Data Type | Required | Description |
| --- | --- | --- | --- | --- |
| `content` | Content | `TEXT` | No | Final Markdown or plain-text result. |
| `validation` | Validation / Fail | `VALIDATION` | No | Optional validation report (e.g. connected to a Gate fail port). |
| `any` | Any Data | `ANY` | No | Fallback input accepting any structured value. |

#### Outputs

| Port ID | Label | Data Type | Description |
| --- | --- | --- | --- |
| `result` | Delivered Output | `TEXT` | Final rendered text content. |

#### Settings (Widgets)

| Key | Label | Control | Default | Options / Range | Advanced | Description |
| --- | --- | --- | --- | --- | --- | --- |
| `saveToFile` | Save output to workspace file | `boolean` | `false` | — | No | — |
| `outputPath` | Output file path | `save-file` | `output/motessammanfattning.md` | — | No | Workspace-relative file path when Save output is enabled. |
| `includeMetadataHeader` | Prepend run metadata frontmatter | `boolean` | `false` | — | No | — |

---

### Output: Rich Preview Viewer (`output.rich_viewer`)

Renders formatted Markdown, pretty JSON, or images directly inside the canvas node card.

**Technical behavior:** Renders formatted Markdown, pretty JSON, or images directly inside the resizable node card on the canvas (connect after Output Saver or any node).

#### Inputs

| Port ID | Label | Data Type | Required | Description |
| --- | --- | --- | --- | --- |
| `content` | Text / Markdown | `TEXT` | No | Formatted Markdown, plain text, or image URL/data-URI. |
| `json` | JSON / Media | `JSON` | No | Structured JSON object or media payload (`{ imageUrl, caption }`). |
| `any` | Any | `ANY` | No | Fallback input accepting any data type. |

#### Outputs

| Port ID | Label | Data Type | Description |
| --- | --- | --- | --- |
| `passthrough` | Passthrough | `TEXT` | Forwards rendered text unchanged to any downstream node. |

#### Settings (Widgets)

| Key | Label | Control | Default | Options / Range | Advanced | Description |
| --- | --- | --- | --- | --- | --- | --- |
| `renderMode` | Display format | `select` | `auto` | Options: `auto` (Auto-detect (Markdown / JSON / Image)), `markdown` (Formatted Markdown), `json` (Pretty JSON), `image` (Image preview (URL / base64)), `text` (Plain text) | No | — |
| `caption` | Preview title / caption (optional) | `text` | *(empty)* | — | No | e.g. Färdig mötessammanfattning |
