/**
 * Meta-Harness Node C3 — `Eval: Transparent LLM-as-a-Judge`.
 * Independent judge node that evaluates a generated output against the source
 * document and rubric on a 1–5 scale, emitting structured JSON + scalar metrics
 * with live thinking/response streaming and optional dedicated judge model override.
 */

import type { DocumentPayload, NodeDefinition } from '../types.ts'

function isDocumentPayload(value: unknown): value is DocumentPayload {
  return typeof value === 'object' && value !== null && 'text' in value && typeof value.text === 'string'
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

function readNum(raw: unknown, fallback: number): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw
  if (typeof raw === 'string' && raw.trim().length > 0) {
    const parsed = Number(raw)
    if (Number.isFinite(parsed)) return parsed
  }
  return fallback
}

interface JudgeVerdict {
  readonly faithfulness: number
  readonly completeness: number
  readonly clarity: number
  readonly average: number
  readonly rationale: string
}

function parseJudgeVerdict(rawText: string): JudgeVerdict {
  const trimmed = rawText.trim()
  const fenced = /```(?:json)?\s*\n([\s\S]*?)\n```/iu.exec(trimmed)
  const candidate = fenced?.[1]?.trim() ?? (() => {
    const first = trimmed.indexOf('{')
    const last = trimmed.lastIndexOf('}')
    return first !== -1 && last > first ? trimmed.slice(first, last + 1) : trimmed
  })()

  try {
    const parsed = JSON.parse(candidate) as Record<string, unknown>
    const clamp = (v: unknown): number => {
      const n = typeof v === 'number' ? v : Number(v)
      return Number.isFinite(n) ? Math.max(1, Math.min(5, n)) : 3
    }
    const faithfulness = clamp(parsed.faithfulness)
    const completeness = clamp(parsed.completeness)
    const clarity = clamp(parsed.clarity)
    const average = Number(((faithfulness + completeness + clarity) / 3).toFixed(2))
    const rationale = typeof parsed.rationale === 'string' ? parsed.rationale : 'No rationale supplied.'
    return { faithfulness, completeness, clarity, average, rationale }
  } catch {
    return {
      faithfulness: 3,
      completeness: 3,
      clarity: 3,
      average: 3,
      rationale: `Judge output was not valid JSON; raw text retained (${rawText.slice(0, 160)}).`,
    }
  }
}

