# Indata-noder (Indata)

[← Alla noder (SV)](./README.md) · [🇬🇧 English version](../en/input.md) · [Dokumentationsnav](../../README.md)

> Den här sidan är automatiskt synkad från pluginets live-register (`1` noder i kategorin **Indata**). Klicka på **`?`** direkt på valfritt nodkort i canvasen för att se samma dokumentation inuti DeepSeek Harness.

- **Indata: Text / Dokumentkälla** (`input.document`) — 0 in / 3 out / 6 inställningar

---

### Indata: Text / Dokumentkälla (`input.document`)

Läser inklistrad text, fil (.docx, .pdf, .xlsx, .pptx, .csv, .vtt, .srt, .html, .md, .txt, .json…) eller en hel mapp i workspace.

**Teknisk specifikation:** Supplies source text from inline notes, a local file (.docx, .pdf, .xlsx, .pptx, .csv, .vtt, .srt, .html, .md, .txt, .json...), or a workspace folder.

#### Ingångar (Inputs)

*Inga ingångsportar.*

#### Utgångar (Outputs)

| Port-ID | Namn | Datatyp | Beskrivning |
| --- | --- | --- | --- |
| `document` | Document | `DOCUMENT` | Source text paired with word count, line count, source file/folder, and timestamp. |
| `text` | Text | `TEXT` | Plain or combined extracted source text. |
| `files` | Files List | `JSON` | Array of extracted file objects (multi-file list when Source mode = folder, or 1-item array for file). |

#### Inställningar (Widgets)

| Nyckel | Fält | Typ | Standard | Val / Gränser | Avancerat | Beskrivning |
| --- | --- | --- | --- | --- | --- | --- |
| `sourceMode` | Source mode | `select` | `inline` | Options: `inline` (Inline text), `file` (Workspace file (DOCX, PDF, XLSX, PPTX, CSV, VTT, MD, TXT...)), `folder` (Workspace folder (batch read)) | Nej | — |
| `filePath` | Workspace file path | `file` | *(empty)* | — | Nej | Workspace-relative file path (used when Source mode = file). |
| `folderPath` | Workspace folder path | `folder` | *(empty)* | — | Nej | Workspace-relative folder path (used when Source mode = folder). |
| `text` | Source text | `textarea` | *(empty)* | — | Nej | Paste meeting notes or source text here... |
| `includeSubfolders` | Include subfolders (folder mode) | `boolean` | `false` | — | Ja | — |
| `maxFiles` | Max files to read (folder mode) | `number` | `20` | Range: 1..100; Step: 1 | Ja | — |
