/**
 * Meta-Harness Learning Node 2 — `Meta-Harness: Failure Analyzer & Prompt Proposer`.
 * Reads recent run summaries and raw traces from `.dsh-harness-runs/`, identifies
 * recurring gate/grounding/schema failure patterns, and proposes concrete prompt
 * or rule improvements (optionally saving a non-destructive Markdown proposal
 * report to workspace for human review or A/B testing).
 */

import type { NodeDefinition } from '../types.ts'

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

/** Meta-Harness trace analyzer and prompt/rule optimizer node. */
export const metaTraceAnalyzerNode: NodeDefinition = {
  type: 'meta.trace_analyzer',
  category: 'Eval & Meta-Harness',
  title: 'Meta: Trace Analyzer & Proposer',
  description: 'Reads recent .dsh-harness-runs/ logs, diagnoses recurring gate or grounding failures, and proposes concrete prompt/gate improvements without blindly overwriting workflows.',
  inputs: [
    { id: 'focusNotes', label: 'Focus Goal', type: 'TEXT', description: 'Optional optimization objective (e.g. reduce latency or improve grounding).' },
    { id: 'failedTraces', label: 'Failed Traces', type: 'JSON', description: 'Optional failedTraces output from Eval: Workflow Multi-Trial Benchmark.' },
  ],
  outputs: [
    { id: 'proposal', label: 'Proposal (MD)', type: 'TEXT', description: 'Structured diagnosis and concrete prompt/rule improvement proposal.' },
    { id: 'analysis', label: 'Run Stats JSON', type: 'JSON', description: 'Structured aggregate stats from inspected historical runs.' },
    { id: 'metrics', label: 'Metrics', type: 'METRICS', description: 'Historical pass rate and analyzed run count.' },
  ],
  widgets: [
    {
      key: 'targetWorkflowSlug',
      label: 'Workflow slug to analyze (blank = current)',
      type: 'text',
      defaultValue: '',
      placeholder: 'transparent-meeting-summarizer',
    },
    {
      key: 'maxRuns',
      label: 'Recent runs to inspect',
      type: 'number',
      defaultValue: 5,
      min: 1,
      max: 25,
      step: 1,
    },
    {
      key: 'modelOverride',
      label: 'Optimizer model override',
      type: 'model',
      defaultValue: '',
      placeholder: 'Inherit active DSH model',
    },
    {
      key: 'saveProposalPath',
      label: 'Save proposal file (optional)',
      type: 'save-file',
      defaultValue: 'output/meta-harness-proposal.md',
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
    const slug = readStr(params, 'targetWorkflowSlug', '').trim() || context.workflowSlug
    const maxRuns = Math.max(1, Math.round(readNum(params, 'maxRuns', 5)))
    const savePath = readStr(params, 'saveProposalPath', '').trim()
    const focusGoal = typeof inputs.focusNotes === 'string' && inputs.focusNotes.trim().length > 0
      ? inputs.focusNotes.trim()
      : 'Förbättra pass-rate, källtrohet (grounding) och formatstabilitet samt minska onödig latens/token-åtgång.'

    const incomingFailedTraces = Array.isArray(inputs.failedTraces)
      ? inputs.failedTraces.filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
      : []

    const recent = context.listRecentRuns !== undefined && incomingFailedTraces.length === 0
      ? (await context.listRecentRuns(slug, maxRuns)).filter(item => item.runId !== context.runId).slice(0, maxRuns)
      : []

    const digests: Record<string, unknown>[] = []
    let passCount = 0
    const allErrors: string[] = []

    if (incomingFailedTraces.length > 0) {
      for (const ft of incomingFailedTraces.slice(0, maxRuns)) {
        const ftSlug = typeof ft.workflowSlug === 'string' ? ft.workflowSlug : slug
        const ftRunId = typeof ft.runId === 'string' ? ft.runId : ''
        const ftFailedFields = Array.isArray(ft.failedFields)
          ? ft.failedFields.filter((f): f is string => typeof f === 'string')
          : []
        if (ftFailedFields.length > 0) {
          const caseLabel = typeof ft.caseId === 'string' && ft.caseId.length > 0 ? ft.caseId : ftRunId
          allErrors.push(`Failed fields on ${caseLabel}: ${ftFailedFields.join(', ')}`)
        }
        if (typeof ft.error === 'string' && ft.error.length > 0) {
          allErrors.push(ft.error)
        }
        let nodeErrors: { nodeId: string; errors: readonly string[]; durationMs: number; metrics?: unknown }[] = []
        if (context.loadRunTrace !== undefined && ftRunId.length > 0) {
          try {
            const full = await context.loadRunTrace(ftSlug, ftRunId)
            nodeErrors = Object.values(full.tracesByNodeId).map(trace => ({
              nodeId: trace.nodeId,
              errors: trace.validationErrors,
              durationMs: trace.durationMs,
              ...(trace.metrics !== undefined ? { metrics: trace.metrics } : {}),
            }))
            for (const tr of Object.values(full.tracesByNodeId)) {
              allErrors.push(...tr.validationErrors)
            }
          } catch {
            // Skip unreadable trace folders cleanly.
          }
        }
        digests.push({
          caseId: ft.caseId,
          trial: ft.trial,
          runId: ftRunId,
          runDir: ft.runDir,
          status: 'fail',
          failedFields: ftFailedFields,
          actualOutput: ft.actualOutput,
          nodes: nodeErrors,
        })
      }
    }

    for (const entry of recent) {
      if (entry.status === 'success') passCount += 1
      let nodeErrors: { nodeId: string; errors: readonly string[]; durationMs: number; metrics?: unknown }[] = []
      if (context.loadRunTrace !== undefined) {
        try {
          const full = await context.loadRunTrace(entry.workflowSlug, entry.runId)
          nodeErrors = Object.values(full.tracesByNodeId).map(trace => ({
            nodeId: trace.nodeId,
            errors: trace.validationErrors,
            durationMs: trace.durationMs,
            ...(trace.metrics !== undefined ? { metrics: trace.metrics } : {}),
          }))
          for (const tr of Object.values(full.tracesByNodeId)) {
            allErrors.push(...tr.validationErrors)
          }
        } catch {
          // Skip unreadable trace folders cleanly.
        }
      }
      digests.push({
        runId: entry.runId,
        status: entry.status,
        durationMs: entry.totalDurationMs,
        model: `${entry.activeModel.provider}/${entry.activeModel.model}`,
        nodes: nodeErrors,
      })
    }

    const totalAnalyzed = digests.length
    const passRate = totalAnalyzed > 0 ? Number((passCount / totalAnalyzed).toFixed(4)) : 1
    const stats = {
      workflowSlug: slug,
      analyzedRuns: totalAnalyzed,
      passCount,
      failCount: totalAnalyzed - passCount,
      passRate,
      observedErrors: allErrors.slice(0, 20),
      runs: digests,
    }

    const systemPrompt = 'Du är en Meta-Harness-optimerare. Analysera råa körningsspår och föreslå konkreta, mätbara förbättringar av prompter, gate-regler och modellparametrar. Hitta aldrig på loggdata som saknas.'
    const userPrompt = [
      `Mål för optimering:\n${focusGoal}`,
      '',
      `Inspekterade körningar för "${slug}" (${String(totalAnalyzed)} st):`,
      JSON.stringify(stats, null, 2),
      '',
      'Leverera en tydlig svensk Markdown-rapport med rubrikerna:',
      '## Diagnos av felmönster & flaskhalsar',
      '## Konkreta ändringsförslag (Prompt / Gates / Modellparametrar)',
      '## Rekommenderat A/B-test',
    ].join('\n')

    const override = parseModelOverride(params.modelOverride)
    const reasoningEffort = typeof params.reasoningEffort === 'string' && params.reasoningEffort !== 'inherit'
      ? params.reasoningEffort
      : undefined

    const response = await context.callLlm({
      ...(override.provider !== undefined ? { provider: override.provider } : {}),
      ...(override.model !== undefined ? { model: override.model } : {}),
      system: systemPrompt,
      prompt: userPrompt,
      temperature: 0.2,
      maxTokens: 2048,
      ...(reasoningEffort !== undefined ? { reasoningEffort } : {}),
      onStream: update => context.emitStream(update),
    })

    let savedFilePath: string | undefined
    if (savePath.length > 0) {
      await context.writeWorkspaceFile(savePath, `${response.text.trimEnd()}\n`)
      savedFilePath = savePath
    }

    const metrics = {
      metaAnalyzedRuns: totalAnalyzed,
      metaHistoricalPassRate: passRate,
      metaObservedErrorCount: allErrors.length,
    }

    return {
      status: 'success',
      outputs: {
        proposal: response.text,
        analysis: stats,
        metrics,
      },
      trace: {
        inputs,
        composedPrompt: { system: systemPrompt, user: userPrompt },
        rawModelResponse: response.text,
        ...(response.reasoning !== undefined ? { reasoning: response.reasoning } : {}),
        parsedOutput: { stats, proposal: response.text },
        tokenUsage: response.usage,
        modelUsed: { provider: response.provider, model: response.model },
        ...(savedFilePath !== undefined ? { savedFilePath } : {}),
        notes: [
          ...(response.notes ?? []),
          `Analyzed ${String(totalAnalyzed)} historical/failed run(s) for "${slug}" (passRate=${String(Math.round(passRate * 100))}%).`,
        ],
        metrics,
        preview: {
          kind: 'markdown',
          title: `Meta-Harness Proposal (${slug})`,
          content: response.text,
        },
      },
    }
  },
}
