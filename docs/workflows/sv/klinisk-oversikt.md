# Klinisk Testbädd — MedGemma 2 vs. Gemma 4 (Svensk `ICD-10-SE`)

[← Alla flöden (SV)](./README.md) · [Dokumentationsnav](../../README.md) · [Nodreferens (SV)](../../nodes/sv/README.md) · [Filformat & JSON](../../file-formats.sv.md)

> ⚠️ **Endast fiktiva testfall:** Samtliga 12 fall under `clinical-scenarios/` och `.dsh-evals/sv_clinical_diagnos_dev.jsonl` är 100 % fiktiva undervisningsvignetter och utgör inget medicinskt beslutsstöd.

Den kliniska testbädden i `dsh-plugin-node-harness` låter dig testa om en **deterministisk svensk Meta-Harness (0 LLM-tokens)** kan lyfta en engelsk-tränad medicinsk modell (som **MedGemma 2**) upp till eller förbi en bred språkmodell (som **Gemma 4**) på svensk primärvårds- och akutmedicin — **utan att träna om några modellvikter**.

---

## De tre kliniska flödena (och hur de hänger ihop)

```text
1. Enskilt fall (sida vid sida):    medgemma2-vs-gemma4-ab.json
                                      ├── Gren A: MedGemma 2 + Gate: ICD-10-SE
                                      └── Gren B: Gemma 4    + Gate: ICD-10-SE
                                              ↓
                                    Kliniskt Jämförelseblad + output/klinisk-jamforelse.html

2. Den kompletta Uplift-kedjan:     medgemma2-sv-harness.json
                                      ├── Transform: Klinisk SV-Terminologibrygga (AF, HF, AT, SI-enheter)
                                      ├── Kontext: Kontrastiv TF-IDF (12 guldexempel, t.ex. I21.9 vs R07.8)
                                      ├── LLM: Model Runner (tillåter engelskt Thinking -> svensk JSON)
                                      ├── Gate: JSON Schema + Gate: ICD-10-SE (fångar US-koder -> Self-Repair!)
                                      └── Gate: Hallucinering / Källtrohet

3. Heltäckande 12-fallsbenchmark:   sv-clinical-benchmark-suite.json
                                      └── eval.workflow_benchmark pekar på medgemma2-sv-harness.json
                                          och kör automatiskt alla 12 .md-fall i clinical-scenarios/scenarios.csv
```

### Vanlig fråga: Måste jag köra `medgemma2-sv-harness.json` *innan* jag kör 12-fallsbenchmarken?
**Nej!** `sv-clinical-benchmark-suite.json` innehåller `eval.workflow_benchmark`, som **själv laddar och kör hela `medgemma2-sv-harness.json` i bakgrunden** — 1 gång per testfall i `clinical-scenarios/scenarios.csv` (12 fall × antal trials).

Så här använder du dem naturligt:
1. Börja med **[`medgemma2-vs-gemma4-ab.json`](./medgemma2-vs-gemma4-ab.md)** för att visuellt se skillnaden mellan två modeller på **ett enskilt patientfall** i taget på ren svenska.
2. Öppna **[`medgemma2-sv-harness.json`](./medgemma2-sv-harness.md)** om du vill granska eller justera själva Uplift-kedjan (terminologibryggan, prompten eller gaten) och se i realtid hur `G43.909` fångas och självrepareras till `G43.9`.
3. Kör **[`sv-clinical-benchmark-suite.json`](./sv-clinical-benchmark-suite.md)** när du vill få objektiva procentsiffror över **alla 12 fall**: först med t.ex. Gemma 4 som vald modell på benchmarknoden, och sedan med MedGemma 2.

---

## Vad krävs om vi vill ha komplett svensk ICD-10-SE-kodning (~33 000 koder)?

Pluginet skeppas med en inbyggd baslista på **149 vanliga koder** i `.dsh-data/icd10_se_subset.json` samt **12 kontrastiva referensexempel** i `.dsh-examples/sv_clinical_guidelines_seed.json`. Men arkitekturen är redan byggd för att skala upp till **hela Socialstyrelsens ICD-10-SE (~33 000 koder)** utan att röra en rad kod:

1. **Inbyggt stöd för Socialstyrelsens tabellfiler (`.tsv` / `.csv`):**
   `src/icd10-se.ts` har redan `parseIcd10SeTabular()` som automatiskt läser tabbseparerade (`.tsv`/`.txt`) eller Excel-semikolonseparerade (`.csv`) kodlistor med `WeakMap`-cache för **O(1)-uppslagning i millisekunder**, även med 33 000+ rader.
2. **Varför ingår inte alla 33 000 koder i `.tgz`-paketet från start?**
   - **Licens & distribution:** Socialstyrelsen äger rättigheterna till den kompletta klassifikationstexten (`ICD-10-SE`, kostnadsfri att ladda ner direkt från Socialstyrelsen).
   - **Promptstorlek:** 33 000 koder ryms inte i en LLM-prompt — och ska inte heller dit. Språkmodellen får endast **kontrastiva exempel per diagnostisk grupp**, medan hela tabellen ligger hos den **deterministiska 0-token-gaten** på disk.
3. **Tre konkreta steg för komplett kodning:**
   - **Steg A (Full validering på 2 minuter):** Ladda ner Socialstyrelsens officiella `ICD-10-SE` (TSV/CSV), spara den som `.dsh-data/icd10_se_full.tsv` och ange `.dsh-data/icd10_se_full.tsv` i fältet **ICD-10-SE fil** på `gate.icd10_se_validator` (och `eval.clinical_ab_report`). Nu godkänns exakt alla officiella svenska koder!
   - **Steg B (Utökade kontrastiva exempel):** Om du vill att retrievaln (`context.tfidf_retriever` / `context.embedding_retriever`) ska vägleda modellen över fler specialistområden (t.ex. psykiatri, ortopedi, pediatrik), fyll på `.dsh-examples/sv_clinical_guidelines_seed.json` med 2–3 kontrastiva gränsfall per nytt område.
   - **Steg C (Produktionsregler vid fakturering/Patientregistret — vid behov):** Riktig DRG-/PAR-klassificering kräver ibland extra kliniska regler utöver giltig kod: krav på **4:e-ställig underkod** (t.ex. `.0`–`.8` i stället för `.9`), **kön-/åldersspärrar** samt **`†`/`*` (etiologi/manifestation)-parning**. De reglerna läggs vid behov enklast i en egen deterministisk gate-extension efter `gate.icd10_se_validator`.
