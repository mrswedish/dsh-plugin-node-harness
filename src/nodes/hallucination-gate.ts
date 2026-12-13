/**
 * Meta-Harness Node B2 — `Gate: Deterministic Grounding & Citation Check` (Hallucination Gate).
 * 100% deterministic code-based faithfulness verification (zero LLM tokens):
 * - Extracts numbers, dates, percentages, quoted spans, and capitalized entities
 *   (names, organizations, acronyms) from the generated output.
 * - Cross-checks each extracted claim token against the original source document.
 * - Computes a transparent `groundingScore` (0.0–1.0) and lists every
 *   unsupported item so downstream repair nodes or Meta-Harness evaluators can
 *   inspect exact grounding defects.
 */

import type { DocumentPayload, NodeDefinition, ValidationReport } from '../types.ts'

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

function readNum(params: Readonly<Record<string, unknown>>, key: string, fallback: number): number {
  const value = params[key]
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return fallback
}

function normalizeSpace(text: string): string {
  return text.toLowerCase().replace(/\s+/gu, ' ').trim()
}

/** Common Swedish/English sentence starters, headings, and neutral meta words ignored as entities. */
const DEFAULT_IGNORED_ENTITIES = new Set([
  'syfte', 'kontext', 'kontent', 'fattade', 'beslut', 'åtgärdspunkter', 'öppna', 'frågor',
  'sammanfattning', 'ansvarig', 'tidsplan', 'framgår', 'underlaget', 'möte', 'datum', 'plats',
  'deltagare', 'diskussion', 'genomgång', 'planering', 'fokus', 'behovet', 'digitala', 'lösningar',
  'starta', 'alla', 'pilotgruppen', 'vilken', 'ska', 'hur', 'vad', 'när', 'varför', 'om', 'och',
  'för', 'med', 'från', 'inte', 'detta', 'dessa', 'denna', 'efter', 'innan', 'under', 'över',
  'summary', 'decisions', 'actions', 'questions', 'context', 'purpose', 'notes', 'unknown', 'none',
])

function extractNumericTokens(text: string): string[] {
  const matches = text.match(/\b\d{4}-\d{2}-\d{2}\b|\b\d+(?:[.,]\d+)?%?\b/gu) ?? []
  // Exclude trivial single-digit list markers like "1" / "2" unless attached to %.
  return [...new Set(matches.filter(tok => tok.length >= 2 || tok.endsWith('%')))]
}

function extractQuotedSpans(text: string): string[] {
  const spans: string[] = []
  const re = /"([^"\n]{3,80})"|”([^”\n]{3,80})”/gu
  let match = re.exec(text)
  while (match !== null) {
    const phrase = (match[1] ?? match[2] ?? '').trim()
    if (phrase.length >= 3) spans.push(phrase)
    match = re.exec(text)
  }
  return [...new Set(spans)]
}

