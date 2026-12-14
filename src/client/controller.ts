/**
 * React-free Client controller and SnapshotStore for the Node Harness view.
 * Owns RPC calls over `ctx.connection.rpc`, live run polling while a run is
 * in flight, workflow CRUD/import/export, and canvas graph edits.
 */

import type { ConnectionHandle } from '@deepseek-ai/dsh-client-connection/client'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import { NODE_HARNESS_CHANNEL, NODE_HARNESS_ENDPOINTS, pickAvailableModel, workflowDocumentSchema } from '../protocol.ts'
import type {
  ExportStandaloneResult,
  LiveRunState,
  ModelCatalogOption,
  ModelRef,
  NodeDefinitionSummary,
  NodeHarnessBootstrap,
  RunHistoryEntry,
  WorkflowDocument,
  WorkflowEdgeInstance,
  WorkflowListEntry,
  WorkflowManifest,
  WorkflowNodeInstance,
  WorkspaceBrowseResult,
} from '../types.ts'

/** UI state rendered by the Node Harness canvas and Trace Inspector. */
export interface NodeHarnessState {
  phase: 'loading' | 'ready' | 'error'
  error: string | null
  notice: string | null
  workspaceRoot: string
  hostDefaultModel: ModelRef
  sessionActiveModel: ModelRef | null
  availableModels: readonly ModelCatalogOption[]
  nodeDefinitions: readonly NodeDefinitionSummary[]
  workflows: readonly WorkflowListEntry[]
  workflow: WorkflowDocument | null
  dirty: boolean
  saving: boolean
  selectedNodeId: string | null
  liveRun: LiveRunState | null
  compareRun: LiveRunState | null
  recentRuns: readonly RunHistoryEntry[]
  canUndo: boolean
  canRedo: boolean
}

const INITIAL_STATE: NodeHarnessState = {
  phase: 'loading',
  error: null,
  notice: null,
  workspaceRoot: '',
  hostDefaultModel: { provider: 'deepseek-official', model: 'deepseek-flash' },
  sessionActiveModel: null,
  availableModels: [],
  nodeDefinitions: [],
  workflows: [],
  workflow: null,
  dirty: false,
  saving: false,
  selectedNodeId: null,
  liveRun: null,
  compareRun: null,
  recentRuns: [],
  canUndo: false,
  canRedo: false,
}

/** Resolve the currently active model (filtering out stale/deleted models absent from `availableModels`). */
export function resolveEffectiveModel(
  state: Pick<NodeHarnessState, 'sessionActiveModel' | 'hostDefaultModel' | 'availableModels'>,
): ModelRef {
  return pickAvailableModel(
    [state.sessionActiveModel, state.hostDefaultModel],
    state.availableModels,
    state.hostDefaultModel,
  )
}

/** Check whether the active model matches the workflow's `optimizedForModel` target. */
export function isModelMismatch(active: ModelRef, optimizedForModel: string): boolean {
  const expected = optimizedForModel.trim().toLowerCase()
  if (expected.length === 0) return false
  const actualModel = active.model.trim().toLowerCase()
  const actualFull = `${active.provider}/${active.model}`.trim().toLowerCase()
  const actualDisplay = (active.displayName ?? '').trim().toLowerCase()
  return actualModel !== expected && actualFull !== expected && actualDisplay !== expected
}

/** Client-side state and RPC controller owned by the Node Harness browser plugin fiber. */
export class NodeHarnessController {
  readonly store: SnapshotStore<NodeHarnessState> = createSnapshotStore<NodeHarnessState>(INITIAL_STATE)

  private readonly abort = new AbortController()
  private pollTimer: ReturnType<typeof setTimeout> | undefined
  private noticeTimer: ReturnType<typeof setTimeout> | undefined
  private disposed = false
  private undoStack: WorkflowDocument[] = []
  private redoStack: WorkflowDocument[] = []
  private lastCoalesceKey = ''
  private lastCoalesceMs = 0

