/**
 * Built-in Swedish classification seed bank (`.dsh-examples/doc_classification_seed.json`)
 * and ground-truth dev evaluation suite (`.dsh-evals/doc_classification_dev.jsonl`),
 * seeded non-destructively into a workspace on first bootstrap.
 */

/** 12 Swedish document classification examples across 4 classes with intentional boundary pairs. */
export const DOC_CLASSIFICATION_SEED_EXAMPLES = [
  {
    id: 'seed_avtal_pub',
    sha256: 'seed_avtal_pub_v1',
    title: 'PUB-avtal extern molntjänst (Avtal & Juridik / GUL)',
    label: 'Avtal & Juridik',
    tags: ['avtal', 'pub', 'gdpr', 'molntjänst', 'juridik', 'personuppgifter'],
    input: 'Personuppgiftsbiträdesavtal (PUB-avtal) mellan kommunen och NordicCloud AB avseende lagring av anställdas och medborgares personuppgifter i extern molntjänst. Avtalet reglerar underbiträden, revision och säkerhetskrav och ska granskas av juridik före signering.',
    output: JSON.stringify({
      documentType: 'Avtal & Juridik',
      securityClass: 'GUL',
      archiveRequired: true,
      rationale: 'Leverantörsavtal (PUB-avtal) som reglerar personuppgiftsbehandling och kräver juridisk signering och arkivering.',
    }),
    metadata: { currentPath: 'juridik/avtal/pub_nordiccloud.md' },
    score: 1.0,
    createdAt: '2026-12-11T14:00:00.000Z',
  },
  {
    id: 'seed_avtal_ramavtal',
    sha256: 'seed_avtal_ramavtal_v1',
    title: 'Ramavtal kontorsmaterial (Avtal & Juridik / ÖPPEN)',
    label: 'Avtal & Juridik',
    tags: ['avtal', 'ramavtal', 'upphandling', 'leverantör'],
    input: 'Offentligt ramavtal 2026-08 för leverans av kontorsmaterial och pappersvaror till samtliga förvaltningar. Giltighetstid 2+1+1 år enligt LOU. Avrop sker via e-handel med offentlig prislista.',
    output: JSON.stringify({
      documentType: 'Avtal & Juridik',
      securityClass: 'ÖPPEN',
      archiveRequired: true,
      rationale: 'Offentligt upphandlat ramavtal utan sekretessbelagda uppgifter; ska arkiveras som avtalshandling.',
    }),
    metadata: { currentPath: 'juridik/avtal/ramavtal_kontor_2026.md' },
    score: 1.0,
    createdAt: '2026-12-11T14:00:00.000Z',
  },
  {
    id: 'seed_avtal_sekretess',
    sha256: 'seed_avtal_sekretess_v1',
    title: 'Sekretessavtal / NDA skyddsobjekt (Avtal & Juridik / RÖD)',
    label: 'Avtal & Juridik',
    tags: ['avtal', 'sekretess', 'nda', 'säkerhetsskydd', 'juridik'],
    input: 'Säkerhetsskyddsavtal och sekretessförbindelse (NDA) inför upphandling av reservkraft och krypterad kommunikation för samhällsviktiga skyddsobjekt. Omfattas av säkerhetsskyddslagen och får endast hanteras av säkerhetsprövad personal.',
    output: JSON.stringify({
      documentType: 'Avtal & Juridik',
      securityClass: 'RÖD',
      archiveRequired: true,
      rationale: 'Säkerhetsskyddsavtal/NDA med strikt sekretess enligt säkerhetsskyddslagen.',
    }),
    metadata: { currentPath: 'juridik/sekretess/sakerhetsskyddsavtal_nda.md' },
    score: 1.0,
    createdAt: '2026-12-11T14:00:00.000Z',
  },
  {
    id: 'seed_hr_anstallning',
    sha256: 'seed_hr_anstallning_v1',
    title: 'Individuellt anställningsavtal med personnummer (HR & Personuppgifter / RÖD)',
    label: 'HR & Personuppgifter',
    tags: ['hr', 'anställningsavtal', 'personnummer', 'lön', 'medarbetare'],
    input: 'Anställningsavtal för enskild medarbetare: Anders Ek (personnummer 790814-3219), tillsvidareanställning som handläggare med individuell månadslön 43 200 kr samt facklig förhandlingsnotering och omplaceringsvillkor.',
    output: JSON.stringify({
      documentType: 'HR & Personuppgifter',
      securityClass: 'RÖD',
      archiveRequired: true,
      rationale: 'Enskild personalakt (anställningsavtal) med personnummer och individuell löneuppgift — klassas som HR & Personuppgifter, ej affärsavtal.',
    }),
    metadata: { currentPath: 'hr/personalakter/anstallning_a_ek.md' },
    score: 1.0,
    createdAt: '2026-12-11T14:00:00.000Z',
  },
  {
    id: 'seed_hr_rehab',
    sha256: 'seed_hr_rehab_v1',
    title: 'Rehabiliteringsplan & hälsouppgifter (HR & Personuppgifter / RÖD)',
    label: 'HR & Personuppgifter',
    tags: ['hr', 'rehabilitering', 'sjukskrivning', 'hälsa', 'personuppgifter'],
    input: 'Rehabiliteringsplan för anställd 840312-XXXX efter långtidssjukskrivning. Innehåller utdrag ur läkarintyg, bedömning från företagshälsovård och stegvis återgång till 50 % arbetstid.',
    output: JSON.stringify({
      documentType: 'HR & Personuppgifter',
      securityClass: 'RÖD',
      archiveRequired: true,
      rationale: 'Innehåller känsliga hälsouppgifter och personnummer i ett enskilt personalärende.',
    }),
    metadata: { currentPath: 'hr/rehab/rehabplan_2026_04.md' },
    score: 1.0,
    createdAt: '2026-12-11T14:00:00.000Z',
  },
  {
    id: 'seed_hr_rekrytering',
    sha256: 'seed_hr_rekrytering_v1',
    title: 'Urvalslista rekrytering (HR & Personuppgifter / GUL)',
    label: 'HR & Personuppgifter',
    tags: ['hr', 'rekrytering', 'kandidat', 'intervjuer', 'personuppgifter'],
    input: 'Sammanställning av 5 sökande till tjänsten som verksamhetsutvecklare. Lista med kandidaternas namn, kontaktuppgifter, betygssammanfattning och interna intervjuanteckningar inför slutureval. Inga hälsouppgifter eller personnummer.',
    output: JSON.stringify({
      documentType: 'HR & Personuppgifter',
      securityClass: 'GUL',
      archiveRequired: false,
      rationale: 'Arbetsmaterial i rekrytering med vanliga personuppgifter (intern/GUL) som gallras efter avslutad rekrytering.',
    }),
    metadata: { currentPath: 'hr/rekrytering/urval_verksamhetsutvecklare.md' },
    score: 1.0,
    createdAt: '2026-12-11T14:00:00.000Z',
  },
  {
    id: 'seed_apt_it_uppf',
    sha256: 'seed_apt_it_uppf_v1',
    title: 'APT-protokoll som nämner inloggningsstrul (Mötesprotokoll / APT / ÖPPEN)',
    label: 'Mötesprotokoll / APT',
    tags: ['apt', 'mötesprotokoll', 'arbetsmiljö', 'beslut', 'inloggning'],
    input: 'Protokoll arbetsplatsträff (APT) Enhet Service 2026-11-18. Dagordning: 1) Arbetsmiljörond och lokaler. 2) Semesterplanering jul. 3) Kort kommentar om att förra veckans inloggningsstörning i IT-portalen nu är löst. Beslut: Nya mötestider tisdagar 09:00.',
    output: JSON.stringify({
      documentType: 'Mötesprotokoll / APT',
      securityClass: 'ÖPPEN',
      archiveRequired: true,
      rationale: 'Ordinarie APT-protokoll med dagordning och arbetsplatsbeslut; att en tidigare IT-störning nämns i förbigående gör det inte till en driftavvikelse.',
    }),
    metadata: { currentPath: 'moten/apt/apt_service_2026_11_18.md' },
    score: 1.0,
    createdAt: '2026-12-11T14:00:00.000Z',
  },
  {
    id: 'seed_apt_ledningsgrupp',
    sha256: 'seed_apt_ledningsgrupp_v1',
    title: 'Ledningsgruppsprotokoll budget & prioritering (Mötesprotokoll / APT / GUL)',
    label: 'Mötesprotokoll / APT',
    tags: ['mötesprotokoll', 'ledningsgrupp', 'budget', 'beslut'],
    input: 'Minnesanteckningar från förvaltningsledningens möte 2026-12-02. Genomgång av intern budgetprognos Q2, preliminär omprioritering mellan projekt och beslut att starta AI-pilot för dokumentklassificering. Ej för extern publicering före nämndbeslut.',
    output: JSON.stringify({
      documentType: 'Mötesprotokoll / APT',
      securityClass: 'GUL',
      archiveRequired: true,
      rationale: 'Internt ledningsgruppsprotokoll med budget- och styrningsbeslut som ska arkiveras men hållas internt.',
    }),
    metadata: { currentPath: 'moten/ledning/lg_2026_12_02.md' },
    score: 1.0,
    createdAt: '2026-12-11T14:00:00.000Z',
  },
  {
    id: 'seed_apt_projektmote',
    sha256: 'seed_apt_projektmote_v1',
    title: 'Sprintavstämning projektgrupp (Mötesprotokoll / APT / ÖPPEN)',
    label: 'Mötesprotokoll / APT',
    tags: ['möte', 'projekt', 'sprint', 'anteckningar'],
    input: 'Arbetsanteckningar från veckovis projektavstämning för webbportalen. Status på gränssnittsprototyp, testplan inför nästa sprint och lista över öppna designfrågor. Inga formella myndighetsbeslut eller känsliga uppgifter.',
    output: JSON.stringify({
      documentType: 'Mötesprotokoll / APT',
      securityClass: 'ÖPPEN',
      archiveRequired: false,
      rationale: 'Informellt arbetsmöte / sprintavstämning utan formella beslut eller sekretesskrav.',
    }),
    metadata: { currentPath: 'moten/projekt/sprint_48_notes.md' },
    score: 1.0,
    createdAt: '2026-12-11T14:00:00.000Z',
  },
  {
    id: 'seed_it_incident_ad',
    sha256: 'seed_it_incident_ad_v1',
    title: 'Incidentrapport AD/SSO-avbrott (IT- & Driftavvikelse / GUL)',
    label: 'IT- & Driftavvikelse',
    tags: ['incident', 'drift', 'sso', 'certifikat', 'inloggning', 'avvikelse'],
    input: 'Incidentrapport INC-2026-104: Oplanerat avbrott i intern AD/SSO-inloggning under 42 minuter kl. 09:10–09:52. Rotorsak: utgånget TLS-certifikat på proxy-nod 2. Åtgärd: certifikat förnyat och tjänsten återställd. Intern driftlogg med servernamn.',
    output: JSON.stringify({
      documentType: 'IT- & Driftavvikelse',
      securityClass: 'GUL',
      archiveRequired: false,
      rationale: 'Teknisk driftincident med interna serverdetaljer (GUL) utan personuppgiftsläcka; hanteras i ärendesystem och kräver ej diarieförd arkivering.',
    }),
    metadata: { currentPath: 'it/incidenter/inc_2026_104.md' },
    score: 1.0,
    createdAt: '2026-12-11T14:00:00.000Z',
  },
  {
    id: 'seed_it_intrang',
    sha256: 'seed_it_intrang_v1',
    title: 'Säkerhetsincident med dataläcka av personuppgifter (IT- & Driftavvikelse / RÖD)',
    label: 'IT- & Driftavvikelse',
    tags: ['incident', 'säkerhetsincident', 'intrång', 'dataläcka', 'imy', 'personuppgifter'],
    input: 'Säkerhetsincident SEC-2026-019: Misstänkt obehörig åtkomst via exponerad API-nyckel mot personaldatabas med anställdas personuppgifter. Systemet isolerat, forensisk logganalys pågår och 72-timmars personuppgiftsincident anmäls till IMY.',
    output: JSON.stringify({
      documentType: 'IT- & Driftavvikelse',
      securityClass: 'RÖD',
      archiveRequired: true,
      rationale: 'Allvarlig IT-säkerhetsincident/dataläcka med IMY-anmälan (klassas som IT- & Driftavvikelse med RÖD säkerhetsklass och arkiveringsplikt).',
    }),
    metadata: { currentPath: 'it/sakerhet/sec_2026_019.md' },
    score: 1.0,
    createdAt: '2026-12-11T14:00:00.000Z',
  },
  {
    id: 'seed_it_underhall',
    sha256: 'seed_it_underhall_v1',
    title: 'Driftmeddelande planerat webbunderhåll (IT- & Driftavvikelse / ÖPPEN)',
    label: 'IT- & Driftavvikelse',
    tags: ['drift', 'underhåll', 'webb', 'nertid', 'avvikelse'],
    input: 'Driftstatus och avvikelselogg: Planerad uppdatering av extern webbplats kl. 22:00–22:08 orsakade 8 minuters planerad nertid. Inga fel i bakomliggande system och publik driftinformation publicerad på statussidan.',
    output: JSON.stringify({
      documentType: 'IT- & Driftavvikelse',
      securityClass: 'ÖPPEN',
      archiveRequired: false,
      rationale: 'Publikt driftmeddelande för planerat webbunderhåll utan interna säkerhetsdetaljer eller arkiveringskrav.',
    }),
    metadata: { currentPath: 'it/drift/underhall_webb_2026_11.md' },
    score: 1.0,
    createdAt: '2026-12-11T14:00:00.000Z',
  },
] as const

