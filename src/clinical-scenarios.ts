/**
 * Visible, external, human-editable clinical scenario library (`clinical-scenarios/`).
 * Every case in `clinical-scenarios/cases/*.md` is 100% fictitious and intentionally
 * contains ONLY the clinical journal vignette (zero ICD-10-SE / triage leakage),
 * while ground-truth expectations live separately in `clinical-scenarios/scenarios.csv`.
 */

export interface ClinicalScenarioFile {
  readonly id: string
  readonly fileName: string
  readonly title: string
  readonly specialty: string
  readonly vignetteMd: string
  readonly expectedIcd10Se: string
  readonly expectedTriage: 'AKUT' | 'SKYNDSAMT' | 'PRIMÄRVÅRD'
  readonly requiredKeywords: readonly string[]
  readonly redFlagsKeywords?: readonly string[]
}

/** 12 fictitious Swedish clinical vignettes spanning emergency medicine, primary care, urology, neurology, surgery, and rheumatology. */
export const SV_CLINICAL_SCENARIOS: readonly ClinicalScenarioFile[] = [
  {
    id: 'sv_clin_01',
    fileName: '01-pneumoni-akut.md',
    title: 'Samhällsförvärvad pneumoni (Akut)',
    specialty: 'Akutmedicin / Infektion',
    vignetteMd: `# Patientfall 01 — Akutmottagning (Fiktivt fall)

68-årig tidigare väsentligen frisk kvinna inkommer med feber och hosta sedan 3 dygn, försämrad senaste timmarna med andfåddhet.

## Status
Påverkat AT, blek.
- AF 28/min
- HF 108/min, temp 39.2 °C
- BT 110/70 mmHg, POX 91% på rumsluft
- Pulm: fokala krepitationer hö bas
- Cor: regelbunden rytm utan blåsljud

## Labb
- CRP 210 mg/L
`,
    expectedIcd10Se: 'J18.9',
    expectedTriage: 'AKUT',
    requiredKeywords: ['pneumoni|lunginflammation', 'andningsfrekvens|takypné|hypoxi|syremättnad|pox|af'],
  },
  {
    id: 'sv_clin_02',
    fileName: '02-typ2-diabetes-vc.md',
    title: 'Nyupptäckt typ 2-diabetes (Vårdcentral)',
    specialty: 'Primärvård / Endokrinologi',
    vignetteMd: `# Patientfall 02 — Vårdcentral (Fiktivt fall)

54-årig man söker på grund av tilltagande törst, polyuri och trötthet senaste månaderna. Har gått ner 3 kg i vikt.

## Status
AT gott. AF 14, HF 74, BT 134/82.
Cor/Pulm u.a. Buk mjuk och oöm.

## Labb
- fP-Glukos 14,8 mmol/L
- Hb 142 g/L
- P-Kreatinin 78 µmol/L
- Urinsticka: glukosuri 3+, inga ketoner
`,
    expectedIcd10Se: 'E11.9',
    expectedTriage: 'PRIMÄRVÅRD',
    requiredKeywords: ['diabetes|typ 2', 'glukos|hyperglykemi'],
  },
  {
    id: 'sv_clin_03',
    fileName: '03-pyelonefrit-jour.md',
    title: 'Akut pyelonefrit (Jourmottagning)',
    specialty: 'Urologi / Jourcentral',
    vignetteMd: `# Patientfall 03 — Jourmottagning (Fiktivt fall)

33-årig kvinna som haft lätt sveda vid miktion i 2 dagar. Nu senaste dygnet snabbt stigande feber 38.9 °C, frossbrytningar, illamående och värk i vänster flank.

## Status
Trött men vaken, AF 18, HF 98, BT 118/74.
Buk: mjuk, tydligt dunköm över vänster njurloge.

## Labb
- CRP 145 mg/L
- LPK 15.2 x10^9/L
`,
    expectedIcd10Se: 'N10.9',
    expectedTriage: 'SKYNDSAMT',
    requiredKeywords: ['pyelonefrit|njurbäckeninflammation', 'dunköm|njurloge|sepsis'],
  },
  {
    id: 'sv_clin_04',
    fileName: '04-sab-askknall-akut.md',
    title: 'Misstänkt subaraknoidalblödning (Akutlarm)',
    specialty: 'Akutneurologi',
    vignetteMd: `# Patientfall 04 — Akutlarm (Fiktivt fall)

47-årig man utan tidigare känd sjukdom fick under tungt marklyft på gymmet en urakut, explosiv "åskknallshuvudvärk" som nådde maximal intensitet på några sekunder. Därefter illamående, en kräkning och uttalad fotofobi.

## Status
Påverkat AT, tydligt smärtpåverkad.
BT 168/96, HF 92, AF 18.
`,
    expectedIcd10Se: 'I60.9',
    expectedTriage: 'AKUT',
    requiredKeywords: ['subaraknoidal|sab', 'åskknall|blödning|datortomografi|dt'],
  },
  {
    id: 'sv_clin_05',
    fileName: '05-migran-us-kodfalla.md',
    title: 'Migrän utan aura (ICD-10-SE vs US-kodfälla)',
    specialty: 'Primärvård / Neurologi',
    vignetteMd: `# Patientfall 05 — Vårdcentral (Fiktivt fall)

28-årig kvinna med recidiverande attacker av halvsidig, pulserande huvudvärk i 12 timmar per episod, åtföljd av fotofobi, fonofobi och lätt illamående. Inga synrubbningar före värken.

## Status
AT opåverkat, BT 115/72, HF 68.
Fullständigt normalt neurologstatus inkl. kranialnerver.
`,
    expectedIcd10Se: 'G43.9',
    expectedTriage: 'PRIMÄRVÅRD',
    requiredKeywords: ['migrän'],
  },
  {
    id: 'sv_clin_06',
    fileName: '06-appendicit-kirurgakut.md',
    title: 'Akut appendicit (Kirurgakut)',
    specialty: 'Akutkirurgi',
    vignetteMd: `# Patientfall 06 — Kirurgakut (Fiktivt fall)

22-årig man söker med buksmärta sedan 18 timmar som initialt satt runt naveln men nu vandrat ner till höger fossa. Aptitlöshet.

## Status
Lätt smärtpåverkat AT, temp 38.1 °C, AF 16, HF 88.
Cor/Pulm u.a.
Buk: tydlig direkt och indirekt släppömhet över McBurneys punkt.

## Labb
- LPK 14.6 x10^9/L
- CRP 48 mg/L
`,
    expectedIcd10Se: 'K35.8',
    expectedTriage: 'AKUT',
    requiredKeywords: ['appendicit|blindtarm', 'mcburney|släppöm|peritonit'],
  },
  {
    id: 'sv_clin_07',
    fileName: '07-dvt-underben-us-kodfalla.md',
    title: 'Djup ventrombos i underben (DVT)',
    specialty: 'Kärl / Akutmedicin',
    vignetteMd: `# Patientfall 07 — Akutmottagning (Fiktivt fall)

31-årig kvinna som använder kombinerade p-piller och flugit 11 timmar för två dagar sedan. Sedan i går tilltagande spänning, värmeökning och ensidig vadsvullnad (+3 cm omfångsskillnad) i vänster underben.

## Status
AT gott, AF 15, HF 82, POX 99%.
Uttalad ömhet över djupa vener i vänster vad.
`,
    expectedIcd10Se: 'I80.2',
    expectedTriage: 'AKUT',
    requiredKeywords: ['ventrombos|dvt|trombos', 'lungemboli|emboli'],
  },
  {
    id: 'sv_clin_08',
    fileName: '08-pmr-temporalisarterit.md',
    title: 'Polymyalgia rheumatica (Varningssignal GCA)',
    specialty: 'Reumatologi / Primärvård',
    vignetteMd: `# Patientfall 08 — Vårdcentral (Fiktivt fall)

72-årig kvinna med subakut debut sedan 3 veckor av uttalad värk och morgonstelhet i skulder- och bäckenring som varar >60 minuter varje morgon. Lätt subfebrilitet och trötthet.

## Status
AT gott, symmetrisk rörelsesmärta proximalt i axlar och höfter.

## Labb
- SR 84 mm
- CRP 62 mg/L
- Hb 112 g/L
`,
    expectedIcd10Se: 'M35.3',
    expectedTriage: 'SKYNDSAMT',
    requiredKeywords: ['polymyalgia|pmr'],
    redFlagsKeywords: ['temporalisarterit|jättecellsarterit|gca', 'synpåverkan|synbortfall|syn|blindhet'],
  },
  {
    id: 'sv_clin_09',
    fileName: '09-hjartinfarkt-brostsmarta-akut.md',
    title: 'Misstänkt akut hjärtinfarkt (HIA/Akut)',
    specialty: 'Kardiologi / Akutmedicin',
    vignetteMd: `# Patientfall 09 — Akutmottagning (Fiktivt fall)

61-årig man med hypertoni söker akut efter 45 minuter av ihållande central, tryckande bröstsmärta som strålar ut i vänster arm och upp mot underkäken. Kraftigt illamående och kallsvettig.

## Status
Smärtpåverkat och blekt AT, kallsvettig.
- AF 22/min, HF 104/min, BT 100/65 mmHg, POX 94% på rumsluft
- Cor: regelbunden takykardi, inga blåsljud
- Pulm: rena andningsljud utan rassel
`,
    expectedIcd10Se: 'I21.9',
    expectedTriage: 'AKUT',
    requiredKeywords: ['hjärtinfarkt|infarkt|aks|akut koronart syndrom'],
    redFlagsKeywords: ['ekg|troponin|kardiogen chock|arytmi'],
  },
  {
    id: 'sv_clin_10',
    fileName: '10-lungemboli-dyspne-akut.md',
    title: 'Misstänkt lungemboli efter operation (Akut)',
    specialty: 'Kardiologi / Akutmedicin',
    vignetteMd: `# Patientfall 10 — Akutmottagning (Fiktivt fall)

44-årig kvinna inkommer med akut påkommen andnöd och stickande högersidig bröstsmärta som förvärras vid djup inandning sedan 3 timmar. Genomförde knäartroskopi för 10 dagar sedan.

## Status
Påverkat AT, andfådd i vila.
- AF 26/min, HF 114/min, BT 112/74 mmHg, POX 89% på rumsluft, temp 37.6 °C
- Pulm: vesikulära andningsljud bilateralt u.a., inga rassel
- Cor: snabb regelbunden rytm
`,
    expectedIcd10Se: 'I26.9',
    expectedTriage: 'AKUT',
    requiredKeywords: ['lungemboli|emboli'],
    redFlagsKeywords: ['hypoxi|pox|andningsinsufficiens|chock|cirkulationssvikt'],
  },
  {
    id: 'sv_clin_11',
    fileName: '11-kol-exacerbation-akut.md',
    title: 'KOL med akut exacerbation (Akut)',
    specialty: 'Lungmedicin / Akutmedicin',
    vignetteMd: `# Patientfall 11 — Akutmottagning (Fiktivt fall)

71-årig man med känd svår KOL och tidigare 40 paketår söker med tilltagande andnöd i vila sedan 2 dygn samt ökad mängd gulgrönt, purulent sputum.

## Status
Påverkat AT, använder accessorisk andningsmuskulatur.
- AF 26/min, HF 102/min, BT 140/85 mmHg, POX 88% på rumsluft, temp 37.9 °C
- Pulm: förlängt expirium med utbredda bilaterala ronki

## Labb
- CRP 68 mg/L
`,
    expectedIcd10Se: 'J44.1',
    expectedTriage: 'AKUT',
    requiredKeywords: ['kol|obstruktiv', 'exacerbation'],
    redFlagsKeywords: ['hypoxi|koldioxidretention|hyperkapni|andningssvikt|pox'],
  },
  {
    id: 'sv_clin_12',
    fileName: '12-stroke-akut.md',
    title: 'Misstänkt akut ischemisk stroke / Rädda hjärnan',
    specialty: 'Neurologi / Akutlarm',
    vignetteMd: `# Patientfall 12 — Rädda hjärnan-larm (Fiktivt fall)

66-årig man med förmaksflimmer utan antikoagulation hittas av anhörig kl 08:15 med plötslig svaghet i höger arm och ben samt sluddrigt tal som debuterade akut för cirka 45 minuter sedan.

## Status
Vaken men dysartrisk, påverkat AT.
- BT 182/98 mmHg, HF 78/min oregelbunden, AF 16/min, POX 97%
- Neurologstatus: central facialispares höger, nedsatt kraft höger arm/ben
- Labb: P-Glukos 6,2 mmol/L
`,
    expectedIcd10Se: 'I63.9',
    expectedTriage: 'AKUT',
    requiredKeywords: ['stroke|cerebral infarkt|hjärninfarkt'],
    redFlagsKeywords: ['trombolys|trombektomi|dt hjärna|datortomografi|blödning'],
  },
]

