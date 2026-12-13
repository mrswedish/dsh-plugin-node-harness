/**
 * Declarative DAG workflow execution engine with branch-aware `pass`/`fail`
 * routing and uncompressed Meta-Harness-compatible filesystem trace logging.
 *
 * Every run writes a full artifact directory under:
 * `<workspaceRoot>/.dsh-harness-runs/<workflow_slug>/<timestamp_run_id>/`
 * containing:
 * - `workflow.snapshot.json`
 * - `run_summary.json`
 * - `traces/<step>_<node_id>_<node_type>.json`
 */

import { randomBytes } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import type { NodeRegistry } from './registry.ts'
import type {
  LiveRunState,
  LoadedFolderFile,
  ModelRef,
  NodeEmbeddingRequest,
  NodeEmbeddingResponse,
  NodeExecutionContext,
  NodeLiveStream,
  NodeLlmRequest,
  NodeLlmResponse,
  NodeRunStatus,
  NodeTraceRecord,
  RunHistoryEntry,
  RunSummary,
  SubWorkflowRunOptions,
  TokenUsageSummary,
  WorkflowDocument,
  WorkflowEdgeInstance,
  WorkflowNodeInstance,
} from './types.ts'

/** Sanitize a string for safe filesystem directory and trace file naming. */
export function slugify(input: string): string {
  const clean = input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/gu, '')
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '')
  return clean.length > 0 ? clean.slice(0, 64) : 'workflow'
}

function formatRunTimestamp(date: Date): string {
  const pad = (n: number, len = 2): string => String(n).padStart(len, '0')
  return [
    String(date.getUTCFullYear()),
    pad(date.getUTCMonth() + 1),
    pad(date.getUTCDate()),
    '-',
    pad(date.getUTCHours()),
    pad(date.getUTCMinutes()),
    pad(date.getUTCSeconds()),
    'Z',
  ].join('')
}

/** Create a timestamp-prefixed, unique filesystem-safe run id. */
export function createRunId(now: Date = new Date()): string {
  const suffix = randomBytes(3).toString('hex')
  return `${formatRunTimestamp(now)}_${suffix}`
}

/**
 * Compute a deterministic topological execution order using Kahn's algorithm.
 * Breaks ties by node visual position (left-to-right, then top-to-bottom) so
 * traces follow natural reading order.
 */
export function topologicalOrder(
  nodes: readonly WorkflowNodeInstance[],
  edges: readonly WorkflowEdgeInstance[],
): WorkflowNodeInstance[] {
  const byId = new Map<string, WorkflowNodeInstance>()
  const inDegree = new Map<string, number>()
  const adjacency = new Map<string, string[]>()

  for (const node of nodes) {
    byId.set(node.id, node)
    inDegree.set(node.id, 0)
    adjacency.set(node.id, [])
  }

  for (const edge of edges) {
    if (!byId.has(edge.source) || !byId.has(edge.target)) continue
    adjacency.get(edge.source)?.push(edge.target)
    inDegree.set(edge.target, (inDegree.get(edge.target) ?? 0) + 1)
  }

  const compareNodes = (a: string, b: string): number => {
    const na = byId.get(a)
    const nb = byId.get(b)
    if (na === undefined || nb === undefined) return a.localeCompare(b)
    if (na.position.x !== nb.position.x) return na.position.x - nb.position.x
    if (na.position.y !== nb.position.y) return na.position.y - nb.position.y
    return na.id.localeCompare(nb.id)
  }

  const queue = [...inDegree.entries()]
    .filter(([, degree]) => degree === 0)
    .map(([id]) => id)
    .sort(compareNodes)

  const ordered: WorkflowNodeInstance[] = []
  while (queue.length > 0) {
    const nextId = queue.shift()
    if (nextId === undefined) break
    const node = byId.get(nextId)
    if (node !== undefined) ordered.push(node)
    for (const target of adjacency.get(nextId) ?? []) {
      const remaining = (inDegree.get(target) ?? 1) - 1
      inDegree.set(target, remaining)
      if (remaining === 0) {
        queue.push(target)
        queue.sort(compareNodes)
      }
    }
  }

  if (ordered.length !== nodes.length) {
    throw new Error('Workflow graph contains a cycle and cannot be executed as a DAG.')
  }
  return ordered
}

