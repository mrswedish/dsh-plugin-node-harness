/**
 * Node A — `Transform: Clinical SV Terminology Bridge` (0 LLM tokens).
 * Disambiguates Swedish clinical journal abbreviations and SI laboratory units
 * that English-trained medical models (e.g. MedGemma 2) commonly misread —
 * without mutating or overwriting verbatim source tokens so citations stay exact.
 */

import type { DocumentPayload, NodeDefinition } from '../types.ts'

interface DetectedClinicalTerm {
  readonly key: string
  readonly matchedText: string
  readonly index: number
  readonly swedishExpansion: string
  readonly englishClarification: string
  readonly siUnit?: string
  readonly referenceRange?: string
  readonly pitfallWarning?: string
}

interface TerminologyRule {
  readonly key: string
  readonly pattern: RegExp
  readonly swedishExpansion: string
  readonly englishClarification: string
  readonly siUnit?: string
  readonly referenceRange?: string
  readonly pitfallWarning?: string
}

const CLINICAL_SV_RULES: readonly TerminologyRule[] = [
  {
    key: 'AF',
    pattern: /\bAF\s*[:=]?\s*\d{1,2}(?:[.,]\d+)?(?:\s*\/\s*min)?\b/gu,
    swedishExpansion: 'Andningsfrekvens (andetag/minut)',
    englishClarification: 'Respiratory rate (breaths/min)',
    siUnit: 'andetag/min',
    referenceRange: '12–20 /min i vila',
    pitfallWarning: 'EJ förmaksflimmer (NOT Atrial Fibrillation!)',
  },
  {
    key: 'HF',
    pattern: /\bHF\s*[:=]?\s*\d{2,3}(?:\s*(?:\/min|slag\/min|bpm))?\b/gu,
    swedishExpansion: 'Hjärtfrekvens / puls',
    englishClarification: 'Heart rate (bpm)',
    siUnit: 'slag/min (bpm)',
    referenceRange: '60–100 slag/min',
    pitfallWarning: 'EJ hjärtsvikt (NOT Heart Failure!)',
  },
  {
    key: 'AT',
    pattern: /(?:(?:\b(?:gott|opåverkat|påverkat|lätt\s+påverkat|kraftigt\s+påverkat|nedsatt)\s+AT\b)|(?:\bAT\s*[:=]?\s*(?:gott|opåverkat|påverkat|normalt|u\.?\s*a\.?))|\bAT\b)/gu,
    swedishExpansion: 'Allmäntillstånd',
    englishClarification: 'General clinical condition / appearance',
    pitfallWarning: 'Kliniskt allmänstatus (gott/opåverkat vs påverkat)',
  },
  {
    key: 'BT',
    pattern: /\bBT\s*[:=]?\s*(?:\d{2,3}\s*\/\s*\d{2,3})?\b/gu,
    swedishExpansion: 'Blodtryck',
    englishClarification: 'Blood pressure (systolic/diastolic)',
    siUnit: 'mmHg',
    referenceRange: '~100–139 / 60–89 mmHg',
  },
  {
    key: 'POX',
    pattern: /(?:\bPOX\b|\bSpO2\b|\bsaturation\b)(?:\s*[:=]?\s*\d{2,3}\s*%?)?/giu,
    swedishExpansion: 'Pulsoximetri / perifer syremättnad',
    englishClarification: 'Peripheral oxygen saturation (SpO2)',
    siUnit: '%',
    referenceRange: '95–100% (<=92% indikerar hypoxi)',
  },
  {
    key: 'COR',
    pattern: /\bCor(?=\s*[:.,]|\s+(?:u\.?\s*a\.?|reg(?:elbunden)?\b|ortoton|blåsljud|toner|norm(?:ofrekvent)?\b))/gu,
    swedishExpansion: 'Hjärtauskultation / hjärtstatus',
    englishClarification: 'Cardiac auscultation / heart exam',
  },
  {
    key: 'PULM',
    pattern: /\bPulm(?=\s*[:.,]|\s+(?:u\.?\s*a\.?|vesikulära|rassel|krepitationer|ronki|dämpning|bilat))/gu,
    swedishExpansion: 'Lungauskultation / lungstatus',
    englishClarification: 'Pulmonary auscultation / lung exam',
  },
  {
    key: 'BUK',
    pattern: /\bBuk(?=\s*[:.,]|\s+(?:mjuk|öm|ömhet|spänd|u\.?\s*a\.?|dunk|släpp))/gu,
    swedishExpansion: 'Bukstatus (abdominell undersökning)',
    englishClarification: 'Abdominal examination',
  },
  {
    key: 'UA',
    pattern: /\bu\.\s*a\./giu,
    swedishExpansion: 'Utan anmärkning (normalt fynd)',
    englishClarification: 'Unremarkable / normal findings',
    pitfallWarning: 'Betyder normalt fynd (ej urinsyra)',
  },
  {
    key: 'DUNKOMHET',
    pattern: /\bdunköm(?:het)?\b/giu,
    swedishExpansion: 'Njurlogedunkömhet',
    englishClarification: 'Costovertebral angle (CVA) percussion tenderness',
    pitfallWarning: 'Starkt fynd för övre urinvägsinfektion / pyelonefrit',
  },
  {
    key: 'SLAPPOMHET',
    pattern: /\bsläppöm(?:het)?\b/giu,
    swedishExpansion: 'Släppömhet (peritoneal retning)',
    englishClarification: 'Rebound tenderness (peritoneal irritation)',
    pitfallWarning: 'Viktigt bukfynd vid appendicit / peritonit',
  },
  {
    key: 'GLUKOS',
    pattern: /\b(?:fP|P|B|S)-Glukos(?:\s*[:=]?\s*\d+(?:[.,]\d+)?(?:\s*mmol\/L)?)?/giu,
    swedishExpansion: 'Plasma-/Blodglukos (fastande med fP-)',
    englishClarification: 'Plasma/blood glucose in SI unit mmol/L',
    siUnit: 'mmol/L',
    referenceRange: 'fP-Glukos 4,0–6,0 mmol/L (diabetes >=7,0 fastande / >=11,1 slumpmässigt)',
    pitfallWarning: 'SI-enhet mmol/L — EJ amerikanska mg/dL!',
  },
  {
    key: 'HB',
    pattern: /\bHb(?:\s*[:=]?\s*\d{2,3}(?:\s*g\/L)?)?\b/gu,
    swedishExpansion: 'Hemoglobin i SI-enhet g/L',
    englishClarification: 'Hemoglobin measured in SI g/L',
    siUnit: 'g/L',
    referenceRange: '~117–170 g/L (11.7–17.0 g/dL)',
    pitfallWarning: 'SV g/L — 142 g/L motsvarar 14.2 g/dL (NORMALVÄRDE, EJ polycytemi!)',
  },
  {
    key: 'CRP',
    pattern: /\bCRP(?:\s*[:=]?\s*<?\d+(?:[.,]\d+)?(?:\s*mg\/L)?)?\b/gu,
    swedishExpansion: 'C-reaktivt protein (akut inflammation)',
    englishClarification: 'C-reactive protein in mg/L',
    siUnit: 'mg/L',
    referenceRange: '<5 mg/L normal; >50–100 talar ofta för bakteriell/systemisk inflammation',
  },
  {
    key: 'SR',
    pattern: /\bSR(?:\s*[:=]?\s*\d{1,3}(?:\s*mm)?)?\b/gu,
    swedishExpansion: 'Sänkningsreaktion (Sänka)',
    englishClarification: 'Erythrocyte sedimentation rate (ESR)',
    siUnit: 'mm/h',
    referenceRange: '<20–30 mm (högt t.ex. >50 mm vid PMR / jättecellsarterit)',
  },
  {
    key: 'LPK',
    pattern: /\bLPK(?:\s*[:=]?\s*\d+(?:[.,]\d+)?(?:\s*[x×]10\^?9\/L)?)?\b/giu,
    swedishExpansion: 'Leukocytpartikelkoncentration (vita blodkroppar)',
    englishClarification: 'White blood cell count (WBC)',
    siUnit: '×10^9/L',
    referenceRange: '3,5–8,8 ×10^9/L',
  },
  {
    key: 'KREATININ',
    pattern: /\b(?:P-|S-)?Kreatinin(?:\s*[:=]?\s*\d{2,4}(?:\s*[µu]mol\/L)?)?/giu,
    swedishExpansion: 'Kreatinin (njurfunktion) i SI-enhet µmol/L',
    englishClarification: 'Serum/plasma creatinine in SI µmol/L',
    siUnit: 'µmol/L',
    referenceRange: '~45–100 µmol/L (~0.5–1.1 mg/dL)',
    pitfallWarning: 'SI-enhet µmol/L — EJ amerikanska mg/dL!',
  },
]

