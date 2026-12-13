/**
 * Node B — `Gate: ICD-10-SE & Clinical Safety Check` (0 LLM tokens).
 * Verifies structured clinical JSON outputs against Socialstyrelsen's Swedish
 * `ICD-10-SE` subset, catches US `ICD-10-CM` drift (and injects exact Swedish
 * candidates into `report.suggestions` for `llm.self_repair`), checks Swedish
 * clinical prose language, and enforces differential diagnosis & red-flag arrays.
 */

import { loadIcd10SeRegistry, lookupIcd10Se } from '../icd10-se.ts'
import type { MetricRecord, NodeDefinition, ValidationReport } from '../types.ts'

const VALID_TRIAGE_LEVELS = new Set(['AKUT', 'SKYNDSAMT', 'PRIMÄRVÅRD'])

/** Explicit English medical-prose patterns that signal failed Swedish localization. */
const ENGLISH_CLINICAL_PHRASES: readonly string[] = [
  'the patient',
  'presents with',
  'presented with',
  'likely diagnosis',
  'most likely',
  'differential diagnosis',
  'differential diagnoses',
  'rule out',
  'shortness of breath',
  'chest pain',
  'respiratory rate',
  'heart rate',
  'blood pressure',
  'physical examination',
  'consistent with',
  'suggestive of',
  'this is a',
  'should be evaluated',
  'urgent evaluation',
  'history of',
]

const ENGLISH_STOPWORDS = new Set([
  'the', 'with', 'and', 'for', 'that', 'this', 'from', 'are', 'was', 'were',
  'patient', 'presents', 'likely', 'diagnosis', 'because', 'however', 'without',
  'shows', 'suggests', 'acute', 'pain', 'fever', 'requires', 'immediate',
])

const SWEDISH_MARKERS = new Set([
  'och', 'med', 'för', 'att', 'som', 'vid', 'eller', 'men', 'inte', 'samt',
  'feber', 'smärta', 'patient', 'patienten', 'misstanke', 'utesluta', 'akut',
  'prover', 'behandling', 'symtom', 'status', 'påverkat', 'utan', 'över',
])

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readStr(params: Readonly<Record<string, unknown>>, key: string, fallback: string): string {
  const value = params[key]
  return typeof value === 'string' ? value : fallback
}

function readBool(params: Readonly<Record<string, unknown>>, key: string, fallback: boolean): boolean {
  const value = params[key]
  return typeof value === 'boolean' ? value : fallback
}

function readNum(params: Readonly<Record<string, unknown>>, key: string, fallback: number): number {
  const value = params[key]
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return fallback
}

function extractCandidateJson(raw: string): { text: string; notes: string[] } {
  const notes: string[] = []
  let text = raw.trim()
  const fenced = /```(?:json)?\s*\n([\s\S]*?)\n```/iu.exec(text)
  if (fenced?.[1] !== undefined) {
    text = fenced[1].trim()
    notes.push('Extracted clinical JSON payload from Markdown fence.')
  } else {
    const firstObj = text.indexOf('{')
    const lastObj = text.lastIndexOf('}')
    if (firstObj !== -1 && lastObj > firstObj && (firstObj > 0 || lastObj < text.length - 1)) {
      text = text.slice(firstObj, lastObj + 1)
      notes.push('Extracted clinical JSON object from surrounding prose.')
    }
  }
  const withoutTrailingCommas = text.replace(/,\s*([}\]])/gu, '$1')
  if (withoutTrailingCommas !== text) {
    text = withoutTrailingCommas
    notes.push('Removed trailing comma(s) in clinical JSON.')
  }
  return { text, notes }
}

function detectEnglishClinicalProse(text: string): { isEnglish: boolean; reason?: string } {
  const trimmed = text.trim()
  if (trimmed.length === 0) return { isEnglish: false }
  const lower = trimmed.toLowerCase()

  for (const phrase of ENGLISH_CLINICAL_PHRASES) {
    if (lower.includes(phrase)) {
      return { isEnglish: true, reason: `Matched English clinical phrase "${phrase}".` }
    }
  }

  const tokens = lower.split(/[^a-zåäöéèü]+/u).filter(tok => tok.length >= 2)
  const enHits = new Set(tokens.filter(tok => ENGLISH_STOPWORDS.has(tok)))
  const svHits = new Set(tokens.filter(tok => SWEDISH_MARKERS.has(tok)))
  const hasSwedishChars = /[åäö]/iu.test(trimmed)

  if (enHits.size >= 4 && svHits.size === 0 && !hasSwedishChars) {
    return {
      isEnglish: true,
      reason: `Detected English prose without Swedish vocabulary (${[...enHits].slice(0, 5).join(', ')}).`,
    }
  }
  return { isEnglish: false }
}