function extractEntities(text: string, extraIgnored: ReadonlySet<string>): string[] {
  const found = new Set<string>()
  const lines = text.split('\n')
  for (const rawLine of lines) {
    // Skip markdown heading lines themselves when scanning for fabricated entities.
    if (/^\s*#{1,6}\s+/u.test(rawLine)) continue
    // Match multi-word proper names (e.g. "Karin Lind", "Erik Holm") and acronyms (e.g. "GDPR", "RIL", "Q1").
    const multiWordNames = rawLine.match(/\b[A-ZÅÄÖ][a-zåäöéèü]{2,}(?:\s+[A-ZÅÄÖ][a-zåäöéèü]{2,})+\b/gu) ?? []
    for (const name of multiWordNames) {
      const lower = name.toLowerCase()
      if (!extraIgnored.has(lower) && !DEFAULT_IGNORED_ENTITIES.has(lower)) {
        found.add(name)
      }
    }
    const acronyms = rawLine.match(/\b[A-ZÅÄÖ]{2,}[0-9]?\b/gu) ?? []
    for (const acr of acronyms) {
      const lower = acr.toLowerCase()
      if (!extraIgnored.has(lower) && !DEFAULT_IGNORED_ENTITIES.has(lower)) {
        found.add(acr)
      }
    }
  }
  return [...found]
}

/** Zero-token deterministic grounding & anti-hallucination gate. */
export const hallucinationGateNode: NodeDefinition = {
  type: 'gate.hallucination_check',
  category: 'Gates & Code',
  title: 'Gate: Grounding / Hallucination Check',
  description: 'Zero-token deterministic source-grounding check. Verifies numbers, dates, quoted spans, and named entities against the source document and computes a grounding score.',
  inputs: [
    {
      id: 'content',
      label: 'Model Output',
      type: 'TEXT',
      required: true,
      description: 'Generated text to verify against the source.',
    },
    {
      id: 'source',
      label: 'Source Doc',
      type: 'DOCUMENT',
      required: true,
      description: 'Ground-truth source document.',
    },
  ],
  outputs: [
    { id: 'pass', label: 'Pass', type: 'TEXT', description: 'Emitted ONLY when groundingScore >= minGroundingScore.' },
    { id: 'fail', label: 'Fail', type: 'VALIDATION', description: 'Emitted ONLY when grounding check fails.' },
    { id: 'report', label: 'Report', type: 'VALIDATION', description: 'Full grounding breakdown with unsupported claims.' },
    { id: 'metrics', label: 'Metrics', type: 'METRICS', description: 'Grounding score and unsupported count for Meta-Harness.' },
  ],
  widgets: [
    {
      key: 'minGroundingScore',
      label: 'Minimum grounding score (0.0 – 1.0)',
      type: 'number',
      defaultValue: 0.85,
      min: 0,
      max: 1,
      step: 0.05,
    },
    {
      key: 'checkNumbersAndDates',
      label: 'Verify numbers, dates, and percentages',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'checkCapitalizedEntities',
      label: 'Verify named entities and acronyms',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'checkQuotedSpans',
      label: 'Verify quoted spans ("...")',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'ignoredTerms',
      label: 'Allowed / ignored terms (comma-separated)',
      type: 'text',
      defaultValue: 'Framgår ej av underlaget, AI, Q1, Steg 1, Steg 2',
      advanced: true,
    },
    {
      key: 'failureMode',
      label: 'On grounding failure',
      type: 'select',
      defaultValue: 'fail',
      advanced: true,
      options: [
        { value: 'fail', label: 'Hard fail (route to fail port)' },
        { value: 'warn', label: 'Warn only (pass with warnings)' },
      ],
    },
  ],
  async execute(inputs, params) {
    const content = typeof inputs.content === 'string'
      ? inputs.content
      : inputs.content === undefined
        ? ''
        : JSON.stringify(inputs.content, null, 2)
    const sourceText = isDocumentPayload(inputs.source)
      ? inputs.source.text
      : typeof inputs.source === 'string'
        ? inputs.source
        : ''

    const minScore = Math.max(0, Math.min(1, readNum(params, 'minGroundingScore', 0.85)))
    const checkNumbers = readBool(params, 'checkNumbersAndDates', true)
    const checkEntities = readBool(params, 'checkCapitalizedEntities', true)
    const checkQuotes = readBool(params, 'checkQuotedSpans', true)
    const warnOnly = readStr(params, 'failureMode', 'fail') === 'warn'

    const ignoredSet = new Set(
      readStr(params, 'ignoredTerms', '')
        .split(/[\n,;]+/u)
        .map(item => item.trim().toLowerCase())
        .filter(Boolean),
    )

    const normalizedSource = normalizeSpace(sourceText)
    const unsupported: string[] = []
    let totalChecks = 0
    let supportedChecks = 0

    const testItem = (kind: string, token: string): void => {
      if (ignoredSet.has(token.toLowerCase())) return
      totalChecks += 1
      const needle = normalizeSpace(token)
      if (normalizedSource.includes(needle)) {
        supportedChecks += 1
      } else {
        unsupported.push(`[${kind}] ${token}`)
      }
    }

    if (sourceText.trim().length > 0) {
      if (checkNumbers) {
        for (const num of extractNumericTokens(content)) testItem('number/date', num)
      }
      if (checkQuotes) {
        for (const quote of extractQuotedSpans(content)) testItem('quote', quote)
      }
      if (checkEntities) {
        for (const entity of extractEntities(content, ignoredSet)) testItem('entity', entity)
      }
    }

    const groundingScore = totalChecks === 0 ? 1 : Number((supportedChecks / totalChecks).toFixed(4))
    const errors: string[] = []
    const warnings: string[] = []

    if (sourceText.trim().length === 0) {
      warnings.push('No source document connected; grounding check defaulted to 1.0.')
    }
    if (groundingScore < minScore) {
      errors.push(
        `Grounding score ${String(Math.round(groundingScore * 100))}% is below threshold ${String(Math.round(minScore * 100))}% (${String(unsupported.length)} unsupported item(s): ${unsupported.slice(0, 6).join(', ')}).`,
      )
    } else if (unsupported.length > 0) {
      warnings.push(`Passed above threshold with ${String(unsupported.length)} unverified token(s): ${unsupported.slice(0, 5).join(', ')}`)
    }

    const strictPassed = errors.length === 0
    const passed = strictPassed || warnOnly
    const effectiveErrors = warnOnly ? [] : errors
    const effectiveWarnings = !strictPassed && warnOnly ? [...warnings, ...errors.map(err => `[Warn-only] ${err}`)] : warnings

    const report: ValidationReport = {
      passed,
      repaired: false,
      repairNotes: [],
      checkedHeadings: [],
      missingHeadings: [],
      checkedKeywords: [],
      missingKeywords: [],
      errors: effectiveErrors,
      warnings: effectiveWarnings,
      content,
      groundingScore,
      unsupportedItems: unsupported,
    }

    const metrics = {
      groundingScore,
      groundingPassed: strictPassed,
      groundingCheckedCount: totalChecks,
      groundingUnsupportedCount: unsupported.length,
    }

    return {
      status: passed ? 'success' : 'fail',
      outputs: passed
        ? { pass: content, report, metrics }
        : { fail: report, report, metrics },
      trace: {
        inputs,
        parsedOutput: report,
        validationErrors: effectiveErrors,
        notes: [
          ...effectiveWarnings,
          `Grounding Gate ${passed ? 'PASSED' : 'FAILED'}: ${String(supportedChecks)}/${String(totalChecks)} tokens grounded (${String(Math.round(groundingScore * 100))}%).`,
        ],
        metrics,
      },
    }
  },
}