function isDocumentPayload(value: unknown): value is DocumentPayload {
  return typeof value === 'object' && value !== null && 'text' in value && typeof value.text === 'string'
}

function readStr(params: Readonly<Record<string, unknown>>, key: string, fallback: string): string {
  const value = params[key]
  return typeof value === 'string' ? value : fallback
}

function readBool(params: Readonly<Record<string, unknown>>, key: string, fallback: boolean): boolean {
  const value = params[key]
  return typeof value === 'boolean' ? value : fallback
}

function parseCustomRules(raw: string): readonly TerminologyRule[] {
  const rules: TerminologyRule[] = []
  for (const rawLine of raw.split('\n')) {
    const trimmed = rawLine.trim()
    if (trimmed.length === 0 || trimmed.startsWith('#')) continue
    const eq = trimmed.indexOf('=')
    if (eq <= 0) continue
    const term = trimmed.slice(0, eq).trim()
    const explanation = trimmed.slice(eq + 1).trim()
    if (term.length === 0 || explanation.length === 0) continue
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
    rules.push({
      key: `CUSTOM_${term.toUpperCase()}`,
      pattern: new RegExp(`\\b${escaped}\\b`, 'giu'),
      swedishExpansion: explanation,
      englishClarification: explanation,
    })
  }
  return rules
}

