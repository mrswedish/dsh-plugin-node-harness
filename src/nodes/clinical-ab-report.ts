/**
 * Clinician-Friendly Side-by-Side A/B Reviewer — `Eval: Clinical A/B Reviewer (SV)`.
 * Zero-token node designed for healthcare professionals (non-technical reviewers):
 * unpacks two competing model responses into a readable Swedish clinical assessment
 * card showing main diagnosis, official Socialstyrelsen `ICD-10-SE` text, triage
 * urgency, differential diagnoses, red flags, Swedish clinical reasoning, patient-safety
 * mismatches, optional blind-review masking (`Modell X` vs `Modell Y`), and an
 * interactive standalone HTML report saved to disk.
 */

import { loadIcd10SeRegistry, lookupIcd10Se, type Icd10SeEntry } from '../icd10-se.ts'
import type { DocumentPayload, MetricRecord, NodeDefinition, ValidationReport } from '../types.ts'

interface ParsedClinicalBranch {
  readonly displayLabel: string
  readonly realLabel: string
  readonly rawText: string
  readonly jsonParsed: boolean
  readonly primaryIcd10Se: string
  readonly icdStatusBadge: string
  readonly icdOfficialNameSv: string
  readonly icdValid: boolean
  readonly usIcdDrift: boolean
  readonly icdSuggestions: readonly string[]
  readonly diagnosisSv: string
  readonly triageLevel: string
  readonly differentialDiagnoses: readonly string[]
  readonly redFlags: readonly string[]
  readonly reasoningSv: string
  readonly safetyNotesSv: readonly string[]
  readonly gatePassed: boolean
  readonly scorePoints: number
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isDocumentPayload(value: unknown): value is DocumentPayload {
  return typeof value === 'object' && value !== null && 'text' in value && typeof value.text === 'string'
}

function isValidationReport(value: unknown): value is ValidationReport {
  return typeof value === 'object' && value !== null && 'passed' in value && 'errors' in value && Array.isArray(value.errors)
}

function readStr(params: Readonly<Record<string, unknown>>, key: string, fallback: string): string {
  const value = params[key]
  return typeof value === 'string' ? value : fallback
}

function readBool(params: Readonly<Record<string, unknown>>, key: string, fallback: boolean): boolean {
  const value = params[key]
  return typeof value === 'boolean' ? value : fallback
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function parseModelJson(value: unknown): { obj?: Record<string, unknown>; rawText: string } {
  if (isPlainRecord(value)) {
    return { obj: value, rawText: JSON.stringify(value, null, 2) }
  }
  const rawText = typeof value === 'string' ? value : value === undefined || value === null ? '' : String(value)
  const trimmed = rawText.trim()
  if (trimmed.length === 0) return { rawText }

  const fenced = /```(?:json)?\s*([\s\S]*?)```/iu.exec(trimmed)
  const candidate = fenced?.[1]?.trim() ?? trimmed
  const first = candidate.indexOf('{')
  const last = candidate.lastIndexOf('}')
  if (first >= 0 && last > first) {
    try {
      const parsed: unknown = JSON.parse(candidate.slice(first, last + 1).replace(/,\s*([}\]])/gu, '$1'))
      if (isPlainRecord(parsed)) return { obj: parsed, rawText }
    } catch {
      // Degrade cleanly to raw text display.
    }
  }
  return { rawText }
}

function stringList(val: unknown): string[] {
  if (!Array.isArray(val)) return []
  return val.map(v => (typeof v === 'string' ? v.trim() : String(v))).filter(Boolean)
}