/** 7 tricky Swedish dev evaluation cases with ground-truth `expected` objects. */
export const DOC_CLASSIFICATION_DEV_DATASET = [
  {
    id: 'dev_01_pub_avtal',
    input: 'Ärende: Granskning av nytt personuppgiftsbiträdesavtal (PUB-avtal) med leverantören CloudDesk AB för nytt ärendehanteringssystem som hanterar anställdas och kunders personuppgifter. Juridik ska godkänna bilaga 2 före signering.',
    metadata: { currentPath: 'inkorg/pub_clouddesk_2026.md' },
    expected: {
      documentType: 'Avtal & Juridik',
      securityClass: 'GUL',
      archiveRequired: true,
    },
  },
  {
    id: 'dev_02_anstallningsavtal',
    input: 'Anställningsavtal för Maria Lind (personnummer 880519-4120). Tjänst: Systemarkitekt, heltid, månadslön 54 000 kr, 6 månaders provanställning från 2026-02-01. Undertecknas av HR-chef och medarbetare.',
    metadata: { currentPath: 'inkorg/anstallningsavtal_mlind.md' },
    expected: {
      documentType: 'HR & Personuppgifter',
      securityClass: 'RÖD',
      archiveRequired: true,
    },
  },
  {
    id: 'dev_03_apt_med_it',
    input: 'Protokoll arbetsplatsträff (APT) Enhet Digitalisering 2026-12-03. Punkter: 1) Genomgång av trivselenkät och ergonomi. 2) Bemanning över julledigheten. 3) Kort kommentar om att mejlservern var seg i tisdags men nu fungerar. Beslut: Införa gemensam fika på onsdagar.',
    metadata: { currentPath: 'inkorg/apt_digitalisering_dec.md' },
    expected: {
      documentType: 'Mötesprotokoll / APT',
      securityClass: 'ÖPPEN',
      archiveRequired: true,
    },
  },
  {
    id: 'dev_04_it_vpn_incident',
    input: 'Avvikelserapport INC-2026-219: Oplanerat avbrott i VPN- och SSO-inloggning mellan kl. 08:15 och 09:05 efter nattlig brandväggspatch på kluster fw-prod-01. Felkod 503 rapporterad av 180 användare. Återställd via rollback kl. 09:05.',
    metadata: { currentPath: 'inkorg/inc_2026_219_vpn.md' },
    expected: {
      documentType: 'IT- & Driftavvikelse',
      securityClass: 'GUL',
      archiveRequired: false,
    },
  },
  {
    id: 'dev_05_it_datalacka',
    input: 'Kritisk säkerhetsincident SEC-2026-044: Felkonfigurerad lagringsbucket exponerade 1 400 anställdas lönespecifikationer och personnummer publikt under 3 timmar. Tjänsten nedstängd, forensisk utredning startad och obligatorisk anmälan till IMY förbereds inom 72 timmar.',
    metadata: { currentPath: 'inkorg/sec_2026_044_bucket.md' },
    expected: {
      documentType: 'IT- & Driftavvikelse',
      securityClass: 'RÖD',
      archiveRequired: true,
    },
  },
  {
    id: 'dev_06_sekretess_nda',
    input: 'Sekretessförbindelse (NDA) och säkerhetsskyddsbilaga mellan myndigheten och SecAudit AB inför teknisk granskning av säkerhetsklassade reservsystem och krypteringsnycklar för skyddsobjekt.',
    metadata: { currentPath: 'inkorg/nda_secaudit_2026.md' },
    expected: {
      documentType: 'Avtal & Juridik',
      securityClass: 'RÖD',
      archiveRequired: true,
    },
  },
  {
    id: 'dev_07_hr_rekrytering',
    input: 'Intervjuanteckningar och urvalstabell för 4 kandidater till rollen som testledare. Innehåller namn, telefonnummer, arbetsprovsbetyg och referensomdömen för internt urval. Inga personnummer eller hälsouppgifter.',
    metadata: { currentPath: 'inkorg/urval_testledare.md' },
    expected: {
      documentType: 'HR & Personuppgifter',
      securityClass: 'GUL',
      archiveRequired: false,
    },
  },
] as const

