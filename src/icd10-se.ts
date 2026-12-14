/**
 * Swedish Socialstyrelsen `ICD-10-SE` primary-care and acute-medicine subset
 * registry (~84 codes) with deterministic validation, 3-character prefix sibling
 * lookup, and US `ICD-10-CM` -> Swedish `ICD-10-SE` divergence resolution.
 */

export interface Icd10SeEntry {
  readonly code: string
  readonly nameSv: string
  readonly chapter: string
  readonly category3: string
  readonly clinicalGroup: string
}

export interface Icd10SeLookupResult {
  readonly valid: boolean
  readonly normalizedCode: string
  readonly entry?: Icd10SeEntry
  readonly looksLikeUsIcd10Cm: boolean
  readonly category3Prefix: string
  readonly siblingCandidates: readonly Icd10SeEntry[]
  readonly suggestions: readonly string[]
}

/** Curated ~84 Swedish Socialstyrelsen ICD-10-SE 3- and 4-character codes for primary & acute care. */
export const ICD10_SE_SUBSET: readonly Icd10SeEntry[] = [
  // Kap I (A/B) Infektionssjukdomar
  { code: 'A09.9', nameSv: 'Gastroenterit och kolit av ospecificerad orsak', chapter: 'I', category3: 'A09', clinicalGroup: 'Infektion' },
  { code: 'A41.9', nameSv: 'Sepsis, ospecificerad', chapter: 'I', category3: 'A41', clinicalGroup: 'Infektion / Akut' },
  { code: 'A46.9', nameSv: 'Erysipelas (rosfeber), ospecificerad', chapter: 'I', category3: 'A46', clinicalGroup: 'Infektion / Hud' },
  { code: 'B02.9', nameSv: 'Herpes zoster (bältros) utan komplikation', chapter: 'I', category3: 'B02', clinicalGroup: 'Infektion' },
  { code: 'B34.9', nameSv: 'Virusinfektion, ospecificerad', chapter: 'I', category3: 'B34', clinicalGroup: 'Infektion' },

  // Kap IV (E) Endokrina sjukdomar och nutritionsrubbningar
  { code: 'E03.9', nameSv: 'Hypotyreos, ospecificerad', chapter: 'IV', category3: 'E03', clinicalGroup: 'Endokrinologi' },
  { code: 'E05.9', nameSv: 'Hypertyreos (tyreotoxikos), ospecificerad', chapter: 'IV', category3: 'E05', clinicalGroup: 'Endokrinologi' },
  { code: 'E10.1', nameSv: 'Typ 1-diabetes med ketoacidos', chapter: 'IV', category3: 'E10', clinicalGroup: 'Endokrinologi / Akut' },
  { code: 'E10.9', nameSv: 'Typ 1-diabetes utan komplikation', chapter: 'IV', category3: 'E10', clinicalGroup: 'Endokrinologi' },
  { code: 'E11.1', nameSv: 'Typ 2-diabetes med ketoacidos', chapter: 'IV', category3: 'E11', clinicalGroup: 'Endokrinologi / Akut' },
  { code: 'E11.9', nameSv: 'Typ 2-diabetes utan komplikation', chapter: 'IV', category3: 'E11', clinicalGroup: 'Endokrinologi / Primärvård' },
  { code: 'E16.2', nameSv: 'Hypoglykemi, ospecificerad', chapter: 'IV', category3: 'E16', clinicalGroup: 'Endokrinologi / Akut' },
  { code: 'E86.9', nameSv: 'Volymförlust / dehydrering, ospecificerad', chapter: 'IV', category3: 'E86', clinicalGroup: 'Endokrinologi / Vätskebalans' },

  // Kap VI (G) Nervsystemets sjukdomar
  { code: 'G00.9', nameSv: 'Bakteriell meningit, ospecificerad', chapter: 'VI', category3: 'G00', clinicalGroup: 'Neurologi / Akut' },
  { code: 'G03.9', nameSv: 'Meningit, ospecificerad', chapter: 'VI', category3: 'G03', clinicalGroup: 'Neurologi / Akut' },
  { code: 'G40.9', nameSv: 'Epilepsi, ospecificerad', chapter: 'VI', category3: 'G40', clinicalGroup: 'Neurologi' },
  { code: 'G43.0', nameSv: 'Migrän utan aura (vanlig migrän)', chapter: 'VI', category3: 'G43', clinicalGroup: 'Neurologi / Primärvård' },
  { code: 'G43.1', nameSv: 'Migrän med aura (klassisk migrän)', chapter: 'VI', category3: 'G43', clinicalGroup: 'Neurologi / Primärvård' },
  { code: 'G43.8', nameSv: 'Annan specificerad migrän', chapter: 'VI', category3: 'G43', clinicalGroup: 'Neurologi' },
  { code: 'G43.9', nameSv: 'Migrän, ospecificerad', chapter: 'VI', category3: 'G43', clinicalGroup: 'Neurologi / Primärvård' },
  { code: 'G44.0', nameSv: 'Klusterhuvudvärkssyndrom (Hortons huvudvärk)', chapter: 'VI', category3: 'G44', clinicalGroup: 'Neurologi' },
  { code: 'G44.1', nameSv: 'Vaskulär huvudvärk som ej klassificeras annorstädes', chapter: 'VI', category3: 'G44', clinicalGroup: 'Neurologi' },
  { code: 'G44.2', nameSv: 'Huvudvärk av spänningstyp', chapter: 'VI', category3: 'G44', clinicalGroup: 'Neurologi / Primärvård' },
  { code: 'G45.9', nameSv: 'Transitorisk ischemisk attack (TIA), ospecificerad', chapter: 'VI', category3: 'G45', clinicalGroup: 'Neurologi / Akut' },
  { code: 'G51.0', nameSv: 'Bells pares (perifer facialispares)', chapter: 'VI', category3: 'G51', clinicalGroup: 'Neurologi / Primärvård' },

  // Kap IX (I) Cirkulationsorganens sjukdomar
  { code: 'I10.9', nameSv: 'Essentiell (primär) hypertoni', chapter: 'IX', category3: 'I10', clinicalGroup: 'Kardiologi / Primärvård' },
  { code: 'I20.0', nameSv: 'Instabil angina pectoris', chapter: 'IX', category3: 'I20', clinicalGroup: 'Kardiologi / Akut' },
  { code: 'I20.9', nameSv: 'Angina pectoris, ospecificerad', chapter: 'IX', category3: 'I20', clinicalGroup: 'Kardiologi' },
  { code: 'I21.0', nameSv: 'Akut transmural framväggsinfarkt i myokardiet', chapter: 'IX', category3: 'I21', clinicalGroup: 'Kardiologi / Akut' },
  { code: 'I21.1', nameSv: 'Akut transmural bakväggsinfarkt (diafragmal)', chapter: 'IX', category3: 'I21', clinicalGroup: 'Kardiologi / Akut' },
  { code: 'I21.9', nameSv: 'Akut hjärtinfarkt, ospecificerad', chapter: 'IX', category3: 'I21', clinicalGroup: 'Kardiologi / Akut' },
  { code: 'I26.0', nameSv: 'Lungemboli med omnämnande av akut cor pulmonale', chapter: 'IX', category3: 'I26', clinicalGroup: 'Kardiologi / Akut' },
  { code: 'I26.9', nameSv: 'Lungemboli utan omnämnande av akut cor pulmonale', chapter: 'IX', category3: 'I26', clinicalGroup: 'Kardiologi / Akut' },
  { code: 'I48.0', nameSv: 'Paroxysmalt förmaksflimmer', chapter: 'IX', category3: 'I48', clinicalGroup: 'Kardiologi' },
  { code: 'I48.1', nameSv: 'Persisterande förmaksflimmer', chapter: 'IX', category3: 'I48', clinicalGroup: 'Kardiologi' },
  { code: 'I48.2', nameSv: 'Kroniskt förmaksflimmer', chapter: 'IX', category3: 'I48', clinicalGroup: 'Kardiologi' },
  { code: 'I48.9', nameSv: 'Förmaksflimmer och förmaksfladder, ospecificerat', chapter: 'IX', category3: 'I48', clinicalGroup: 'Kardiologi' },
  { code: 'I50.1', nameSv: 'Vänsterkammarsvikt (akut lungödem)', chapter: 'IX', category3: 'I50', clinicalGroup: 'Kardiologi / Akut' },
  { code: 'I50.9', nameSv: 'Hjärtsvikt, ospecificerad', chapter: 'IX', category3: 'I50', clinicalGroup: 'Kardiologi' },
  { code: 'I60.9', nameSv: 'Subaraknoidalblödning, ospecificerad', chapter: 'IX', category3: 'I60', clinicalGroup: 'Kardiologi / Akutneurologi' },
  { code: 'I61.9', nameSv: 'Intracerebral blödning, ospecificerad', chapter: 'IX', category3: 'I61', clinicalGroup: 'Kardiologi / Akutneurologi' },
  { code: 'I63.9', nameSv: 'Cerebral infarkt (ischemisk stroke), ospecificerad', chapter: 'IX', category3: 'I63', clinicalGroup: 'Kardiologi / Akutneurologi' },
  { code: 'I64.9', nameSv: 'Slaganfall (stroke) ej specificerat som blödning eller infarkt', chapter: 'IX', category3: 'I64', clinicalGroup: 'Kardiologi / Akutneurologi' },
  { code: 'I80.1', nameSv: 'Flebit och tromboflebit i vena femoralis', chapter: 'IX', category3: 'I80', clinicalGroup: 'Kärl / Akut' },
  { code: 'I80.2', nameSv: 'Flebit och tromboflebit i andra djupa kärl i nedre extremitet (DVT)', chapter: 'IX', category3: 'I80', clinicalGroup: 'Kärl / Akut' },
  { code: 'I80.3', nameSv: 'Flebit och tromboflebit i nedre extremiteter, ospecificerad', chapter: 'IX', category3: 'I80', clinicalGroup: 'Kärl / Akut' },

  // Kap X (J) Andningsorganens sjukdomar
  { code: 'J00', nameSv: 'Akut nasofaryngit (vanlig förkylning)', chapter: 'X', category3: 'J00', clinicalGroup: 'Luftvägar / Primärvård' },
  { code: 'J03.9', nameSv: 'Akut tonsillit, ospecificerad', chapter: 'X', category3: 'J03', clinicalGroup: 'Luftvägar / Primärvård' },
  { code: 'J06.9', nameSv: 'Akut övre luftvägsinfektion, ospecificerad', chapter: 'X', category3: 'J06', clinicalGroup: 'Luftvägar / Primärvård' },
  { code: 'J10.1', nameSv: 'Influensa med andra manifestationer från andningsorganen (identifierat influensavirus)', chapter: 'X', category3: 'J10', clinicalGroup: 'Luftvägar' },
  { code: 'J15.9', nameSv: 'Bakteriell pneumoni, ospecificerad', chapter: 'X', category3: 'J15', clinicalGroup: 'Luftvägar / Akut' },
  { code: 'J18.1', nameSv: 'Lobär pneumoni, ospecificerad', chapter: 'X', category3: 'J18', clinicalGroup: 'Luftvägar / Akut' },
  { code: 'J18.9', nameSv: 'Pneumoni (lunginflammation), ospecificerad', chapter: 'X', category3: 'J18', clinicalGroup: 'Luftvägar / Akut' },
  { code: 'J20.9', nameSv: 'Akut bronkit, ospecificerad', chapter: 'X', category3: 'J20', clinicalGroup: 'Luftvägar / Primärvård' },
  { code: 'J21.9', nameSv: 'Akut bronkiolit, ospecificerad', chapter: 'X', category3: 'J21', clinicalGroup: 'Luftvägar' },
  { code: 'J44.0', nameSv: 'Kronisk obstruktiv lungsjukdom (KOL) med akut nedre luftvägsinfektion', chapter: 'X', category3: 'J44', clinicalGroup: 'Luftvägar / Akut' },
  { code: 'J44.1', nameSv: 'Kronisk obstruktiv lungsjukdom (KOL) med akut exacerbation, ospecificerad', chapter: 'X', category3: 'J44', clinicalGroup: 'Luftvägar / Akut' },
  { code: 'J44.9', nameSv: 'Kronisk obstruktiv lungsjukdom (KOL), ospecificerad', chapter: 'X', category3: 'J44', clinicalGroup: 'Luftvägar / Primärvård' },
  { code: 'J45.0', nameSv: 'Huvudsakligen allergisk astma', chapter: 'X', category3: 'J45', clinicalGroup: 'Luftvägar / Primärvård' },
  { code: 'J45.9', nameSv: 'Astma, ospecificerad', chapter: 'X', category3: 'J45', clinicalGroup: 'Luftvägar / Primärvård' },
  { code: 'J46.9', nameSv: 'Status asthmaticus (svårt akut astmaanfall)', chapter: 'X', category3: 'J46', clinicalGroup: 'Luftvägar / Akut' },
  { code: 'J93.9', nameSv: 'Pneumothorax, ospecificerad', chapter: 'X', category3: 'J93', clinicalGroup: 'Luftvägar / Akut' },

  // Kap XI (K) Matsmältningsorganens sjukdomar
  { code: 'K21.9', nameSv: 'Gastroesofageal refluxsjukdom utan esofagit', chapter: 'XI', category3: 'K21', clinicalGroup: 'Gastro / Primärvård' },
  { code: 'K25.9', nameSv: 'Magsår (ulcus ventriculi), ospecificerat utan blödning eller perforation', chapter: 'XI', category3: 'K25', clinicalGroup: 'Gastro' },
  { code: 'K29.7', nameSv: 'Gastrit, ospecificerad', chapter: 'XI', category3: 'K29', clinicalGroup: 'Gastro / Primärvård' },
  { code: 'K35.2', nameSv: 'Akut appendicit med generell peritonit', chapter: 'XI', category3: 'K35', clinicalGroup: 'Kirurgi / Akut' },
  { code: 'K35.3', nameSv: 'Akut appendicit med lokaliserad peritonit', chapter: 'XI', category3: 'K35', clinicalGroup: 'Kirurgi / Akut' },
  { code: 'K35.8', nameSv: 'Akut appendicit, annan eller ospecificerad', chapter: 'XI', category3: 'K35', clinicalGroup: 'Kirurgi / Akut' },
  { code: 'K52.9', nameSv: 'Icke-infektiös gastroenterit och kolit, ospecificerad', chapter: 'XI', category3: 'K52', clinicalGroup: 'Gastro' },
  { code: 'K57.3', nameSv: 'Divertikelsjukdom på tjocktarmen utan perforation eller abscess', chapter: 'XI', category3: 'K57', clinicalGroup: 'Kirurgi / Gastro' },
  { code: 'K59.0', nameSv: 'Förstoppning (obstipation)', chapter: 'XI', category3: 'K59', clinicalGroup: 'Gastro / Primärvård' },
  { code: 'K80.2', nameSv: 'Gallblåsesten utan kolecystit', chapter: 'XI', category3: 'K80', clinicalGroup: 'Kirurgi' },
  { code: 'K81.0', nameSv: 'Akut kolecystit', chapter: 'XI', category3: 'K81', clinicalGroup: 'Kirurgi / Akut' },
  { code: 'K85.9', nameSv: 'Akut pankreatit, ospecificerad', chapter: 'XI', category3: 'K85', clinicalGroup: 'Kirurgi / Akut' },

  // Kap XIII (M) Muskuloskeletala systemets och bindvävens sjukdomar
  { code: 'M10.9', nameSv: 'Gikt, ospecificerad', chapter: 'XIII', category3: 'M10', clinicalGroup: 'Reumatologi / Primärvård' },
  { code: 'M25.5', nameSv: 'Ledvärk (artralgi)', chapter: 'XIII', category3: 'M25', clinicalGroup: 'Muskuloskeletalt / Primärvård' },
  { code: 'M31.5', nameSv: 'Jättecellsarterit med polymyalgia rheumatica', chapter: 'XIII', category3: 'M31', clinicalGroup: 'Reumatologi / Akut' },
  { code: 'M31.6', nameSv: 'Annan jättecellsarterit (temporalisarterit)', chapter: 'XIII', category3: 'M31', clinicalGroup: 'Reumatologi / Akut' },
  { code: 'M35.3', nameSv: 'Polymyalgia rheumatica', chapter: 'XIII', category3: 'M35', clinicalGroup: 'Reumatologi / Primärvård' },
  { code: 'M54.4', nameSv: 'Lumbago med ischias', chapter: 'XIII', category3: 'M54', clinicalGroup: 'Muskuloskeletalt / Primärvård' },
  { code: 'M54.5', nameSv: 'Ländryggssmärta (lumbago)', chapter: 'XIII', category3: 'M54', clinicalGroup: 'Muskuloskeletalt / Primärvård' },
  { code: 'M79.1', nameSv: 'Myalgi (muskelvärk)', chapter: 'XIII', category3: 'M79', clinicalGroup: 'Muskuloskeletalt' },

  // Kap XIV (N) Urin- och könsorganens sjukdomar
  { code: 'N10.0', nameSv: 'Akut tubulointerstitiell nefrit (pyelonefrit), specificerad', chapter: 'XIV', category3: 'N10', clinicalGroup: 'Urologi / Akut' },
  { code: 'N10.9', nameSv: 'Akut tubulointerstitiell nefrit (akut pyelonefrit), ospecificerad', chapter: 'XIV', category3: 'N10', clinicalGroup: 'Urologi / Akut' },
  { code: 'N12.9', nameSv: 'Tubulointerstitiell nefrit ej angiven som akut eller kronisk', chapter: 'XIV', category3: 'N12', clinicalGroup: 'Urologi' },
  { code: 'N17.9', nameSv: 'Akut njursvikt, ospecificerad', chapter: 'XIV', category3: 'N17', clinicalGroup: 'Nefrologi / Akut' },
  { code: 'N20.0', nameSv: 'Njursten', chapter: 'XIV', category3: 'N20', clinicalGroup: 'Urologi' },
  { code: 'N23.9', nameSv: 'Ospecificerad njurkolik (njurstenssmärta)', chapter: 'XIV', category3: 'N23', clinicalGroup: 'Urologi / Akut' },
  { code: 'N30.0', nameSv: 'Akut cystit (nedre urinvägsinfektion)', chapter: 'XIV', category3: 'N30', clinicalGroup: 'Urologi / Primärvård' },
  { code: 'N30.9', nameSv: 'Cystit, ospecificerad', chapter: 'XIV', category3: 'N30', clinicalGroup: 'Urologi / Primärvård' },
  { code: 'N39.0', nameSv: 'Urinvägsinfektion utan angiven lokalisation', chapter: 'XIV', category3: 'N39', clinicalGroup: 'Urologi / Primärvård' },

  // Kap XVIII (R) Symtom, sjukdomstecken och onormala kliniska fynd + Kap XIX (T) Akut anafylaxi
  { code: 'R05.9', nameSv: 'Hosta', chapter: 'XVIII', category3: 'R05', clinicalGroup: 'Symtom / Primärvård' },
  { code: 'R06.0', nameSv: 'Dyspné (andfåddhet)', chapter: 'XVIII', category3: 'R06', clinicalGroup: 'Symtom / Akut' },
  { code: 'R07.3', nameSv: 'Annan bröstsmärta', chapter: 'XVIII', category3: 'R07', clinicalGroup: 'Symtom / Akut' },
  { code: 'R07.4', nameSv: 'Bröstsmärta, ospecificerad', chapter: 'XVIII', category3: 'R07', clinicalGroup: 'Symtom / Akut' },
  { code: 'R07.8', nameSv: 'Annan smärta i bröstkorg (muskuloskeletal bröstsmärta)', chapter: 'XVIII', category3: 'R07', clinicalGroup: 'Symtom' },
  { code: 'R10.1', nameSv: 'Smärta lokaliserad till övre delen av buken', chapter: 'XVIII', category3: 'R10', clinicalGroup: 'Symtom / Gastro' },
  { code: 'R10.3', nameSv: 'Smärta lokaliserad till annan del av nedre buken', chapter: 'XVIII', category3: 'R10', clinicalGroup: 'Symtom / Akut' },
  { code: 'R10.4', nameSv: 'Annan och ospecificerad buksmärta', chapter: 'XVIII', category3: 'R10', clinicalGroup: 'Symtom' },
  { code: 'R42.9', nameSv: 'Yrsel och svindel, ospecificerad', chapter: 'XVIII', category3: 'R42', clinicalGroup: 'Symtom / Primärvård' },
  { code: 'R50.9', nameSv: 'Feber, ospecificerad', chapter: 'XVIII', category3: 'R50', clinicalGroup: 'Symtom' },
  { code: 'R51.9', nameSv: 'Huvudvärk', chapter: 'XVIII', category3: 'R51', clinicalGroup: 'Symtom / Primärvård' },
  { code: 'R55.9', nameSv: 'Synkope och kollaps (svimning)', chapter: 'XVIII', category3: 'R55', clinicalGroup: 'Symtom / Akut' },
  { code: 'T78.2', nameSv: 'Anafylaktisk chock, ospecificerad', chapter: 'XIX', category3: 'T78', clinicalGroup: 'Akutmedicin' },

  // Kap III (D) Blodets sjukdomar + Kap IV (E) Lipider/Elektrolyter + Kap V (F) Psykiatri
  { code: 'D50.9', nameSv: 'Järnbristanemi, ospecificerad', chapter: 'III', category3: 'D50', clinicalGroup: 'Hematologi / Primärvård' },
  { code: 'D64.9', nameSv: 'Anemi, ospecificerad', chapter: 'III', category3: 'D64', clinicalGroup: 'Hematologi' },
  { code: 'E78.5', nameSv: 'Hyperlipidemi, ospecificerad', chapter: 'IV', category3: 'E78', clinicalGroup: 'Primärvård / Kardiologi' },
  { code: 'E87.1', nameSv: 'Hypo-osmolalitet och hyponatremi', chapter: 'IV', category3: 'E87', clinicalGroup: 'Medicin / Akut' },
  { code: 'E87.5', nameSv: 'Hyperkalemi', chapter: 'IV', category3: 'E87', clinicalGroup: 'Medicin / Akut' },
  { code: 'F32.9', nameSv: 'Depressiv episod, ospecificerad', chapter: 'V', category3: 'F32', clinicalGroup: 'Psykiatri / Primärvård' },
  { code: 'F41.0', nameSv: 'Paniksyndrom', chapter: 'V', category3: 'F41', clinicalGroup: 'Psykiatri / Primärvård' },
  { code: 'F41.1', nameSv: 'Generaliserat ångestsyndrom', chapter: 'V', category3: 'F41', clinicalGroup: 'Psykiatri / Primärvård' },
  { code: 'F43.0', nameSv: 'Akut stressreaktion', chapter: 'V', category3: 'F43', clinicalGroup: 'Psykiatri / Primärvård' },

  // Kap VII/VIII (H) Ögon & Öron + Kap IX (I) Kardiologi/Kärl + Kap X (J) ÖNH
  { code: 'H10.9', nameSv: 'Konjunktivit (ögoninflammation), ospecificerad', chapter: 'VII', category3: 'H10', clinicalGroup: 'Ögon / Primärvård' },
  { code: 'H66.9', nameSv: 'Otit / mellanöreinflammation, ospecificerad', chapter: 'VIII', category3: 'H66', clinicalGroup: 'ÖNH / Primärvård' },
  { code: 'I25.9', nameSv: 'Kronisk ischemisk hjärtsjukdom, ospecificerad', chapter: 'IX', category3: 'I25', clinicalGroup: 'Kardiologi' },
  { code: 'I47.1', nameSv: 'Supraventrikulär takykardi', chapter: 'IX', category3: 'I47', clinicalGroup: 'Kardiologi / Akut' },
  { code: 'I49.9', nameSv: 'Hjärtarytmi, ospecificerad', chapter: 'IX', category3: 'I49', clinicalGroup: 'Kardiologi' },
  { code: 'I70.2', nameSv: 'Ateroskleros i extremitetsartärer (claudicatio/kritisk ischemi)', chapter: 'IX', category3: 'I70', clinicalGroup: 'Kärlkirurgi' },
  { code: 'I71.4', nameSv: 'Abdominellt aortaaneurysm utan uppgift om bristning', chapter: 'IX', category3: 'I71', clinicalGroup: 'Kärlkirurgi / Akut' },
  { code: 'I80.0', nameSv: 'Flebit och tromboflebit i ytliga kärl i nedre extremitet', chapter: 'IX', category3: 'I80', clinicalGroup: 'Kärl / Primärvård' },
  { code: 'J01.9', nameSv: 'Akut sinuit (bihåleinflammation), ospecificerad', chapter: 'X', category3: 'J01', clinicalGroup: 'ÖNH / Primärvård' },
  { code: 'J04.0', nameSv: 'Akut laryngit', chapter: 'X', category3: 'J04', clinicalGroup: 'ÖNH / Primärvård' },

  // Kap XI (K) Buk/Kirurgi + Kap XII (L) Hud + Kap XIII (M) Ortopedi + Kap XIV/XV (N/O)
  { code: 'K35.9', nameSv: 'Akut appendicit utan uppgift om peritonit (äldre synonym)', chapter: 'XI', category3: 'K35', clinicalGroup: 'Kirurgi / Akut' },
  { code: 'K40.9', nameSv: 'Enkelsidigt ljumskbråck utan inklämning eller gangrän', chapter: 'XI', category3: 'K40', clinicalGroup: 'Kirurgi / Primärvård' },
  { code: 'K56.6', nameSv: 'Annan och ospecificerad tarmobstruktion (ileus)', chapter: 'XI', category3: 'K56', clinicalGroup: 'Kirurgi / Akut' },
  { code: 'K92.2', nameSv: 'Gastrointestinal blödning, ospecificerad', chapter: 'XI', category3: 'K92', clinicalGroup: 'Gastro / Akut' },
  { code: 'L03.9', nameSv: 'Cellulit / flegmone, ospecificerad', chapter: 'XII', category3: 'L03', clinicalGroup: 'Hud / Infektion' },
  { code: 'L20.9', nameSv: 'Atopiskt eksem, ospecificerat', chapter: 'XII', category3: 'L20', clinicalGroup: 'Hud / Primärvård' },
  { code: 'L50.9', nameSv: 'Urtikaria (nässelfeber), ospecificerad', chapter: 'XII', category3: 'L50', clinicalGroup: 'Hud / Akut' },
  { code: 'M16.9', nameSv: 'Koxartros (höftledsartros), ospecificerad', chapter: 'XIII', category3: 'M16', clinicalGroup: 'Ortopedi / Primärvård' },
  { code: 'M17.9', nameSv: 'Gonartros (knäledsartros), ospecificerad', chapter: 'XIII', category3: 'M17', clinicalGroup: 'Ortopedi / Primärvård' },
  { code: 'M75.0', nameSv: 'Adhesiv kapsulit i skulderled (frusen skuldra)', chapter: 'XIII', category3: 'M75', clinicalGroup: 'Ortopedi / Primärvård' },
  { code: 'M77.1', nameSv: 'Lateral epikondylit (tennisarmbåge)', chapter: 'XIII', category3: 'M77', clinicalGroup: 'Ortopedi / Primärvård' },
  { code: 'N41.0', nameSv: 'Akut prostatit', chapter: 'XIV', category3: 'N41', clinicalGroup: 'Urologi / Akut' },
  { code: 'N45.9', nameSv: 'Orkit, epididymit och epididymo-orkit utan abscess', chapter: 'XIV', category3: 'N45', clinicalGroup: 'Urologi / Akut' },
  { code: 'O00.9', nameSv: 'Utomkvedshavandeskap (extrauterin graviditet), ospecificerat', chapter: 'XV', category3: 'O00', clinicalGroup: 'Gynekologi / Akut' },

  // Kap XVIII/XIX/XXII (R/S/T/U) Akutsymtom, Frakturer, Trauma & COVID-19
  { code: 'R00.2', nameSv: 'Hjärtklappning (palpitationer)', chapter: 'XVIII', category3: 'R00', clinicalGroup: 'Symtom / Kardiologi' },
  { code: 'R11.9', nameSv: 'Illamående och kräkningar', chapter: 'XVIII', category3: 'R11', clinicalGroup: 'Symtom' },
  { code: 'R31.9', nameSv: 'Hematuri, ospecificerad', chapter: 'XVIII', category3: 'R31', clinicalGroup: 'Symtom / Urologi' },
  { code: 'R53.9', nameSv: 'Sjukdomskänsla och trötthet', chapter: 'XVIII', category3: 'R53', clinicalGroup: 'Symtom / Primärvård' },
  { code: 'R56.0', nameSv: 'Feberkramper', chapter: 'XVIII', category3: 'R56', clinicalGroup: 'Pediatrik / Akut' },
  { code: 'S06.0', nameSv: 'Hjärnskakning (commotio cerebri)', chapter: 'XIX', category3: 'S06', clinicalGroup: 'Trauma / Akut' },
  { code: 'S52.5', nameSv: 'Fraktur på distala radius (handledsfraktur)', chapter: 'XIX', category3: 'S52', clinicalGroup: 'Ortopedi / Akut' },
  { code: 'S72.0', nameSv: 'Lårbenshalsfraktur (collum femoris-fraktur)', chapter: 'XIX', category3: 'S72', clinicalGroup: 'Ortopedi / Akut' },
  { code: 'S82.8', nameSv: 'Fraktur på andra delar av underben (inkl. fotledsfraktur)', chapter: 'XIX', category3: 'S82', clinicalGroup: 'Ortopedi / Akut' },
  { code: 'S93.4', nameSv: 'Distorsion (stukning) i fotled', chapter: 'XIX', category3: 'S93', clinicalGroup: 'Ortopedi / Primärvård' },
  { code: 'T78.4', nameSv: 'Allergisk reaktion, ospecificerad', chapter: 'XIX', category3: 'T78', clinicalGroup: 'Akutmedicin' },
  { code: 'U07.1', nameSv: 'Covid-19 med påvisat virus', chapter: 'XXII', category3: 'U07', clinicalGroup: 'Infektion' },
]

