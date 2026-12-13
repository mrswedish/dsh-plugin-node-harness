/**
 * Batch Folder Execution Node — `Flow: For-Each File`.
 * Takes the `files` JSON array emitted by `input.document` (in folder or file
 * mode) and executes any saved `.dsh-workflows/*.json` sub-workflow once per
 * file, collecting per-file outputs, extracted structured fields, latency, and
 * token usage into a Markdown report, an RFC-4180 CSV table, and a JSON array.
 */

import { slugify } from '../engine.ts'
import { workflowDocumentSchema } from '../protocol.ts'
import type { LiveRunState, LoadedFolderFile, NodeDefinition, WorkflowDocument } from '../types.ts'

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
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

function readBool(params: Readonly<Record<string, unknown>>, key: string, fallback: boolean): boolean {
  const value = params[key]
  return typeof value === 'boolean' ? value : fallback
}

function normalizeFileList(raw: unknown): LoadedFolderFile[] {
  if (!Array.isArray(raw)) return []
  const items: LoadedFolderFile[] = []
  for (let i = 0; i < raw.length; i += 1) {
    const entry: unknown = raw[i]
    if (!isPlainRecord(entry)) continue
    const text = typeof entry.text === 'string' ? entry.text : ''
    const filePath = typeof entry.filePath === 'string' && entry.filePath.trim().length > 0
      ? entry.filePath.trim()
      : `file_${String(i + 1)}.txt`
    const fileName = typeof entry.fileName === 'string' && entry.fileName.trim().length > 0
      ? entry.fileName.trim()
      : (filePath.split('/').pop() ?? filePath)
    items.push({
      filePath,
      fileName,
      ext: typeof entry.ext === 'string' ? entry.ext : '',
      format: typeof entry.format === 'string' ? entry.format : 'text',
      wordCount: typeof entry.wordCount === 'number' ? entry.wordCount : (text.trim().length > 0 ? text.trim().split(/\s+/u).length : 0),
      charCount: typeof entry.charCount === 'number' ? entry.charCount : text.length,
      text,
      notes: Array.isArray(entry.notes) ? entry.notes.filter((n): n is string => typeof n === 'string') : [],
    })
  }
  return items
}

function tryParseJsonObject(value: unknown): Record<string, unknown> | undefined {
  if (isPlainRecord(value)) return value
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (trimmed.length === 0) return undefined
  const fenced = /```(?:json)?\s*([\s\S]*?)```/iu.exec(trimmed)
  const candidate = fenced?.[1]?.trim() ?? trimmed
  const start = candidate.indexOf('{')
  const end = candidate.lastIndexOf('}')
  if (start < 0 || end <= start) return undefined
  try {
    const parsed: unknown = JSON.parse(candidate.slice(start, end + 1))
    return isPlainRecord(parsed) ? parsed : undefined
  } catch {
    return undefined
  }
}

function extractSubRunOutput(run: LiveRunState): { outputText: string; parsedFields: Record<string, unknown> | null } {
  const traces = Object.values(run.tracesByNodeId)
    .filter(t => t.status !== 'skipped')
    .sort((a, b) => b.step - a.step)

  for (const tr of traces) {
    if (tr.nodeType.startsWith('output.') || tr.nodeType === 'gate.schema_landing') {
      const parsed = tr.parsedOutput
      if (isPlainRecord(parsed)) {
        if (isPlainRecord(parsed.schemaData)) {
          return { outputText: JSON.stringify(parsed.schemaData), parsedFields: parsed.schemaData }
        }
        const contentStr = typeof parsed.content === 'string'
          ? parsed.content
          : typeof parsed.result === 'string'
            ? parsed.result
            : undefined
        if (contentStr !== undefined) {
          const obj = tryParseJsonObject(contentStr)
          return { outputText: contentStr, parsedFields: obj ?? null }
        }
      }
      const obj = tryParseJsonObject(parsed)
      if (obj !== undefined) {
        return { outputText: JSON.stringify(obj), parsedFields: obj }
      }
    }
  }

  const fallback = run.summary?.finalOutput
  if (typeof fallback === 'string') {
    return { outputText: fallback, parsedFields: tryParseJsonObject(fallback) ?? null }
  }
  if (fallback !== undefined) {
    const obj = isPlainRecord(fallback) ? fallback : null
    return { outputText: JSON.stringify(fallback), parsedFields: obj }
  }
  return { outputText: '', parsedFields: null }
}