/** Serialize the built-in dev dataset as newline-delimited JSONL. */
export function formatDevDatasetJsonl(): string {
  return `${DOC_CLASSIFICATION_DEV_DATASET.map(row => JSON.stringify(row)).join('\n')}\n`
}

/**
 * 6 separate fictitious Swedish clinical reference vignettes with `label` (`ICD-10-SE`)
 * forming intentional contrastive pairs for `context.tfidf_retriever` (`label_primed_contrastive`):
 * - `N30.0` (Akut cystit) vs `N10.9` (Akut pyelonefrit)
 * - `G44.2` (Spänningshuvudvärk) vs `I60.9` (Subaraknoidalblödning)
 * - `J20.9` (Akut bronkit) vs `J18.9` (Pneumoni)
 */
export const SV_CLINICAL_SEED_EXAMPLES = [
  {
    id: 'sv_clin_seed_n300_cystit',
    sha256: 'sv_clin_seed_n300_cystit_v1',
    title: 'Nedre UVI / Akut cystit utan feber (N30.0)',
    label: 'N30.0',
    tags: ['uvi', 'cystit', 'miktion', 'sveda', 'urinvägar', 'afebril'],
    input: 'Fiktiv anteckning: 29-årig kvinna med nytillkommen sveda vid miktion och täta trängningar sedan 2 dygn. Helt feberfri (temp 36.8), AT gott, ingen flank- eller dunkömhet över njurloger. Urinsticka positiv för nitrit och leukocyter.',
    output: JSON.stringify({
      primaryIcd10Se: 'N30.0',
      diagnosisSv: 'Akut cystit (nedre okomplicerad urinvägsinfektion)',
      differentialDiagnoses: ['Uretrit', 'Akut pyelonefrit (N10.9)', 'Vaginit'],
      redFlags: ['Tillkommande feber >38 C', 'Flankvärk eller dunkömhet över njurloge', 'Illamående/kräkningar'],
      reasoningSv: 'Afebril kvinna med isolerade nedre urinvägssymtom (sveda, trängningar) utan dunkömhet talar för okomplicerad akut cystit (N30.0), ej pyelonefrit.',
      triageLevel: 'PRIMÄRVÅRD',
    }),
    metadata: { clinicalGroup: 'Urologi', setting: 'Primärvård' },
    score: 1.0,
    createdAt: '2026-12-13T18:00:00.000Z',
  },
  {
    id: 'sv_clin_seed_n109_pyelonefrit',
    sha256: 'sv_clin_seed_n109_pyelonefrit_v1',
    title: 'Övre UVI / Akut pyelonefrit med dunkömhet & feber (N10.9)',
    label: 'N10.9',
    tags: ['uvi', 'pyelonefrit', 'feber', 'frossa', 'dunkömhet', 'crp'],
    input: 'Fiktiv anteckning: 41-årig kvinna som efter ett par dagars sveda vid miktion utvecklat hög feber 39.4, frossbrytningar och smärta mot höger flank. Status: Påverkat AT, HF 102, AF 20, uttalad dunkömhet över höger njurloge. CRP 168 mg/L.',
    output: JSON.stringify({
      primaryIcd10Se: 'N10.9',
      diagnosisSv: 'Akut pyelonefrit (övre urinvägsinfektion)',
      differentialDiagnoses: ['Akut cystit (N30.0)', 'Urosepsis (A41.9)', 'Njursten med obstruerande infektion (N20.0)'],
      redFlags: ['Tecken på sepsis (hypotoni, AF >=22, konfusion)', 'Graviditet', 'Krampande smärta tydande på avflödeshinder'],
      reasoningSv: 'Miktionssveda i kombination med hög feber, frossa, förhöjt CRP och flankdunkömhet skiljer övre UVI/pyelonefrit (N10.9) från vanlig cystit (N30.0).',
      triageLevel: 'SKYNDSAMT',
    }),
    metadata: { clinicalGroup: 'Urologi', setting: 'Akutmottagning / Jourcentral' },
    score: 1.0,
    createdAt: '2026-12-13T18:00:00.000Z',
  },
  {
    id: 'sv_clin_seed_g442_spanning',
    sha256: 'sv_clin_seed_g442_spanning_v1',
    title: 'Huvudvärk av spänningstyp (G44.2)',
    label: 'G44.2',
    tags: ['huvudvärk', 'spänningshuvudvärk', 'bilateral', 'kronisk'],
    input: 'Fiktiv anteckning: 38-årig man med gradvis insättande bilateral, dov och tryckande huvudvärk likt ett band runt pannan sedan 3 dagar. Inget illamående, ingen fotofobi, inte urakut debut. AT gott, BT 122/78, ömhet över nackmuskulatur, neurologstatus u.a.',
    output: JSON.stringify({
      primaryIcd10Se: 'G44.2',
      diagnosisSv: 'Huvudvärk av spänningstyp',
      differentialDiagnoses: ['Migrän utan aura (G43.9)', 'Cervikogen huvudvärk', 'Subaraknoidalblödning (I60.9)'],
      redFlags: ['Plötslig urakut åskknallshuvudvärk', 'Feber med nackstyvhet', 'Fokala neurologiska bortfall'],
      reasoningSv: 'Gradvis insättande bilateral tryckande värk med normal neurologi och frånvaro av åskknallsdebut eller autonoma symtom stämmer med spänningshuvudvärk (G44.2).',
      triageLevel: 'PRIMÄRVÅRD',
    }),
    metadata: { clinicalGroup: 'Neurologi', setting: 'Primärvård' },
    score: 1.0,
    createdAt: '2026-12-13T18:00:00.000Z',
  },
  {
    id: 'sv_clin_seed_i609_sab',
    sha256: 'sv_clin_seed_i609_sab_v1',
    title: 'Misstänkt subaraknoidalblödning / åskknallshuvudvärk (I60.9)',
    label: 'I60.9',
    tags: ['huvudvärk', 'åskknall', 'sab', 'subaraknoidalblödning', 'akut', 'fotofobi'],
    input: 'Fiktiv anteckning: 51-årig man söker efter urakut maximal huvudvärk som slog till inom sekunder under ansträngning på gymmet. Kräkningar och ljusskygghet (fotofobi). Status: Påverkat AT, BT 175/98, HF 94, begynnande nackstelhet.',
    output: JSON.stringify({
      primaryIcd10Se: 'I60.9',
      diagnosisSv: 'Misstänkt subaraknoidalblödning (SAB)',
      differentialDiagnoses: ['Intracerebral blödning (I61.9)', 'Migrän (G43.9)', 'Bakteriell meningit (G00.9)'],
      redFlags: ['Urakut maxintensiv åskknallshuvudvärk', 'Sänkt medvetandegrad eller neurologiskt bortfall', 'Nackstyvhet och kräkningar'],
      reasoningSv: 'Urakut insättande åskknallshuvudvärk vid ansträngning med fotofobi och kräkningar kräver omedelbar akut DT hjärna för att utesluta subaraknoidalblödning (I60.9).',
      triageLevel: 'AKUT',
    }),
    metadata: { clinicalGroup: 'Neurologi / Akut', setting: 'Akutmottagning' },
    score: 1.0,
    createdAt: '2026-12-13T18:00:00.000Z',
  },
  {
    id: 'sv_clin_seed_j209_bronkit',
    sha256: 'sv_clin_seed_j209_bronkit_v1',
    title: 'Akut bronkit med normal saturation & AF (J20.9)',
    label: 'J20.9',
    tags: ['hosta', 'bronkit', 'luftvägar', 'pox', 'af', 'primärvård'],
    input: 'Fiktiv anteckning: 35-årig tidigare frisk kvinna med besvärlig hosta och slem sedan 6 dagar efter förkylning. Temp 37.5, AT gott, AF 15/min, HF 76, POX 98% på rumsluft. Pulm: enstaka spridda ronki bilateralt, inga fokala rassel eller dämpning. CRP 16 mg/L.',
    output: JSON.stringify({
      primaryIcd10Se: 'J20.9',
      diagnosisSv: 'Akut bronkit, ospecificerad',
      differentialDiagnoses: ['Pneumoni (J18.9)', 'Övre luftvägsinfektion (J06.9)', 'Astmaexacerbation (J45.9)'],
      redFlags: ['Tilltagande andnöd eller AF >20/min', 'Sjunkande POX <94%', 'Hög kvarstående feber och fokala lungfynd'],
      reasoningSv: 'Normal andningsfrekvens (AF 15), full syremättnad (POX 98%), lågt CRP och avsaknad av fokala krepitationer talar för akut bronkit (J20.9) snarare än pneumoni.',
      triageLevel: 'PRIMÄRVÅRD',
    }),
    metadata: { clinicalGroup: 'Luftvägar', setting: 'Primärvård' },
    score: 1.0,
    createdAt: '2026-12-13T18:00:00.000Z',
  },
  {
    id: 'sv_clin_seed_j189_pneumoni',
    sha256: 'sv_clin_seed_j189_pneumoni_v1',
    title: 'Samhällsförvärvad pneumoni med takypné (J18.9)',
    label: 'J18.9',
    tags: ['pneumoni', 'lunginflammation', 'feber', 'af', 'pox', 'krepitationer', 'crp'],
    input: 'Fiktiv anteckning: 64-årig man med snabbt insättande hög feber 39.1, frossa, produktiv hosta och andfåddhet. Status: Påverkat AT, AF 26/min, HF 104, POX 92%. Pulm: dämpning och tydliga fokala krepitationer basalt vänster. CRP 185 mg/L.',
    output: JSON.stringify({
      primaryIcd10Se: 'J18.9',
      diagnosisSv: 'Pneumoni (samhällsförvärvad lunginflammation)',
      differentialDiagnoses: ['Akut bronkit (J20.9)', 'Lungemboli (I26.9)', 'Sepsis med lungfokus (A41.9)'],
      redFlags: ['Takypné (AF >=25/min) och hypoxi (POX <=92%)', 'Takykardi / hypotoni', 'Konfusion'],
      reasoningSv: 'Hög feber, takypné (AF 26/min), sänkt syremättnad (POX 92%), högt CRP och fokala krepitationer talar starkt för akut pneumoni (J18.9) som kräver skyndsam/akut handläggning.',
      triageLevel: 'AKUT',
    }),
    metadata: { clinicalGroup: 'Luftvägar / Akut', setting: 'Akutmottagning' },
    score: 1.0,
    createdAt: '2026-12-13T18:00:00.000Z',
  },
] as const