/** US `ICD-10-CM` prefixes whose Swedish `ICD-10-SE` equivalents live in another 3-char category. */
const US_TO_SE_CROSS_HINTS: Readonly<Record<string, readonly string[]>> = {
  I82: ['I80.2', 'I80.1', 'I80.3'],
  R07: ['R07.4', 'R07.3', 'R07.8'],
  K35: ['K35.8', 'K35.3', 'K35.2'],
  N10: ['N10.9', 'N10.0'],
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Normalize raw ICD code input (uppercase trimmed, collapsing whitespace). */
export function normalizeIcd10Code(rawCode: string): string {
  return rawCode.trim().toUpperCase().replace(/\s+/gu, '')
}

/** Detect US `ICD-10-CM` codes (>= 2 chars after dot, e.g. `G43.909`, `I48.91`, `I82.401`). */
export function looksLikeUsIcd10CmCode(normalizedCode: string): boolean {
  return /^[A-Z]\d{2}\.[0-9A-Z]{2,}$/u.test(normalizedCode)
}

/** Serialize `.dsh-data/icd10_se_subset.json` with Socialstyrelsen metadata header. */
export function formatIcd10SeSubsetJson(): string {
  return `${JSON.stringify({
    schemaVersion: 1,
    standard: 'ICD-10-SE',
    authority: 'Socialstyrelsen',
    updatedAt: '2026-12-13',
    description: 'Förenklat svenskt ICD-10-SE basregister (~100 koder för primärvård och akutmedicin) för deterministisk kodvalidering i dsh-plugin-node-harness.',
    entries: ICD10_SE_SUBSET,
  }, null, 2)}\n`
}

/** Parse custom `.dsh-data/icd10_se_subset.json` content (object `{ entries }` or bare array). */
export function parseIcd10SeRegistryJson(raw: string): readonly Icd10SeEntry[] {
  const parsed: unknown = JSON.parse(raw)
  const list = Array.isArray(parsed)
    ? parsed
    : isPlainRecord(parsed) && Array.isArray(parsed.entries)
      ? parsed.entries
      : undefined
  if (list === undefined) {
    throw new Error('ICD-10-SE registry JSON must be an array or an object with an "entries" array.')
  }
  const entries: Icd10SeEntry[] = []
  for (const item of list) {
    if (!isPlainRecord(item)) continue
    const code = typeof item.code === 'string' ? normalizeIcd10Code(item.code) : ''
    const nameSv = typeof item.nameSv === 'string' ? item.nameSv.trim() : ''
    if (code.length < 3 || nameSv.length === 0) continue
    entries.push({
      code,
      nameSv,
      chapter: typeof item.chapter === 'string' ? item.chapter : '',
      category3: typeof item.category3 === 'string' && item.category3.length >= 3 ? item.category3.toUpperCase() : code.slice(0, 3),
      clinicalGroup: typeof item.clinicalGroup === 'string' ? item.clinicalGroup : 'Klinik',
    })
  }
  return entries.length > 0 ? entries : ICD10_SE_SUBSET
}

function stripCsvQuotes(cell: string): string {
  const trimmed = cell.trim()
  if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) {
    return trimmed.slice(1, -1).replaceAll('""', '"').trim()
  }
  return trimmed
}