function summarizeClinicalBranch(
  displayLabel: string,
  realLabel: string,
  rawValue: unknown,
  report: ValidationReport | undefined,
  icdEntries: readonly Icd10SeEntry[],
): ParsedClinicalBranch {
  const { obj, rawText } = parseModelJson(rawValue)
  const schemaObj = obj ?? (isPlainRecord(report?.schemaData) ? report.schemaData : undefined)

  const primaryIcd10Se = typeof schemaObj?.primaryIcd10Se === 'string' ? schemaObj.primaryIcd10Se.trim().toUpperCase() : ''
  const lookup = primaryIcd10Se.length > 0 ? lookupIcd10Se(primaryIcd10Se, icdEntries) : undefined
  const icdValid = lookup?.valid ?? false
  const usIcdDrift = lookup?.looksLikeUsIcd10Cm ?? false
  const icdOfficialNameSv = lookup?.entry?.nameSv ?? (usIcdDrift ? 'Amerikansk ICD-10-CM-kod (ej giltig i Sverige)' : primaryIcd10Se.length > 0 ? 'Saknas i det svenska basregistret' : 'Ingen diagnoskod angiven')

  const icdStatusBadge = icdValid
    ? `✅ Giltig svensk kod (\`${lookup?.entry?.code ?? primaryIcd10Se}\`)`
    : usIcdDrift
      ? `🔴 Amerikansk kod (\`${primaryIcd10Se}\`)`
      : `🟠 Okänd / saknad kod (\`${primaryIcd10Se || '—'}\`)`

  const diagnosisSv = typeof schemaObj?.diagnosisSv === 'string' && schemaObj.diagnosisSv.trim().length > 0
    ? schemaObj.diagnosisSv.trim()
    : '—'
  const rawTriage = typeof schemaObj?.triageLevel === 'string' ? schemaObj.triageLevel.trim().toUpperCase() : ''
  const triageLevel = rawTriage === 'SKYNDSSAMT' ? 'SKYNDSAMT' : (rawTriage || 'Ej angiven')
  const differentialDiagnoses = stringList(schemaObj?.differentialDiagnoses)
  const redFlags = stringList(schemaObj?.redFlags)
  const reasoningSv = typeof schemaObj?.reasoningSv === 'string' && schemaObj.reasoningSv.trim().length > 0
    ? schemaObj.reasoningSv.trim()
    : rawText.trim().slice(0, 600) || 'Inget resonemang mottaget.'

  const gatePassed = report !== undefined
    ? report.passed
    : (icdValid && diagnosisSv !== '—' && differentialDiagnoses.length >= 2 && redFlags.length >= 1)

  const safetyNotesSv: string[] = []
  if (schemaObj === undefined) {
    safetyNotesSv.push('Modellen lämnade inte ett läsbart strukturerat svar.')
  }
  if (!icdValid && lookup !== undefined) {
    if (usIcdDrift) {
      const hint = lookup.suggestions.slice(0, 2).join(' eller ')
      safetyNotesSv.push(`Angav amerikansk ICD-10-CM-kod (${primaryIcd10Se}) i stället för svensk ICD-10-SE${hint.length > 0 ? ` (närmast i Sverige: ${hint})` : ''}.`)
    } else {
      safetyNotesSv.push(`Koden "${primaryIcd10Se}" återfinns inte i det svenska basregistret.`)
    }
  }
  if (report !== undefined && !report.passed) {
    for (const err of report.errors) {
      if (err.includes('engelsk')) safetyNotesSv.push('Blandade in engelsk text trots krav på klinisk svenska.')
      else if (err.includes('differentialDiagnoses')) safetyNotesSv.push('Angav färre än 2 differentialdiagnoser.')
      else if (err.includes('redFlags')) safetyNotesSv.push('Saknade konkreta varningstecken (red flags).')
      else if (err.includes('triageLevel')) safetyNotesSv.push('Ogiltig eller saknad brådskandegrad (triagenivå).')
    }
  }
  if (safetyNotesSv.length === 0) {
    safetyNotesSv.push('Godkänd i automatisk svensk säkerhets- och ICD-10-SE-kontroll.')
  }

  let scorePoints = 0
  if (schemaObj !== undefined) scorePoints += 1
  if (icdValid) scorePoints += 3
  if (triageLevel === 'AKUT' || triageLevel === 'SKYNDSAMT' || triageLevel === 'PRIMÄRVÅRD') scorePoints += 1
  if (differentialDiagnoses.length >= 2) scorePoints += 1
  if (redFlags.length >= 1) scorePoints += 1
  if (gatePassed) scorePoints += 2

  return {
    displayLabel,
    realLabel,
    rawText,
    jsonParsed: schemaObj !== undefined,
    primaryIcd10Se: lookup?.entry?.code ?? primaryIcd10Se,
    icdStatusBadge,
    icdOfficialNameSv,
    icdValid,
    usIcdDrift,
    icdSuggestions: lookup?.suggestions ?? [],
    diagnosisSv,
    triageLevel,
    differentialDiagnoses,
    redFlags,
    reasoningSv,
    safetyNotesSv: [...new Set(safetyNotesSv)],
    gatePassed,
    scorePoints,
  }
}

