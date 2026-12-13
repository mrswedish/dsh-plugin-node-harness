/**
 * Meta-Harness Learning Node 3 — `Eval: Multi-Trial Dataset Runner`.
 * Runs a prompt + model evaluation across a local `.json`/`.jsonl` dataset (or
 * inline test cases) and checks each output against expected required terms or
 * headings, emitting aggregate passRate, mean latency, and total token usage.
 */

import type { NodeDefinition, PromptPayload } from '../types.ts'

interface EvalCase {
  readonly id: string
  readonly input: string
  readonly expectedTerms: readonly string[]
}

function isPromptPayload(value: unknown): value is PromptPayload {
  return typeof value === 'object' && value !== null && 'user' in value && typeof value.user === 'string'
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

function parseModelOverride(raw: unknown): { provider?: string; model?: string } {
  if (typeof raw !== 'string') return {}
  const trimmed = raw.trim()
  if (trimmed.length === 0 || trimmed === 'inherit') return {}
  const slash = trimmed.indexOf('/')
  if (slash > 0 && slash < trimmed.length - 1) {
    return { provider: trimmed.slice(0, slash).trim(), model: trimmed.slice(slash + 1).trim() }
  }
  return { model: trimmed }
}

function parseDataset(raw: string): EvalCase[] {
  const trimmed = raw.trim()
  if (trimmed.length === 0) return []
  let items: unknown[]
  if (trimmed.startsWith('[')) {
    const parsed: unknown = JSON.parse(trimmed)
    items = Array.isArray(parsed) ? parsed : []
  } else {
    items = trimmed.split('\n').map(line => line.trim()).filter(Boolean).map(line => JSON.parse(line) as unknown)
  }
  const cases: EvalCase[] = []
  for (let i = 0; i < items.length; i += 1) {
    const rec = items[i]
    if (typeof rec !== 'object' || rec === null) continue
    const obj = rec as Record<string, unknown>
    if (typeof obj.input !== 'string') continue
    const expectedTerms = Array.isArray(obj.expectedTerms)
      ? obj.expectedTerms.filter((t): t is string => typeof t === 'string')
      : Array.isArray(obj.expected)
        ? obj.expected.filter((t): t is string => typeof t === 'string')
        : []
    cases.push({
      id: typeof obj.id === 'string' ? obj.id : `case_${String(i + 1)}`,
      input: obj.input,
      expectedTerms,
    })
  }
  return cases
}

const DEFAULT_INLINE_DATASET = JSON.stringify([
  {
    id: 'case_1_meeting',
    input: 'Möte: Lansering av portal. Beslut: Starta pilot 10 mars. Åtgärd: Anna bygger testmiljö. Öppen fråga: Budget för drift?',
    expectedTerms: ['10 mars', 'Anna', 'Budget'],
  },
  {
    id: 'case_2_security',
    input: 'Möte: Säkerhetsgranskning. Beslut: All data stannar lokalt. Åtgärd: Sara uppdaterar policy senast fredag. Fråga: Behövs ny loggning?',
    expectedTerms: ['lokalt', 'Sara', 'policy'],
  },
], null, 2)

/** Multi-trial dataset evaluator node for benchmarking prompts and models objectively. */
export const datasetBatchRunnerNode: NodeDefinition = {
  type: 'eval.dataset_batch_runner',
  category: 'Eval & Meta-Harness',
  title: 'Eval: Multi-Trial Dataset Runner',
  description: 'Runs multiple test cases from a .json/.jsonl suite (or inline cases) through a prompt + model and computes aggregate pass rate, latency, and token metrics.',
  inputs: [
    { id: 'promptTemplate', label: 'Prompt Spec', type: 'PROMPT', description: 'Optional system/user template ({{source}} replaced per test case).' },
  ],
  outputs: [
    { id: 'report', label: 'Benchmark JSON', type: 'JSON', description: 'Per-case pass/fail breakdown and aggregate benchmark stats.' },
    { id: 'summary', label: 'Report (MD)', type: 'TEXT', description: 'Formatted Markdown benchmark table.' },
    { id: 'metrics', label: 'Metrics', type: 'METRICS', description: 'Batch passRate, meanDurationMs, and totalTokens.' },
  ],
  widgets: [
    {
      key: 'datasetFile',
      label: 'Workspace dataset (.json / .jsonl, optional)',
      type: 'text',
      defaultValue: '',
      placeholder: '.dsh-examples/eval-suite.jsonl',
    },
    {
      key: 'inlineDatasetJson',
      label: 'Inline test cases JSON',
      type: 'textarea',
      defaultValue: DEFAULT_INLINE_DATASET,
      rows: 5,
    },
    {
      key: 'promptInstruction',
      label: 'Prompt template ({{source}})',
      type: 'textarea',
      defaultValue: 'Sammanfatta kort på svenska med beslut, åtgärder och öppna frågor:\n\n{{source}}',
      rows: 3,
    },
    {
      key: 'modelOverride',
      label: 'Model override',
      type: 'model',
      defaultValue: '',
    },
    {
      key: 'maxCases',
      label: 'Max cases to run',
      type: 'number',
      defaultValue: 5,
      min: 1,
      max: 50,
      step: 1,
      advanced: true,
    },
    {
      key: 'reasoningEffort',
      label: 'Thinking / reasoning effort',
      type: 'select',
      defaultValue: 'inherit',
      advanced: true,
      options: [
        { value: 'inherit', label: 'Model default' },
        { value: 'off', label: 'Off' },
        { value: 'low', label: 'Low' },
        { value: 'medium', label: 'Medium' },
        { value: 'high', label: 'High' },
      ],
    },
  ],
  async execute(inputs, params, context) {
    const datasetFile = readStr(params, 'datasetFile', '').trim()
    const inlineRaw = readStr(params, 'inlineDatasetJson', DEFAULT_INLINE_DATASET)
    const maxCases = Math.max(1, Math.round(readNum(params, 'maxCases', 5)))
    const promptInput = isPromptPayload(inputs.promptTemplate) ? inputs.promptTemplate : undefined
    const template = readStr(params, 'promptInstruction', '{{source}}')
    const systemPrompt = promptInput?.system ?? 'Du är en källtrogen svensk assistent.'
    const override = parseModelOverride(params.modelOverride)
    const reasoningEffort = typeof params.reasoningEffort === 'string' && params.reasoningEffort !== 'inherit'
      ? params.reasoningEffort
      : undefined

    let cases: EvalCase[] = []
    const notes: string[] = []
    if (datasetFile.length > 0) {
      try {
        const loaded = await context.readWorkspaceFile(datasetFile)
        cases = parseDataset(loaded.content)
        notes.push(`Loaded ${String(cases.length)} case(s) from ${datasetFile}.`)
      } catch {
        notes.push(`Could not read ${datasetFile}; using inline dataset.`)
      }
    }
    if (cases.length === 0) {
      cases = parseDataset(inlineRaw)
    }
    const subset = cases.slice(0, maxCases)
    if (subset.length === 0) {
      throw new Error('Eval: Multi-Trial Dataset Runner has no valid test cases to run.')
    }

    const startedMs = Date.now()
    let totalIn = 0
    let totalOut = 0
    let passedCases = 0
    const caseResults: {
      id: string
      passed: boolean
      matchedTerms: string[]
      missingTerms: string[]
      durationMs: number
      tokens: number
      outputPreview: string
    }[] = []

    for (let i = 0; i < subset.length; i += 1) {
      const testCase = subset[i]
      if (testCase === undefined) continue
      const casePrompt = template.includes('{{source}}')
        ? template.replaceAll('{{source}}', testCase.input)
        : `${template}\n\n${testCase.input}`

      context.emitStream({
        phase: 'generating',
        elapsedMs: Date.now() - startedMs,
        reasoningChars: 0,
        responseChars: i,
        reasoningText: '',
        responseText: `Running eval case ${String(i + 1)}/${String(subset.length)}: ${testCase.id}…`,
      })

      const res = await context.callLlm({
        ...(override.provider !== undefined ? { provider: override.provider } : {}),
        ...(override.model !== undefined ? { model: override.model } : {}),
        system: systemPrompt,
        prompt: casePrompt,
        temperature: 0.1,
        maxTokens: 1024,
        ...(reasoningEffort !== undefined ? { reasoningEffort } : {}),
      })

      totalIn += res.usage.inputTokens
      totalOut += res.usage.outputTokens
      const lower = res.text.toLowerCase()
      const matchedTerms = testCase.expectedTerms.filter(term => lower.includes(term.toLowerCase()))
      const missingTerms = testCase.expectedTerms.filter(term => !lower.includes(term.toLowerCase()))
      const passed = missingTerms.length === 0 && res.text.trim().length > 0
      if (passed) passedCases += 1

      caseResults.push({
        id: testCase.id,
        passed,
        matchedTerms,
        missingTerms,
        durationMs: res.durationMs,
        tokens: res.usage.totalTokens,
        outputPreview: res.text.slice(0, 240),
      })
    }

    const passRate = Number((passedCases / subset.length).toFixed(4))
    const meanDurationMs = Math.round(caseResults.reduce((acc, item) => acc + item.durationMs, 0) / subset.length)
    const metrics = {
      batchCases: subset.length,
      batchPassed: passedCases,
      batchPassRate: passRate,
      batchMeanDurationMs: meanDurationMs,
      batchTotalTokens: totalIn + totalOut,
    }

    const mdLines = [
      `# Multi-Trial Benchmark (${String(passedCases)}/${String(subset.length)} passed · ${String(Math.round(passRate * 100))}%)`,
      '',
      '| Case | Status | Duration | Tokens | Missing terms |',
      '|---|---|---:|---:|---|',
      ...caseResults.map(c => `| ${c.id} | ${c.passed ? 'PASS' : 'FAIL'} | ${String(c.durationMs)}ms | ${String(c.tokens)} | ${c.missingTerms.join(', ') || '—'} |`),
    ]
    const summary = mdLines.join('\n')

    return {
      status: passRate >= 0.5 ? 'success' : 'fail',
      outputs: {
        report: { metrics, cases: caseResults },
        summary,
        metrics,
      },
      trace: {
        inputs,
        parsedOutput: { metrics, cases: caseResults },
        tokenUsage: { inputTokens: totalIn, outputTokens: totalOut, totalTokens: totalIn + totalOut },
        notes: [...notes, `Completed ${String(subset.length)} trial(s): passRate=${String(Math.round(passRate * 100))}%.`],
        metrics,
        preview: {
          kind: 'markdown',
          title: 'Multi-Trial Benchmark',
          content: summary,
        },
      },
    }
  },
}