function formatRuleBrief(
  term: DetectedClinicalTerm,
  includeEnglish: boolean,
  includeRefs: boolean,
): string {
  const parts: string[] = [term.swedishExpansion]
  if (includeEnglish && term.englishClarification !== term.swedishExpansion) {
    parts.push(`EN: ${term.englishClarification}`)
  }
  if (term.siUnit !== undefined) {
    parts.push(`Enhet: ${term.siUnit}`)
  }
  if (includeRefs && term.referenceRange !== undefined) {
    parts.push(`Ref: ${term.referenceRange}`)
  }
  if (term.pitfallWarning !== undefined) {
    parts.push(`OBS: ${term.pitfallWarning}`)
  }
  return parts.join(' | ')
}

function buildInlineAnnotation(
  sourceText: string,
  terms: readonly DetectedClinicalTerm[],
  includeEnglish: boolean,
  includeRefs: boolean,
): string {
  // Insert clarification right after the first occurrence of each key without altering original tokens.
  const firstByKey: DetectedClinicalTerm[] = []
  const seenKeys = new Set<string>()
  for (const term of terms) {
    if (seenKeys.has(term.key)) continue
    seenKeys.add(term.key)
    firstByKey.push(term)
  }
  firstByKey.sort((a, b) => b.index - a.index)

  let result = sourceText
  for (const term of firstByKey) {
    const insertPos = term.index + term.matchedText.length
    const note = formatRuleBrief(term, includeEnglish, includeRefs)
    result = `${result.slice(0, insertPos)} [=${note}]${result.slice(insertPos)}`
  }
  return result
}