  constructor(
    private readonly connection: Pick<ConnectionHandle, 'rpc'>,
    private readonly readWorkspaceRoot: () => string | undefined,
  ) {}

  /** Update the active session model mirror from the browser's current Session projection. */
  setSessionActiveModel(model: ModelRef | null): void {
    const prev = this.store.getSnapshot().sessionActiveModel
    if (prev?.provider === model?.provider && prev?.model === model?.model && prev?.displayName === model?.displayName) {
      return
    }
    this.store.update((draft) => {
      draft.sessionActiveModel = model
    })
  }

  /** Fetch workspace metadata, node definitions, available models, and the default workflow. */
  async bootstrap(): Promise<void> {
    this.store.update((draft) => {
      draft.phase = 'loading'
      draft.error = null
    })
    try {
      const workspaceRoot = this.readWorkspaceRoot()
      const data = await this.rpcCall<NodeHarnessBootstrap>(
        NODE_HARNESS_ENDPOINTS.bootstrap,
        workspaceRoot !== undefined ? { workspaceRoot } : {},
      )
      if (this.disposed) return
      this.resetHistory()
      this.store.update((draft) => {
        draft.phase = 'ready'
        draft.error = null
        draft.workspaceRoot = data.workspaceRoot
        draft.hostDefaultModel = data.activeModel
        draft.availableModels = data.availableModels
        draft.nodeDefinitions = data.nodeDefinitions
        draft.workflows = data.workflows
        draft.workflow = data.defaultWorkflow
        draft.dirty = false
        draft.selectedNodeId = data.defaultWorkflow.nodes[0]?.id ?? null
        draft.compareRun = null
        draft.recentRuns = data.recentRuns
        draft.canUndo = false
        draft.canRedo = false
      })
    } catch (error: unknown) {
      if (this.disposed) return
      this.store.update((draft) => {
        draft.phase = 'error'
        draft.error = error instanceof Error ? error.message : String(error)
      })
    }
  }

  /** Load a workflow from `.dsh-workflows/` by id. */
  async loadWorkflow(id: string): Promise<void> {
    this.stopPolling()
    try {
      const workspaceRoot = this.store.getSnapshot().workspaceRoot || this.readWorkspaceRoot()
      const workflow = await this.rpcCall<WorkflowDocument>(NODE_HARNESS_ENDPOINTS.workflowsLoad, {
        id,
        ...(workspaceRoot ? { workspaceRoot } : {}),
      })
      if (this.disposed) return
      this.resetHistory()
      this.store.update((draft) => {
        draft.workflow = workflow
        draft.dirty = false
        draft.error = null
        draft.liveRun = null
        draft.compareRun = null
        draft.selectedNodeId = workflow.nodes[0]?.id ?? null
        draft.canUndo = false
        draft.canRedo = false
      })
    } catch (error: unknown) {
      this.setError(error)
    }
  }

  /** Persist the current workflow document to `.dsh-workflows/<id>.json`. */
  async saveWorkflow(override?: WorkflowDocument): Promise<void> {
    const current = override ?? this.store.getSnapshot().workflow
    if (current === null) return
    this.store.update((draft) => {
      draft.saving = true
      draft.error = null
    })
    try {
      const workspaceRoot = this.store.getSnapshot().workspaceRoot || this.readWorkspaceRoot()
      const result = await this.rpcCall<{ workflow: WorkflowDocument; workflows: WorkflowListEntry[] }>(
        NODE_HARNESS_ENDPOINTS.workflowsSave,
        {
          workflow: current,
          ...(workspaceRoot ? { workspaceRoot } : {}),
        },
      )
      if (this.disposed) return
      this.store.update((draft) => {
        draft.saving = false
        draft.workflow = result.workflow
        draft.workflows = result.workflows
        draft.dirty = false
      })
      this.flashNotice(`Saved .dsh-workflows/${result.workflow.id}.json`)
    } catch (error: unknown) {
      if (this.disposed) return
      this.store.update((draft) => {
        draft.saving = false
      })
      this.setError(error)
    }
  }