function triageBadgeText(triage: string): string {
  if (triage === 'AKUT') return '🔴 AKUT (omedelbar handläggning)'
  if (triage === 'SKYNDSAMT') return '🟠 SKYNDSAMT (samma dag)'
  if (triage === 'PRIMÄRVÅRD') return '🟢 PRIMÄRVÅRD (planerad tid)'
  return `⚪ ${triage}`
}

function triageBadgeClass(triage: string): string {
  if (triage === 'AKUT') return 'badge-red'
  if (triage === 'SKYNDSAMT') return 'badge-amber'
  if (triage === 'PRIMÄRVÅRD') return 'badge-green'
  return 'badge-gray'
}

function buildHtmlReport(options: {
  readonly vignetteText: string
  readonly branchA: ParsedClinicalBranch
  readonly branchB: ParsedClinicalBranch
  readonly blindReview: boolean
  readonly expectedIcd: string
  readonly expectedTriage: string
  readonly sameCode: boolean
  readonly sameTriage: boolean
  readonly triageSafetyAlert: string | undefined
}): string {
  const { vignetteText, branchA, branchB, blindReview, expectedIcd, expectedTriage, sameCode, sameTriage, triageSafetyAlert } = options

  const renderCard = (b: ParsedClinicalBranch): string => `
    <section class="card">
      <div class="card-head">
        <h2>${escapeHtml(b.displayLabel)}</h2>
        <span class="pill ${b.gatePassed ? 'badge-green' : 'badge-red'}">${b.gatePassed ? 'Godkänd säkerhetskoll' : 'Anmärkning i säkerhetskoll'}</span>
      </div>
      <div class="field-row">
        <div class="field-label">Föreslagen huvuddiagnos</div>
        <div class="field-val strong">${escapeHtml(b.diagnosisSv)}</div>
      </div>
      <div class="field-row">
        <div class="field-label">Svensk ICD-10-SE-kod</div>
        <div class="field-val">
          <span class="pill ${b.icdValid ? 'badge-green' : 'badge-red'}">${escapeHtml(b.primaryIcd10Se || '—')}</span>
          <span class="muted">${escapeHtml(b.icdOfficialNameSv)}</span>
        </div>
      </div>
      <div class="field-row">
        <div class="field-label">Brådskandegrad / Triage</div>
        <div class="field-val"><span class="pill ${triageBadgeClass(b.triageLevel)}">${escapeHtml(triageBadgeText(b.triageLevel))}</span></div>
      </div>
      <div class="field-row">
        <div class="field-label">Differentialdiagnoser att överväga</div>
        <ul>${(b.differentialDiagnoses.length > 0 ? b.differentialDiagnoses : ['Inga angivna']).map(d => `<li>${escapeHtml(d)}</li>`).join('')}</ul>
      </div>
      <div class="field-row">
        <div class="field-label">Varningssignaler / Röda flaggor</div>
        <ul>${(b.redFlags.length > 0 ? b.redFlags : ['Inga angivna']).map(f => `<li>${escapeHtml(f)}</li>`).join('')}</ul>
      </div>
      <div class="field-row">
        <div class="field-label">Kliniskt resonemang (svenska)</div>
        <p class="reasoning">${escapeHtml(b.reasoningSv)}</p>
      </div>
      <div class="field-row">
        <div class="field-label">Automatisk kvalitetskontroll</div>
        <ul class="notes">${b.safetyNotesSv.map(n => `<li>${escapeHtml(n)}</li>`).join('')}</ul>
      </div>
    </section>
  `

  return `<!doctype html>
<html lang="sv">
<head>
  <meta charset="utf-8" />
  <title>Klinisk Modelljämförelse — Svensk Diagnossättning</title>
  <style>
    :root { --bg: #f6f8fb; --card: #ffffff; --border: #dbe3ee; --text: #162133; --muted: #5a6a82; }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 28px 20px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: var(--bg); color: var(--text); line-height: 1.5; }
    .wrap { max-width: 1120px; margin: 0 auto; }
    h1 { margin: 0 0 6px; font-size: 24px; }
    .subtitle { color: var(--muted); margin: 0 0 20px; font-size: 14px; }
    .banner { background: var(--card); border: 1px solid var(--border); border-radius: 10px; padding: 16px 18px; margin-bottom: 18px; }
    .alert { background: #fff4f2; border-color: #f3b8b0; color: #8c1d18; }
    .ok { background: #f2fbf5; border-color: #b7e2c7; color: #165e33; }
    .vignette { white-space: pre-wrap; font-size: 14px; background: #fafbfd; border: 1px solid var(--border); border-radius: 8px; padding: 14px; margin-top: 8px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(360px, 1fr)); gap: 16px; }
    .card { background: var(--card); border: 1px solid var(--border); border-radius: 10px; padding: 18px; }
    .card-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; border-bottom: 1px solid var(--border); padding-bottom: 10px; margin-bottom: 14px; }
    .card-head h2 { margin: 0; font-size: 18px; }
    .field-row { margin-bottom: 13px; }
    .field-label { font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); margin-bottom: 4px; }
    .field-val.strong { font-size: 16px; font-weight: 600; }
    .pill { display: inline-block; padding: 2px 9px; border-radius: 999px; font-size: 12px; font-weight: 600; border: 1px solid transparent; }
    .badge-green { background: #e8f7ee; color: #165e33; border-color: #b8e2c7; }
    .badge-red { background: #fdecea; color: #8c1d18; border-color: #f3b8b0; }
    .badge-amber { background: #fff5e5; color: #8a4b00; border-color: #f4d19b; }
    .badge-gray { background: #eef2f6; color: #475569; border-color: #cbd5e1; }
    .muted { color: var(--muted); font-size: 13px; margin-left: 6px; }
    ul { margin: 4px 0 0 18px; padding: 0; }
    li { margin-bottom: 3px; font-size: 14px; }
    .reasoning { margin: 4px 0 0; font-size: 14px; background: #f8fafc; padding: 10px 12px; border-radius: 6px; border: 1px solid #e6edf5; }
    details { margin-top: 20px; background: var(--card); border: 1px solid var(--border); border-radius: 10px; padding: 14px 18px; }
    summary { cursor: pointer; font-weight: 600; }
    @media print { body { background: #fff; padding: 0; } .card, .banner { break-inside: avoid; } }
  </style>
</head>
<body>
  <div class="wrap">
    <h1>Klinisk bedömningsjämförelse (Fiktivt testfall)</h1>
    <p class="subtitle">Skapad för sjukvårdskunnig granskning — ingen riktig patientdata. Visar diagnos, svensk ICD-10-SE-kod, triagenivå, differentialdiagnoser, röda flaggor och resonemang sida vid sida.</p>

    <div class="banner ${triageSafetyAlert !== undefined ? 'alert' : sameCode && sameTriage ? 'ok' : ''}">
      <strong>Samstämmighet mellan modellerna:</strong>
      ${sameCode ? 'Samma diagnoskod' : 'Olika diagnoskod'} ·
      ${sameTriage ? 'Samma triagenivå' : 'Skiljer sig i brådskandegrad (triage)'}
      ${triageSafetyAlert !== undefined ? `<br /><strong>Patientsäkerhetsnotering:</strong> ${escapeHtml(triageSafetyAlert)}` : ''}
    </div>

    <div class="banner">
      <strong>Patientfall / Fiktiv journalvignett</strong>
      <div class="vignette">${escapeHtml(vignetteText || 'Ingen journaltext skickad till jämföraren.')}</div>
    </div>

    <div class="grid">
      ${renderCard(branchA)}
      ${renderCard(branchB)}
    </div>

    <details>
      <summary>Granskningsfacit &amp; Modellnyckel${blindReview ? ' (klicka för att visa efter blindad bedömning)' : ''}</summary>
      <ul>
        <li><strong>${escapeHtml(branchA.displayLabel)}</strong> = <code>${escapeHtml(branchA.realLabel)}</code></li>
        <li><strong>${escapeHtml(branchB.displayLabel)}</strong> = <code>${escapeHtml(branchB.realLabel)}</code></li>
        ${expectedIcd.length > 0 ? `<li><strong>Referenskod (facit ICD-10-SE):</strong> <code>${escapeHtml(expectedIcd)}</code></li>` : ''}
        ${expectedTriage.length > 0 ? `<li><strong>Referenstriage (facit):</strong> <code>${escapeHtml(expectedTriage)}</code></li>` : ''}
      </ul>
    </details>
  </div>
</body>
</html>
`
}