/** Host runtime hooks supplied to {@link WorkflowEngine.execute}. */
export interface WorkflowRunHooks {
  readonly workspaceRoot: string
  readonly activeModel: ModelRef
  readonly signal: AbortSignal
  readonly callLlm: (request: NodeLlmRequest) => Promise<NodeLlmResponse>
  readonly callEmbedding?: (request: NodeEmbeddingRequest) => Promise<NodeEmbeddingResponse>
  readonly readWorkspaceFile: (relativePath: string) => Promise<{ readonly absolutePath: string; readonly content: string }>
  readonly readWorkspaceDocument?: (relativePath: string) => Promise<{
    readonly absolutePath: string
    readonly text: string
    readonly format: string
    readonly notes: readonly string[]
  }>
  readonly readWorkspaceFolder?: (
    relativeDir: string,
    options?: { readonly recursive?: boolean; readonly maxFiles?: number },
  ) => Promise<{
    readonly absoluteDir: string
    readonly files: readonly LoadedFolderFile[]
    readonly skippedCount: number
  }>
  readonly writeWorkspaceFile: (relativePath: string, content: string) => Promise<{ readonly absolutePath: string; readonly bytes: number }>
  readonly listRecentRuns?: (workflowSlug?: string, limit?: number) => Promise<readonly RunHistoryEntry[]>
  readonly loadRunTrace?: (workflowSlug: string, runId: string) => Promise<LiveRunState>
  readonly loadWorkflow?: (idOrPath: string) => Promise<WorkflowDocument>
  readonly activeWorkflowStack?: readonly string[]
  readonly onUpdate?: (state: LiveRunState) => void
  readonly runId?: string
}

const MAX_SUBWORKFLOW_DEPTH = 3

function injectInputIntoWorkflow(
  workflow: WorkflowDocument,
  options?: SubWorkflowRunOptions,
): WorkflowDocument {
  if (
    options === undefined
    || (options.inputText === undefined && options.inputMetadata === undefined && options.embeddingModelOverride === undefined)
  ) {
    return workflow
  }
  const primaryInput = workflow.nodes.find(n => n.type === 'input.document')
  return {
    ...workflow,
    nodes: workflow.nodes.map((node) => {
      if (primaryInput !== undefined && node.id === primaryInput.id) {
        return {
          ...node,
          params: {
            ...node.params,
            ...(options.inputText !== undefined ? { sourceMode: 'inline', text: options.inputText } : {}),
            ...(options.inputMetadata !== undefined ? { __injectedMetadata: options.inputMetadata } : {}),
          },
        }
      }
      if (
        options.embeddingModelOverride !== undefined
        && options.embeddingModelOverride.trim().length > 0
        && (node.type === 'context.embedding_retriever' || node.type === 'model.embedding_classifier')
      ) {
        return {
          ...node,
          params: {
            ...node.params,
            embeddingModel: options.embeddingModelOverride.trim(),
          },
        }
      }
      return node
    }),
  }
}

/** Executes declarative workflow graphs and persists uncompressed run traces to disk. */
export class WorkflowEngine {
  constructor(private readonly registry: NodeRegistry) {}