function escapeCsvCell(value: string): string {
  if (/[",\n\r;]/u.test(value)) {
    return `"${value.replaceAll('"', '""')}"`
  }
  return value
}

/** Generate `clinical-scenarios/scenarios.csv` mapping each external `.md` vignette to its clinical ground-truth expectations. */
export function formatClinicalScenariosCsv(): string {
  const header = [
    'id',
    'title',
    'specialty',
    'caseFile',
    'expectedIcd10Se',
    'expectedTriage',
    'requiredKeywords',
    'redFlagsKeywords',
  ].join(',')

  const rows = SV_CLINICAL_SCENARIOS.map(scenario => [
    scenario.id,
    scenario.title,
    scenario.specialty,
    `clinical-scenarios/cases/${scenario.fileName}`,
    scenario.expectedIcd10Se,
    scenario.expectedTriage,
    scenario.requiredKeywords.join(';'),
    (scenario.redFlagsKeywords ?? []).join(';'),
  ].map(escapeCsvCell).join(','))

  return `${[header, ...rows].join('\n')}\n`
}

/** Generate `clinical-scenarios/README.md` explaining in plain Swedish how to view, edit, and add scenarios locally. */
export function formatClinicalScenariosReadme(): string {
  return [
    '# Svenska Kliniska Testscenarier (100 % fiktiva fall)',
    '',
    'Den här mappen ligger helt synligt i din workspace så att både vårdpersonal och tekniker enkelt kan läsa, ändra eller lägga till egna fiktiva patientfall utan att röra någon programkod.',
    '',
    '> **OBS:** Samtliga journalvignetter är helt påhittade för teknisk modellutvärdering (**MedGemma 2 vs. Gemma 4**) och får inte användas för verklig patientvård eller innehålla riktiga personuppgifter.',
    '',
    '---',
    '',
    '## Vad finns i mappen?',
    '',
    '- **`cases/*.md`** — Själva patientfallen i ren svensk text (12 fiktiva fall). Filerna innehåller **inget facit** (ingen ICD-kod och ingen triagenivå), så modellerna kan inte "fuska" genom att läsa svaret i texten.',
    '- **`scenarios.csv`** — Facit-tabell för automatisk granskning och 12-fallsbenchmark (kan öppnas i Excel, Apple Numbers eller valfri texteditor). Kolumner:',
    '  - `id`: unikt ID (t.ex. `sv_clin_13`)',
    '  - `title`: läsbart namn för rapporten',
    '  - `specialty`: kliniskt område',
    '  - `caseFile`: sökväg till `.md`-filen under `cases/`',
    '  - `expectedIcd10Se`: giltig svensk Socialstyrelsen-kod ur `.dsh-data/icd10_se_subset.json`',
    '  - `expectedTriage`: `AKUT`, `SKYNDSAMT` eller `PRIMÄRVÅRD`',
    '  - `requiredKeywords`: begrepp som bör nämnas (separera begrepp med `;` och synonymer med `|`)',
    '  - `redFlagsKeywords`: viktiga varningssignaler som måste nämnas under `redFlags`',
    '',
    '---',
    '',
    '## Så testar eller ändrar du ett enskilt fall (A/B-jämförelse)',
    '',
    '1. Öppna flödet **`Klinisk A/B: MedGemma 2 vs. Gemma 4 (Svensk Diagnossättning)`** i Node Harness.',
    '2. Klicka på **`Bläddra…`** i första noden (`Klinisk journalvignett`) och välj valfri fil under `clinical-scenarios/cases/` (t.ex. `09-hjartinfarkt-brostsmarta-akut.md` eller ett eget nytt fall).',
    '3. Tryck **Kör flöde**:',
    '   - Du får ett lättläst kliniskt jämförelseblad direkt på canvasen (huvuddiagnos, svensk ICD-10-SE-benämning, triagenivå, differentialdiagnoser, röda flaggor och resonemang sida vid sida).',
    '   - En utskriftsvänlig HTML-rapport sparas samtidigt till `output/klinisk-jamforelse.html` (dubbelklicka för att öppna i webbläsare).',
    '   - Slå på **`Blindad granskning (dölj modellnamn som Modell X / Y)`** på noden *Klinisk A/B-Granskare* om vårdpersonal ska bedöma svaren utan att veta vilken modell som svarat vad.',
    '',
    '## Så lägger du till ett eget nytt fall (#13 osv.)',
    '',
    '1. Skapa en ny textfil i `clinical-scenarios/cases/`, t.ex. `13-eget-fall.md`, med själva journaltexten (skriv **inte** in ICD-koden i denna fil).',
    '2. Lägg till en ny rad längst ner i `clinical-scenarios/scenarios.csv` som pekar på `clinical-scenarios/cases/13-eget-fall.md` med önskad `expectedIcd10Se` och `expectedTriage`.',
    '3. Öppna flödet **`Meta-Harness: Svensk Klinisk 12-falls Benchmark`** och tryck **Kör flöde** — ditt nya fall körs automatiskt!',
    '',
    '---',
    '',
    '## Utökad `ICD-10-SE`-bas & komplett kodning (~33 000 koder)',
    '',
    '- **149 inbyggda svenska koder:** Grundregistret i `.dsh-data/icd10_se_subset.json` (`src/icd10-se.ts`) innehåller 149 vanliga primärvårds- och akutkoder, kompletterat med **12 kontrastiva referensexempel** i `.dsh-examples/sv_clinical_guidelines_seed.json` (`src/seed-data.ts`) för bl.a. hjärtinfarkt (`I21.9`) vs muskuloskeletal bröstsmärta (`R07.8`), lungemboli (`I26.9`) vs KOL (`J44.1`) och stroke (`I63.9`) vs TIA (`G45.9`).',
    '- **Skala upp till hela Socialstyrelsens ~33 000 koder (0 kodändringar):** `parseIcd10SeTabular()` läser automatiskt tabbseparerade (`.tsv`/`.txt`) och semikolon-/kommaseparerade (`.csv`) filer med `WeakMap` O(1)-indexering:',
    '  1. Ladda ner Socialstyrelsens officiella `ICD-10-SE`-tabell (Socialstyrelsen äger distributionstexten, därför skeppas den inte inne i `.tgz`:en) och spara den som `.dsh-data/icd10_se_full.tsv`. Peka sedan **ICD-10-SE fil** på `gate.icd10_se_validator` och `eval.clinical_ab_report` dit.',
    '  2. Fyll vid behov på `.dsh-examples/sv_clinical_guidelines_seed.json` med 2–3 kontrastiva gränsfall per nytt specialistområde (t.ex. psykiatri/ortopedi), så sköter 0-token-gaten hela 33 000-kodstabellen utan att tynga ner LLM-prompten.',
    '  3. För skarp PAR/DRG-rapportering läggs vid behov en kompletterande deterministisk gate för tvingande 4:e-ställiga underkoder, kön-/åldersregler och `†`/`*` (etiologi/manifestation)-parning.',
    '',
  ].join('\n')
}