function csvCell(value: unknown): string {
  const str = value === undefined || value === null
    ? ''
    : typeof value === 'string'
      ? value
      : typeof value === 'number' || typeof value === 'boolean'
        ? String(value)
        : JSON.stringify(value)
  if (/[",\r\n]/u.test(str)) {
    return `"${str.replaceAll('"', '""')}"`
  }
  return str
}

function mdCell(value: unknown, maxLen = 60): string {
  const raw = value === undefined || value === null
    ? '—'
    : typeof value === 'string'
      ? value
      : typeof value === 'number' || typeof value === 'boolean'
        ? String(value)
        : JSON.stringify(value)
  const singleLine = raw.replace(/\s+/gu, ' ').trim()
  const truncated = singleLine.length > maxLen ? `${singleLine.slice(0, maxLen - 1)}…` : singleLine
  return truncated.replaceAll('|', '\\|') || '—'
}

export interface ForEachFileResultRow {
  readonly filePath: string
  readonly fileName: string
  readonly format: string
  readonly status: 'success' | 'fail'
  readonly durationMs: number
  readonly totalTokens: number
  readonly runId: string
  readonly runDir: string
  readonly output: string
  readonly parsedFields: Readonly<Record<string, unknown>> | null
  readonly error?: string
}

/** Per-file batch loop executing a saved workflow graph independently for every file in a folder. */
export const forEachFileNode: NodeDefinition = {
  type: 'flow.for_each_file',
  category: 'Routing & Flow',
  title: 'Flow: For-Each File (Folder Batch)',
  description: 'Executes a saved workflow graph once per file from Input: Document Source (folder mode) and aggregates every file outcome into Markdown, CSV, and JSON.',
  inputs: [
    {
      id: 'files',
      label: 'Files List',
      type: 'JSON',
      required: true,
      description: 'Array of extracted files from Input: Text / Document Source (Files List port).',
    },
    {
      id: 'workflowOverride',
      label: 'Workflow Override',
      type: 'JSON',
      description: 'Optional dynamic workflow JSON object overriding targetWorkflowPath.',
    },
  ],
  outputs: [
    {
      id: 'report',
      label: 'Summary Report (MD)',
      type: 'TEXT',
      description: 'Markdown summary table across all processed files (ready for Rich Preview Viewer).',
    },
    {
      id: 'csv',
      label: 'CSV Table',
      type: 'TEXT',
      description: 'RFC-4180 CSV spreadsheet of every file result (connect to Output: File Saver as .csv).',
    },
    {
      id: 'results',
      label: 'Results JSON',
      type: 'JSON',
      description: 'Complete per-file execution array with runDir pointers and extracted fields.',
    },
    {
      id: 'failedFiles',
      label: 'Failed Files',
      type: 'JSON',
      description: 'Subset of files whose sub-workflow run failed (wire to Meta: Trace Analyzer or review).',
    },
    {
      id: 'metrics',
      label: 'Metrics',
      type: 'METRICS',
      description: 'Batch file count, passRate, totalTokens, and totalDurationMs.',
    },
  ],
  widgets: [
    {
      key: 'targetWorkflowPath',
      label: 'Per-file workflow (.dsh-workflows/*.json)',
      type: 'workflow',
      defaultValue: '.dsh-workflows/doc-classify-contrastive-baseline.json',
      placeholder: '.dsh-workflows/doc-classify-contrastive-baseline.json',
    },
    {
      key: 'maxFiles',
      label: 'Max files to process',
      type: 'number',
      defaultValue: 25,
      min: 1,
      max: 200,
      step: 1,
    },
    {
      key: 'continueOnError',
      label: 'Continue remaining files if one fails',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'extractFields',
      label: 'JSON columns to extract (comma-separated, blank = auto)',
      type: 'text',
      defaultValue: 'documentType, securityClass, retentionYears, archiveRequired',
      placeholder: 'documentType, securityClass, summary',
      advanced: true,
    },
    {
      key: 'saveCsvPath',
      label: 'Auto-save CSV to workspace path (optional)',
      type: 'save-file',
      defaultValue: '',
      placeholder: 'output/folder-batch-results.csv',
      advanced: true,
    },
  ],
  async execute(inputs, params, context) {
    if (context.runSubWorkflow === undefined) {
      throw new Error('WorkflowEngine sub-workflow execution hook is unavailable in this context.')
    }

    const allFiles = normalizeFileList(inputs.files)
    if (allFiles.length === 0) {
      throw new Error('Flow: For-Each File received an empty Files List. Set Input: Document Source to "Workspace folder (batch read)" and wire its Files List port here.')
    }

    const targetWorkflowPath = readStr(params, 'targetWorkflowPath', '.dsh-workflows/doc-classify-contrastive-baseline.json').trim()
    const maxFiles = Math.max(1, Math.min(200, Math.round(readNum(params, 'maxFiles', 25))))
    const continueOnError = readBool(params, 'continueOnError', true)
    const extractFieldsRaw = readStr(params, 'extractFields', '').trim()
    const saveCsvPath = readStr(params, 'saveCsvPath', '').trim()
    const notes: string[] = []

    // Resolve target workflow
    let targetWorkflow: WorkflowDocument
    if (inputs.workflowOverride !== undefined && inputs.workflowOverride !== null) {
      const parsed = typeof inputs.workflowOverride === 'string'
        ? JSON.parse(inputs.workflowOverride) as unknown
        : inputs.workflowOverride
      targetWorkflow = workflowDocumentSchema.parse(parsed)
      notes.push(`Using workflowOverride "${targetWorkflow.id}".`)
    } else {
      if (targetWorkflowPath.length === 0) {
        throw new Error('Flow: For-Each File requires targetWorkflowPath or workflowOverride.')
      }
      if (context.loadWorkflow !== undefined) {
        targetWorkflow = await context.loadWorkflow(targetWorkflowPath)
      } else {
        const loaded = await context.readWorkspaceFile(targetWorkflowPath)
        targetWorkflow = workflowDocumentSchema.parse(JSON.parse(loaded.content))
      }
      notes.push(`Loaded per-file workflow "${targetWorkflow.id}" from "${targetWorkflowPath}".`)
    }

    const targetSlug = slugify(targetWorkflow.id || targetWorkflow.manifest.name)
    const activeStack = context.activeWorkflowStack ?? [context.workflowSlug]
    if (activeStack.includes(targetSlug)) {
      throw new Error(`Recursion guard: target workflow "${targetSlug}" is already in the active stack [${activeStack.join(' -> ')}].`)
    }
    if (targetWorkflow.nodes.some(n => n.type === 'flow.for_each_file' || n.type === 'eval.workflow_benchmark')) {
      throw new Error(`Recursion guard: target workflow "${targetSlug}" contains a batch/benchmark loop node.`)
    }

    const filesToProcess = allFiles.slice(0, maxFiles)
    if (allFiles.length > maxFiles) {
      notes.push(`Capped batch from ${String(allFiles.length)} to maxFiles=${String(maxFiles)}.`)
    }

    const startedMs = Date.now()
    const rows: ForEachFileResultRow[] = []
    let totalTokens = 0

    for (let i = 0; i < filesToProcess.length; i += 1) {
      if (context.signal.aborted) {
        throw new Error('Folder batch run was cancelled.')
      }
      const file = filesToProcess[i]
      if (file === undefined) continue
      context.emitStream({
        phase: 'generating',
        elapsedMs: Date.now() - startedMs,
        reasoningChars: 0,
        responseChars: rows.length,
        reasoningText: '',
        responseText: `Processing file ${String(i + 1)}/${String(filesToProcess.length)}: ${file.filePath}`,
      })

      const fileStartMs = Date.now()
      try {
        const subRun = await context.runSubWorkflow(targetWorkflow, {
          runId: `${context.runId}_f${String(i + 1).padStart(3, '0')}`,
          inputText: file.text,
          inputMetadata: {
            currentPath: file.filePath,
            fileName: file.fileName,
            format: file.format,
            wordCount: file.wordCount,
          },
        })
        const extracted = extractSubRunOutput(subRun)
        const tokens = subRun.summary?.tokenUsage.totalTokens ?? 0
        totalTokens += tokens
        const ok = subRun.status === 'success'
        rows.push({
          filePath: file.filePath,
          fileName: file.fileName,
          format: file.format,
          status: ok ? 'success' : 'fail',
          durationMs: subRun.totalDurationMs,
          totalTokens: tokens,
          runId: subRun.runId,
          runDir: subRun.runDir,
          output: extracted.outputText,
          parsedFields: extracted.parsedFields,
          ...(subRun.error !== undefined ? { error: subRun.error } : {}),
        })
        if (!ok && !continueOnError) {
          notes.push(`Stopped early after failure on "${file.filePath}".`)
          break
        }
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : String(error)
        rows.push({
          filePath: file.filePath,
          fileName: file.fileName,
          format: file.format,
          status: 'fail',
          durationMs: Date.now() - fileStartMs,
          totalTokens: 0,
          runId: '',
          runDir: '',
          output: '',
          parsedFields: null,
          error: msg,
        })
        if (!continueOnError) {
          throw error
        }
      }
    }

    const totalDurationMs = Date.now() - startedMs
    const succeeded = rows.filter(r => r.status === 'success').length
    const failedRows = rows.filter(r => r.status === 'fail')
    const passRate = rows.length > 0 ? Number((succeeded / rows.length).toFixed(4)) : 0

    // Determine dynamic columns from requested extractFields (or auto-discover from parsedFields).
    const requestedFields = extractFieldsRaw.length > 0
      ? extractFieldsRaw.split(',').map(s => s.trim()).filter(Boolean)
      : []
    const discoveredFields: string[] = []
    for (const row of rows) {
      if (row.parsedFields === null) continue
      for (const key of Object.keys(row.parsedFields)) {
        if (!discoveredFields.includes(key)) discoveredFields.push(key)
      }
    }
    const hasRequestedMatch = requestedFields.length > 0 && rows.some((r) => {
      const fields = r.parsedFields
      return fields !== null && requestedFields.some(k => k in fields)
    })
    const fieldColumns = hasRequestedMatch ? requestedFields : discoveredFields.slice(0, 6)

    // Build RFC-4180 CSV
    const csvHeader = ['filePath', 'format', 'status', ...fieldColumns, 'durationMs', 'totalTokens', 'outputPreview', 'error']
    const csvLines = [
      csvHeader.map(csvCell).join(','),
      ...rows.map((r) => {
        const fieldVals = fieldColumns.map(col => r.parsedFields?.[col] ?? '')
        return [
          r.filePath,
          r.format,
          r.status,
          ...fieldVals,
          r.durationMs,
          r.totalTokens,
          r.output.replace(/\s+/gu, ' ').slice(0, 240),
          r.error ?? '',
        ].map(csvCell).join(',')
      }),
    ]
    const csv = `${csvLines.join('\n')}\n`

    let savedFilePath: string | undefined
    if (saveCsvPath.length > 0) {
      const written = await context.writeWorkspaceFile(saveCsvPath, csv)
      savedFilePath = saveCsvPath
      notes.push(`Saved CSV table (${String(written.bytes)} bytes) to ${written.absolutePath}`)
    }

    // Build Markdown Summary Report
    const mdHeaders = ['File', 'Format', 'Status', ...(fieldColumns.length > 0 ? fieldColumns : ['Output Preview']), 'Time', 'Tokens']
    const mdRows = rows.map((r) => {
      const statusBadge = r.status === 'success' ? '✅ OK' : '❌ FAIL'
      const dynamicCells = fieldColumns.length > 0
        ? fieldColumns.map(col => mdCell(r.parsedFields?.[col], 36))
        : [mdCell(r.error ?? r.output, 70)]
      return `| ${mdCell(r.filePath, 42)} | ${r.format} | ${statusBadge} | ${dynamicCells.join(' | ')} | ${String(r.durationMs)} ms | ${String(r.totalTokens)} |`
    })

    const report = [
      `# Folder Batch Report — ${targetWorkflow.manifest.name}`,
      '',
      `- **Files processed:** ${String(rows.length)} (${String(succeeded)} succeeded, ${String(failedRows.length)} failed · **${(passRate * 100).toFixed(1)}%** pass rate)`,
      `- **Total duration:** ${(totalDurationMs / 1000).toFixed(2)}s · **Total tokens:** ${String(totalTokens)}`,
      ...(savedFilePath !== undefined ? [`- **Saved CSV:** \`${savedFilePath}\``] : []),
      '',
      `| ${mdHeaders.join(' | ')} |`,
      `| ${mdHeaders.map(() => '---').join(' | ')} |`,
      ...mdRows,
    ].join('\n')

    const metrics = {
      totalFiles: rows.length,
      succeeded,
      failed: failedRows.length,
      passRate,
      totalTokens,
      totalDurationMs,
    }

    return {
      status: failedRows.length === rows.length ? 'fail' : 'success',
      outputs: {
        report,
        csv,
        results: rows,
        ...(failedRows.length > 0 ? { failedFiles: failedRows } : { failedFiles: [] }),
        metrics,
      },
      trace: {
        inputs: { fileCount: allFiles.length, targetWorkflowPath },
        parsedOutput: { metrics, fileCount: rows.length, fieldColumns, savedFilePath: savedFilePath ?? null },
        ...(savedFilePath !== undefined ? { savedFilePath } : {}),
        metrics,
        notes,
        preview: {
          kind: 'markdown',
          title: `Folder Batch (${String(succeeded)}/${String(rows.length)} OK)`,
          content: report,
        },
      },
    }
  },
}