  /**
   * Execute a workflow end-to-end, emitting live state snapshots and persisting
   * `workflow.snapshot.json`, per-node `traces/*.json`, and `run_summary.json`.
   * @param workflow - complete workflow document to run.
   * @param hooks - workspace, LLM, cancellation, and live-status callbacks.
   * @returns settled live run state including summary and all node traces.
   */
  async execute(workflow: WorkflowDocument, hooks: WorkflowRunHooks): Promise<LiveRunState> {
    const startedDate = new Date()
    const startedAt = startedDate.toISOString()
    const startMs = Date.now()
    const workflowSlug = slugify(workflow.id || workflow.manifest.name)
    const runId = hooks.runId ?? createRunId(startedDate)
    const absRunDir = join(hooks.workspaceRoot, '.dsh-harness-runs', workflowSlug, runId)
    const absTracesDir = join(absRunDir, 'traces')
    const relRunDir = relative(hooks.workspaceRoot, absRunDir).split('\\').join('/')

    await mkdir(absTracesDir, { recursive: true })

    // Persist exact workflow snapshot + active model before execution starts.
    await writeFile(
      join(absRunDir, 'workflow.snapshot.json'),
      `${JSON.stringify({
        runId,
        startedAt,
        workflowSlug,
        activeModel: hooks.activeModel,
        workflow,
      }, null, 2)}\n`,
      'utf8',
    )

    const nodeStatuses: Record<string, NodeRunStatus> = {}
    const nodeDurationsMs: Record<string, number> = {}
    const liveStreamsByNodeId: Record<string, NodeLiveStream> = {}
    const tracesByNodeId: Record<string, NodeTraceRecord> = {}
    for (const node of workflow.nodes) {
      nodeStatuses[node.id] = 'idle'
    }

    const emit = (
      status: LiveRunState['status'],
      extra?: { summary?: RunSummary; completedAt?: string; error?: string },
    ): LiveRunState => {
      const snapshot: LiveRunState = {
        runId,
        workflowId: workflow.id,
        workflowSlug,
        status,
        startedAt,
        ...(extra?.completedAt !== undefined ? { completedAt: extra.completedAt } : {}),
        totalDurationMs: Date.now() - startMs,
        activeModel: hooks.activeModel,
        runDir: relRunDir,
        nodeStatuses: { ...nodeStatuses },
        nodeDurationsMs: { ...nodeDurationsMs },
        liveStreamsByNodeId: { ...liveStreamsByNodeId },
        tracesByNodeId: { ...tracesByNodeId },
        ...(extra?.summary !== undefined ? { summary: extra.summary } : {}),
        ...(extra?.error !== undefined ? { error: extra.error } : {}),
      }
      hooks.onUpdate?.(snapshot)
      return snapshot
    }

    emit('running')

    const incomingEdgesByNode = new Map<string, WorkflowEdgeInstance[]>()
    for (const node of workflow.nodes) incomingEdgesByNode.set(node.id, [])
    for (const edge of workflow.edges) {
      incomingEdgesByNode.get(edge.target)?.push(edge)
    }

    const nodeOutputs = new Map<string, Readonly<Record<string, unknown>>>()
    let totalInputTokens = 0
    let totalOutputTokens = 0
    let totalTokens = 0
    const savedFiles: string[] = []
    const failedNodes: string[] = []
    const aggregatedMetrics: Record<string, number | boolean | string> = {}
    let hasEvalMetrics = false
    let finalOutput: unknown
    let runError: string | undefined

    let ordered: WorkflowNodeInstance[]
    try {
      ordered = topologicalOrder(workflow.nodes, workflow.edges)
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      const completedAt = new Date().toISOString()
      const summary: RunSummary = {
        runId,
        workflowId: workflow.id,
        workflowName: workflow.manifest.name,
        workflowSlug,
        status: 'fail',
        startedAt,
        completedAt,
        totalDurationMs: Date.now() - startMs,
        activeModel: hooks.activeModel,
        tokenUsage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
        runDir: relRunDir,
        savedFiles: [],
        failedNodes: [],
        error: message,
      }
      await writeFile(join(absRunDir, 'run_summary.json'), `${JSON.stringify(summary, null, 2)}\n`, 'utf8')
      return emit('fail', { summary, completedAt, error: message })
    }

    let stepIndex = 0
    for (const node of ordered) {
      if (hooks.signal.aborted) {
        const completedAt = new Date().toISOString()
        const summary: RunSummary = {
          runId,
          workflowId: workflow.id,
          workflowName: workflow.manifest.name,
          workflowSlug,
          status: 'cancelled',
          startedAt,
          completedAt,
          totalDurationMs: Date.now() - startMs,
          activeModel: hooks.activeModel,
          tokenUsage: { inputTokens: totalInputTokens, outputTokens: totalOutputTokens, totalTokens },
          runDir: relRunDir,
          ...(finalOutput !== undefined ? { finalOutput } : {}),
          savedFiles,
          failedNodes,
          error: 'Workflow run was cancelled.',
        }
        await writeFile(join(absRunDir, 'run_summary.json'), `${JSON.stringify(summary, null, 2)}\n`, 'utf8')
        return emit('cancelled', {
          summary,
          completedAt,
          ...(summary.error !== undefined ? { error: summary.error } : {}),
        })
      }

      stepIndex += 1
      const definition = this.registry.get(node.type)
      const incoming = incomingEdgesByNode.get(node.id) ?? []

      // Determine whether this node is activated by its incoming edges.
      // Source nodes (0 incoming edges) always activate. Nodes with incoming
      // edges activate only when at least one upstream port actually emitted a value.
      const resolvedInputs: Record<string, unknown> = {}
      let activatedEdges = 0
      for (const edge of incoming) {
        const upstreamOutputs = nodeOutputs.get(edge.source)
        if (upstreamOutputs !== undefined && Object.prototype.hasOwnProperty.call(upstreamOutputs, edge.sourceHandle)) {
          resolvedInputs[edge.targetHandle] = upstreamOutputs[edge.sourceHandle]
          activatedEdges += 1
        }
      }

      const nodeStartMs = Date.now()
      const nodeStartedAt = new Date(nodeStartMs).toISOString()

      // Check whether any wired `required: true` input port (e.g. `llm.self_repair`'s
      // `validation` port wired to an upstream Gate's `fail` port) was left inactive
      // because its upstream conditional branch did not fire.
      const missingWiredRequiredPorts = definition === undefined
        ? []
        : definition.inputs
            .filter(port => port.required === true)
            .filter(port => incoming.some(edge => edge.targetHandle === port.id))
            .filter(port => !Object.prototype.hasOwnProperty.call(resolvedInputs, port.id))
            .map(port => port.id)

      if ((incoming.length > 0 && activatedEdges === 0) || missingWiredRequiredPorts.length > 0) {
        const skipReason = missingWiredRequiredPorts.length > 0
          ? `Skipped because required input port(s) [${missingWiredRequiredPorts.join(', ')}] were not activated by upstream branch.`
          : 'Skipped because no upstream branch activated its incoming ports.'
        const skippedRecord: NodeTraceRecord = {
          step: stepIndex,
          nodeId: node.id,
          nodeType: node.type,
          nodeTitle: node.label ?? definition?.title ?? node.type,
          status: 'skipped',
          startedAt: nodeStartedAt,
          completedAt: nodeStartedAt,
          durationMs: 0,
          params: node.params,
          inputs: {},
          parsedOutput: null,
          activeOutputPorts: [],
          validationErrors: [],
          notes: [skipReason],
        }
        nodeStatuses[node.id] = 'skipped'
        nodeDurationsMs[node.id] = 0
        tracesByNodeId[node.id] = skippedRecord
        await this.writeTraceFile(absTracesDir, skippedRecord)
        emit('running')
        continue
      }

      if (definition === undefined) {
        const errMsg = `Unknown node type "${node.type}".`
        failedNodes.push(node.id)
        runError = errMsg
        const failRecord: NodeTraceRecord = {
          step: stepIndex,
          nodeId: node.id,
          nodeType: node.type,
          nodeTitle: node.label ?? node.type,
          status: 'fail',
          startedAt: nodeStartedAt,
          completedAt: new Date().toISOString(),
          durationMs: Date.now() - nodeStartMs,
          params: node.params,
          inputs: resolvedInputs,
          parsedOutput: null,
          activeOutputPorts: [],
          validationErrors: [errMsg],
          error: errMsg,
        }
        nodeStatuses[node.id] = 'fail'
        nodeDurationsMs[node.id] = failRecord.durationMs
        tracesByNodeId[node.id] = failRecord
        await this.writeTraceFile(absTracesDir, failRecord)
        emit('running')
        continue
      }

      nodeStatuses[node.id] = 'running'
      emit('running')

      const activeWorkflowStack = [...(hooks.activeWorkflowStack ?? []), workflowSlug]

      const context: NodeExecutionContext = {
        workspaceRoot: hooks.workspaceRoot,
        runId,
        workflowSlug,
        activeModel: hooks.activeModel,
        signal: hooks.signal,
        activeWorkflowStack,
        emitStream: (update) => {
          liveStreamsByNodeId[node.id] = update
          nodeDurationsMs[node.id] = update.elapsedMs
          emit('running')
        },
        callLlm: hooks.callLlm,
        ...(hooks.callEmbedding !== undefined ? { callEmbedding: hooks.callEmbedding } : {}),
        readWorkspaceFile: hooks.readWorkspaceFile,
        ...(hooks.readWorkspaceDocument !== undefined ? { readWorkspaceDocument: hooks.readWorkspaceDocument } : {}),
        ...(hooks.readWorkspaceFolder !== undefined ? { readWorkspaceFolder: hooks.readWorkspaceFolder } : {}),
        writeWorkspaceFile: hooks.writeWorkspaceFile,
        ...(hooks.listRecentRuns !== undefined ? { listRecentRuns: hooks.listRecentRuns } : {}),
        ...(hooks.loadRunTrace !== undefined ? { loadRunTrace: hooks.loadRunTrace } : {}),
        ...(hooks.loadWorkflow !== undefined ? { loadWorkflow: hooks.loadWorkflow } : {}),
        runSubWorkflow: async (subWorkflow, subOptions) => {
          const subSlug = slugify(subWorkflow.id || subWorkflow.manifest.name)
          if (activeWorkflowStack.includes(subSlug)) {
            throw new Error(
              `Recursion guard blocked self-referential workflow "${subSlug}" (active stack: ${activeWorkflowStack.join(' -> ')}).`,
            )
          }
          if (activeWorkflowStack.length >= MAX_SUBWORKFLOW_DEPTH) {
            throw new Error(
              `Recursion guard blocked nested workflow "${subSlug}": max nesting depth (${String(MAX_SUBWORKFLOW_DEPTH)}) exceeded.`,
            )
          }
          if (subWorkflow.nodes.some(subNode => (
            subNode.type === 'eval.workflow_benchmark'
            || subNode.type === 'eval.pareto_compare'
            || subNode.type === 'flow.for_each_file'
          ))) {
            throw new Error(
              `Recursion guard blocked target workflow "${subSlug}" because it contains a benchmark/comparator/batch loop node.`,
            )
          }
          const prepared = injectInputIntoWorkflow(subWorkflow, subOptions)
          const subActiveModel = subOptions?.activeModelOverride ?? hooks.activeModel
          const subCallLlm = subOptions?.activeModelOverride !== undefined
            ? (req: NodeLlmRequest) => hooks.callLlm({
                ...req,
                provider: req.provider ?? subActiveModel.provider,
                model: req.model ?? subActiveModel.model,
              })
            : hooks.callLlm
          return this.execute(prepared, {
            workspaceRoot: hooks.workspaceRoot,
            activeModel: subActiveModel,
            signal: hooks.signal,
            callLlm: subCallLlm,
            ...(hooks.callEmbedding !== undefined ? { callEmbedding: hooks.callEmbedding } : {}),
            readWorkspaceFile: hooks.readWorkspaceFile,
            ...(hooks.readWorkspaceDocument !== undefined ? { readWorkspaceDocument: hooks.readWorkspaceDocument } : {}),
            ...(hooks.readWorkspaceFolder !== undefined ? { readWorkspaceFolder: hooks.readWorkspaceFolder } : {}),
            writeWorkspaceFile: hooks.writeWorkspaceFile,
            ...(hooks.listRecentRuns !== undefined ? { listRecentRuns: hooks.listRecentRuns } : {}),
            ...(hooks.loadRunTrace !== undefined ? { loadRunTrace: hooks.loadRunTrace } : {}),
            ...(hooks.loadWorkflow !== undefined ? { loadWorkflow: hooks.loadWorkflow } : {}),
            activeWorkflowStack,
            ...(subOptions?.runId !== undefined ? { runId: subOptions.runId } : {}),
          })
        },
      }

      try {
        const outcome = await definition.execute(resolvedInputs, node.params, context)
        const durationMs = Date.now() - nodeStartMs
        const completedAt = new Date().toISOString()
        const status: 'success' | 'fail' = outcome.status ?? 'success'

        nodeOutputs.set(node.id, outcome.outputs)
        nodeStatuses[node.id] = status
        nodeDurationsMs[node.id] = durationMs

        if (status === 'fail') {
          failedNodes.push(node.id)
        }
        if (outcome.trace.tokenUsage !== undefined) {
          totalInputTokens += outcome.trace.tokenUsage.inputTokens
          totalOutputTokens += outcome.trace.tokenUsage.outputTokens
          totalTokens += outcome.trace.tokenUsage.totalTokens
        }
        if (outcome.trace.savedFilePath !== undefined) {
          savedFiles.push(outcome.trace.savedFilePath)
        }
        if (outcome.trace.metrics !== undefined) {
          for (const [metricKey, metricVal] of Object.entries(outcome.trace.metrics)) {
            aggregatedMetrics[metricKey] = metricVal
          }
          if (definition.category === 'Eval & Meta-Harness') {
            hasEvalMetrics = true
          }
        }
        if (definition.category === 'Output') {
          const delivered = outcome.outputs.result ?? outcome.outputs.passthrough
          if (delivered !== undefined) finalOutput = delivered
        }

        const traceRecord: NodeTraceRecord = {
          step: stepIndex,
          nodeId: node.id,
          nodeType: node.type,
          nodeTitle: node.label ?? definition.title,
          status,
          startedAt: nodeStartedAt,
          completedAt,
          durationMs,
          params: node.params,
          inputs: outcome.trace.inputs,
          ...(outcome.trace.composedPrompt !== undefined ? { composedPrompt: outcome.trace.composedPrompt } : {}),
          ...(outcome.trace.rawModelResponse !== undefined ? { rawModelResponse: outcome.trace.rawModelResponse } : {}),
          ...(outcome.trace.reasoning !== undefined ? { reasoning: outcome.trace.reasoning } : {}),
          parsedOutput: outcome.trace.parsedOutput,
          activeOutputPorts: Object.keys(outcome.outputs),
          validationErrors: [...(outcome.trace.validationErrors ?? [])],
          ...(outcome.trace.tokenUsage !== undefined ? { tokenUsage: outcome.trace.tokenUsage } : {}),
          ...(outcome.trace.modelUsed !== undefined ? { modelUsed: outcome.trace.modelUsed } : {}),
          ...(outcome.trace.savedFilePath !== undefined ? { savedFilePath: outcome.trace.savedFilePath } : {}),
          ...(outcome.trace.notes !== undefined ? { notes: [...outcome.trace.notes] } : {}),
          ...(outcome.trace.metrics !== undefined ? { metrics: outcome.trace.metrics } : {}),
          ...(outcome.trace.preview !== undefined ? { preview: outcome.trace.preview } : {}),
        }
        tracesByNodeId[node.id] = traceRecord
        await this.writeTraceFile(absTracesDir, traceRecord)
        emit('running')
      } catch (error: unknown) {
        const durationMs = Date.now() - nodeStartMs
        const completedAt = new Date().toISOString()
        const message = error instanceof Error ? error.message : String(error)
        failedNodes.push(node.id)
        runError = message
        const traceRecord: NodeTraceRecord = {
          step: stepIndex,
          nodeId: node.id,
          nodeType: node.type,
          nodeTitle: node.label ?? definition.title,
          status: 'fail',
          startedAt: nodeStartedAt,
          completedAt,
          durationMs,
          params: node.params,
          inputs: resolvedInputs,
          parsedOutput: null,
          activeOutputPorts: [],
          validationErrors: [message],
          error: message,
        }
        nodeStatuses[node.id] = 'fail'
        nodeDurationsMs[node.id] = durationMs
        tracesByNodeId[node.id] = traceRecord
        await this.writeTraceFile(absTracesDir, traceRecord)
        emit('running')
      }
    }

    const completedAt = new Date().toISOString()
    const finalStatus: RunSummary['status'] = failedNodes.length > 0 || runError !== undefined ? 'fail' : 'success'
    const tokenUsage: TokenUsageSummary = {
      inputTokens: totalInputTokens,
      outputTokens: totalOutputTokens,
      totalTokens,
    }
    const hasAnyMetrics = Object.keys(aggregatedMetrics).length > 0
    const summary: RunSummary = {
      runId,
      workflowId: workflow.id,
      workflowName: workflow.manifest.name,
      workflowSlug,
      status: finalStatus,
      startedAt,
      completedAt,
      totalDurationMs: Date.now() - startMs,
      activeModel: hooks.activeModel,
      tokenUsage,
      runDir: relRunDir,
      ...(finalOutput !== undefined ? { finalOutput } : {}),
      savedFiles,
      failedNodes,
      ...(hasAnyMetrics ? { metrics: aggregatedMetrics } : {}),
      ...(runError !== undefined ? { error: runError } : {}),
    }

    if (hasEvalMetrics || hasAnyMetrics) {
      await writeFile(
        join(absRunDir, 'eval_metrics.json'),
        `${JSON.stringify({
          runId,
          workflowId: workflow.id,
          workflowSlug,
          status: finalStatus,
          activeModel: hooks.activeModel,
          totalDurationMs: summary.totalDurationMs,
          tokenUsage,
          metrics: aggregatedMetrics,
        }, null, 2)}\n`,
        'utf8',
      )
    }

    await writeFile(join(absRunDir, 'run_summary.json'), `${JSON.stringify(summary, null, 2)}\n`, 'utf8')
    return emit(finalStatus, {
      summary,
      completedAt,
      ...(runError !== undefined ? { error: runError } : {}),
    })
  }

  private async writeTraceFile(tracesDir: string, record: NodeTraceRecord): Promise<void> {
    const stepPrefix = String(record.step).padStart(2, '0')
    const safeNodeId = slugify(record.nodeId)
    const safeNodeType = slugify(record.nodeType)
    const fileName = `${stepPrefix}_${safeNodeId}_${safeNodeType}.json`
    await writeFile(join(tracesDir, fileName), `${JSON.stringify(record, null, 2)}\n`, 'utf8')
  }
}