  /** Save a copy of the active workflow under a new name/id. */
  async saveWorkflowAs(newName: string): Promise<void> {
    const current = this.store.getSnapshot().workflow
    const trimmed = newName.trim()
    if (current === null || trimmed.length === 0) return
    const copy: WorkflowDocument = {
      ...current,
      id: trimmed,
      manifest: {
        ...current.manifest,
        name: trimmed,
        updatedAt: new Date().toISOString(),
      },
    }
    await this.saveWorkflow(copy)
  }

  /** Parse and load an imported JSON workflow file (and optionally mark dirty for saving). */
  importWorkflowJson(rawJson: string): void {
    try {
      const parsed = workflowDocumentSchema.parse(JSON.parse(rawJson))
      this.stopPolling()
      this.resetHistory()
      this.store.update((draft) => {
        draft.workflow = parsed
        draft.dirty = true
        draft.error = null
        draft.liveRun = null
        draft.compareRun = null
        draft.selectedNodeId = parsed.nodes[0]?.id ?? null
        draft.canUndo = false
        draft.canRedo = false
      })
      this.flashNotice(`Imported "${parsed.manifest.name}" — click Save to persist in .dsh-workflows/.`)
    } catch (error: unknown) {
      this.setError(error)
    }
  }

  /** Mutate the in-memory workflow graph, push an undo snapshot, and mark unsaved changes. */
  updateWorkflow(updater: (current: WorkflowDocument) => WorkflowDocument, coalesceKey?: string): void {
    const current = this.store.getSnapshot().workflow
    if (current === null) return
    const next = updater(current)
    if (next === current) return
    const now = Date.now()
    const shouldCoalesce = coalesceKey !== undefined
      && coalesceKey.length > 0
      && coalesceKey === this.lastCoalesceKey
      && now - this.lastCoalesceMs < 700
      && this.undoStack.length > 0
    if (!shouldCoalesce) {
      this.undoStack.push(current)
      if (this.undoStack.length > 30) this.undoStack.shift()
    }
    this.lastCoalesceKey = coalesceKey ?? ''
    this.lastCoalesceMs = now
    this.redoStack = []
    this.store.update((draft) => {
      draft.workflow = next
      draft.dirty = true
      draft.canUndo = this.undoStack.length > 0
      draft.canRedo = false
    })
  }

  /** Step backward to the previous workflow graph snapshot (Cmd+Z / Ctrl+Z). */
  undo(): void {
    const current = this.store.getSnapshot().workflow
    const previous = this.undoStack.pop()
    if (current === null || previous === undefined) return
    this.redoStack.push(current)
    this.lastCoalesceKey = ''
    this.store.update((draft) => {
      draft.workflow = previous
      draft.dirty = true
      draft.canUndo = this.undoStack.length > 0
      draft.canRedo = this.redoStack.length > 0
    })
  }

  /** Step forward to an undone workflow graph snapshot (Cmd+Shift+Z / Ctrl+Y). */
  redo(): void {
    const current = this.store.getSnapshot().workflow
    const next = this.redoStack.pop()
    if (current === null || next === undefined) return
    this.undoStack.push(current)
    this.lastCoalesceKey = ''
    this.store.update((draft) => {
      draft.workflow = next
      draft.dirty = true
      draft.canUndo = this.undoStack.length > 0
      draft.canRedo = this.redoStack.length > 0
    })
  }

  /** Update one node parameter value directly from an inline node widget. */
  updateNodeParam(nodeId: string, key: string, value: unknown): void {
    this.updateWorkflow(
      current => ({
        ...current,
        nodes: current.nodes.map(node => (
          node.id === nodeId
            ? { ...node, params: { ...node.params, [key]: value } }
            : node
        )),
      }),
      `param:${nodeId}:${key}`,
    )
  }