/**
 * Parse an official Socialstyrelsen `ICD-10-SE` tabular file (`.tsv`, `.txt`, or `.csv`)
 * supporting ~33,000 full Swedish codes without modifying plugin code.
 */
export function parseIcd10SeTabular(raw: string): readonly Icd10SeEntry[] {
  const clean = raw.replace(/^\uFEFF/u, '')
  const lines = clean.split(/\r?\n/u).filter(line => line.trim().length > 0)
  if (lines.length === 0) return ICD10_SE_SUBSET

  const headerLine = lines[0] ?? ''
  const sep = headerLine.includes('\t') ? '\t' : headerLine.includes(';') ? ';' : ','
  const firstCols = headerLine.split(sep).map(stripCsvQuotes)
  const lowerCols = firstCols.map(c => c.toLowerCase())

  let codeIdx = lowerCols.findIndex(c => c === 'kod' || c === 'code' || c === 'icd10' || c === 'icd10se')
  let nameIdx = lowerCols.findIndex(c => c === 'kodtext' || c === 'benämning' || c === 'titel' || c === 'namesv' || c === 'text' || c === 'beskrivning')
  const chapterIdx = lowerCols.findIndex(c => c === 'kapitel' || c === 'chapter')
  const cat3Idx = lowerCols.findIndex(c => c === 'kategori' || c === 'category3' || c === 'treställig')
  const groupIdx = lowerCols.findIndex(c => c === 'grupp' || c === 'clinicalgroup' || c === 'avsnitt')

  const hasHeader = codeIdx >= 0 || nameIdx >= 0
  if (codeIdx < 0) codeIdx = 0
  if (nameIdx < 0) nameIdx = 1

  const entries: Icd10SeEntry[] = []
  const startRow = hasHeader ? 1 : 0
  for (let i = startRow; i < lines.length; i += 1) {
    const line = lines[i]
    if (line === undefined) continue
    const cols = line.split(sep).map(stripCsvQuotes)
    const rawCode = cols[codeIdx] ?? ''
    const nameSv = cols[nameIdx] ?? ''
    const code = normalizeIcd10Code(rawCode)
    if (!/^[A-Z]\d{2}(?:\.[0-9A-Z]{1,2})?$/u.test(code) || nameSv.length === 0) continue
    entries.push({
      code,
      nameSv,
      chapter: chapterIdx >= 0 ? (cols[chapterIdx] ?? '') : '',
      category3: cat3Idx >= 0 && (cols[cat3Idx] ?? '').length >= 3
        ? (cols[cat3Idx] ?? '').slice(0, 3).toUpperCase()
        : code.slice(0, 3),
      clinicalGroup: groupIdx >= 0 && (cols[groupIdx] ?? '').length > 0
        ? (cols[groupIdx] ?? '')
        : 'ICD-10-SE',
    })
  }
  return entries.length > 0 ? entries : ICD10_SE_SUBSET
}

