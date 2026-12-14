# Input Nodes

[← All Nodes (EN)](./README.md) · [🇸🇪 Svensk version](../sv/input.md) · [Documentation Hub](../../README.md)

> Auto-generated from the live plugin registry (`1` nodes in **Input**). Click **`?`** on any canvas node card to open this exact port & setting reference inside DeepSeek Harness.

- **Input: Text / Document Source** (`input.document`) — 0 in / 3 out / 6 settings

---

### Input: Text / Document Source (`input.document`)

Reads inline text, a multi-format file (.docx, .pdf, .xlsx, .pptx, .csv, .vtt, .srt, .html, .md, .txt, .json...), or a workspace folder.

**Technical behavior:** Supplies source text from inline notes, a local file (.docx, .pdf, .xlsx, .pptx, .csv, .vtt, .srt, .html, .md, .txt, .json...), or a workspace folder.

#### Inputs

*No input ports.*

#### Outputs

| Port ID | Label | Data Type | Description |
| --- | --- | --- | --- |
| `document` | Document | `DOCUMENT` | Source text paired with word count, line count, source file/folder, and timestamp. |
| `text` | Text | `TEXT` | Plain or combined extracted source text. |
| `files` | Files List | `JSON` | Array of extracted file objects (multi-file list when Source mode = folder, or 1-item array for file). |

#### Settings (Widgets)

| Key | Label | Control | Default | Options / Range | Advanced | Description |
| --- | --- | --- | --- | --- | --- | --- |
| `sourceMode` | Source mode | `select` | `inline` | Options: `inline` (Inline text), `file` (Workspace file (DOCX, PDF, XLSX, PPTX, CSV, VTT, MD, TXT...)), `folder` (Workspace folder (batch read)) | No | — |
| `filePath` | Workspace file path | `file` | *(empty)* | — | No | Workspace-relative file path (used when Source mode = file). |
| `folderPath` | Workspace folder path | `folder` | *(empty)* | — | No | Workspace-relative folder path (used when Source mode = folder). |
| `text` | Source text | `textarea` | *(empty)* | — | No | Paste meeting notes or source text here... |
| `includeSubfolders` | Include subfolders (folder mode) | `boolean` | `false` | — | Yes | — |
| `maxFiles` | Max files to read (folder mode) | `number` | `20` | Range: 1..100; Step: 1 | Yes | — |