  /** Rename a node instance's custom display title on the canvas. */
  renameNode(nodeId: string, nextLabel: string): void {
    const trimmed = nextLabel.trim()
    this.updateWorkflow(current => ({
      ...current,
      nodes: current.nodes.map((node) => {
        if (node.id !== nodeId) return node
        if (trimmed.length === 0) {
          const { label: _removed, ...rest } = node
          return rest
        }
        return { ...node, label: trimmed }
      }),
    }))
  }

  /** Replace graph nodes after React Flow drag/move/remove updates. */
  setGraphNodesAndEdges(
    nodes: readonly WorkflowNodeInstance[],
    edges: readonly WorkflowEdgeInstance[],
  ): void {
    this.updateWorkflow(current => ({
      ...current,
      nodes,
      edges,
    }))
  }

  /** Update manifest metadata fields (name, description, targetModel, optimization notes). */
  updateManifest(manifest: WorkflowManifest): void {
    this.updateWorkflow(current => ({
      ...current,
      manifest: {
        ...manifest,
        updatedAt: new Date().toISOString(),
      },
    }))
  }

  /** Add a new node instance from a registered definition at the requested canvas coordinates. */
  addNode(type: string, position: { readonly x: number; readonly y: number }): void {
    const state = this.store.getSnapshot()
    const def = state.nodeDefinitions.find(item => item.type === type)
    if (def === undefined || state.workflow === null) return

    const baseId = type.replace(/[^a-z0-9]+/giu, '_')
    let counter = 1
    let id = `${baseId}_${String(counter)}`
    while (state.workflow.nodes.some(node => node.id === id)) {
      counter += 1
      id = `${baseId}_${String(counter)}`
    }

    const defaultParams: Record<string, unknown> = {}
    for (const widget of def.widgets) {
      defaultParams[widget.key] = widget.defaultValue
    }

    const instance: WorkflowNodeInstance = {
      id,
      type: def.type,
      label: def.title,
      position,
      params: defaultParams,
    }

    this.updateWorkflow(current => ({
      ...current,
      nodes: [...current.nodes, instance],
    }))
    this.selectNode(id)
  }

  /** Duplicate an existing node (deep-cloning all parameters, offset +44px, with Undo support). */
  duplicateNode(nodeId: string): void {
    const state = this.store.getSnapshot()
    if (state.workflow === null) return
    const source = state.workflow.nodes.find(node => node.id === nodeId)
    if (source === undefined) return

    const existingIds = new Set(state.workflow.nodes.map(node => node.id))
    const baseStem = source.id.replace(/_copy(?:_\d+)?$/iu, '')
    let counter = 1
    let nextId = `${baseStem}_copy`
    while (existingIds.has(nextId)) {
      counter += 1
      nextId = `${baseStem}_copy_${String(counter)}`
    }

    const clonedParams = JSON.parse(JSON.stringify(source.params)) as Readonly<Record<string, unknown>>
    const copyLabel = source.label !== undefined && source.label.trim().length > 0
      ? `${source.label.replace(/\s*\((?:copy|kopia)\)(?:\s*\d+)?$/iu, '').trim()} (copy)`
      : undefined

    const copy: WorkflowNodeInstance = {
      id: nextId,
      type: source.type,
      ...(copyLabel !== undefined ? { label: copyLabel } : {}),
      position: {
        x: Math.round(source.position.x + 44),
        y: Math.round(source.position.y + 44),
      },
      ...(source.width !== undefined ? { width: source.width } : {}),
      ...(source.height !== undefined ? { height: source.height } : {}),
      params: clonedParams,
    }

    this.updateWorkflow(current => ({
      ...current,
      nodes: [...current.nodes, copy],
    }))
    this.selectNode(nextId)
  }