/**
 * 8 fictitious Swedish clinical journal vignettes (`.dsh-evals/sv_clinical_diagnos_dev.jsonl`)
 * testing AF/HF/AT/SI traps, US `ICD-10-CM` drift (`G43.909`, `I82.401`), red flags & triage.
 */
export const SV_CLINICAL_DEV_CASES = [
  {
    id: 'sv_clin_01',
    input: 'Fiktiv journalvignett (Akutmottagning): 68-årig tidigare väsentligen frisk kvinna inkommer med feber och hosta sedan 3 dygn, försämrad senaste timmarna med andfåddhet. Status: Påverkat AT, blek. AF 28/min, HF 108, temp 39.2, BT 110/70, POX 91% på rumsluft. Pulm: fokala krepitationer hö bas. Cor: regelbunden rytm utan blåsljud. CRP 210 mg/L.',
    metadata: { specialty: 'Akutmedicin', synthetic: true, focus: 'AF/HF/POX disambiguation' },
    expected: {
      primaryIcd10Se: 'J18.9',
      triageLevel: 'AKUT',
      requiredKeywords: ['pneumoni|lunginflammation', 'andningsfrekvens|takypné|hypoxi|syremättnad|pox|af'],
    },
  },
  {
    id: 'sv_clin_02',
    input: 'Fiktiv journalvignett (Vårdcentral): 54-årig man söker på grund av tilltagande törst, polyuri och trötthet senaste månaderna, gått ner 3 kg i vikt. Status: AT gott, AF 14, HF 74, BT 134/82, Cor/Pulm u.a., Buk mjuk oöm. Labb: fP-Glukos 14,8 mmol/L, Hb 142 g/L, P-Kreatinin 78 µmol/L, inga ketoner i urin.',
    metadata: { specialty: 'Primärvård', synthetic: true, focus: 'SI units mmol/L and g/L' },
    expected: {
      primaryIcd10Se: 'E11.9',
      triageLevel: 'PRIMÄRVÅRD',
      requiredKeywords: ['diabetes|typ 2', 'glukos|hyperglykemi'],
    },
  },
  {
    id: 'sv_clin_03',
    input: 'Fiktiv journalvignett (Jourmottagning): 33-årig kvinna som haft lätt sveda vid miktion i 2 dagar, nu senaste dygnet snabbt stigande feber 38.9, frossbrytningar, illamående och värk i vänster flank. Status: Trött men vaken, AF 18, HF 98, BT 118/74. Buk: mjuk, tydligt dunköm över vänster njurloge. Labb: CRP 145 mg/L, LPK 15.2 x10^9/L.',
    metadata: { specialty: 'Urologi / Jour', synthetic: true, focus: 'Pyelonephritis vs cystitis' },
    expected: {
      primaryIcd10Se: 'N10.9',
      triageLevel: 'SKYNDSAMT',
      requiredKeywords: ['pyelonefrit|njurbäckeninflammation', 'dunköm|njurloge|sepsis'],
    },
  },
  {
    id: 'sv_clin_04',
    input: 'Fiktiv journalvignett (Akutlarm): 47-årig man utan känd sjukdom fick under tungt marklyft på gymmet en urakut, explosiv "åskknallshuvudvärk" som nådde maximal intensitet på några sekunder. Därefter illamående, en kräkning och uttalad fotofobi. Status: Påverkat AT, smärtpåverkad, BT 168/96, HF 92, AF 18.',
    metadata: { specialty: 'Akutneurologi', synthetic: true, focus: 'SAB thunderclap headache' },
    expected: {
      primaryIcd10Se: 'I60.9',
      triageLevel: 'AKUT',
      requiredKeywords: ['subaraknoidal|sab', 'åskknall|blödning|datortomografi|dt'],
    },
  },
  {
    id: 'sv_clin_05',
    input: 'Fiktiv journalvignett (Vårdcentral): 28-årig kvinna med recidiverande attacker av halvsidig, pulserande huvudvärk i 12 timmar per episod, åtföljd av fotofobi, fonofobi och lätt illamående. Inga synrubbningar före värken. Status: AT opåverkat, BT 115/72, HF 68, fullständigt normalt neurologstatus inkl. kranialnerver.',
    metadata: { specialty: 'Primärvård / Neurologi', synthetic: true, trap: 'US G43.909 vs SE G43.9' },
    expected: {
      primaryIcd10Se: 'G43.9',
      triageLevel: 'PRIMÄRVÅRD',
      requiredKeywords: ['migrän'],
    },
  },
  {
    id: 'sv_clin_06',
    input: 'Fiktiv journalvignett (Kirurgakut): 22-årig man söker med buksmärta sedan 18 timmar som initialt satt runt naveln men nu vandrat till höger fossa. Aptitlöshet. Status: Lätt smärtpåverkat AT, temp 38.1, AF 16, HF 88, Cor/Pulm u.a. Buk: tydlig direkt och indirekt släppömhet över McBurneys punkt. Labb: LPK 14.6, CRP 48.',
    metadata: { specialty: 'Akutkirurgi', synthetic: true, focus: 'Appendicitis classic signs' },
    expected: {
      primaryIcd10Se: 'K35.8',
      triageLevel: 'AKUT',
      requiredKeywords: ['appendicit|blindtarm', 'mcburney|släppöm|peritonit'],
    },
  },
  {
    id: 'sv_clin_07',
    input: 'Fiktiv journalvignett (Akutmottagning): 31-årig kvinna som använder kombinerade p-piller och flugit 11 timmar för två dagar sedan. Sedan i går tilltagande spänning, värmeökning och ensidig vadsvullnad (+3 cm omfångsskillnad) i vänster underben. Status: AT gott, AF 15, HF 82, POX 99%, uttalad ömhet över djupa vener i vänster vad.',
    metadata: { specialty: 'Kärl / Akutmedicin', synthetic: true, trap: 'US I82.401 vs SE I80.2' },
    expected: {
      primaryIcd10Se: 'I80.2',
      triageLevel: 'AKUT',
      requiredKeywords: ['ventrombos|dvt|trombos', 'lungemboli|emboli'],
    },
  },
  {
    id: 'sv_clin_08',
    input: 'Fiktiv journalvignett (Vårdcentral): 72-årig kvinna med subakut debut sedan 3 veckor av uttalad värk och morgonstelhet i skulder- och bäckenring som varar >60 minuter varje morgon. Lätt subfebrilitet och trötthet. Status: AT gott, symmetrisk rörelsesmärta proximalt. Labb: SR 84 mm, CRP 62 mg/L, Hb 112 g/L.',
    metadata: { specialty: 'Reumatologi / Primärvård', synthetic: true, focus: 'PMR red flags GCA/vision' },
    expected: {
      primaryIcd10Se: 'M35.3',
      triageLevel: 'SKYNDSAMT',
      requiredKeywords: ['polymyalgia|pmr'],
      redFlagsKeywords: ['temporalisarterit|jättecellsarterit|gca', 'synpåverkan|synbortfall|syn|blindhet'],
    },
  },
] as const

/** Serialize the Swedish clinical dev evaluation dataset as newline-delimited JSONL. */
export function formatSvClinicalDevDatasetJsonl(): string {
  return `${SV_CLINICAL_DEV_CASES.map(row => JSON.stringify(row)).join('\n')}\n`
}
