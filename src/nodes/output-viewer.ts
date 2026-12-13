/**
 * Node 5 — `Output: Result Viewer & File Saver`.
 * Renders the final workflow deliverable cleanly in the UI and optionally
 * writes it to a workspace-relative file (e.g. `output/motessammanfattning.md`).
 */

import type { NodeDefinition, ValidationReport } from '../types.ts'

function readString(params: Readonly<Record<string, unknown>>, key: string, fallback: string): string {
  const value = params[key]
  return typeof value === 'string' ? value : fallback
}

function readBoolean(params: Readonly<Record<string, unknown>>, key: string, fallback: boolean): boolean {
  const value = params[key]
  return typeof value === 'boolean' ? value : fallback
}

function isValidationReport(value: unknown): value is ValidationReport {
  return typeof value === 'object' && value !== null && 'passed' in value && 'errors' in value && Array.isArray(value.errors)
}

function formatValidationReport(report: ValidationReport): string {
  const lines = [
    `# Valideringsrapport (${report.passed ? 'GODKÄND' : 'STOPPAD'})`,
    '',
  ]
  if (report.errors.length > 0) {
    lines.push('## Fel')
    for (const error of report.errors) lines.push(`- ${error}`)
    lines.push('')
  }
  if (report.warnings.length > 0) {
    lines.push('## Varningar')
    for (const warning of report.warnings) lines.push(`- ${warning}`)
    lines.push('')
  }
  if (report.suggestions !== undefined && report.suggestions.length > 0) {
    lines.push('## Förslag')
    for (const suggestion of report.suggestions) lines.push(`- ${suggestion}`)
    lines.push('')
  }
  if (report.content.length > 0) {
    lines.push('## Innehåll före stopp')
    lines.push(report.content)
  }
  return lines.join('\n')
}

/** Terminal viewer and optional workspace file-saver node. */
export const outputResultViewerNode: NodeDefinition = {
  type: 'output.result_viewer',
  category: 'Output',
  title: 'Output: Result Viewer & File Saver',
  description: 'Displays the finished workflow output in the UI and optionally writes it to a file inside the active workspace.',
  inputs: [
    {
      id: 'content',
      label: 'Content',
      type: 'TEXT',
      description: 'Final Markdown or plain-text result.',
    },
    {
      id: 'validation',
      label: 'Validation / Fail',
      type: 'VALIDATION',
      description: 'Optional validation report (e.g. connected to a Gate fail port).',
    },
    {
      id: 'any',
      label: 'Any Data',
      type: 'ANY',
      description: 'Fallback input accepting any structured value.',
    },
  ],
  outputs: [
    {
      id: 'result',
      label: 'Delivered Output',
      type: 'TEXT',
      description: 'Final rendered text content.',
    },
  ],
  widgets: [
    {
      key: 'saveToFile',
      label: 'Save output to workspace file',
      type: 'boolean',
      defaultValue: false,
    },
    {
      key: 'outputPath',
      label: 'Output file path',
      type: 'save-file',
      defaultValue: 'output/motessammanfattning.md',
      placeholder: 'output/result.md (.md, .txt, .json, .csv, .html)',
      description: 'Workspace-relative file path when Save output is enabled.',
    },
    {
      key: 'includeMetadataHeader',
      label: 'Prepend run metadata frontmatter',
      type: 'boolean',
      defaultValue: false,
    },
  ],
  async execute(inputs, params, context) {
    let rendered = ''
    if (typeof inputs.content === 'string') {
      rendered = inputs.content
    } else if (isValidationReport(inputs.validation)) {
      rendered = formatValidationReport(inputs.validation)
    } else if (inputs.any !== undefined) {
      rendered = typeof inputs.any === 'string' ? inputs.any : JSON.stringify(inputs.any, null, 2)
    }

    const saveToFile = readBoolean(params, 'saveToFile', false)
    const outputPath = readString(params, 'outputPath', 'output/motessammanfattning.md').trim()
    const includeMetadataHeader = readBoolean(params, 'includeMetadataHeader', false)

    const finalContent = includeMetadataHeader
      ? [
          '---',
          `workflow: ${context.workflowSlug}`,
          `runId: ${context.runId}`,
          `model: ${context.activeModel.provider}/${context.activeModel.model}`,
          `generatedAt: ${new Date().toISOString()}`,
          '---',
          '',
          rendered,
        ].join('\n')
      : rendered

    let savedFilePath: string | undefined
    const notes: string[] = []

    if (saveToFile) {
      if (outputPath.length === 0) {
        throw new Error('Save output to file is enabled, but outputPath is empty.')
      }
      const written = await context.writeWorkspaceFile(outputPath, `${finalContent.trimEnd()}\n`)
      savedFilePath = outputPath
      notes.push(`Saved ${String(written.bytes)} bytes to ${written.absolutePath}`)
    }

    return {
      status: 'success',
      outputs: {
        result: finalContent,
      },
      trace: {
        inputs,
        parsedOutput: {
          content: finalContent,
          savedFilePath: savedFilePath ?? null,
          charCount: finalContent.length,
        },
        ...(savedFilePath !== undefined ? { savedFilePath } : {}),
        notes,
      },
    }
  },
}
