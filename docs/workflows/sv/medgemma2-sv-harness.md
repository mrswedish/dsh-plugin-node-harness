# Flödesguide: `medgemma2-sv-harness.json` (Den fulla svenska Uplift-kedjan)

[← Klinisk översikt](./klinisk-oversikt.md) · [Alla flöden (SV)](./README.md) · [Nodreferens (SV)](../../nodes/sv/README.md)

Detta flöde är själva **Meta-Harness-arkitekturen** för svensk klinisk diagnossättning. Tanken är att kompensera för engelsk-tränade modellers typiska fallgropar på svenska journaler med **deterministisk 0-token-kod före och efter LLM-anropet** — så att även en modell som annars blandar ihop `AF` (andningsfrekvens vs förmaksflimmer), `mmol/L` (vs `mg/dL`) eller amerikanska `ICD-10-CM`-koder landar rätt.

---

## Kedjan från indata till säkrad diagnos

1. **`Transform: Klinisk SV-Terminologibrygga` (`transform.clinical_sv_bridge` — 0 tokens)**
   - Skannar patienttexten med kontextkänsliga regexar **utan att skriva över källorden**.
   - Lägger till ett kompakt `[SVENSK KLINISK ORDLISTA FÖR DETTA FALL]`-block som förtydligar t.ex. `AF 28/min` → *Andningsfrekvens / Respiratory rate (INTE Atrial Fibrillation)*, `HF 108` → *Hjärtfrekvens*, `fP-Glukos 14,8` → *mmol/L (INTE mg/dL)* och `Hb 112` → *g/L (INTE g/dL)*.
2. **`Kontext: TF-IDF Exempelhämtare` (`context.tfidf_retriever` — 0 tokens, läge `label_primed_contrastive`)**
   - Hämtar från `.dsh-examples/sv_clinical_guidelines_seed.json` (12 kontrastiva referensfall):
     - Giltiga klasser (`Label Primer`)
     - 1 bäst matchande exempel per klass (`Coverage Block`)
     - Kontrastiva gränsfallspar nära aktuellt patientfall (t.ex. `N30.0` cystit vs `N10.9` pyelonefrit, `I21.9` hjärtinfarkt vs `R07.8` muskuloskeletal bröstsmärta, `I63.9` stroke vs `G45.9` TIA).
3. **`Kontext: Prompt & Strukturbyggare` + `LLM: Model Runner`**
   - Tillåter modellen att resonera på engelska internt (om lokal `Thinking`-modell används) men kräver ett rent svenskt JSON-objekt med `primaryIcd10Se`, `diagnosisSv`, `differentialDiagnoses`, `redFlags`, `reasoningSv` och `triageLevel`.
4. **Dubbel Gate + Självreparation (`llm.self_repair`):**
   - Först `Gate: JSON Schema / Landing` som extraherar/reparerar JSON.
   - Därefter `Gate: ICD-10-SE & Klinisk Säkerhet` (`gate.icd10_se_validator`):
     - Kontrollerar exakt matchning i `.dsh-data/icd10_se_subset.json` (eller komplett `.tsv`-fil).
     - Om modellen svarar med t.ex. amerikansk **`G43.909`** eller **`I82.401`**, fångas felet upp **gratis på 0 tokens**, och gaten skickar ut giltiga svenska syskonkandidater (t.ex. `G43.9`, `I80.2`) i `report.suggestions` ut via `fail`-porten till **`LLM: Guided Gate-Repair`** → **`Flow: Branch Merge`**.
5. **`Gate: Hallucination / Grounding Check` (`gate.hallucination_check` — 0 tokens)**
   - Kontrollerar att angivna vitalparametrar, labbvärden och datum i motiveringen faktiskt finns i källvignetten.
6. **`Output: Result Viewer & File Saver`**
   - Sparar komplett spår under `.dsh-harness-runs/` (indata, ordlista, exempelfall, exakt prompt, eventuellt gate-fail + reparation, slutresultat).

---

## Tips för finjustering
Vill du se exakt hur mycket ordlistan + kontrastiva exempel gör för din valda modell? Duplicera flödet eller kör **[12-fallsbenchmarken](./sv-clinical-benchmark-suite.md)** mot originalet vs. en variant utan brygga/retrieval!