/** Zero-token Swedish clinical terminology & SI-unit bridge preserving verbatim source text. */
export const clinicalSvBridgeNode: NodeDefinition = {
  type: 'transform.clinical_sv_bridge',
  category: 'Prompt & Context',
  title: 'Transform: Clinical SV Terminology Bridge',
  description: '0-token bridge disambiguating Swedish clinical abbreviations (AF, HF, AT, BT, POX, u.a., dunkömhet) and SI units (mmol/L, g/L, µmol/L) without breaking source quotes.',
  inputs: [
    {
      id: 'document',
      label: 'Document',
      type: 'DOCUMENT',
      description: 'Clinical journal vignette document payload.',
    },
    {
      id: 'text',
      label: 'Source Text',
      type: 'TEXT',
      description: 'Plain text clinical note fallback if Document is unconnected.',
    },
  ],
  outputs: [
    {
      id: 'annotatedText',
      label: 'Annotated Text',
      type: 'TEXT',
      description: 'Source journal with non-destructive Swedish/English clinical glossary or inline clarifications.',
    },
    {
      id: 'glossaryNote',
      label: 'Glossary Block',
      type: 'TEXT',
      description: 'Standalone [SVENSK KLINISK ORDLISTA FÖR DETTA FALL] block for {{extra}}.',
    },
    {
      id: 'detectedTerms',
      label: 'Detected Terms',
      type: 'JSON',
      description: 'Structured list of matched abbreviations, SI units, and false-friend warnings.',
    },
    {
      id: 'document',
      label: 'Annotated Document',
      type: 'DOCUMENT',
      description: 'Updated DocumentPayload containing annotatedText and preserved source metadata.',
    },
  ],
  widgets: [
    {
      key: 'mode',
      label: 'Annotation mode',
      type: 'select',
      defaultValue: 'glossary_header',
      options: [
        { value: 'glossary_header', label: 'Glossary header above verbatim text (recommended)' },
        { value: 'inline_annotate', label: 'Non-destructive inline clarification [=...]' },
      ],
    },
    {
      key: 'includeReferenceRanges',
      label: 'Include Swedish SI reference ranges',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'includeEnglishDisambiguation',
      label: 'Include English disambiguation (AF/HF/SI traps)',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'customGlossary',
      label: 'Custom clinical abbreviations (TERM=Explanation per line)',
      type: 'textarea',
      defaultValue: '',
      rows: 3,
      placeholder: 'EKG=Elektrokardiogram\nUVI=Urinvägsinfektion',
      advanced: true,
    },
  ],
  async execute(inputs, params) {
    const incomingDoc = isDocumentPayload(inputs.document) ? inputs.document : undefined
    const sourceText = incomingDoc !== undefined
      ? incomingDoc.text
      : typeof inputs.text === 'string'
        ? inputs.text
        : ''

    const mode = readStr(params, 'mode', 'glossary_header') === 'inline_annotate'
      ? 'inline_annotate'
      : 'glossary_header'
    const includeRefs = readBool(params, 'includeReferenceRanges', true)
    const includeEnglish = readBool(params, 'includeEnglishDisambiguation', true)
    const customRules = parseCustomRules(readStr(params, 'customGlossary', ''))
    const allRules = [...CLINICAL_SV_RULES, ...customRules]

    const detected: DetectedClinicalTerm[] = []
    for (const rule of allRules) {
      const re = new RegExp(rule.pattern.source, rule.pattern.flags)
      let match = re.exec(sourceText)
      while (match !== null) {
        const matchedText = match[0].trim()
        if (matchedText.length > 0) {
          detected.push({
            key: rule.key,
            matchedText,
            index: match.index,
            swedishExpansion: rule.swedishExpansion,
            englishClarification: rule.englishClarification,
            ...(rule.siUnit !== undefined ? { siUnit: rule.siUnit } : {}),
            ...(rule.referenceRange !== undefined ? { referenceRange: rule.referenceRange } : {}),
            ...(rule.pitfallWarning !== undefined ? { pitfallWarning: rule.pitfallWarning } : {}),
          })
        }
        if (match[0].length === 0) break
        match = re.exec(sourceText)
      }
    }

    // Deduplicate glossary lines by rule key while keeping full per-occurrence metadata.
    const uniqueByKey: DetectedClinicalTerm[] = []
    const seenKeys = new Set<string>()
    for (const term of detected) {
      if (seenKeys.has(term.key)) continue
      seenKeys.add(term.key)
      uniqueByKey.push(term)
    }

    const glossaryLines = uniqueByKey.map(term =>
      `- ${term.matchedText} (${term.key}): ${formatRuleBrief(term, includeEnglish, includeRefs)}`,
    )
    const glossaryNote = glossaryLines.length === 0
      ? ''
      : [
          '[SVENSK KLINISK ORDLISTA FÖR DETTA FALL]',
          ...glossaryLines,
        ].join('\n')

    const annotatedText = glossaryLines.length === 0
      ? sourceText
      : mode === 'inline_annotate'
        ? buildInlineAnnotation(sourceText, detected, includeEnglish, includeRefs)
        : `${glossaryNote}\n\n[ORIGINALJOURNAL]\n${sourceText}`

    const outDoc: DocumentPayload = {
      text: annotatedText,
      wordCount: annotatedText.trim().length === 0 ? 0 : annotatedText.trim().split(/\s+/u).length,
      charCount: annotatedText.length,
      lineCount: annotatedText.length === 0 ? 0 : annotatedText.split('\n').length,
      sourceMode: incomingDoc?.sourceMode ?? 'inline',
      sourceFile: incomingDoc?.sourceFile ?? null,
      timestamp: incomingDoc?.timestamp ?? new Date().toISOString(),
      metadata: {
        ...(incomingDoc?.metadata ?? {}),
        clinicalBridgeMode: mode,
        detectedClinicalTermCount: uniqueByKey.length,
        detectedClinicalTerms: uniqueByKey.map(t => t.key),
      },
    }

    return {
      status: 'success',
      outputs: {
        annotatedText,
        glossaryNote,
        detectedTerms: detected,
        document: outDoc,
      },
      trace: {
        inputs,
        parsedOutput: {
          mode,
          uniqueTermCount: uniqueByKey.length,
          totalMatches: detected.length,
          glossaryNote,
          detectedTerms: detected,
        },
        notes: [
          uniqueByKey.length > 0
            ? `Disambiguated ${String(uniqueByKey.length)} Swedish clinical term/unit type(s) in ${mode} mode without altering original source tokens.`
            : 'No known Swedish clinical abbreviation or SI unit trap matched in source text.',
        ],
        metrics: {
          clinicalBridgeTermsDetected: uniqueByKey.length,
          clinicalBridgeMatchesTotal: detected.length,
        },
      },
    }
  },
}