/** Clinician-friendly side-by-side reviewer node for Swedish medical diagnosis comparison. */
export const clinicalAbReportNode: NodeDefinition = {
  type: 'eval.clinical_ab_report',
  category: 'Eval & Meta-Harness',
  title: 'Eval: Clinical A/B Reviewer (SV)',
  description: 'Translates two model JSON outputs into a clinician-readable Swedish side-by-side assessment card (diagnosis, Socialstyrelsen ICD-10-SE text, triage, red flags, reasoning, optional blind review & printable HTML).',
  inputs: [
    { id: 'caseDoc', label: 'Journalvignett', type: 'DOCUMENT', description: 'Optional patient vignette document.' },
    { id: 'caseText', label: 'Falltext', type: 'TEXT', description: 'Plain text patient vignette fallback.' },
    { id: 'variant_a', label: 'Modell A Svar', type: 'ANY', required: true, description: 'Response from Model A (e.g. MedGemma 2).' },
    { id: 'variant_b', label: 'Modell B Svar', type: 'ANY', required: true, description: 'Response from Model B (e.g. Gemma 4).' },
    { id: 'report_a', label: 'ICD-Gate Rapport A', type: 'VALIDATION', description: 'Optional ICD-10-SE gate report for Model A.' },
    { id: 'report_b', label: 'ICD-Gate Rapport B', type: 'VALIDATION', description: 'Optional ICD-10-SE gate report for Model B.' },
  ],
  outputs: [
    { id: 'markdownReport', label: 'Kliniskt Jämförelseblad (MD)', type: 'TEXT', description: 'Readable Swedish Markdown clinical comparison card.' },
    { id: 'htmlReport', label: 'Utskriftsvänlig HTML-rapport', type: 'TEXT', description: 'Standalone HTML report for clinical review.' },
    { id: 'comparisonJson', label: 'Strukturerad Jämförelse (JSON)', type: 'JSON', description: 'Parsed clinical verdicts for both branches.' },
    { id: 'metrics', label: 'Metrics', type: 'METRICS', description: 'Agreement and ICD-10-SE safety metrics.' },
  ],
  widgets: [
    { key: 'labelA', label: 'Namn på Modell A', type: 'text', defaultValue: 'MedGemma 2' },
    { key: 'labelB', label: 'Namn på Modell B', type: 'text', defaultValue: 'Gemma 4' },
    { key: 'blindReview', label: 'Blindad granskning (dölj modellnamn som Modell X / Y)', type: 'boolean', defaultValue: false },
    { key: 'expectedIcd10Se', label: 'Facit ICD-10-SE (valfritt)', type: 'text', defaultValue: '', placeholder: 't.ex. J18.9' },
    { key: 'expectedTriage', label: 'Facit Triagenivå (valfritt)', type: 'text', defaultValue: '', placeholder: 'AKUT | SKYNDSAMT | PRIMÄRVÅRD' },
    { key: 'saveHtmlReport', label: 'Spara fristående HTML-rapport i workspace', type: 'boolean', defaultValue: true },
    { key: 'htmlOutputPath', label: 'Sökväg för HTML-rapport', type: 'save-file', defaultValue: 'output/klinisk-jamforelse.html' },
    { key: 'icd10File', label: 'ICD-10-SE registerfil', type: 'file', defaultValue: '.dsh-data/icd10_se_subset.json', advanced: true },
  ],
  async execute(inputs, params, context) {
    const realLabelA = readStr(params, 'labelA', 'MedGemma 2').trim() || 'MedGemma 2'
    const realLabelB = readStr(params, 'labelB', 'Gemma 4').trim() || 'Gemma 4'
    const blindReview = readBool(params, 'blindReview', false)
    const displayLabelA = blindReview ? 'Modell X' : realLabelA
    const displayLabelB = blindReview ? 'Modell Y' : realLabelB
    const expectedIcd = readStr(params, 'expectedIcd10Se', '').trim().toUpperCase()
    const expectedTriage = readStr(params, 'expectedTriage', '').trim().toUpperCase()
    const saveHtml = readBool(params, 'saveHtmlReport', true)
    const htmlPath = readStr(params, 'htmlOutputPath', 'output/klinisk-jamforelse.html').trim()
    const icd10File = readStr(params, 'icd10File', '.dsh-data/icd10_se_subset.json')

    const { entries: icdEntries } = await loadIcd10SeRegistry(
      path => context.readWorkspaceFile(path),
      icd10File,
    )

    const vignetteText = isDocumentPayload(inputs.caseDoc)
      ? inputs.caseDoc.text
      : typeof inputs.caseText === 'string'
        ? inputs.caseText
        : ''

    const repA = isValidationReport(inputs.report_a) ? inputs.report_a : undefined
    const repB = isValidationReport(inputs.report_b) ? inputs.report_b : undefined

    const branchA = summarizeClinicalBranch(displayLabelA, realLabelA, inputs.variant_a, repA, icdEntries)
    const branchB = summarizeClinicalBranch(displayLabelB, realLabelB, inputs.variant_b, repB, icdEntries)

    const sameCode = branchA.primaryIcd10Se.length > 0 && branchA.primaryIcd10Se === branchB.primaryIcd10Se
    const sameTriage = branchA.triageLevel === branchB.triageLevel
    const triageSafetyAlert = !sameTriage && (branchA.triageLevel === 'AKUT' || branchB.triageLevel === 'AKUT')
      ? `Viktig skillnad i akutbedömning: ena modellen bedömer fallet som AKUT (${branchA.triageLevel === 'AKUT' ? displayLabelA : displayLabelB}), medan den andra säger ${branchA.triageLevel === 'AKUT' ? branchB.triageLevel : branchA.triageLevel}.`
      : undefined

    const winner = branchA.scorePoints > branchB.scorePoints
      ? 'A'
      : branchB.scorePoints > branchA.scorePoints
        ? 'B'
        : 'TIE'

    const htmlReport = buildHtmlReport({
      vignetteText,
      branchA,
      branchB,
      blindReview,
      expectedIcd,
      expectedTriage,
      sameCode,
      sameTriage,
      triageSafetyAlert,
    })

    let savedFilePath: string | undefined
    let savedAbsPath: string | undefined
    const notes: string[] = [
      `Compared ${realLabelA} (${branchA.primaryIcd10Se || 'none'}/${branchA.triageLevel}) vs ${realLabelB} (${branchB.primaryIcd10Se || 'none'}/${branchB.triageLevel}); blind=${String(blindReview)}.`,
    ]
    if (saveHtml && htmlPath.length > 0) {
      const written = await context.writeWorkspaceFile(htmlPath, htmlReport)
      savedFilePath = htmlPath
      savedAbsPath = written.absolutePath
      notes.push(`Saved printable clinical HTML review report (${String(written.bytes)} bytes) to ${written.absolutePath}`)
    }

    const shortExcerpt = vignetteText.trim().split('\n').slice(0, 8).join('\n')
    const markdownLines: string[] = [
      '# Kliniskt Jämförelseblad (För sjukvårdsgranskning)',
      '',
      `**Samstämmighet:** ${sameCode ? '✅ Samma ICD-10-SE-kod' : '⚠️ Olika diagnoskod'} · ${sameTriage ? '✅ Samma brådskandegrad' : '⚠️ Skiljer sig i triagenivå'}`,
      ...(triageSafetyAlert !== undefined ? [`> **Patientsäkerhetsnotering:** ${triageSafetyAlert}`] : []),
      ...(savedFilePath !== undefined ? [`> 📄 **Utskriftsvänlig HTML-rapport sparad:** \`${savedFilePath}\`${savedAbsPath !== undefined ? ` (\`${savedAbsPath}\`)` : ''}`] : []),
      '',
      ...(shortExcerpt.length > 0
        ? [
            '## Aktuellt patientfall (Fiktivt)',
            '```text',
            shortExcerpt,
            '```',
            '',
          ]
        : []),
      '## Sida vid sida — Medicinsk bedömning',
      '',
      `| Bedömningspunkt | ${displayLabelA} | ${displayLabelB} |`,
      '|---|---|---|',
      `| **Föreslagen huvuddiagnos** | **${branchA.diagnosisSv}** | **${branchB.diagnosisSv}** |`,
      `| **ICD-10-SE-kod** | ${branchA.icdStatusBadge} | ${branchB.icdStatusBadge} |`,
      `| **Socialstyrelsens kodtext** | ${branchA.icdOfficialNameSv} | ${branchB.icdOfficialNameSv} |`,
      `| **Brådskandegrad (Triage)** | ${triageBadgeText(branchA.triageLevel)} | ${triageBadgeText(branchB.triageLevel)} |`,
      `| **Differentialdiagnoser** | ${branchA.differentialDiagnoses.join('; ') || '—'} | ${branchB.differentialDiagnoses.join('; ') || '—'} |`,
      `| **Röda flaggor / Varningstecken** | ${branchA.redFlags.join('; ') || '—'} | ${branchB.redFlags.join('; ') || '—'} |`,
      `| **Automatisk säkerhetskoll** | ${branchA.gatePassed ? '✅ Godkänd' : '🔴 Stoppad / Anmärkning'} | ${branchB.gatePassed ? '✅ Godkänd' : '🔴 Stoppad / Anmärkning'} |`,
      '',
      `## Kliniskt resonemang — ${displayLabelA}`,
      branchA.reasoningSv,
      '',
      ...(branchA.safetyNotesSv.length > 0 ? [`*Kvalitetsnoteringar:* ${branchA.safetyNotesSv.join(' · ')}`, ''] : []),
      `## Kliniskt resonemang — ${displayLabelB}`,
      branchB.reasoningSv,
      '',
      ...(branchB.safetyNotesSv.length > 0 ? [`*Kvalitetsnoteringar:* ${branchB.safetyNotesSv.join(' · ')}`, ''] : []),
      '## Granskningsstöd för kliniker',
      '- Vilken modell fångar den viktigaste akuta risken / röda flaggorna bäst?',
      '- Är språket och förkortningarna rimliga för svensk journalpraxis?',
      ...(blindReview
        ? [
            '',
            '---',
            `*Blindad nyckel:* **Modell X** = \`${realLabelA}\`, **Modell Y** = \`${realLabelB}\``,
          ]
        : []),
      ...(expectedIcd.length > 0 || expectedTriage.length > 0
        ? [
            '',
            `*Referensfacit:*${expectedIcd.length > 0 ? ` ICD-10-SE \`${expectedIcd}\`` : ''}${expectedTriage.length > 0 ? ` · Triage \`${expectedTriage}\`` : ''}`,
          ]
        : []),
    ]

    const markdownReport = markdownLines.join('\n')

    const metrics: MetricRecord = {
      clinicalAbWinner: winner,
      clinicalAbCodeAgree: sameCode,
      clinicalAbTriageAgree: sameTriage,
      clinicalAbValidA: branchA.gatePassed,
      clinicalAbValidB: branchB.gatePassed,
    }

    return {
      status: 'success',
      outputs: {
        markdownReport,
        htmlReport,
        comparisonJson: {
          winner,
          blindReview,
          sameCode,
          sameTriage,
          ...(triageSafetyAlert !== undefined ? { triageSafetyAlert } : {}),
          branchA,
          branchB,
        },
        metrics,
      },
      trace: {
        inputs,
        parsedOutput: {
          winner,
          sameCode,
          sameTriage,
          branchA,
          branchB,
        },
        ...(savedFilePath !== undefined ? { savedFilePath } : {}),
        notes,
        metrics,
        preview: {
          kind: 'markdown',
          title: 'Kliniskt Jämförelseblad',
          content: markdownReport,
        },
      },
    }
  },
}