function normalizeTriageLevel(raw: unknown): { normalized: string; repaired: boolean; valid: boolean } {
  if (typeof raw !== 'string') return { normalized: '', repaired: false, valid: false }
  const upper = raw.trim().toUpperCase()
  if (upper === 'SKYNDSSAMT') {
    return { normalized: 'SKYNDSAMT', repaired: true, valid: true }
  }
  if (upper === 'PRIMARVARD' || upper === 'PRIMÄRVARD') {
    return { normalized: 'PRIMÄRVÅRD', repaired: true, valid: true }
  }
  return { normalized: upper, repaired: false, valid: VALID_TRIAGE_LEVELS.has(upper) }
}

function normalizeStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return raw
    .map(item => (typeof item === 'string' ? item.trim() : ''))
    .filter(item => item.length > 0)
}

/** Deterministic 0-token Swedish ICD-10-SE, language, triage, differential & red-flag gate. */
export const icd10SeValidatorNode: NodeDefinition = {
  type: 'gate.icd10_se_validator',
  category: 'Gates & Code',
  title: 'Gate: ICD-10-SE & Clinical Safety Check',
  description: '0-token Swedish clinical gate validating ICD-10-SE codes (catching US ICD-10-CM drift and suggesting valid Swedish codes), Swedish language, >=2 differentials, non-empty redFlags, and triageLevel.',
  inputs: [
    {
      id: 'content',
      label: 'Raw Text / JSON',
      type: 'TEXT',
      description: 'Clinical JSON response text from an LLM node.',
    },
    {
      id: 'json',
      label: 'JSON Input',
      type: 'JSON',
      description: 'Pre-parsed JSON object (e.g. from gate.schema_landing).',
    },
  ],
  outputs: [
    {
      id: 'pass',
      label: 'Pass (JSON)',
      type: 'JSON',
      description: 'Validated and normalized clinical JSON object.',
    },
    {
      id: 'passText',
      label: 'Pass (Text)',
      type: 'TEXT',
      description: 'Pretty-printed JSON string when clinical checks pass.',
    },
    {
      id: 'fail',
      label: 'Fail',
      type: 'VALIDATION',
      description: 'Validation failure report with Swedish ICD-10-SE candidate suggestions for llm.self_repair.',
    },
    {
      id: 'report',
      label: 'Report',
      type: 'VALIDATION',
      description: 'Always emitted clinical validation report.',
    },
    {
      id: 'metrics',
      label: 'Metrics',
      type: 'METRICS',
      description: 'Clinical gate metrics (ICD-10-SE validity, US drift detection, language check).',
    },
  ],
  widgets: [
    {
      key: 'icd10File',
      label: 'ICD-10-SE subset file',
      type: 'file',
      defaultValue: '.dsh-data/icd10_se_subset.json',
      placeholder: '.dsh-data/icd10_se_subset.json',
    },
    {
      key: 'minDifferentials',
      label: 'Minimum differential diagnoses',
      type: 'number',
      defaultValue: 2,
      min: 0,
      max: 10,
      step: 1,
    },
    {
      key: 'minRedFlags',
      label: 'Minimum red flags',
      type: 'number',
      defaultValue: 1,
      min: 0,
      max: 10,
      step: 1,
      advanced: true,
    },
    {
      key: 'enforceSwedishLanguage',
      label: 'Enforce Swedish in diagnosisSv & reasoningSv',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'failureMode',
      label: 'On validation failure',
      type: 'select',
      defaultValue: 'fail',
      options: [
        { value: 'fail', label: 'Hard fail (route to fail port)' },
        { value: 'warn_pass', label: 'Warn only (pass with warnings)' },
      ],
    },
  ],
  async execute(inputs, params, context) {
    const icd10File = readStr(params, 'icd10File', '.dsh-data/icd10_se_subset.json')
    const minDifferentials = Math.max(0, Math.round(readNum(params, 'minDifferentials', 2)))
    const minRedFlags = Math.max(0, Math.round(readNum(params, 'minRedFlags', 1)))
    const enforceSwedish = readBool(params, 'enforceSwedishLanguage', true)
    const warnOnly = readStr(params, 'failureMode', 'fail') === 'warn_pass'

    const { entries: icdEntries, source: icdSource } = await loadIcd10SeRegistry(
      path => context.readWorkspaceFile(path),
      icd10File,
    )

    const errors: string[] = []
    const warnings: string[] = []
    const suggestions: string[] = []
    const repairNotes: string[] = []

    const rawText = typeof inputs.content === 'string'
      ? inputs.content
      : inputs.json !== undefined
        ? JSON.stringify(inputs.json, null, 2)
        : ''

    let parsedObj: Record<string, unknown> | undefined
    if (isPlainRecord(inputs.json) && !('raw' in inputs.json && Object.keys(inputs.json).length === 1)) {
      parsedObj = { ...inputs.json }
    } else if (rawText.trim().length > 0) {
      const extracted = extractCandidateJson(rawText)
      repairNotes.push(...extracted.notes)
      try {
        const parsed: unknown = JSON.parse(extracted.text)
        if (isPlainRecord(parsed)) {
          parsedObj = { ...parsed }
        } else {
          errors.push('Parsed clinical output must be a JSON object.')
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        errors.push(`Clinical JSON parse error: ${msg}`)
      }
    } else {
      errors.push('Clinical gate received empty input.')
    }

    let icdValid = false
    let usIcdDetected = false
    let languageValid = true
    let triageValid = false
    let differentialCount = 0
    let redFlagCount = 0

    if (parsedObj !== undefined) {
      // 1. Validate primaryIcd10Se against Swedish Socialstyrelsen subset.
      const rawCode = typeof parsedObj.primaryIcd10Se === 'string' ? parsedObj.primaryIcd10Se : ''
      if (rawCode.trim().length === 0) {
        errors.push('Missing required string field "primaryIcd10Se".')
      } else {
        const lookup = lookupIcd10Se(rawCode, icdEntries)
        icdValid = lookup.valid
        usIcdDetected = lookup.looksLikeUsIcd10Cm
        if (lookup.valid && lookup.entry !== undefined) {
          parsedObj.primaryIcd10Se = lookup.entry.code
        } else {
          for (const item of lookup.suggestions) {
            if (!suggestions.includes(item)) suggestions.push(item)
          }
          if (lookup.looksLikeUsIcd10Cm) {
            const topHint = lookup.suggestions.slice(0, 5).join('; ')
            errors.push(
              `Koden "${rawCode}" ser ut som en amerikansk ICD-10-CM-kod och är inte giltig i svenskt ICD-10-SE.${topHint.length > 0 ? ` Välj en giltig svensk ICD-10-SE-kod under "${lookup.category3Prefix}" eller närmaste svenska motsvarighet: ${topHint}` : ''}`,
            )
          } else {
            const topHint = lookup.suggestions.slice(0, 5).join('; ')
            errors.push(
              `Koden "${rawCode}" finns inte i det svenska ICD-10-SE-registret (${icdSource}).${topHint.length > 0 ? ` Giltiga svenska kandidater: ${topHint}` : ''}`,
            )
          }
        }
      }

      // 2. Validate triageLevel (softly accept SKYNDSSAMT -> SKYNDSAMT).
      const triageCheck = normalizeTriageLevel(parsedObj.triageLevel)
      triageValid = triageCheck.valid
      if (!triageCheck.valid) {
        errors.push(`Ogiltig "triageLevel" ("${String(parsedObj.triageLevel ?? '')}"). Måste vara en av: AKUT, SKYNDSAMT, PRIMÄRVÅRD.`)
      } else {
        if (triageCheck.repaired) {
          repairNotes.push(`Normalized triageLevel to "${triageCheck.normalized}".`)
        }
        parsedObj.triageLevel = triageCheck.normalized
      }

      // 3. Validate Swedish language in diagnosisSv and reasoningSv.
      const diagnosisSv = typeof parsedObj.diagnosisSv === 'string' ? parsedObj.diagnosisSv.trim() : ''
      const reasoningSv = typeof parsedObj.reasoningSv === 'string' ? parsedObj.reasoningSv.trim() : ''
      if (diagnosisSv.length === 0) {
        errors.push('Missing required Swedish field "diagnosisSv".')
      }
      if (reasoningSv.length === 0) {
        errors.push('Missing required Swedish field "reasoningSv".')
      }
      if (enforceSwedish) {
        const diagEn = detectEnglishClinicalProse(diagnosisSv)
        const reasEn = detectEnglishClinicalProse(reasoningSv)
        if (diagEn.isEnglish) {
          languageValid = false
          errors.push(`Fältet "diagnosisSv" innehåller engelsk text (${diagEn.reason ?? 'English detected'}). Skriv svensk klinisk benämning.`)
        }
        if (reasEn.isEnglish) {
          languageValid = false
          errors.push(`Fältet "reasoningSv" innehåller engelsk prosatext (${reasEn.reason ?? 'English detected'}). Översätt resonemanget till koncis svenska.`)
        }
      }

      // 4. Validate differentialDiagnoses and redFlags arrays.
      const diffs = normalizeStringArray(parsedObj.differentialDiagnoses)
      differentialCount = diffs.length
      if (!Array.isArray(parsedObj.differentialDiagnoses) || diffs.length < minDifferentials) {
        errors.push(`"differentialDiagnoses" måste innehålla minst ${String(minDifferentials)} differentialdiagnoser (fick ${String(diffs.length)}).`)
      } else {
        parsedObj.differentialDiagnoses = diffs
      }

      const flags = normalizeStringArray(parsedObj.redFlags)
      redFlagCount = flags.length
      if (!Array.isArray(parsedObj.redFlags) || flags.length < minRedFlags) {
        errors.push(`"redFlags" måste vara en icke-tom array med minst ${String(minRedFlags)} varningstecken (fick ${String(flags.length)}).`)
      } else {
        parsedObj.redFlags = flags
      }
    }

    const strictPassed = errors.length === 0 && parsedObj !== undefined
    const effectivePassed = strictPassed || (warnOnly && parsedObj !== undefined)
    if (!strictPassed && warnOnly && parsedObj !== undefined) {
      warnings.push(...errors)
    }

    const prettyJson = parsedObj !== undefined ? JSON.stringify(parsedObj, null, 2) : rawText
    const report: ValidationReport = {
      passed: strictPassed,
      repaired: repairNotes.length > 0,
      repairNotes,
      checkedHeadings: [],
      missingHeadings: [],
      checkedKeywords: [],
      missingKeywords: [],
      errors: strictPassed ? [] : errors,
      warnings,
      ...(suggestions.length > 0 ? { suggestions } : {}),
      content: prettyJson,
      ...(parsedObj !== undefined ? { schemaData: parsedObj } : {}),
    }

    const metrics: MetricRecord = {
      icd10SeValid: icdValid,
      usIcd10CmDetected: usIcdDetected,
      languageValid,
      triageValid,
      differentialCount,
      redFlagCount,
      clinicalSafetyPassed: strictPassed,
      clinicalSafetyErrorCount: errors.length,
    }

    const outputs: Record<string, unknown> = {
      report,
      metrics,
    }
    if (effectivePassed && parsedObj !== undefined) {
      outputs.pass = parsedObj
      outputs.passText = prettyJson
    } else if (!warnOnly) {
      outputs.fail = report
    }

    return {
      status: effectivePassed ? 'success' : 'fail',
      outputs,
      trace: {
        inputs,
        parsedOutput: report,
        ...(errors.length > 0 ? { validationErrors: errors } : {}),
        notes: [
          strictPassed
            ? `Validated Swedish ICD-10-SE code "${String(parsedObj?.primaryIcd10Se ?? '')}", triage, differentials (${String(differentialCount)}), redFlags (${String(redFlagCount)}), and Swedish prose (registry: ${icdSource}).`
            : `Clinical gate rejected payload (${String(errors.length)} error(s); suggestions: ${String(suggestions.length)}).`,
        ],
        metrics,
      },
    }
  },
}
