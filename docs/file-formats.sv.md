# Filformat & Datamappar — När behövs JSON och när räcker CSV / MD / TSV?

[← Dokumentationsnav](./README.md) · [🇬🇧 English version](./file-formats.md) · [Nodreferens](./nodes/sv/README.md)

Node Harness lagrar allt i öppna, mänskligt läsbara filer i din aktiva projektmapp (aldrig i dolda databaser). Här är en tydlig överblick över **vilka filer som måste vara `.json` och varför**, samt var du kan använda **Excel/Numbers-vänliga `.csv`, `.tsv` och vanlig Markdown (`.md`)** i stället.

---

## Snabböversikt över arbetsmapparna

| Mapp i workspace | Syfte | Format som stöds |
|---|---|---|
| `.dsh-workflows/` | Sparade nodgrafer + `manifest.targetModel` | **`.json`** (krävs) |
| `.dsh-examples/` | Facitmärkta exempelbanker för TF-IDF / Embeddings | **`.json`** (krävs) |
| `.dsh-data/` | Kodregister som `icd10_se_subset.json` eller Socialstyrelsens kompletta `icd10_se_full.tsv` | **`.json`**, **`.tsv`**, **`.csv`** eller **`.txt`** |
| `.dsh-evals/` | Testsviter med facit (`doc_classification_dev.jsonl`, `sv_clinical_diagnos_dev.jsonl`) | **`.jsonl`**, **`.json`** eller **`.csv`** |
| `clinical-scenarios/` | Redigerbara fallvignetter (`cases/*.md`) + facitblad (`scenarios.csv`) | **`.md`** + **`.csv`** |
| `.dsh-harness-runs/` | Råa körningsloggar (`workflow.snapshot.json`, `run_summary.json`, `traces/*.json`) | **`.json`** (skapas automatiskt) |
| `output/` | Sparade rapporter, CSV-tabeller, landad JSON och utskriftsvänliga `.html`-blad | **`.md`**, **`.html`**, **`.csv`**, **`.json`** |

---

## När MÅSTE filen vara `.json` — och varför?

### 1. Nodflöden (`.dsh-workflows/*.json`) — **Kräver `.json`**
Ett sparat arbetsflöde innehåller nästlad grafstruktur som inte ryms i en platt tabell:
- `schemaVersion` & `manifest` (namn, beskrivning, `optimizedForModel`, `compatibleFamilies`, `optimizationNotes`)
- `nodes[]` (unikt nod-ID, nodtyp, `{ x, y }`-position, storlek och nodspecifika `params`)
- `edges[]` (exakta portkopplingar `{ source, sourceHandle, target, targetHandle }`)

JSON ger 100 % deterministisk lagring som fungerar både i canvas-editorn, i Git-versionshantering, vid **Arkiv → Exportera modul…** och i den fristående körmotorn utan beroenden.

### 2. Exempelbanker (`.dsh-examples/*.json`) — **Kräver `.json`**
När `context.tfidf_retriever` eller `context.embedding_retriever` gör kontrastiv hämtning (`label_primed_contrastive` / `confirm_challenge`), eller när `memory.example_harvester` automatiskt sparar godkända körningar, lagrar varje post:
- `id` & `sha256`-kontrollsumma (så dubbletter aldrig sparas två gånger)
- `label` (klass eller `ICD-10-SE`-kod för gruppering i Coverage + Kontrastiva par)
- `input` (källtext) och `output` (gyllene exempelsvar eller JSON-objekt)
- valfri `score`, `metadata` och `createdAt`

Eftersom `memory.example_harvester` läser, deduplicerar och uppdaterar filen programmatiskt krävs en strikt strukturerad `.json`-fil.

### 3. Råa körningsspår (`.dsh-harness-runs/<slug>/<run_id>/traces/*.json`) — **Automatisk `.json`**
Skapas automatiskt av motorn varje körning så att `meta.trace_analyzer` och yttre Meta-Harness-loopar exakt kan läsa indata, sammansatt prompt, resonemang, råsvar och valideringsfel för varje nod.

---

## Var du SLIPPER skriva JSON (använd CSV, TSV eller Markdown i stället)

### 1. Testdataset & Facit (`clinical-scenarios/scenarios.csv` eller `.dsh-evals/*`) — **`.csv`, `.jsonl` eller `.json`**
Både `eval.workflow_benchmark` och `eval.dataset_batch_runner` läser:
- **`.csv` (RFC-4180):** Öppna direkt i Excel, Numbers eller LibreOffice Calc. Kolumner som `id`, `caseFile` (pekar på `.md`-fil), `expectedIcd10Se`, `expectedTriage`, `requiredKeywords` och `redFlagsKeywords` mappas automatiskt till facit — inget JSON-citerande behövs!
- **`.jsonl`:** Praktiskt när du har djupare nästlade `expected`-fält per rad (t.ex. dokumentklassificering).
- **`.json`:** Array eller `{ cases: [...] }`.

### 2. Falltexter (`clinical-scenarios/cases/*.md`) — **Ren Markdown (`.md`)**
Falltexterna hålls helt rena från facit (`expectedIcd10Se` / `expectedTriage`) så att språkmodellen aldrig läcker svar ur filen. Du kan skriva nya fall i vanlig `.md`/`.txt` eller välja `.docx`/`.pdf` med **Bläddra…** på indatanoden.

### 3. Skala upp svenskt `ICD-10-SE` till ~33 000 koder — **`.tsv` / `.csv` / `.json`**
`parseIcd10SeTabular()` i pluginet känner automatiskt igen tabbseparerade (`.tsv` / `.txt`), semikolonseparerade (svensk Excel `.csv`) och kommaseparerade filer direkt från **Socialstyrelsen** och indexerar allt i O(1)-tid med `WeakMap`. Lägg bara in Socialstyrelsens fil som `.dsh-data/icd10_se_full.tsv` och ange den sökvägen på `gate.icd10_se_validator` (och `eval.clinical_ab_report`) — inga kodändringar behövs!

### 4. Källdokument i `input.document` — **20+ format stöds direkt**
Läser `.txt`, `.md`, `.csv`, `.tsv`, `.json`, `.jsonl`, `.yaml`, `.html`, `.xml`, `.rtf`, `.vtt`, `.srt`, `.docx`, `.pptx`, `.xlsx`, `.pdf` (inklusive skannade bild-PDF:er via lokal `pdftoppm` + `tesseract` OCR) och bilder (`.png`, `.jpg`, `.webp`, `.tiff`).
