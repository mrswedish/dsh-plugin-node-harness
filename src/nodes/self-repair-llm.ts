/**
 * Meta-Harness Node B3 — `LLM: Guided Gate-Repair Runner`.
 * Connects to any Gate's `fail` port to run a bounded, single-step targeted
 * repair LLM call using the exact validation errors and optional original
 * source document — enabling safe self-correction without introducing cycles
 * into the DAG.
 */

import type { DocumentPayload, NodeDefinition, PromptPayload, ValidationReport } from '../types.ts'

function isValidationReport(value: unknown): value is ValidationReport {
  return typeof value === 'object' && value !== null && 'errors' in value && Array.isArray(value.errors)
}

function isPromptPayload(value: unknown): value is PromptPayload {
  return typeof value === 'object' && value !== null && 'user' in value && typeof value.user === 'string'
}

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

function tryParseJson(text: string): unknown {
  const trimmed = text.trim()
  const fenced = /^```(?:json)?\s*\n([\s\S]*?)\n```$/iu.exec(trimmed)
  const candidate = fenced?.[1]?.trim() ?? trimmed
  try {
    return JSON.parse(candidate)
  } catch {
    return { raw: text }
  }
}

/** Single-step targeted LLM repair node wired to a Gate's `fail` port. */
export const selfRepairLlmNode: NodeDefinition = {
  type: 'llm.self_repair',
  category: 'LLM',
  title: 'LLM: Guided Gate-Repair',
  description: 'Connects to a Gate fail port and performs a bounded, single-step repair LLM call guided by the exact validation errors (no DAG cycles).',
  inputs: [
    {
      id: 'validation',
      label: 'Gate Fail Report',
      type: 'VALIDATION',
      required: true,
      description: 'Validation failure report from an upstream Gate fail port.',
    },
    {
      id: 'originalPrompt',
      label: 'Original Prompt',
      type: 'PROMPT',
      description: 'Optional upstream prompt context so the repair obeys the original instructions.',
    },
    {
      id: 'source',
      label: 'Source Doc',
      type: 'DOCUMENT',
      description: 'Optional source document to keep repaired facts strictly grounded.',
    },
  ],
  outputs: [
    { id: 'repaired', label: 'Repaired Output', type: 'TEXT', description: 'Corrected text output after targeted repair.' },
    { id: 'json', label: 'Repaired JSON', type: 'JSON', description: 'Parsed JSON if valid, otherwise `{ raw }`.' },
  ],
  widgets: [
    {
      key: 'repairInstruction',
      label: 'Repair instruction',
      type: 'textarea',
      defaultValue: 'Rätta ENDAST de listade valideringsfelen i utkastet nedan. Hitta aldrig på ny fakta som saknas i källtexten. Returnera den fullständiga, korrigerade versionen utan extra förklaringar.',
      rows: 4,
    },
    {
      key: 'modelOverride',
      label: 'Model override',
      type: 'model',
      defaultValue: '',
      placeholder: 'Inherit active DSH model',
    },
    {
      key: 'temperature',
      label: 'Temperature',
      type: 'number',
      defaultValue: 0.1,
      min: 0,
      max: 1.5,
      step: 0.05,
    },
    {
      key: 'maxTokens',
      label: 'Max tokens',
      type: 'number',
      defaultValue: 2048,
      min: 64,
      max: 32768,
      step: 128,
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
        { value: 'off', label: 'Off (no thinking)' },
        { value: 'minimal', label: 'Minimal' },
        { value: 'low', label: 'Low' },
        { value: 'medium', label: 'Medium' },
        { value: 'high', label: 'High' },
        { value: 'xhigh', label: 'Extra high' },
      ],
    },
    {
      key: 'includeSourceDocument',
      label: 'Include original source document in repair prompt',
      type: 'boolean',
      defaultValue: true,
      advanced: true,
    },
  ],
  async execute(inputs, params, context) {
    const report = isValidationReport(inputs.validation) ? inputs.validation : undefined
    if (report === undefined) {
      throw new Error('LLM: Guided Gate-Repair requires a VALIDATION report from an upstream Gate fail port.')
    }

    const originalPrompt = isPromptPayload(inputs.originalPrompt) ? inputs.originalPrompt : undefined
    const sourceDoc = isDocumentPayload(inputs.source) ? inputs.source : undefined
    const includeSource = params.includeSourceDocument !== false
    const instruction = typeof params.repairInstruction === 'string' && params.repairInstruction.trim().length > 0
      ? params.repairInstruction.trim()
      : 'Fix the validation errors strictly using only information from the source.'

    const sections: string[] = [
      instruction,
      '',
      'Valideringsfel som måste åtgärdas:',
      ...(report.errors.length > 0 ? report.errors.map(err => `- ${err}`) : ['- Okänt valideringsfel']),
    ]

    if (report.suggestions !== undefined && report.suggestions.length > 0) {
      sections.push('', 'Giltiga förslag / kandidater att välja från:')
      for (const suggestion of report.suggestions) sections.push(`- ${suggestion}`)
    }

    if (report.unsupportedItems !== undefined && report.unsupportedItems.length > 0) {
      sections.push('', 'Ej källbelagda uppgifter att ta bort eller verifiera:')
      for (const item of report.unsupportedItems) sections.push(`- ${item}`)
    }

    if (originalPrompt !== undefined && originalPrompt.requiredSections.length > 0) {
      sections.push('', 'Obligatoriska sektioner:', ...originalPrompt.requiredSections.map(s => `- ${s}`))
    }

    sections.push('', 'Tidigare utkast som stoppades i gaten:', report.content)

    if (includeSource && sourceDoc !== undefined && sourceDoc.text.trim().length > 0) {
      sections.push('', 'Källtext (endast tillåten faktakälla):', sourceDoc.text)
    }

    const userPrompt = sections.join('\n')
    const systemPrompt = originalPrompt?.system ?? 'Du är en precis, källtrogen redigerare som enbart korrigerar dokumenterade valideringsfel.'
    const override = parseModelOverride(params.modelOverride)
    const temperature = readNum(params.temperature, 0.1)
    const maxTokens = readNum(params.maxTokens, 2048)
    const reasoningEffort = typeof params.reasoningEffort === 'string' && params.reasoningEffort !== 'inherit'
      ? params.reasoningEffort
      : undefined

    const response = await context.callLlm({
      ...(override.provider !== undefined ? { provider: override.provider } : {}),
      ...(override.model !== undefined ? { model: override.model } : {}),
      system: systemPrompt,
      prompt: userPrompt,
      temperature,
      maxTokens,
      ...(reasoningEffort !== undefined ? { reasoningEffort } : {}),
      onStream: update => context.emitStream(update),
    })

    const parsedJson = tryParseJson(response.text)

    return {
      status: 'success',
      outputs: {
        repaired: response.text,
        json: parsedJson,
      },
      trace: {
        inputs,
        composedPrompt: {
          system: systemPrompt,
          user: userPrompt,
        },
        rawModelResponse: response.text,
        ...(response.reasoning !== undefined && response.reasoning.length > 0 ? { reasoning: response.reasoning } : {}),
        parsedOutput: {
          repairedText: response.text,
          repairedErrors: report.errors,
          json: parsedJson,
        },
        tokenUsage: response.usage,
        modelUsed: { provider: response.provider, model: response.model },
        notes: [
          ...(response.notes ?? []),
          `Targeted repair executed for ${String(report.errors.length)} gate error(s).`,
        ],
        metrics: {
          selfRepairTriggered: true,
          selfRepairErrorCount: report.errors.length,
        },
      },
    }
  },
}
