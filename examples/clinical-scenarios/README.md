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
