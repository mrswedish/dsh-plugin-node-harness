/**
 * Meta-Harness Node C2 — `Eval: Meta-Harness Rubric & Metrics Scorer`.
 * Zero-token deterministic evaluation node that aggregates Format, Grounding,
 * and Schema Gate reports with keyword coverage and length checks into a single
 * reproducible scorecard persisted to `run_summary.json` and `eval_metrics.json`.
 */

import type { NodeDefinition, ValidationReport } from '../types.ts'

function isValidationReport(value: unknown): value is ValidationReport {
  return typeof value === 'object' && value !== null && 'passed' in value && 'errors' in value
}

function readStr(params: Readonly<Record<string, unknown>>, key: string, fallback: string): string {
  const value = params[key]
  return typeof value === 'string' ? value : fallback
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

function asText(value: unknown): string {
  if (typeof value === 'string') return value
  if (value === undefined || value === null) return ''
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return typeof value === 'symbol' ? value.toString() : '[unserializable]'
  }
}

/** Deterministic Meta-Harness evaluation scorer emitting structured `eval_metrics.json`. */
export const deterministicScorerNode: NodeDefinition = {
  type: 'eval.deterministic_scorer',
  category: 'Eval & Meta-Harness',
  title: 'Eval: Deterministic Scorer',
  description: 'Zero-token Meta-Harness scorer aggregating gate reports, keyword coverage, and length bounds into a reproducible overallScore logged in eval_metrics.json.',
  inputs: [
    { id: 'content', label: 'Output', type: 'ANY', description: 'Final delivered content to score.' },
    { id: 'formatReport', label: 'Format Gate', type: 'VALIDATION', description: 'Optional Format Gate report.' },
    { id: 'groundingReport', label: 'Grounding Gate', type: 'VALIDATION', description: 'Optional Grounding / Hallucination Gate report.' },
    { id: 'schemaReport', label: 'Schema Gate', type: 'VALIDATION', description: 'Optional JSON Schema Gate report.' },
  ],
  outputs: [
    { id: 'metrics', label: 'Metrics', type: 'METRICS', description: 'Structured numeric and boolean metrics for Meta-Harness comparison.' },
    { id: 'summary', label: 'Scorecard', type: 'TEXT', description: 'Human-readable Markdown evaluation scorecard.' },
  ],
  widgets: [
    {
      key: 'expectedKeywords',
      label: 'Expected reference terms / facts (optional)',
      type: 'text',
      defaultValue: '',
      placeholder: 'Comma-separated key terms expected in a good answer',
    },
    {
      key: 'targetMinWords',
      label: 'Target minimum words',
      type: 'number',
      defaultValue: 30,
      min: 0,
      max: 10000,
      step: 10,
    },
    {
      key: 'targetMaxWords',
      label: 'Target maximum words',
      type: 'number',
      defaultValue: 1200,
      min: 10,
      max: 50000,
      step: 50,
    },
    {
      key: 'passThreshold',
      label: 'Minimum overallScore for pass (0.0 – 1.0)',
      type: 'number',
      defaultValue: 0.75,
      min: 0,
      max: 1,
      step: 0.05,
      advanced: true,
    },
  ],
  async execute(inputs, params) {
    const text = asText(inputs.content).trim()
    const wordCount = text.length === 0 ? 0 : text.split(/\s+/u).length
    const minWords = readNum(params, 'targetMinWords', 30)
    const maxWords = readNum(params, 'targetMaxWords', 1200)
    const passThreshold = Math.max(0, Math.min(1, readNum(params, 'passThreshold', 0.75)))

    const expectedTerms = readStr(params, 'expectedKeywords', '')
      .split(/[\n,;]+/u)
      .map(item => item.trim())
      .filter(Boolean)

    const lower = text.toLowerCase()
    const matchedTerms = expectedTerms.filter(term => lower.includes(term.toLowerCase()))
    const keywordCoverage = expectedTerms.length > 0
      ? Number((matchedTerms.length / expectedTerms.length).toFixed(4))
      : 1

    const lengthInRange = wordCount >= minWords && wordCount <= maxWords
    const lengthScore = lengthInRange ? 1 : (wordCount === 0 ? 0 : 0.5)

    const formatReport = isValidationReport(inputs.formatReport) ? inputs.formatReport : undefined
    const groundingReport = isValidationReport(inputs.groundingReport) ? inputs.groundingReport : undefined
    const schemaReport = isValidationReport(inputs.schemaReport) ? inputs.schemaReport : undefined

    const scoreParts: number[] = [lengthScore]
    if (expectedTerms.length > 0) scoreParts.push(keywordCoverage)
    if (formatReport !== undefined) scoreParts.push(formatReport.passed ? 1 : 0)
    if (groundingReport !== undefined) scoreParts.push(groundingReport.groundingScore ?? (groundingReport.passed ? 1 : 0))
    if (schemaReport !== undefined) scoreParts.push(schemaReport.passed ? 1 : 0)

    const overallScore = Number(
      (scoreParts.reduce((acc, value) => acc + value, 0) / Math.max(1, scoreParts.length)).toFixed(4),
    )
    const evalPassed = overallScore >= passThreshold

    const metrics: Record<string, number | boolean | string> = {
      overallScore,
      evalPassed,
      outputWordCount: wordCount,
      lengthInRange,
      ...(expectedTerms.length > 0 ? { keywordCoverage } : {}),
      ...(formatReport !== undefined ? { formatGatePassed: formatReport.passed } : {}),
      ...(groundingReport !== undefined
        ? {
            groundingGatePassed: groundingReport.passed,
            groundingScore: groundingReport.groundingScore ?? (groundingReport.passed ? 1 : 0),
          }
        : {}),
      ...(schemaReport !== undefined ? { schemaGatePassed: schemaReport.passed } : {}),
    }

    const summaryLines = [
      `# Meta-Harness Eval Scorecard (${evalPassed ? 'PASS' : 'BELOW THRESHOLD'})`,
      `- **Overall score:** ${String(Math.round(overallScore * 100))}% (threshold: ${String(Math.round(passThreshold * 100))}%)`,
      `- **Output length:** ${String(wordCount)} words (${lengthInRange ? 'within target' : `target ${String(minWords)}–${String(maxWords)}`})`,
      ...(formatReport !== undefined ? [`- **Format Gate:** ${formatReport.passed ? 'PASS' : 'FAIL'}`] : []),
      ...(groundingReport !== undefined
        ? [`- **Grounding Gate:** ${groundingReport.passed ? 'PASS' : 'FAIL'} (${String(Math.round((groundingReport.groundingScore ?? 1) * 100))}%)`]
        : []),
      ...(schemaReport !== undefined ? [`- **Schema Gate:** ${schemaReport.passed ? 'PASS' : 'FAIL'}`] : []),
      ...(expectedTerms.length > 0
        ? [`- **Keyword coverage:** ${String(matchedTerms.length)}/${String(expectedTerms.length)} (${String(Math.round(keywordCoverage * 100))}%)`]
        : []),
    ]

    const summary = summaryLines.join('\n')

    return {
      status: evalPassed ? 'success' : 'fail',
      outputs: {
        metrics,
        summary,
      },
      trace: {
        inputs,
        parsedOutput: {
          metrics,
          matchedTerms,
          missingTerms: expectedTerms.filter(term => !matchedTerms.includes(term)),
        },
        validationErrors: evalPassed ? [] : [`Overall Meta-Harness score ${String(overallScore)} is below threshold ${String(passThreshold)}.`],
        notes: [`Meta-Harness overallScore=${String(overallScore)} (${evalPassed ? 'PASS' : 'FAIL'}).`],
        metrics,
      },
    }
  },
}