  /** Remove a node and any edges attached to it. */
  deleteNode(nodeId: string): void {
    this.updateWorkflow(current => ({
      ...current,
      nodes: current.nodes.filter(node => node.id !== nodeId),
      edges: current.edges.filter(edge => edge.source !== nodeId && edge.target !== nodeId),
    }))
    if (this.store.getSnapshot().selectedNodeId === nodeId) {
      this.selectNode(null)
    }
  }

  /** Select a node for inspection in the Trace Inspector side panel. */
  selectNode(nodeId: string | null): void {
    this.store.update((draft) => {
      draft.selectedNodeId = nodeId
    })
  }

  /** Start executing the current workflow on the Host and poll live progress until settled. */
  async startRun(): Promise<void> {
    const state = this.store.getSnapshot()
    if (state.workflow === null) return
    this.stopPolling()
    this.store.update((draft) => {
      draft.error = null
    })
    try {
      const activeModel = resolveEffectiveModel(state)
      const workspaceRoot = state.workspaceRoot || this.readWorkspaceRoot()
      const initial = await this.rpcCall<LiveRunState>(NODE_HARNESS_ENDPOINTS.runsStart, {
        workflow: state.workflow,
        activeModel,
        ...(workspaceRoot ? { workspaceRoot } : {}),
      })
      if (this.disposed) return
      this.store.update((draft) => {
        draft.liveRun = initial
      })
      if (initial.status === 'running') {
        this.schedulePoll(initial.runId)
      } else {
        void this.refreshRuns()
      }
    } catch (error: unknown) {
      this.setError(error)
    }
  }

  /** Request cancellation of the currently active run. */
  async cancelRun(): Promise<void> {
    const run = this.store.getSnapshot().liveRun
    if (run === null || run.status !== 'running') return
    try {
      await this.rpcCall<{ cancelled: boolean }>(NODE_HARNESS_ENDPOINTS.runsCancel, { runId: run.runId })
    } catch (error: unknown) {
      this.setError(error)
    }
  }

  /** Load a historical run from `.dsh-harness-runs/` into the Trace Inspector and canvas badges. */
  async loadRun(workflowSlug: string, runId: string): Promise<void> {
    this.stopPolling()
    try {
      const workspaceRoot = this.store.getSnapshot().workspaceRoot || this.readWorkspaceRoot()
      const loaded = await this.rpcCall<LiveRunState>(NODE_HARNESS_ENDPOINTS.runsLoad, {
        workflowSlug,
        runId,
        ...(workspaceRoot ? { workspaceRoot } : {}),
      })
      if (this.disposed) return
      this.store.update((draft) => {
        draft.liveRun = loaded
        draft.error = null
      })
    } catch (error: unknown) {
      this.setError(error)
    }
  }

  /** Load a second historical run for side-by-side Run-to-Run Diff comparison in the Trace Inspector. */
  async loadCompareRun(workflowSlug: string, runId: string): Promise<void> {
    try {
      const workspaceRoot = this.store.getSnapshot().workspaceRoot || this.readWorkspaceRoot()
      const loaded = await this.rpcCall<LiveRunState>(NODE_HARNESS_ENDPOINTS.runsLoad, {
        workflowSlug,
        runId,
        ...(workspaceRoot ? { workspaceRoot } : {}),
      })
      if (this.disposed) return
      this.store.update((draft) => {
        draft.compareRun = loaded
        draft.error = null
      })
    } catch (error: unknown) {
      this.setError(error)
    }
  }

  /** Clear the currently loaded baseline comparison run. */
  clearCompareRun(): void {
    this.store.update((draft) => {
      draft.compareRun = null
    })
  }

