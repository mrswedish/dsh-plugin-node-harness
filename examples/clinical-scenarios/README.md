# Svenska Kliniska Testscenarier (100 % fiktiva fall)

Den här mappen ligger helt synligt i din workspace så att både vårdpersonal och tekniker enkelt kan läsa, ändra eller lägga till egna fiktiva patientfall utan att röra någon programkod.

> **OBS:** Samtliga journalvignetter är helt påhittade för teknisk modellutvärdering (**MedGemma 2 vs. Gemma 4**) och får inte användas för verklig patientvård eller innehålla riktiga personuppgifter.

---

## Vad finns i mappen?

- **`cases/*.md`** — Själva patientfallen i ren svensk text (12 fiktiva fall). Filerna innehåller **inget facit** (ingen ICD-kod och ingen triagenivå), så modellerna kan inte "fuska" genom att läsa svaret i texten.
- **`scenarios.csv`** — Facit-tabell för automatisk granskning och 12-fallsbenchmark (kan öppnas i Excel, Apple Numbers eller valfri texteditor). Kolumner:
  - `id`: unikt ID (t.ex. `sv_clin_13`)
  - `title`: läsbart namn för rapporten
  - `specialty`: kliniskt område
  - `caseFile`: sökväg till `.md`-filen under `cases/`
  - `expectedIcd10Se`: giltig svensk Socialstyrelsen-kod ur `.dsh-data/icd10_se_subset.json`
  - `expectedTriage`: `AKUT`, `SKYNDSAMT` eller `PRIMÄRVÅRD`
  - `requiredKeywords`: begrepp som bör nämnas (separera begrepp med `;` och synonymer med `|`)
  - `redFlagsKeywords`: viktiga varningssignaler som måste nämnas under `redFlags`

---

## Så testar eller ändrar du ett enskilt fall (A/B-jämförelse)

1. Öppna flödet **`Klinisk A/B: MedGemma 2 vs. Gemma 4 (Svensk Diagnossättning)`** i Node Harness.
2. Klicka på **`Bläddra…`** i första noden (`Klinisk journalvignett`) och välj valfri fil under `clinical-scenarios/cases/` (t.ex. `09-hjartinfarkt-brostsmarta-akut.md` eller ett eget nytt fall).
3. Tryck **Kör flöde**:
   - Du får ett lättläst kliniskt jämförelseblad direkt på canvasen (huvuddiagnos, svensk ICD-10-SE-benämning, triagenivå, differentialdiagnoser, röda flaggor och resonemang sida vid sida).
   - En utskriftsvänlig HTML-rapport sparas samtidigt till `output/klinisk-jamforelse.html` (dubbelklicka för att öppna i webbläsare).
   - Slå på **`Blindad granskning (dölj modellnamn som Modell X / Y)`** på noden *Klinisk A/B-Granskare* om vårdpersonal ska bedöma svaren utan att veta vilken modell som svarat vad.

## Så lägger du till ett eget nytt fall (#13 osv.)

1. Skapa en ny textfil i `clinical-scenarios/cases/`, t.ex. `13-eget-fall.md`, med själva journaltexten (skriv **inte** in ICD-koden i denna fil).
2. Lägg till en ny rad längst ner i `clinical-scenarios/scenarios.csv` som pekar på `clinical-scenarios/cases/13-eget-fall.md` med önskad `expectedIcd10Se` och `expectedTriage`.
3. Öppna flödet **`Meta-Harness: Svensk Klinisk 12-falls Benchmark`** och tryck **Kör flöde** — ditt nya fall körs automatiskt!

---

## Utökad `ICD-10-SE`-bas & komplett kodning (~33 000 koder)

- **149 inbyggda svenska koder:** Grundregistret i `.dsh-data/icd10_se_subset.json` (`src/icd10-se.ts`) innehåller 149 vanliga primärvårds- och akutkoder, kompletterat med **12 kontrastiva referensexempel** i `.dsh-examples/sv_clinical_guidelines_seed.json` (`src/seed-data.ts`) för bl.a. hjärtinfarkt (`I21.9`) vs muskuloskeletal bröstsmärta (`R07.8`), lungemboli (`I26.9`) vs KOL (`J44.1`) och stroke (`I63.9`) vs TIA (`G45.9`).
- **Skala upp till hela Socialstyrelsens ~33 000 koder (0 kodändringar):** `parseIcd10SeTabular()` läser automatiskt tabbseparerade (`.tsv`/`.txt`) och semikolon-/kommaseparerade (`.csv`) filer med `WeakMap` O(1)-indexering:
  1. Ladda ner Socialstyrelsens officiella `ICD-10-SE`-tabell (Socialstyrelsen äger distributionstexten, därför skeppas den inte inne i `.tgz`:en) och spara den som `.dsh-data/icd10_se_full.tsv`. Peka sedan **ICD-10-SE fil** på `gate.icd10_se_validator` och `eval.clinical_ab_report` dit.
  2. Fyll vid behov på `.dsh-examples/sv_clinical_guidelines_seed.json` med 2–3 kontrastiva gränsfall per nytt specialistområde (t.ex. psykiatri/ortopedi), så sköter 0-token-gaten hela 33 000-kodstabellen utan att tynga ner LLM-prompten.
  3. För skarp PAR/DRG-rapportering läggs vid behov en kompletterande deterministisk gate för tvingande 4:e-ställiga underkoder, kön-/åldersregler och `†`/`*` (etiologi/manifestation)-parning.
