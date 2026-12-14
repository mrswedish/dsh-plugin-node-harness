# Node Harness (`@deepseek-ai/dsh-plugin-node-harness`)

> 🇬🇧 **[English README](README.md)** · 📚 **[Dokumentationsnav (`docs/`)](docs/README.md)** · 🧩 **[Nodreferens (31 noder, SV)](docs/nodes/sv/README.md)** · 🩺 **[Klinisk Testbädd (MedGemma 2 vs. Gemma 4)](docs/workflows/sv/klinisk-oversikt.md)**

**Ett ComfyUI-inspirerat visuellt nodflödessystem, en Meta-Harness-optimeringsstudio och en svensk klinisk utvärderingstestbädd — byggt som ett helt fristående Cordis-plugin för [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness).**

Designa, inspektera, felsök och benchmarka flerstegsflöden för AI direkt inne i DeepSeek Harness Web & Desktop — med **noll ändringar i DeepSeek Harness kärna** och **noll svarta lådor**.

![Kontrastivt klassificeringsflöde på canvasen](docs/images/contrastive-classifier-graph.png)

---

## Inspiration & Bakgrund

Detta plugin är direkt inspirerat av Hugging Face YouTube-videon **["Don't Train the Model, Evolve the Harness"](https://www.youtube.com/watch?v=yZS9o1nhwBw)** och Meta-Harness-metodiken: i stället för att finjustera svårgenomträngliga modellvikter behandlar du hela *harnesk-kedjan* runt modellen (terminologiförtydligande, retrieval, routing, deterministiska kodkontroller, schema-landning och empirisk multi-trial-utvärdering) som en öppen, versionshanterad och mätbar artefakt uppbackad av råa, okomprimerade körningsloggar.

---

## Syfte & Målbild

AI-flöden i produktion brister sällan bara för att en prompt är halvdålig — de brister för att promptbygge, retrieval, routing, formatering och validering göms i ogenomskinliga skript där ingen ser *vad* som faktiskt nådde modellen, *varför* en kontroll stoppade svaret eller *om* en ändring verkligen ökade träffsäkerheten över flera körningar.

**Node Harness** förenar två principer i en gemensam visuell arbetsyta:

1. **Visuell transparens à la ComfyUI:** Bygg deklarativa DAG-flöden med färgkodade typade portar (`TEXT`, `DOCUMENT`, `PROMPT`, `JSON`, `VALIDATION`, `METRICS`, `ANY`), villkorade `pass`/`fail`-grenar, levande streaming (`Thinking…` / `Generating…` + röd aktiv ram + 30s varning vid stillastående modell), storleksändringsbara noder, Duplicera nod (`⧉` / högerklick / `Cmd+D`), inbyggd nodhjälp (`?` direkt på kortet + fliken **Hjälp**) samt **Trace Inspector** som visar exakt indata, sammansatt prompt, resonemang, råsvar och feldiagnos för varje nod.
2. **Meta-Harness & Empirisk Optimering:** Skilj tydligt mellan **portabel 0-token-kod** (städning, svensk klinisk ordlista, lexikal router, kontrastiv TF-IDF/embedding-retrieval, JSON-schema- & `ICD-10-SE`-kontroller, källtrohetskoll) och **modellspecifika promptar & inställningar** (`manifest.targetModel`). Varje körning skriver en komplett, okomprimerad mapp under `.dsh-harness-runs/`, vilket gör det enkelt att köra end-to-end multi-trial-benchmarks mot `.csv`/`.jsonl`/`.json`-facit (`allPassRate`, `pooledCriterionPassRate`, tokens, P95-latens) och förbättra kedjan systematiskt.

---

## Viktigaste funktionerna

- **100 % fristående Cordis-plugin (`31` noder, `12` arbetsflöden):** Kopplas in i DeepSeek Harness Web & Desktop via `sidebar.panellist`, `main`-ytan, `ctx.connection.rpc` och `ctx.llm` — **noll ändringar** i kärnpaketen (`packages/core`, `packages/llm`, `packages/session`, `apps/`).
- **Inbyggd nodhjälp (`?`) & `Hjälp`-fliken:** Klicka på **`?`** direkt på valfri nod (eller öppna fliken **Hjälp** i Trace Inspector) för att se nodens fulla SV/EN-beskrivning, samtliga ingångar, utgångar och inställningar inklusive standardvärden direkt i UI:t.
- **Svensk Klinisk Testbädd (`MedGemma 2` vs. `Gemma 4`):** Se detaljerade avsnittet nedan om **149 inbyggda `ICD-10-SE`-koder**, **12 kontrastiva referensexempel**, vårdspråkligt A/B-blad + HTML-export samt hur du skalar upp till hela Socialstyrelsens ~33 000 koder.
- **3-stegs Hybridkaskad (Embeddings + Beslutsmodell + LLM):** Kombinera lokala Ollama-embeddings (`embeddinggemma-2:latest`, `bge-m3` m.fl. med `sha256`-cache), 0-LLM kNN-/centroidklassning (`model.embedding_classifier`) och deterministisk policy-/konfidensrouter (`router.decision_model`) så att självklara ärenden avgörs på ~20 ms till **0 LLM-tokens**, medan gränsfall eller högrisk (`RÖD` / personnummer) eskaleras automatiskt till `confirm_challenge` + LLM + Gate eller Mänsklig granskning.
- **Klassmedveten & kontrastiv 0-token-hämtning:** Både `context.tfidf_retriever` och `context.embedding_retriever` stöder lägena `top_k`, `label_primed_contrastive` (Label Primer + 1 exempel/klass + kontrastiva gränsfallspar) och `confirm_challenge` (Draft Verification).
- **End-to-End Multi-Trial Benchmark & Modellväljare direkt på noden:** `eval.workflow_benchmark` kör hela sparade `.dsh-workflows/*.json`-flöden i `N` trials mot `.csv`, `.jsonl` eller `.json` med valfri **Model to benchmark (`modelOverride`)**, rekursionsskydd, nyckelordsrättning (`requiredKeywords`/`redFlagsKeywords`), `allPassRate`, `pooledCriterionPassRate` och utskriftsvänlig HTML-rapport.
- **Strömlinjeformad UX (`SV | EN`):** 2-raders header med `Arkiv ▾`-meny, fällbar `ⓘ`-manifestlåda, `⧉` duplicera nod, `Cmd+Z`/`Cmd+Shift+Z` Ångra/Gör om, dubbelklick för att döpa om noder, körnings-diff (`Jämför`), fil-/mappväljare samt minikarta.
- **20+ filformat + inbyggd OCR för skannade bild-PDF:er:** Läser `.docx`, `.pptx`, `.xlsx`, `.pdf` (med automatisk lokal `pdftoppm` + `tesseract`-OCR på skannade PDF:er och bilder `.png`/`.jpg`), `.csv`, `.tsv`, `.vtt`, `.srt`, `.html`, `.xml`, `.rtf`, `.json`, `.jsonl`, `.yaml`, `.md` och `.txt` utan extra npm-beroenden.
- **1-klicks Export av fristående modul (CLI + REST-API + Bibliotek):** Klicka **Arkiv → Exportera modul…** för att paketera valfritt flöde med exempelbanker och data till en portabel Node.js ≥ 22-mapp helt utan beroende till DeepSeek Harness (**noll `npm install`**).
- **Förstklassigt stöd för lokala modeller (Ollama / MLX):** Inkluderar inbyggt stöd för Ollas `/api/chat` med `think: false` när `Thinking: Av` väljs, levande tidtagare, 30-sekunders stillaståendevarning och filtrering av raderade/inaktuella modelltaggar.

---

## Dokumentationsnav (`docs/`)

| Guide | Svenska | English |
|---|---|---|
| **Dokumentationsnav** | [docs/README.md](docs/README.md) | [docs/README.md](docs/README.md) |
| **Komplett nodreferens (31 noder: in, ut & inställningar)** | [Nodreferens (SV)](docs/nodes/sv/README.md) | [Node Reference (EN)](docs/nodes/en/README.md) |
| **Filformat (När JSON vs CSV / MD / TSV behövs)** | [Filformat & JSON-guide](docs/file-formats.sv.md) | [File Formats Guide](docs/file-formats.md) |
| **Guider för alla arbetsflöden** | [Alla 12 Arbetsflöden (SV)](docs/workflows/sv/README.md) | [General Workflows (EN)](docs/workflows/en/README.md) |
| **Svensk Klinisk Testbädd (`ICD-10-SE`)** | [**Klinisk Testbädd — Översikt & ~33 000 koder**](docs/workflows/sv/klinisk-oversikt.md) | *(Svensk-endast — testas mot svensk kodning)* |

---

## Svensk Klinisk Testbädd (`MedGemma 2` vs. `Gemma 4`)

> ⚠️ **100 % fiktiva fall:** Samtliga journalvignetter under `clinical-scenarios/` och `.dsh-evals/` är helt fiktiva undervisningsfall för teknisk utvärdering — inte medicinskt beslutsstöd.

Syftet med testbädden är att jämföra **`MedGemma 2`** mot **`Gemma 4`** på svensk diagnostik och mäta hur mycket en **deterministisk 0-token-harness** lyfter en engelsk-tränad medicinsk modell utan omträning av modellvikter:

1. **`medgemma2-vs-gemma4-ab.json` — Klinisk A/B-jämförelse (1 fall i taget):** Kör båda modellerna parallellt på samma fall från `clinical-scenarios/cases/*.md` och låter **`eval.clinical_ab_report`** skapa ett vårdspråkligt **Kliniskt Jämförelseblad** (officiell Socialstyrelsen-kodtext, triagenivå med patientsäkerhetsvarning, differentialdiagnoser, röda flaggor, valfri **blindad granskning** `Modell X / Y` samt utskriftsvänlig `output/klinisk-jamforelse.html`). → [Guide](docs/workflows/sv/medgemma2-vs-gemma4-ab.md)
2. **`medgemma2-sv-harness.json` — Den fulla svenska Uplift-kedjan:**
   - `transform.clinical_sv_bridge` (0 tokens): avambiguiserar `AF` (andningsfrekvens vs förmaksflimmer), `HF`, `AT`, `BT`, `POX`, `u.a.`, `dunkömhet`, `släppömhet` samt svenska SI-enheter (`mmol/L`, `g/L`, `µmol/L`) utan att ändra källcitat.
   - `context.tfidf_retriever` (`label_primed_contrastive`): hämtar giltiga klasser + kontrastiva gränsfall ur `.dsh-examples/sv_clinical_guidelines_seed.json`.
   - `gate.schema_landing` + `gate.icd10_se_validator` (0 tokens): fångar ogiltiga amerikanska `ICD-10-CM`-koder (som `G43.909` eller `I82.401`) samt engelsk prosa, skickar giltiga svenska syskonkandidater in i `llm.self_repair` → `flow.branch_merge` → `gate.hallucination_check`. → [Guide](docs/workflows/sv/medgemma2-sv-harness.md)
3. **`sv-clinical-benchmark-suite.json` — 1-klicks 12-fallsbenchmark:**
   - Du behöver **inte** köra `medgemma2-sv-harness.json` i förväg — benchmarknoden kör automatiskt alla 12 fall under `clinical-scenarios/scenarios.csv` rakt genom Uplift-kedjan. Välj modell direkt i fältet **Model to benchmark** för att jämföra Gemma 4 vs MedGemma 2 på identiskt dataset. → [Guide](docs/workflows/sv/sv-clinical-benchmark-suite.md)

### Utökad `ICD-10-SE`-bas & vad som krävs för komplett kodning (~33 000 koder)

- **Utökad bas i [`src/icd10-se.ts`](src/icd10-se.ts) & [`src/seed-data.ts`](src/seed-data.ts):**
  - `ICD10_SE_SUBSET` är utökad från 104 till **149** svenska Socialstyrelsen-koder (uppdaterad i [`examples/data/icd10_se_subset.json`](examples/data/icd10_se_subset.json)).
  - `SV_CLINICAL_SEED_EXAMPLES` är utökad från 6 till **12** kontrastiva referensfall (nu även akuta gränsfall som hjärtinfarkt `I21.9` vs muskuloskeletal bröstsmärta `R07.8`, lungemboli `I26.9` vs KOL `J44.1`, stroke `I63.9` vs TIA `G45.9` i [`examples/examples/sv_clinical_guidelines_seed.json`](examples/examples/sv_clinical_guidelines_seed.json)).
  - **Ny `parseIcd10SeTabular()` + O(1) `WeakMap`-index:** Läser automatiskt Socialstyrelsens tabbseparerade (`.tsv`/`.txt`) och semikolon-/kommaseparerade (`.csv`) filer med snabb uppslagning även för 33 000+ rader.
- **Detta krävs för 100 % komplett svensk kodning (~33 000 koder):**
  1. **Officiella källfilen på disk:** Socialstyrelsen äger distributionstexten för fullständiga `ICD-10-SE`, så den skeppas inte inne i `.tgz`:en. Ladda ner Socialstyrelsens officiella tabellfil, spara den som `.dsh-data/icd10_se_full.tsv` och peka **ICD-10-SE fil** på `gate.icd10_se_validator` och `eval.clinical_ab_report` dit — ingen kod ändras.
  2. **Kontrastiva exempel per specialitet:** Fyll vid behov på `.dsh-examples/sv_clinical_guidelines_seed.json` med 2–3 gränsfall för nya områden (t.ex. psykiatri/ortopedi), så sköter 0-token-gaten hela 33 000-kodstabellen utan att proppa LLM-prompten full.
  3. **Eventuella PAR/DRG-regler vid vårdfakturering:** Om systemet någon gång ska stödja skarp Patientregister-/DRG-rapportering krävs även kontroller för tvingande 4:e-ställiga underkoder, kön-/åldersregler samt `†`/`*` (etiologi/manifestation)-parning som en extra deterministisk gate.

---

## Skärmdumpar

### 1. Live-körning, resonemang (`Thinking…`) & röd aktiv ram
![Live-exekvering och röd aktiv ram](docs/images/live-thinking-red-border.png)

### 2. Multi-Trial Meta-Harness Benchmark på canvasen
![3-Trial Benchmark på canvasen](docs/images/benchmark-suite-canvas.png)

### 3. Sökbar 31-nods-palett (7 kategorier)
| Routing, Kontroller & Basnoder | Utvärdering, Lärloopar & Benchmark |
| :---: | :---: |
| ![Nodpalett basnoder](docs/images/node-palette-meta-harness.png) | ![Nodpalett utvärdering](docs/images/node-palette-eval-benchmark.png) |

---

## Arkitektur & Råa Körningsspår

Varje körning skapar en fristående, okomprimerad spårmapp i workspace:

```text
.dsh-harness-runs/<workflow_slug>/<YYYYMMDD-HHMMSSZ_hex>/
├── workflow.snapshot.json   # Exakt graf, manifest och aktiv modell vid körningen
├── run_summary.json         # Status, total tid, tokenåtgång, sparade filer & fel
├── eval_metrics.json        # Aggregerade Meta-Harness-mätetal (när eval körs)
└── traces/
    ├── 01_input-doc_input-document.json
    ├── 02_sv-bridge_transform-clinical-sv-bridge.json
    └── ...
```

Se fullständig arkitekturdiagram i [README.md](README.md#architecture), detaljerad dokumentation för alla **31 noder** i [Nodreferens (SV)](docs/nodes/sv/README.md) och genomgång av alla **12 arbetsflöden** i [Arbetsflöden (SV)](docs/workflows/sv/README.md).

---

## Installation i DeepSeek Harness

### Alternativ 0 — DeepSeek Harness Desktop (1-klicks `.tgz`-paket)
1. Ladda ner `deepseek-ai-dsh-plugin-node-harness-<version>.tgz` från [GitHub Releases](https://github.com/mrswedish/dsh-plugin-node-harness/releases) (eller kopiera direktlänken till `.tgz`-filen).
2. Öppna **DeepSeek Harness Desktop → Plugins → Install** och klistra in URL:en eller den lokala filsökvägen till `.tgz`-filen.

### Alternativ A — Snabbinstallation i källkodsklon (`deepseek-harness`)
```bash
git clone https://github.com/mrswedish/dsh-plugin-node-harness.git
cd dsh-plugin-node-harness
./scripts/install-into-dsh.sh /sokvag/till/deepseek-harness

cd /sokvag/till/deepseek-harness
pnpm install && pnpm run build:artifacts && pnpm run dev:web
```

### Tips för lokala modeller (Ollama / MLX)
- Du behöver **ingen** moln-nyckel (`DEEPSEEK_API_KEY`) för lokala modeller — konfigurera din lokala Ollama-provider (`http://localhost:11434/v1`) under **Settings → Models** i DeepSeek Harness.
- För snabba multi-trial-benchmarks: fäll ut **Avancerat** på `LLM: Model Runner` och sätt **Thinking / resonemangsnivå → `Av (utan thinking)`** så anropas Ollama automatiskt via `/api/chat` med `think: false`.

---

## Tester & Licens

```bash
# Kör samtliga enhets- & integrationstester för Node Harness
npx vitest run packages/workflow/plugin-node-harness/tests/

# Bygg Host + Client + Fristående runtime + Web-app
pnpm run build:artifacts && pnpm run build:check
```

Publicerad under [MIT-licens](LICENSE).