  /** Export the active workflow into a standalone zero-dependency Node.js CLI + REST-API bundle. */
  async exportStandalone(options: {
    readonly outputDir?: string
    readonly defaultProvider?: string
    readonly defaultModel?: string
    readonly defaultBaseUrl?: string
    readonly includeAssets?: boolean
  }): Promise<ExportStandaloneResult> {
    const state = this.store.getSnapshot()
    if (state.workflow === null) {
      throw new Error('No workflow loaded to export.')
    }
    const workspaceRoot = state.workspaceRoot || this.readWorkspaceRoot()
    const result = await this.rpcCall<ExportStandaloneResult>(
      NODE_HARNESS_ENDPOINTS.workflowsExportStandalone,
      {
        workflow: state.workflow,
        ...options,
        ...(workspaceRoot ? { workspaceRoot } : {}),
      },
    )
    this.flashNotice(`Exported standalone bundle to ${result.outputDir}/`)
    return result
  }

  /** Browse directories and files strictly inside the active workspace. */
  async browseWorkspace(dir?: string): Promise<WorkspaceBrowseResult> {
    const workspaceRoot = this.store.getSnapshot().workspaceRoot || this.readWorkspaceRoot()
    return this.rpcCall<WorkspaceBrowseResult>(NODE_HARNESS_ENDPOINTS.workspaceBrowse, {
      ...(dir !== undefined ? { dir } : {}),
      ...(workspaceRoot ? { workspaceRoot } : {}),
    })
  }

  /** Refresh recent runs list from `.dsh-harness-runs/`. */
  async refreshRuns(): Promise<void> {
    try {
      const workspaceRoot = this.store.getSnapshot().workspaceRoot || this.readWorkspaceRoot()
      const recentRuns = await this.rpcCall<RunHistoryEntry[]>(
        NODE_HARNESS_ENDPOINTS.runsList,
        workspaceRoot ? { workspaceRoot } : {},
      )
      if (this.disposed) return
      this.store.update((draft) => {
        draft.recentRuns = recentRuns
      })
    } catch {
      // History refresh is advisory; ignore transient errors.
    }
  }

  /** Release timers and abort pending RPC calls on plugin unmount. */
  dispose(): void {
    this.disposed = true
    this.stopPolling()
    if (this.noticeTimer !== undefined) {
      clearTimeout(this.noticeTimer)
      this.noticeTimer = undefined
    }
    this.abort.abort()
  }

  private resetHistory(): void {
    this.undoStack = []
    this.redoStack = []
    this.lastCoalesceKey = ''
    this.lastCoalesceMs = 0
  }

  private schedulePoll(runId: string): void {
    this.stopPolling()
    this.pollTimer = setTimeout(() => {
      void this.pollOnce(runId)
    }, 180)
  }

  private async pollOnce(runId: string): Promise<void> {
    if (this.disposed) return
    try {
      const next = await this.rpcCall<LiveRunState>(NODE_HARNESS_ENDPOINTS.runsStatus, { runId })
      if (this.disposed) return
      this.store.update((draft) => {
        draft.liveRun = next
      })
      if (next.status === 'running') {
        this.schedulePoll(runId)
      } else {
        this.stopPolling()
        void this.refreshRuns()
      }
    } catch (error: unknown) {
      this.stopPolling()
      this.setError(error)
    }
  }

  private stopPolling(): void {
    if (this.pollTimer !== undefined) {
      clearTimeout(this.pollTimer)
      this.pollTimer = undefined
    }
  }

  private flashNotice(message: string): void {
    if (this.noticeTimer !== undefined) clearTimeout(this.noticeTimer)
    this.store.update((draft) => {
      draft.notice = message
    })
    this.noticeTimer = setTimeout(() => {
      if (this.disposed) return
      this.store.update((draft) => {
        draft.notice = null
      })
    }, 3500)
  }

  private setError(error: unknown): void {
    if (this.disposed) return
    this.store.update((draft) => {
      draft.error = error instanceof Error ? error.message : String(error)
    })
  }

  private async rpcCall<T>(endpoint: string, payload: unknown): Promise<T> {
    const result = await this.connection.rpc.call(NODE_HARNESS_CHANNEL, endpoint, payload, this.abort.signal)
    if (!result.ok) {
      throw new Error(result.error.message)
    }
    return result.value as T
  }
}