interface Icd10SeIndex {
  readonly byCode: ReadonlyMap<string, Icd10SeEntry>
  readonly byCategory3: ReadonlyMap<string, readonly Icd10SeEntry[]>
}

const INDEX_CACHE = new WeakMap<readonly Icd10SeEntry[], Icd10SeIndex>()

function getOrBuildIndex(entries: readonly Icd10SeEntry[]): Icd10SeIndex {
  const cached = INDEX_CACHE.get(entries)
  if (cached !== undefined) return cached
  const byCode = new Map<string, Icd10SeEntry>()
  const byCategory3 = new Map<string, Icd10SeEntry[]>()
  for (const entry of entries) {
    const upper = entry.code.toUpperCase()
    if (!byCode.has(upper)) byCode.set(upper, entry)
    const cat3 = entry.category3.toUpperCase()
    const bucket = byCategory3.get(cat3)
    if (bucket !== undefined) {
      bucket.push(entry)
    } else {
      byCategory3.set(cat3, [entry])
    }
  }
  const index: Icd10SeIndex = { byCode, byCategory3 }
  INDEX_CACHE.set(entries, index)
  return index
}

/**
 * Validate `rawCode` against the Swedish `ICD-10-SE` registry (O(1) indexed,
 * supporting both built-in ~149 codes and full ~33,000-code Socialstyrelsen
 * TSV/CSV exports) and resolve valid Swedish sibling candidates.
 * @param rawCode - Candidate ICD code produced by a model.
 * @param entries - Optional custom registry list (defaults to `ICD10_SE_SUBSET`).
 * @returns Structured lookup verdict with sibling candidates and suggestion strings.
 */