/** Transparent LLM-as-a-Judge node scoring faithfulness, completeness, and clarity (1–5). */
export const llmJudgeNode: NodeDefinition = {
  type: 'eval.llm_judge',
  category: 'Eval & Meta-Harness',
  title: 'Eval: LLM Judge',
  description: 'Independent LLM judge scoring faithfulness, completeness, and clarity (1–5) against the source document with structured rationale and metrics.',
  inputs: [
    { id: 'content', label: 'Candidate Output', type: 'TEXT', required: true, description: 'Generated output to grade.' },
    { id: 'source', label: 'Source Doc', type: 'DOCUMENT', description: 'Original source document for faithfulness verification.' },
  ],
  outputs: [
    { id: 'metrics', label: 'Metrics', type: 'METRICS', description: 'Numeric 1–5 judge scores.' },
    { id: 'verdict', label: 'Verdict JSON', type: 'JSON', description: 'Structured judge verdict with rationale.' },
    { id: 'summary', label: 'Summary', type: 'TEXT', description: 'Readable judge report.' },
  ],
  widgets: [
    {
      key: 'rubric',
      label: 'Evaluation rubric',
      type: 'textarea',
      defaultValue: 'Betygsätt 1–5 på: (1) faithfulness – inga påhittade fakta utanför källtexten, (2) completeness – alla viktiga beslut, åtgärder och öppna frågor fångade, (3) clarity – tydlig struktur och sakligt språk.',
      rows: 4,
    },
    {
      key: 'modelOverride',
      label: 'Judge model override',
      type: 'model',
      defaultValue: '',
      placeholder: 'Inherit active DSH model (or pick a stronger judge model)',
    },
    {
      key: 'temperature',
      label: 'Temperature',
      type: 'number',
      defaultValue: 0,
      min: 0,
      max: 1,
      step: 0.05,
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
    {
      key: 'passThreshold',
      label: 'Minimum average score (1.0 – 5.0)',
      type: 'number',
      defaultValue: 3.5,
      min: 1,
      max: 5,
      step: 0.1,
      advanced: true,
    },
  ],
  async execute(inputs, params, context) {
    const candidate = typeof inputs.content === 'string'
      ? inputs.content
      : inputs.content === undefined
        ? ''
        : JSON.stringify(inputs.content, null, 2)
    if (candidate.trim().length === 0) {
      throw new Error('Eval: LLM Judge received empty candidate content.')
    }

    const sourceText = isDocumentPayload(inputs.source)
      ? inputs.source.text
      : typeof inputs.source === 'string'
        ? inputs.source
        : '(No source document provided)'

    const rubric = typeof params.rubric === 'string' && params.rubric.trim().length > 0
      ? params.rubric.trim()
      : 'Rate faithfulness, completeness, and clarity from 1 to 5.'
    const passThreshold = Math.max(1, Math.min(5, readNum(params.passThreshold, 3.5)))
    const override = parseModelOverride(params.modelOverride)
    const temperature = readNum(params.temperature, 0)
    const reasoningEffort = typeof params.reasoningEffort === 'string' && params.reasoningEffort !== 'inherit'
      ? params.reasoningEffort
      : undefined

    const systemPrompt = 'You are an impartial, strict evaluation judge. Respond ONLY with a valid JSON object matching {"faithfulness": 1-5, "completeness": 1-5, "clarity": 1-5, "rationale": "..."}.'
    const userPrompt = [
      `Bedömningskriterier:\n${rubric}`,
      '',
      `Källtext:\n${sourceText}`,
      '',
      `Kandidatresultat att bedöma:\n${candidate}`,
      '',
      'Returnera enbart giltig JSON: {"faithfulness": <1-5>, "completeness": <1-5>, "clarity": <1-5>, "rationale": "<kort motivering på svenska>"}',
    ].join('\n')

    const response = await context.callLlm({
      ...(override.provider !== undefined ? { provider: override.provider } : {}),
      ...(override.model !== undefined ? { model: override.model } : {}),
      system: systemPrompt,
      prompt: userPrompt,
      temperature,
      maxTokens: 1024,
      ...(reasoningEffort !== undefined ? { reasoningEffort } : {}),
      onStream: update => context.emitStream(update),
    })

    const verdict = parseJudgeVerdict(response.text)
    const passed = verdict.average >= passThreshold
    const metrics = {
      judgeAverage: verdict.average,
      judgeFaithfulness: verdict.faithfulness,
      judgeCompleteness: verdict.completeness,
      judgeClarity: verdict.clarity,
      judgePassed: passed,
    }
    const summary = [
      `# LLM Judge (${passed ? 'PASS' : 'BELOW THRESHOLD'} · ${String(verdict.average)}/5)`,
      `- **Faithfulness:** ${String(verdict.faithfulness)}/5`,
      `- **Completeness:** ${String(verdict.completeness)}/5`,
      `- **Clarity:** ${String(verdict.clarity)}/5`,
      `- **Rationale:** ${verdict.rationale}`,
    ].join('\n')

    return {
      status: passed ? 'success' : 'fail',
      outputs: {
        metrics,
        verdict,
        summary,
      },
      trace: {
        inputs,
        composedPrompt: { system: systemPrompt, user: userPrompt },
        rawModelResponse: response.text,
        ...(response.reasoning !== undefined && response.reasoning.length > 0 ? { reasoning: response.reasoning } : {}),
        parsedOutput: verdict,
        tokenUsage: response.usage,
        modelUsed: { provider: response.provider, model: response.model },
        validationErrors: passed ? [] : [`Judge average ${String(verdict.average)}/5 is below threshold ${String(passThreshold)}/5.`],
        notes: [...(response.notes ?? []), `Judge average=${String(verdict.average)}/5`],
        metrics,
      },
    }
  },
}
