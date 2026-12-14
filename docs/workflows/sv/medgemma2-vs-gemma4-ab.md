# Flödesguide: `medgemma2-vs-gemma4-ab.json` (Klinisk A/B-jämförelse)

[← Klinisk översikt](./klinisk-oversikt.md) · [Alla flöden (SV)](./README.md) · [Nodreferens (SV)](../../nodes/sv/README.md)

Detta flöde jämför **två språkmodeller sida vid sida** (standardkonfigurerat för `MedGemma 2` vs. `Gemma 4`) på samma fiktiva patientvignett och översätter rå JSON-output till ett lättläst **Kliniskt Jämförelseblad** på vanlig svenska — inklusive en sparad, utskriftsvänlig HTML-rapport.

---

## Så fungerar nodkedjan steg för steg

1. **`Indata: Text / Dokumentkälla` (`input.document`)**
   Läser som standard `clinical-scenarios/cases/01-pneumoni-akut.md`. Klicka på **Bläddra…** för att testa vilket annat fall som helst under `clinical-scenarios/cases/`.
2. **`Kontext: Prompt & Strukturbyggare` (`context.prompt_builder`)**
   Bygger exakt samma svenska kliniska JSON-prompt (`primaryIcd10Se`, `diagnosisSv`, `differentialDiagnoses`, `redFlags`, `reasoningSv`, `triageLevel`) för båda modellerna.
3. **Parallella modellgrenar:**
   - **Gren A (`llm_medgemma2`):** `LLM: Model Runner` → `Gate: ICD-10-SE & Klinisk Säkerhet`
   - **Gren B (`llm_gemma4`):** `LLM: Model Runner` → `Gate: ICD-10-SE & Klinisk Säkerhet`
   > 💡 Klicka på rullgardinslistan **Modell-override** i respektive nod om dina lokala Ollama/MLX-taggar heter något annat (t.ex. `alibayram/medgemma:27b` eller `gemma4:26b`).
4. **`Utvärdering: Klinisk A/B-granskare (SV)` (`eval.clinical_ab_report`)**
   Slår upp modellernas föreslagna koder i `.dsh-data/icd10_se_subset.json` (eller din kompletta `.tsv`-fil), visar **Socialstyrelsens officiella kodtext**, flaggar direkt om någon modell föreslår en ogiltig amerikansk `ICD-10-CM`-kod eller underprioriterar en akut patient (`triageLevel`), samt sparar **`output/klinisk-jamforelse.html`**.
5. **`Utdata: Formaterad Förhandsvisare` (`output.rich_viewer`)**
   Visar jämförelsebladet i Markdown direkt i canvasen — klicka på spårfönstret för att läsa eller öppna den sparade HTML-filen i webbläsaren för utskrift/PDF.

---

## Användbart knep: Blindgranskning (`Modell X` vs `Modell Y`)
Öppna **Avancerat** på noden `Klinisk A/B-granskare` och kryssa i **Blind review (dölj modellnamn i tabellen)**. Då visas enbart `Modell X` och `Modell Y` i tabellen så att en läkare eller klinisk granskare kan bedöma det medicinska resonemanget utan förutfattade meningar om vilken modell som svarade vad.
