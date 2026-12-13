/**
 * Meta-Harness Learning Node 4 — `Eval: A/B Variant Comparator`.
 * Zero-token deterministic side-by-side comparison of two candidate branches
 * (e.g. Model A vs Model B or Prompt v1 vs Prompt v2), comparing expected-term
 * coverage, gate scores, and length to emit a structured scorecard and winner.
 */

import type { MetricRecord, NodeDefinition, ValidationReport } from '../types.ts'

function isValidationReport(value: unknown): value is ValidationReport {
  return typeof value === 'object' && value !== null && 'passed' in value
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

function scoreVariant(
  text: string,
  report: ValidationReport | undefined,
  expectedTerms: readonly string[],
): { score: number; wordCount: number; coverage: number; gatePassed: boolean } {
  const trimmed = text.trim()
  const wordCount = trimmed.length === 0 ? 0 : trimmed.split(/\s+/u).length
  const lower = trimmed.toLowerCase()
  const matched = expectedTerms.filter(term => lower.includes(term.toLowerCase())).length
  const coverage = expectedTerms.length > 0 ? matched / expectedTerms.length : 1
  const gatePassed = report === undefined ? trimmed.length > 0 : report.passed
  const grounding = report?.groundingScore ?? (gatePassed ? 1 : 0)
  const score = Number((((gatePassed ? 1 : 0) + grounding + coverage) / 3).toFixed(4))
  return { score, wordCount, coverage: Number(coverage.toFixed(4)), gatePassed }
}

/** Side-by-side A/B comparator node for models and prompt candidates. */
export const abCompareNode: NodeDefinition = {
  type: 'flow.ab_compare',
  category: 'Eval & Meta-Harness',
  title: 'Eval: A/B Comparator',
  description: 'Compares Variant A vs Variant B (two models or two prompts) side-by-side on expected terms, gate reports, and length, outputting a scorecard and winning text.',
  inputs: [
    { id: 'variant_a', label: 'Variant A', type: 'ANY', required: true, description: 'Output from Branch A.' },
    { id: 'variant_b', label: 'Variant B', type: 'ANY', required: true, description: 'Output from Branch B.' },
    { id: 'report_a', label: 'Gate Report A', type: 'VALIDATION', description: 'Optional Gate report for A.' },
    { id: 'report_b', label: 'Gate Report B', type: 'VALIDATION', description: 'Optional Gate report for B.' },
  ],
  outputs: [
    { id: 'winnerText', label: 'Winner Output', type: 'TEXT', description: 'Text of the higher-scoring variant.' },
    { id: 'summary', label: 'Comparison (MD)', type: 'TEXT', description: 'Markdown side-by-side comparison table.' },
    { id: 'comparison', label: 'Details JSON', type: 'JSON', description: 'Structured scores for Variant A and Variant B.' },
    { id: 'metrics', label: 'Metrics', type: 'METRICS', description: 'Winner and A/B scores for Meta-Harness.' },
  ],
  widgets: [
    { key: 'labelA', label: 'Label for Variant A', type: 'text', defaultValue: 'Variant A' },
    { key: 'labelB', label: 'Label for Variant B', type: 'text', defaultValue: 'Variant B' },
    {
      key: 'expectedTerms',
      label: 'Expected key terms (optional)',
      type: 'text',
      defaultValue: '',
      placeholder: 'Comma-separated facts both variants are graded on',
    },
  ],
  async execute(inputs, params) {
    const labelA = typeof params.labelA === 'string' && params.labelA.trim().length > 0 ? params.labelA.trim() : 'Variant A'
    const labelB = typeof params.labelB === 'string' && params.labelB.trim().length > 0 ? params.labelB.trim() : 'Variant B'
    const expectedTerms = typeof params.expectedTerms === 'string'
      ? params.expectedTerms.split(/[\n,;]+/u).map(s => s.trim()).filter(Boolean)
      : []

    const textA = asText(inputs.variant_a)
    const textB = asText(inputs.variant_b)
    const repA = isValidationReport(inputs.report_a) ? inputs.report_a : undefined
    const repB = isValidationReport(inputs.report_b) ? inputs.report_b : undefined

    const scoreA = scoreVariant(textA, repA, expectedTerms)
    const scoreB = scoreVariant(textB, repB, expectedTerms)

    const winner = scoreA.score > scoreB.score
      ? 'A'
      : scoreB.score > scoreA.score
        ? 'B'
        : 'TIE'
    const winnerText = winner === 'B' ? textB : textA

    const summary = [
      `# A/B Comparison — Winner: ${winner === 'TIE' ? 'Tie' : winner === 'A' ? labelA : labelB}`,
      '',
      '| Metric | ' + labelA + ' | ' + labelB + ' |',
      '|---|---:|---:|',
      `| **Score** | ${String(Math.round(scoreA.score * 100))}% | ${String(Math.round(scoreB.score * 100))}% |`,
      `| **Gate Pass** | ${scoreA.gatePassed ? 'PASS' : 'FAIL'} | ${scoreB.gatePassed ? 'PASS' : 'FAIL'} |`,
      `| **Term Coverage** | ${String(Math.round(scoreA.coverage * 100))}% | ${String(Math.round(scoreB.coverage * 100))}% |`,
      `| **Word Count** | ${String(scoreA.wordCount)} | ${String(scoreB.wordCount)} |`,
    ].join('\n')

    const metrics: MetricRecord = {
      abWinner: winner,
      abScoreA: scoreA.score,
      abScoreB: scoreB.score,
    }

    return {
      status: 'success',
      outputs: {
        winnerText,
        summary,
        comparison: { winner, labelA, labelB, scoreA, scoreB },
        metrics,
      },
      trace: {
        inputs,
        parsedOutput: { winner, labelA, labelB, scoreA, scoreB },
        notes: [`A/B comparison winner=${winner} (A=${String(scoreA.score)}, B=${String(scoreB.score)}).`],
        metrics,
        preview: {
          kind: 'markdown',
          title: 'A/B Comparison',
          content: summary,
        },
      },
    }
  },
}
