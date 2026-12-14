# Flödesguide: `sv-clinical-benchmark-suite.json` (12-fallsbenchmark mot facit)

[← Klinisk översikt](./klinisk-oversikt.md) · [Alla flöden (SV)](./README.md) · [Nodreferens (SV)](../../nodes/sv/README.md)

Detta flöde kör **alla 12 fiktiva svenska patientfall** i `clinical-scenarios/scenarios.csv` (med rena falltexter under `clinical-scenarios/cases/*.md`) genom hela **`medgemma2-sv-harness.json`** och räknar automatiskt ut exakt träffsäkerhet, triage-precision, tokenåtgång och latens.

---

## Viktigt att veta före start
- **Du behöver INTE köra `medgemma2-sv-harness.json` manuellt i förväg.** Benchmarknoden i detta flöde startar automatiskt `medgemma2-sv-harness.json` i bakgrunden en gång per testfall i CSV-filen.
- **Vad som testas:** Alla 12 fall bedöms deterministiskt (0 LLM-tokens för rättning) mot kolumnerna i `clinical-scenarios/scenarios.csv`:
  - `expectedIcd10Se`: exakt svensk kod (t.ex. `J18.9`, `G43.9`, `I80.2`, `I21.9`, `I26.9`, `I63.9`)
  - `expectedTriage`: `AKUT`, `SKYNDSAMT` eller `PRIMÄRVÅRD`
  - `requiredKeywords` & `redFlagsKeywords`: kritiska fynd/varningsflaggor som måste finnas med i modellens motivering eller `redFlags` (t.ex. temporalisarterit vid PMR).

---

## Så jämför du t.ex. MedGemma 2 mot Gemma 4 i 12-fallsbenchmarken

1. Öppna flödet **`sv-clinical-benchmark-suite.json`** i Node Harness.
2. Klicka på rullgardinslistan **Model to benchmark (`modelOverride`)** direkt på noden `Eval: Workflow Multi-Trial Benchmark` (`12-falls Klinisk Benchmark`).
3. **Körning 1 (t.ex. Gemma 4):**
   - Välj din lokala Gemma 4-modell (eller lämna *Inherit active* om Gemma 4 redan är aktiv i DSH).
   - Klicka på **Run workflow**. Motorn kör alla 12 fall (ca 12 anrop + ev. självreparationer), visar löpande progress och levererar rapporten direkt i canvasens **Rich Preview Viewer** samt sparar `output/klinisk-benchmark-rapport.md` och `output/klinisk-benchmark-rapport.html`.
4. **Körning 2 (t.ex. MedGemma 2):**
   - Ändra **Model to benchmark** på samma nod till t.ex. `ollama/alibayram/medgemma:27b` (eller ändra **Save baseline to** så första körningen sparas som referens) och klicka **Run workflow** igen.
   - Öppna **Jämför (Diff)** i högra Trace Inspector-panelen eller jämför HTML-rapporterna sida vid sida för att se exakta skillnader i `All-Pass Rate`, `Pooled Criterion Pass Rate`, antal utlösta självreparationer och svarstid.

---

## Egna fall? Ändra bara `.md` och `.csv`
Vill du lägga till ett 13:e fall eller ändra ett värde?
- Lägg en ren falltext utan facit som `clinical-scenarios/cases/13-mitt-fall.md`.
- Lägg till motsvarande rad i `clinical-scenarios/scenarios.csv` i Excel, Numbers eller valfri textredigerare och kör benchmarken direkt igen!
