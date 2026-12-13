/**
 * Node 2 — `Context: Prompt & Structure Builder`.
 * Renders system and user prompt templates using explicit placeholders
 * (`{{source}}`, `{{guidelines}}`, `{{sections}}`, `{{metadata}}`, `{{extra}}`)
 * and forwards required structural expectations downstream to both LLM and Gate nodes.
 */

import type { DocumentPayload, NodeDefinition, PromptPayload } from '../types.ts'

function readStringParam(params: Readonly<Record<string, unknown>>, key: string, fallback: string): string {
  const value = params[key]
  return typeof value === 'string' ? value : fallback
}

function isDocumentPayload(value: unknown): value is DocumentPayload {
  return typeof value === 'object' && value !== null && 'text' in value && typeof value.text === 'string'
}

function parseList(raw: string): string[] {
  return raw
    .split(/[\n,;]+/u)
    .map(item => item.trim())
    .filter(item => item.length > 0)
}

function renderTemplate(template: string, variables: Readonly<Record<string, string>>): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/gu, (_match, key: string) => {
    const value = variables[key]
    return value ?? ''
  })
}

function formatMetadata(doc: DocumentPayload | undefined): string {
  if (doc === undefined) return 'No document metadata attached.'
  const parts = [
    `words=${String(doc.wordCount)}`,
    `chars=${String(doc.charCount)}`,
    `lines=${String(doc.lineCount)}`,
    `source=${doc.sourceFile ?? 'inline'}`,
    `timestamp=${doc.timestamp}`,
  ]
  if (doc.metadata !== undefined) {
    for (const [key, value] of Object.entries(doc.metadata)) {
      if (value === undefined || value === null) continue
      const formatted = typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
        ? String(value)
        : JSON.stringify(value)
      parts.push(`${key}=${formatted}`)
    }
  }
  return parts.join(', ')
}

/** Prompt composition node supporting template placeholders and required-section schemas. */
export const promptBuilderNode: NodeDefinition = {
  type: 'context.prompt_builder',
  category: 'Prompt & Context',
  title: 'Context: Prompt & Structure Builder',
  description: 'Builds system and user prompts with {{source}}, {{guidelines}}, {{sections}}, and {{metadata}} placeholders plus required output sections.',
  inputs: [
    {
      id: 'document',
      label: 'Document',
      type: 'DOCUMENT',
      description: 'Structured document payload from Input node.',
    },
    {
      id: 'source',
      label: 'Source Text',
      type: 'TEXT',
      description: 'Plain source text (used if Document input is unconnected).',
    },
    {
      id: 'extraContext',
      label: 'Extra Context',
      type: 'ANY',
      description: 'Optional extra context injected as {{extra}}.',
    },
  ],
  outputs: [
    {
      id: 'prompt',
      label: 'Prompt',
      type: 'PROMPT',
      description: 'Structured prompt object carrying system prompt, user prompt, required sections, and format.',
    },
    {
      id: 'text',
      label: 'Preview Text',
      type: 'TEXT',
      description: 'Human-readable combined prompt preview.',
    },
  ],
  widgets: [
    {
      key: 'systemPrompt',
      label: 'System prompt',
      type: 'textarea',
      defaultValue: 'Du är en noggrann och källtrogen assistent. Hitta aldrig på fakta som inte finns i källtexten.',
      rows: 4,
    },
    {
      key: 'userTemplate',
      label: 'User prompt template',
      type: 'textarea',
      defaultValue: 'Riktlinjer:\n{{guidelines}}\n\nObligatoriska rubriker (exakt stavning med ##):\n{{sections}}\n\nKällmaterial ({{metadata}}):\n{{source}}',
      rows: 6,
      placeholder: 'Use {{source}}, {{guidelines}}, {{sections}}, {{metadata}}, {{extra}}',
    },
    {
      key: 'guidelines',
      label: 'Guidelines ({{guidelines}})',
      type: 'textarea',
      defaultValue: 'Var koncis, saklig och följ exakt den efterfrågade strukturen.',
      rows: 3,
    },
    {
      key: 'requiredSections',
      label: 'Required sections / keys',
      type: 'textarea',
      defaultValue: '',
      rows: 3,
      placeholder: 'One heading per line (e.g. Syfte & Kontent)',
    },
    {
      key: 'outputFormat',
      label: 'Expected format',
      type: 'select',
      defaultValue: 'markdown',
      options: [
        { value: 'markdown', label: 'Markdown sections' },
        { value: 'json', label: 'JSON object' },
      ],
    },
  ],
  async execute(inputs, params) {
    const doc = isDocumentPayload(inputs.document) ? inputs.document : undefined
    const sourceText = doc?.text ?? (typeof inputs.source === 'string' ? inputs.source : '')
    const extraValue = inputs.extraContext
    const extraText = typeof extraValue === 'string'
      ? extraValue
      : extraValue === undefined
        ? ''
        : JSON.stringify(extraValue, null, 2)

    const systemTemplate = readStringParam(params, 'systemPrompt', '')
    const userTemplate = readStringParam(params, 'userTemplate', '{{source}}')
    const guidelines = readStringParam(params, 'guidelines', '')
    const requiredSections = parseList(readStringParam(params, 'requiredSections', ''))
    const outputFormat = readStringParam(params, 'outputFormat', 'markdown') === 'json' ? 'json' : 'markdown'

    const sectionsText = requiredSections.length > 0
      ? requiredSections.map(section => `- ${outputFormat === 'markdown' ? `## ${section}` : section}`).join('\n')
      : '(Inga obligatoriska sektioner angivna)'

    const variables: Record<string, string> = {
      source: sourceText,
      guidelines,
      sections: sectionsText,
      metadata: formatMetadata(doc),
      extra: extraText,
    }

    const system = renderTemplate(systemTemplate, variables).trim()
    const user = renderTemplate(userTemplate, variables).trim()

    const payload: PromptPayload = {
      system,
      user,
      requiredSections,
      outputFormat,
      variables,
    }

    const preview = system.length > 0 ? `[SYSTEM]\n${system}\n\n[USER]\n${user}` : user

    return {
      status: 'success',
      outputs: {
        prompt: payload,
        text: preview,
      },
      trace: {
        inputs,
        composedPrompt: {
          ...(system.length > 0 ? { system } : {}),
          user,
        },
        parsedOutput: payload,
      },
    }
  },
}