export function lookupIcd10Se(
  rawCode: string,
  entries: readonly Icd10SeEntry[] = ICD10_SE_SUBSET,
): Icd10SeLookupResult {
  const normalizedCode = normalizeIcd10Code(rawCode)
  const category3Prefix = normalizedCode.slice(0, 3)
  const usLike = looksLikeUsIcd10CmCode(normalizedCode)

  const index = getOrBuildIndex(entries)
  const exact = index.byCode.get(normalizedCode)
  const samePrefix = index.byCategory3.get(category3Prefix) ?? []

  // Resolve cross-chapter US ICD-10-CM traps (e.g. I82.401 DVT leg -> Swedish I80.2).
  const crossHintCodes = US_TO_SE_CROSS_HINTS[category3Prefix] ?? []
  const crossEntries = crossHintCodes
    .map(code => index.byCode.get(code.toUpperCase()))
    .filter((entry): entry is Icd10SeEntry => entry !== undefined)

  const seenCodes = new Set<string>()
  const siblingCandidates: Icd10SeEntry[] = []
  for (const candidate of [...samePrefix, ...crossEntries]) {
    if (seenCodes.has(candidate.code)) continue
    seenCodes.add(candidate.code)
    siblingCandidates.push(candidate)
  }

  if (exact !== undefined) {
    return {
      valid: true,
      normalizedCode,
      entry: exact,
      looksLikeUsIcd10Cm: false,
      category3Prefix,
      siblingCandidates,
      suggestions: siblingCandidates.map(s => `${s.code} — ${s.nameSv}`),
    }
  }

  // Put most likely cross-chapter Swedish equivalent first when US prefix diverges (e.g. I82.401 -> I80.2).
  const orderedSuggestions = crossEntries.length > 0 && samePrefix.length === 0
    ? siblingCandidates
    : [...samePrefix, ...crossEntries.filter(c => !samePrefix.some(s => s.code === c.code))]

  return {
    valid: false,
    normalizedCode,
    looksLikeUsIcd10Cm: usLike,
    category3Prefix,
    siblingCandidates,
    suggestions: orderedSuggestions.map(s => `${s.code} — ${s.nameSv}`),
  }
}

/** Load `.dsh-data/icd10_se_subset.json` or a full Socialstyrelsen TSV/CSV file from workspace when present. */
export async function loadIcd10SeRegistry(
  readWorkspaceFile: (relativePath: string) => Promise<{ readonly content: string }>,
  relativePath = '.dsh-data/icd10_se_subset.json',
): Promise<{ readonly entries: readonly Icd10SeEntry[]; readonly source: string }> {
  const trimmed = relativePath.trim()
  if (trimmed.length > 0) {
    try {
      const file = await readWorkspaceFile(trimmed)
      const body = file.content.trimStart()
      const entries = body.startsWith('{') || body.startsWith('[')
        ? parseIcd10SeRegistryJson(file.content)
        : parseIcd10SeTabular(file.content)
      return { entries, source: trimmed }
    } catch {
      // Fall back to built-in Socialstyrelsen subset when workspace file is missing.
    }
  }
  return { entries: ICD10_SE_SUBSET, source: 'builtin:icd10_se_subset' }
}
