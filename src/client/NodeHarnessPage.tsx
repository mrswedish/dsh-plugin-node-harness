/**
 * Main full-size workspace view for `@deepseek-ai/dsh-plugin-node-harness`.
 * Combines:
 * - Workflow Header & Info Card with Target Model badge and non-blocking Mismatch Warning
 * - Workflow Library toolbar (Load, Save, Save As, Import/Export JSON, Run History, + Add Node, Run/Stop)
 * - ComfyUI-inspired `@xyflow/react` node canvas with right-click searchable category node menu
 * - Docked Transparency / Trace Inspector side panel
 */

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react'
import {
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  reconnectEdge,
  type Connection,
  type Edge,
  type EdgeChange,
  type NodeChange,
  type NodeTypes,
  type ReactFlowInstance,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import './xyflow-overrides.css'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {
  ExportStandaloneResult,
  NodeCategory,
  NodeDefinitionSummary,
  PortDataType,
  WorkflowEdgeInstance,
  WorkflowManifest,
  WorkflowNodeInstance,
  WorkspaceBrowseResult,
} from '../types.ts'
import { isModelMismatch, resolveEffectiveModel, type NodeHarnessState } from './controller.ts'
import {
  CATEGORY_LABELS,
  NODE_TYPE_I18N,
  resolveLocalizedNodeTitle,
  translateUi,
  type NodeHarnessLocaleKey,
  type NodeHarnessUiLang,
} from './locales.ts'
import { ExportStandaloneModal } from './ExportStandaloneModal.tsx'
import { TraceInspector } from './TraceInspector.tsx'
import { WorkflowNodeCard, type CanvasNode } from './WorkflowNodeCard.tsx'
import { WorkspacePickerModal, type WorkspacePickerMode } from './WorkspacePickerModal.tsx'
import css from './NodeHarnessPage.module.css'

/** Injected data and actions supplied by `src/client/index.ts`. */
export interface NodeHarnessInjected {
  readonly hooks: {
    readonly harness: ObservableSnapshot<NodeHarnessState>
  }
  readonly retry: () => void
  readonly loadWorkflow: (id: string) => void
  readonly saveWorkflow: () => void
  readonly saveWorkflowAs: (newName: string) => void
  readonly importWorkflowJson: (rawJson: string) => void
  readonly updateNodeParam: (nodeId: string, key: string, value: unknown) => void
  readonly renameNode: (nodeId: string, nextLabel: string) => void
  readonly undo: () => void
  readonly redo: () => void
  readonly setGraphNodesAndEdges: (nodes: readonly WorkflowNodeInstance[], edges: readonly WorkflowEdgeInstance[]) => void
  readonly updateManifest: (manifest: WorkflowManifest) => void
  readonly addNode: (type: string, position: { readonly x: number; readonly y: number }) => void
  readonly duplicateNode: (nodeId: string) => void
  readonly deleteNode: (nodeId: string) => void
  readonly selectNode: (nodeId: string | null) => void
  readonly startRun: () => void
  readonly cancelRun: () => void
  readonly loadRun: (workflowSlug: string, runId: string) => void
  readonly loadCompareRun: (workflowSlug: string, runId: string) => void
  readonly clearCompareRun: () => void
  readonly exportStandalone: (options: {
    readonly outputDir?: string
    readonly defaultProvider?: string
    readonly defaultModel?: string
    readonly defaultBaseUrl?: string
    readonly includeAssets?: boolean
  }) => Promise<ExportStandaloneResult>
  readonly browseWorkspace: (dir?: string) => Promise<WorkspaceBrowseResult>
}

/** Complete props assembled by the `main` keyed slot renderer. */
export type NodeHarnessPageProps =
  PropsRuntime<'main'>
  & PropsLocale<'nodeHarness'>
  & InjectFace<NodeHarnessInjected>

const NODE_TYPES: NodeTypes = {
  workflowNode: WorkflowNodeCard,
}

const CATEGORY_ORDER: readonly NodeCategory[] = [
  'Input',
  'Prompt & Context',
  'Routing & Flow',
  'LLM',
  'Gates & Code',
  'Eval & Meta-Harness',
  'Output',
]

function edgeColorForType(type: PortDataType | undefined): string {
  switch (type) {
    case 'TEXT':
      return 'var(--dsw-alias-state-business-primary)'
    case 'DOCUMENT':
      return 'var(--dsw-alias-chart-messages)'
    case 'PROMPT':
      return 'var(--dsw-alias-state-done-primary)'
    case 'JSON':
      return 'var(--dsw-alias-state-warn-primary)'
    case 'VALIDATION':
      return 'var(--dsw-alias-state-success-primary)'
    case 'METRICS':
      return 'var(--dsw-alias-trajectory-accent)'
    default:
      return 'var(--dsw-alias-label-tertiary)'
  }
}

function minimapNodeColor(node: CanvasNode): string {
  const status = node.data.status
  if (status === 'running' || status === 'fail') return 'var(--dsw-alias-state-error-primary)'
  if (status === 'success') return 'var(--dsw-alias-state-success-primary)'
  if (status === 'skipped') return 'var(--dsw-alias-label-quaternary)'
  switch (node.data.definition.category) {
    case 'Input':
      return 'var(--dsw-alias-chart-messages)'
    case 'Prompt & Context':
      return 'var(--dsw-alias-state-done-primary)'
    case 'Routing & Flow':
      return 'var(--dsw-alias-state-warn-primary)'
    case 'LLM':
      return 'var(--dsw-alias-state-business-primary)'
    case 'Gates & Code':
      return 'var(--dsw-alias-state-success-primary)'
    case 'Eval & Meta-Harness':
      return 'var(--dsw-alias-trajectory-accent)'
    case 'Output':
      return 'var(--dsw-alias-state-success-primary)'
  }
}

function minimapNodeStrokeColor(node: CanvasNode): string {
  if (node.selected === true) return 'var(--dsw-alias-label-primary)'
  if (node.data.status === 'running') return 'var(--dsw-alias-state-error-primary)'
  return 'var(--dsw-alias-border-l3)'
}

interface AddNodeMenuState {
  readonly x: number
  readonly y: number
  readonly flowX: number
  readonly flowY: number
}

type CanvasContextMenuState =
  | { readonly kind: 'node'; readonly nodeId: string; readonly x: number; readonly y: number }
  | { readonly kind: 'edge'; readonly edgeId: string; readonly x: number; readonly y: number }

const LANG_STORAGE_KEY = 'dsh-node-harness-lang'

function readInitialLang(): NodeHarnessUiLang {
  try {
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY)
    if (saved === 'sv' || saved === 'en') return saved
  } catch {
    // Ignore storage restriction in private iframes.
  }
  return 'en'
}

/** Full-size visual workflow canvas page mounted inside DSH's `main` slot. */
export function NodeHarnessPage({
  t,
  useTheme,
  useHarness,
  retry,
  loadWorkflow,
  saveWorkflow,
  saveWorkflowAs,
  importWorkflowJson,
  updateNodeParam,
  renameNode,
  undo,
  redo,
  setGraphNodesAndEdges,
  updateManifest,
  addNode,
  duplicateNode,
  deleteNode,
  selectNode,
  startRun,
  cancelRun,
  loadRun,
  loadCompareRun,
  clearCompareRun,
  exportStandalone,
  browseWorkspace,
}: NodeHarnessPageProps): ReactNode {
  const colorScheme = useTheme(snapshot => snapshot.active.colorScheme)
  const state = useHarness(snapshot => snapshot)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const flowRef = useRef<ReactFlowInstance<CanvasNode> | null>(null)
  const edgeReconnectSuccessful = useRef(true)

  const [lang, setLang] = useState<NodeHarnessUiLang>(readInitialLang)
  const [inspectorOpen, setInspectorOpen] = useState(true)
  const [notesExpanded, setNotesExpanded] = useState(false)
  const [addMenu, setAddMenu] = useState<AddNodeMenuState | null>(null)
  const [contextMenu, setContextMenu] = useState<CanvasContextMenuState | null>(null)
  const [nodeSearch, setNodeSearch] = useState('')
  const [saveAsOpen, setSaveAsOpen] = useState(false)
  const [saveAsName, setSaveAsName] = useState('')
  const [exportModalOpen, setExportModalOpen] = useState(false)
  const [fileMenuOpen, setFileMenuOpen] = useState(false)
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null)
  const [requestRenameId, setRequestRenameId] = useState<string | null>(null)
  const [inspectorTabReq, setInspectorTabReq] = useState<{ readonly tab: 'trace' | 'help'; readonly seq: number }>({ tab: 'trace', seq: 0 })
  const [measuredDims, setMeasuredDims] = useState<Record<string, { readonly width: number; readonly height: number }>>({})
  const [pathPicker, setPathPicker] = useState<{
    readonly nodeId: string
    readonly key: string
    readonly mode: WorkspacePickerMode
    readonly initialPath: string
  } | null>(null)

  const handleOpenPathPicker = useCallback((
    nodeId: string,
    key: string,
    mode: WorkspacePickerMode,
    currentValue: string,
  ): void => {
    setPathPicker({ nodeId, key, mode, initialPath: currentValue })
  }, [])

  const handleSetLang = useCallback((next: NodeHarnessUiLang): void => {
    setLang(next)
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, next)
    } catch {
      // Ignore storage failures.
    }
  }, [])

  const ui = useCallback((key: NodeHarnessLocaleKey, vars?: Readonly<Record<string, string>>): string => {
    if (lang === 'sv') return translateUi('sv', key, vars)
    return translateUi('en', key, vars)
  }, [lang])
  // Preserve DSH slot locale prop usage for type safety.
  void t

  const effectiveModel = useMemo(
    () => resolveEffectiveModel(state),
    [state.sessionActiveModel, state.hostDefaultModel, state.availableModels],
  )
  const defsByType = useMemo(() => {
    const map = new Map<string, NodeDefinitionSummary>()
    for (const def of state.nodeDefinitions) map.set(def.type, def)
    return map
  }, [state.nodeDefinitions])

  const clearRenameRequest = useCallback((): void => {
    setRequestRenameId(null)
  }, [])

  const handleInspectNode = useCallback((nodeId: string): void => {
    selectNode(nodeId)
    setInspectorOpen(true)
    setInspectorTabReq(prev => ({ tab: 'trace', seq: prev.seq + 1 }))
  }, [selectNode])

  const handleOpenNodeHelp = useCallback((nodeId: string): void => {
    selectNode(nodeId)
    setInspectorOpen(true)
    setInspectorTabReq(prev => ({ tab: 'help', seq: prev.seq + 1 }))
  }, [selectNode])

  const flowNodes: CanvasNode[] = useMemo(() => {
    if (state.workflow === null) return []
    return state.workflow.nodes.map((node): CanvasNode => {
      const definition = defsByType.get(node.type) ?? {
        type: node.type,
        category: 'Gates & Code' as const,
        title: node.label ?? node.type,
        description: 'Unregistered node type',
        inputs: [],
        outputs: [],
        widgets: [],
      }
      const status = state.liveRun?.nodeStatuses[node.id] ?? 'idle'
      const durationMs = state.liveRun?.nodeDurationsMs[node.id]
      const liveStream = state.liveRun?.liveStreamsByNodeId?.[node.id]
      const preview = state.liveRun?.tracesByNodeId[node.id]?.preview
      const defaultWidth = node.type === 'output.rich_viewer' ? 420 : 320
      const resolvedWidth = node.width ?? defaultWidth
      const measured = measuredDims[node.id]
      return {
        id: node.id,
        type: 'workflowNode',
        position: { x: node.position.x, y: node.position.y },
        width: resolvedWidth,
        ...(node.height !== undefined ? { height: node.height } : {}),
        initialWidth: resolvedWidth,
        initialHeight: node.height ?? 280,
        ...(measured !== undefined ? { measured } : {}),
        style: {
          width: resolvedWidth,
          ...(node.height !== undefined ? { height: node.height } : {}),
        },
        selected: state.selectedNodeId === node.id,
        data: {
          definition,
          label: resolveLocalizedNodeTitle(node.type, node.label, definition.title, lang),
          lang,
          params: node.params,
          status,
          ...(durationMs !== undefined ? { durationMs } : {}),
          ...(liveStream !== undefined ? { liveStream } : {}),
          ...(preview !== undefined ? { preview } : {}),
          activeModel: effectiveModel,
          availableModels: state.availableModels,
          availableWorkflows: state.workflows,
          onParamChange: updateNodeParam,
          onOpenPathPicker: handleOpenPathPicker,
          onRename: renameNode,
          editingTitleRequest: requestRenameId === node.id,
          onRenameRequestConsumed: clearRenameRequest,
          onDuplicate: duplicateNode,
          onDelete: deleteNode,
          onInspect: handleInspectNode,
          onOpenHelp: handleOpenNodeHelp,
        },
      }
    })
  }, [
    state.workflow,
    state.liveRun,
    state.selectedNodeId,
    state.availableModels,
    state.workflows,
    measuredDims,
    lang,
    defsByType,
    effectiveModel,
    updateNodeParam,
    handleOpenPathPicker,
    renameNode,
    requestRenameId,
    clearRenameRequest,
    duplicateNode,
    deleteNode,
    handleInspectNode,
    handleOpenNodeHelp,
  ])

  const flowEdges: Edge[] = useMemo(() => {
    if (state.workflow === null) return []
    const nodeById = new Map(state.workflow.nodes.map(node => [node.id, node]))
    return state.workflow.edges.map((edge): Edge => {
      const sourceNode = nodeById.get(edge.source)
      const def = sourceNode !== undefined ? defsByType.get(sourceNode.type) : undefined
      const sourcePort = def?.outputs.find(port => port.id === edge.sourceHandle)
      const isFailEdge = edge.sourceHandle === 'fail'
      const isSelected = selectedEdgeId === edge.id
      const stroke = isSelected
        ? 'var(--dsw-alias-label-primary)'
        : isFailEdge
          ? 'var(--dsw-alias-state-error-primary)'
          : edgeColorForType(sourcePort?.type)
      const sourceTrace = state.liveRun?.tracesByNodeId[edge.source]
      const activeBranch = sourceTrace?.activeOutputPorts.includes(edge.sourceHandle) ?? false
      const isRunning = state.liveRun?.status === 'running' && (
        state.liveRun.nodeStatuses[edge.source] === 'running'
        || state.liveRun.nodeStatuses[edge.target] === 'running'
      )
      return {
        id: edge.id,
        source: edge.source,
        sourceHandle: edge.sourceHandle,
        target: edge.target,
        targetHandle: edge.targetHandle,
        selected: isSelected,
        reconnectable: true,
        interactionWidth: 24,
        animated: isRunning || activeBranch || isSelected,
        style: {
          stroke,
          strokeWidth: isSelected ? 3.4 : activeBranch ? 2.6 : 1.9,
          opacity: isSelected ? 1 : sourceTrace !== undefined && !activeBranch ? 0.35 : 0.92,
        },
      }
    })
  }, [state.workflow, state.liveRun, selectedEdgeId, defsByType])

  const handleNodesChange = useCallback((changes: NodeChange<CanvasNode>[]): void => {
    if (state.workflow === null) return

    // Record DOM-measured dimensions from React Flow's ResizeObserver so MiniMap
    // always renders accurate node rectangles in controlled-nodes mode.
    const nextMeasured: Record<string, { readonly width: number; readonly height: number }> = {}
    let hasMeasuredUpdate = false
    for (const change of changes) {
      if (
        change.type === 'dimensions'
        && change.dimensions !== undefined
        && change.dimensions.width > 0
        && change.dimensions.height > 0
      ) {
        const w = Math.round(change.dimensions.width)
        const h = Math.round(change.dimensions.height)
        const prev = measuredDims[change.id]
        if (prev === undefined || prev.width !== w || prev.height !== h) {
          nextMeasured[change.id] = { width: w, height: h }
          hasMeasuredUpdate = true
        }
      }
    }
    if (hasMeasuredUpdate) {
      setMeasuredDims(prev => ({ ...prev, ...nextMeasured }))
    }

    const nextFlowNodes = applyNodeChanges(changes, flowNodes)
    const structuralOrResize = changes.some(change => (
      change.type === 'position'
      || change.type === 'remove'
      || (change.type === 'dimensions' && change.resizing !== undefined)
    ))
    for (const change of changes) {
      if (change.type === 'select' && change.selected) {
        selectNode(change.id)
      }
    }
    if (!structuralOrResize) return

    const resizedDims = new Map<string, { width?: number; height?: number }>()
    for (const change of changes) {
      if (change.type === 'dimensions' && change.dimensions !== undefined && change.resizing !== undefined) {
        resizedDims.set(change.id, {
          width: Math.round(change.dimensions.width),
          height: Math.round(change.dimensions.height),
        })
      }
    }

    const existingById = new Map(state.workflow.nodes.map(node => [node.id, node]))
    const nextNodes: WorkflowNodeInstance[] = []
    for (const item of nextFlowNodes) {
      const prev = existingById.get(item.id)
      if (prev === undefined) continue
      const dims = resizedDims.get(item.id)
      const nextWidth = dims?.width ?? prev.width
      const nextHeight = dims?.height ?? prev.height
      nextNodes.push({
        ...prev,
        position: { x: Math.round(item.position.x), y: Math.round(item.position.y) },
        ...(nextWidth !== undefined ? { width: nextWidth } : {}),
        ...(nextHeight !== undefined ? { height: nextHeight } : {}),
      })
    }
    const keptIds = new Set(nextNodes.map(node => node.id))
    const nextEdges = state.workflow.edges.filter(edge => keptIds.has(edge.source) && keptIds.has(edge.target))
    setGraphNodesAndEdges(nextNodes, nextEdges)
  }, [state.workflow, flowNodes, measuredDims, selectNode, setGraphNodesAndEdges])

  const removeEdgeById = useCallback((edgeId: string): void => {
    if (state.workflow === null) return
    const nextEdges = state.workflow.edges.filter(edge => edge.id !== edgeId)
    if (nextEdges.length === state.workflow.edges.length) return
    setGraphNodesAndEdges(state.workflow.nodes, nextEdges)
    setSelectedEdgeId(prev => (prev === edgeId ? null : prev))
  }, [state.workflow, setGraphNodesAndEdges])

  const disconnectAllNodeEdges = useCallback((nodeId: string): void => {
    if (state.workflow === null) return
    const nextEdges = state.workflow.edges.filter(edge => edge.source !== nodeId && edge.target !== nodeId)
    setGraphNodesAndEdges(state.workflow.nodes, nextEdges)
    setSelectedEdgeId(null)
  }, [state.workflow, setGraphNodesAndEdges])

  const handleEdgesChange = useCallback((changes: EdgeChange<Edge>[]): void => {
    if (state.workflow === null) return
    for (const change of changes) {
      if (change.type === 'select') {
        if (change.selected) {
          setSelectedEdgeId(change.id)
          selectNode(null)
        } else {
          setSelectedEdgeId(prev => (prev === change.id ? null : prev))
        }
      }
    }
    const structural = changes.some(change => change.type === 'remove')
    if (!structural) return
    const remaining = applyEdgeChanges(changes, flowEdges)
    const nextEdges: WorkflowEdgeInstance[] = remaining.map(edge => ({
      id: edge.id,
      source: edge.source,
      sourceHandle: edge.sourceHandle ?? 'output',
      target: edge.target,
      targetHandle: edge.targetHandle ?? 'input',
    }))
    setGraphNodesAndEdges(state.workflow.nodes, nextEdges)
    setSelectedEdgeId(null)
  }, [state.workflow, flowEdges, selectNode, setGraphNodesAndEdges])

  const handleConnect = useCallback((connection: Connection): void => {
    if (state.workflow === null) return
    // Replace any existing edge entering the exact same target handle for smooth 1-drag rewiring.
    const withoutDuplicateTarget = flowEdges.filter(edge => !(
      edge.target === connection.target && edge.targetHandle === connection.targetHandle
    ))
    const created = addEdge(connection, withoutDuplicateTarget)
    const nextEdges: WorkflowEdgeInstance[] = created.map(edge => ({
      id: edge.id,
      source: edge.source,
      sourceHandle: edge.sourceHandle ?? 'output',
      target: edge.target,
      targetHandle: edge.targetHandle ?? 'input',
    }))
    setGraphNodesAndEdges(state.workflow.nodes, nextEdges)
    setSelectedEdgeId(null)
  }, [state.workflow, flowEdges, setGraphNodesAndEdges])

  const handleReconnectStart = useCallback((): void => {
    edgeReconnectSuccessful.current = false
  }, [])

  const handleReconnect = useCallback((oldEdge: Edge, newConnection: Connection): void => {
    if (state.workflow === null) return
    edgeReconnectSuccessful.current = true
    const cleaned = flowEdges.filter(edge => (
      edge.id === oldEdge.id
      || !(edge.target === newConnection.target && edge.targetHandle === newConnection.targetHandle)
    ))
    const updated = reconnectEdge(oldEdge, newConnection, cleaned)
    const nextEdges: WorkflowEdgeInstance[] = updated.map(edge => ({
      id: edge.id,
      source: edge.source,
      sourceHandle: edge.sourceHandle ?? 'output',
      target: edge.target,
      targetHandle: edge.targetHandle ?? 'input',
    }))
    setGraphNodesAndEdges(state.workflow.nodes, nextEdges)
    setSelectedEdgeId(null)
  }, [state.workflow, flowEdges, setGraphNodesAndEdges])

  const handleReconnectEnd = useCallback((_event: MouseEvent | TouchEvent, edge: Edge): void => {
    if (!edgeReconnectSuccessful.current) {
      // ComfyUI-style: dropping a dragged wire endpoint onto empty canvas disconnects it.
      removeEdgeById(edge.id)
    }
    edgeReconnectSuccessful.current = true
  }, [removeEdgeById])

  const handleNodeContextMenu = useCallback((event: ReactMouseEvent, node: CanvasNode): void => {
    event.preventDefault()
    selectNode(node.id)
    setSelectedEdgeId(null)
    setAddMenu(null)
    const bounds = event.currentTarget.closest(`.${css.canvasContainer ?? ''}`)?.getBoundingClientRect()
    const x = bounds !== undefined ? event.clientX - bounds.left : event.clientX
    const y = bounds !== undefined ? event.clientY - bounds.top : event.clientY
    setContextMenu({ kind: 'node', nodeId: node.id, x, y })
  }, [selectNode])

  const handleEdgeContextMenu = useCallback((event: ReactMouseEvent, edge: Edge): void => {
    event.preventDefault()
    setSelectedEdgeId(edge.id)
    selectNode(null)
    setAddMenu(null)
    const bounds = event.currentTarget.closest(`.${css.canvasContainer ?? ''}`)?.getBoundingClientRect()
    const x = bounds !== undefined ? event.clientX - bounds.left : event.clientX
    const y = bounds !== undefined ? event.clientY - bounds.top : event.clientY
    setContextMenu({ kind: 'edge', edgeId: edge.id, x, y })
  }, [selectNode])

  // Reliable keyboard shortcuts for Undo/Redo, Duplicate (Cmd/Ctrl+D), Escape, and Delete.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setFileMenuOpen(false)
        setAddMenu(null)
        setContextMenu(null)
        return
      }
      const target = event.target as HTMLElement | null
      if (
        target !== null
        && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)
      ) {
        return
      }
      const mod = event.metaKey || event.ctrlKey
      if (mod && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        if (event.shiftKey) {
          redo()
        } else {
          undo()
        }
        return
      }
      if (mod && event.key.toLowerCase() === 'y') {
        event.preventDefault()
        redo()
        return
      }
      if (mod && event.key.toLowerCase() === 'd' && state.selectedNodeId !== null) {
        event.preventDefault()
        duplicateNode(state.selectedNodeId)
        return
      }
      if (event.key !== 'Backspace' && event.key !== 'Delete') return
      if (selectedEdgeId !== null) {
        event.preventDefault()
        removeEdgeById(selectedEdgeId)
      } else if (state.selectedNodeId !== null) {
        event.preventDefault()
        deleteNode(state.selectedNodeId)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => { window.removeEventListener('keydown', onKeyDown) }
  }, [selectedEdgeId, state.selectedNodeId, removeEdgeById, deleteNode, duplicateNode, undo, redo])

  const openAddMenuAtToolbar = useCallback((): void => {
    const center = flowRef.current?.screenToFlowPosition({ x: window.innerWidth * 0.45, y: window.innerHeight * 0.42 })
      ?? { x: 260, y: 180 }
    setNodeSearch('')
    setAddMenu({ x: 220, y: 112, flowX: Math.round(center.x), flowY: Math.round(center.y) })
  }, [])

  const handlePaneContextMenu = useCallback((event: MouseEvent | ReactMouseEvent): void => {
    event.preventDefault()
    const flowPos = flowRef.current?.screenToFlowPosition({ x: event.clientX, y: event.clientY })
      ?? { x: 260, y: 180 }
    setNodeSearch('')
    setAddMenu({
      x: Math.min(event.clientX, window.innerWidth - 320),
      y: Math.min(event.clientY, window.innerHeight - 360),
      flowX: Math.round(flowPos.x),
      flowY: Math.round(flowPos.y),
    })
  }, [])

  const handleExportJson = useCallback((): void => {
    if (state.workflow === null) return
    const blob = new Blob([`${JSON.stringify(state.workflow, null, 2)}\n`], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `${state.workflow.id}.json`
    anchor.click()
    URL.revokeObjectURL(url)
  }, [state.workflow])

  const handleImportFile = useCallback((event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file === undefined) return
    void file.text().then((text) => {
      importWorkflowJson(text)
    })
  }, [importWorkflowJson])

  const filteredGroupedNodes = useMemo(() => {
    const query = nodeSearch.trim().toLowerCase()
    const localized = state.nodeDefinitions.map((def) => {
      const localizedEntry = NODE_TYPE_I18N[lang][def.type]
      return {
        ...def,
        displayTitle: localizedEntry?.title ?? def.title,
        displayDescription: localizedEntry?.description ?? def.description,
        displayCategory: CATEGORY_LABELS[lang][def.category],
      }
    })
    const matches = localized.filter((def) => {
      if (query.length === 0) return true
      return (
        def.displayTitle.toLowerCase().includes(query)
        || def.title.toLowerCase().includes(query)
        || def.displayCategory.toLowerCase().includes(query)
        || def.category.toLowerCase().includes(query)
        || def.displayDescription.toLowerCase().includes(query)
        || def.type.toLowerCase().includes(query)
      )
    })
    return CATEGORY_ORDER
      .map(category => ({
        category,
        categoryLabel: CATEGORY_LABELS[lang][category],
        items: matches.filter(def => def.category === category),
      }))
      .filter(group => group.items.length > 0)
  }, [state.nodeDefinitions, nodeSearch, lang])

  if (state.phase === 'loading' && state.workflow === null) {
    return (
      <div className={css.pageRoot}>
        <div className={css.centerMessage}>{ui('loading')}</div>
      </div>
    )
  }

  if (state.phase === 'error' && state.workflow === null) {
    return (
      <div className={css.pageRoot}>
        <div className={css.centerMessage}>
          <p>{state.error ?? 'Failed to load Node Harness'}</p>
          <button type="button" className={css.primaryButton} onClick={retry}>{ui('retry')}</button>
        </div>
      </div>
    )
  }

  const workflow = state.workflow
  if (workflow === null) return null

  const mismatch = isModelMismatch(effectiveModel, workflow.manifest.targetModel.optimizedForModel)
  const isRunning = state.liveRun?.status === 'running'
  const selectedNode = workflow.nodes.find(node => node.id === state.selectedNodeId) ?? null

  return (
    <div
      className={css.pageRoot}
      onClick={() => {
        if (fileMenuOpen) setFileMenuOpen(false)
      }}
    >
      <header className={css.headerShell}>
        <div className={css.headerTopRow}>
          <div className={css.headerIdentityGroup}>
            <select
              className={css.workflowTitleSelect}
              aria-label={ui('workflowSelectLabel')}
              title={workflow.manifest.description}
              value={workflow.id}
              onChange={(event: ChangeEvent<HTMLSelectElement>) => {
                setSelectedEdgeId(null)
                setContextMenu(null)
                loadWorkflow(event.target.value)
              }}
            >
              {state.workflows.map(item => (
                <option key={item.id} value={item.id}>
                  {`${item.manifest.name} (${item.manifest.targetModel.optimizedForModel})`}
                </option>
              ))}
              {!state.workflows.some(item => item.id === workflow.id) && (
                <option value={workflow.id}>{workflow.manifest.name}</option>
              )}
            </select>
            <span className={css.versionPill}>{`v${workflow.manifest.version}`}</span>
            {state.dirty && <span className={css.dirtyPill}>{ui('unsavedChanges')}</span>}
            <button
              type="button"
              className={`${css.infoToggleButton} ${notesExpanded ? css.toolbarButtonActive : ''}`}
              aria-expanded={notesExpanded}
              aria-label={ui('workflowInfoToggle')}
              title={ui('workflowInfoToggle')}
              onClick={() => { setNotesExpanded(prev => !prev) }}
            >
              ⓘ
            </button>
          </div>

          <div className={css.headerMetaGroup}>
            <button
              type="button"
              className={mismatch ? css.modelStatusMismatch : css.activeModelBadge}
              title={mismatch
                ? ui('modelMismatch', {
                    expected: workflow.manifest.targetModel.optimizedForModel,
                    actual: `${effectiveModel.provider}/${effectiveModel.model}`,
                  })
                : ui('optimizedFor', { model: workflow.manifest.targetModel.optimizedForModel })}
              onClick={() => { setNotesExpanded(prev => !prev) }}
            >
              {mismatch
                ? `⚠ ${ui('modelMismatchCompact', {
                    expected: workflow.manifest.targetModel.optimizedForModel,
                    actual: effectiveModel.model,
                  })}`
                : `${effectiveModel.provider}/${effectiveModel.model}`}
            </button>
            <div className={css.langSwitcher} role="group" aria-label="Language">
              <button
                type="button"
                className={`${css.langButton} ${lang === 'en' ? css.langButtonActive : ''}`}
                onClick={() => { handleSetLang('en') }}
              >
                EN
              </button>
              <button
                type="button"
                className={`${css.langButton} ${lang === 'sv' ? css.langButtonActive : ''}`}
                onClick={() => { handleSetLang('sv') }}
              >
                SV
              </button>
            </div>
          </div>
        </div>

        {notesExpanded && (
          <div className={css.optimizationNotesDrawer}>
            <div className={css.notesDrawerLine}>{workflow.manifest.description}</div>
            <div className={css.notesDrawerLine}>
              <strong>{`${ui('optimizationNotesTitle')}: `}</strong>
              <span>{workflow.manifest.targetModel.optimizationNotes}</span>
            </div>
            <div className={css.notesDrawerLine}>
              <strong>{`${ui('compatibleFamilies')}: `}</strong>
              <span>{workflow.manifest.targetModel.compatibleFamilies.join(', ')}</span>
            </div>
          </div>
        )}

        <div className={css.toolbar}>
          <div className={css.toolbarGroup}>
            <button type="button" className={css.toolbarButton} onClick={openAddMenuAtToolbar}>
              {`+ ${ui('addNode')}`}
            </button>

            <div className={css.undoRedoGroup}>
              <button
                type="button"
                className={css.undoRedoButton}
                disabled={!state.canUndo}
                title={`${ui('undo')} (⌘Z / Ctrl+Z)`}
                aria-label={ui('undo')}
                onClick={undo}
              >
                ↶
              </button>
              <button
                type="button"
                className={css.undoRedoButton}
                disabled={!state.canRedo}
                title={`${ui('redo')} (⇧⌘Z / Ctrl+Y)`}
                aria-label={ui('redo')}
                onClick={redo}
              >
                ↷
              </button>
            </div>

            {selectedEdgeId !== null && (
              <button
                type="button"
                className={css.dangerSubtleButton}
                onClick={() => { removeEdgeById(selectedEdgeId) }}
              >
                {ui('disconnectWire')}
              </button>
            )}
          </div>

          <div className={css.toolbarGroup}>
            <button
              type="button"
              className={`${css.toolbarButton} ${state.dirty ? css.saveDirtyButton : ''}`}
              disabled={state.saving}
              onClick={saveWorkflow}
            >
              {state.saving ? ui('saving') : ui('save')}
            </button>

            <div className={css.fileMenuAnchor} onClick={(event) => { event.stopPropagation() }}>
              <button
                type="button"
                className={`${css.toolbarButton} ${fileMenuOpen ? css.toolbarButtonActive : ''}`}
                aria-expanded={fileMenuOpen}
                aria-haspopup="menu"
                onClick={() => { setFileMenuOpen(prev => !prev) }}
              >
                {`${ui('fileMenu')} ▾`}
              </button>
              {fileMenuOpen && (
                <div className={css.fileDropdownMenu} role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    className={css.contextMenuItem}
                    onClick={() => {
                      setFileMenuOpen(false)
                      setSaveAsName(`${workflow.manifest.name} (${ui('copyLabel')})`)
                      setSaveAsOpen(true)
                    }}
                  >
                    {ui('saveAs')}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className={css.contextMenuItem}
                    onClick={() => {
                      setFileMenuOpen(false)
                      fileInputRef.current?.click()
                    }}
                  >
                    {ui('importJson')}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className={css.contextMenuItem}
                    onClick={() => {
                      setFileMenuOpen(false)
                      handleExportJson()
                    }}
                  >
                    {ui('exportJson')}
                  </button>
                  <div className={css.menuDivider} />
                  <button
                    type="button"
                    role="menuitem"
                    className={css.contextMenuItem}
                    onClick={() => {
                      setFileMenuOpen(false)
                      setExportModalOpen(true)
                    }}
                  >
                    {`${ui('exportModule')}…`}
                  </button>
                </div>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className={css.hiddenFileInput}
              onChange={handleImportFile}
            />

            <select
              className={css.toolbarSelectCompact}
              aria-label={ui('runHistory')}
              value={state.liveRun ? `${state.liveRun.workflowSlug}::${state.liveRun.runId}` : ''}
              onChange={(event: ChangeEvent<HTMLSelectElement>) => {
                const raw = event.target.value
                if (raw.length === 0) return
                const [slug, runId] = raw.split('::')
                if (slug && runId) loadRun(slug, runId)
              }}
            >
              <option value="">{state.recentRuns.length > 0 ? `${ui('runHistory')} (${String(state.recentRuns.length)})` : ui('noRunsYet')}</option>
              {state.recentRuns.map(run => (
                <option key={`${run.workflowSlug}::${run.runId}`} value={`${run.workflowSlug}::${run.runId}`}>
                  {`${run.status.toUpperCase()} · ${run.workflowName} · ${run.runId}`}
                </option>
              ))}
            </select>

            <button
              type="button"
              className={`${css.toolbarButton} ${inspectorOpen ? css.toolbarButtonActive : ''}`}
              onClick={() => { setInspectorOpen(prev => !prev) }}
            >
              {ui('toggleInspector')}
            </button>

            {isRunning ? (
              <button type="button" className={css.dangerButton} onClick={cancelRun}>
                {ui('stopRun')}
              </button>
            ) : (
              <button type="button" className={css.primaryButton} onClick={startRun}>
                {ui('runWorkflow')}
              </button>
            )}
          </div>
        </div>

        {(state.error !== null || state.notice !== null || state.liveRun?.summary !== undefined) && (
          <div className={css.statusBannerRow}>
            {state.error !== null && <span className={css.errorBanner}>{state.error}</span>}
            {state.notice !== null && <span className={css.noticeBanner}>{state.notice}</span>}
            {state.liveRun?.summary !== undefined && (
              <span className={css.runSummaryBanner}>
                {ui('runStatusSummary', {
                  status: state.liveRun.summary.status.toUpperCase(),
                  duration: String(state.liveRun.summary.totalDurationMs),
                  tokens: String(state.liveRun.summary.tokenUsage.totalTokens),
                })}
                {` · ${state.liveRun.summary.runDir}`}
              </span>
            )}
          </div>
        )}
      </header>

      <div className={css.workspaceSplit}>
        <div
          className={css.canvasContainer}
          onClick={() => {
            if (addMenu !== null) setAddMenu(null)
            if (contextMenu !== null) setContextMenu(null)
          }}
        >
          <ReactFlow<CanvasNode>
            nodes={flowNodes}
            edges={flowEdges}
            nodeTypes={NODE_TYPES}
            colorMode={colorScheme}
            onInit={(instance) => { flowRef.current = instance }}
            onNodesChange={handleNodesChange}
            onEdgesChange={handleEdgesChange}
            onConnect={handleConnect}
            edgesReconnectable
            reconnectRadius={24}
            onReconnectStart={handleReconnectStart}
            onReconnect={handleReconnect}
            onReconnectEnd={handleReconnectEnd}
            deleteKeyCode={['Backspace', 'Delete']}
            onNodeClick={(_event, node) => {
              selectNode(node.id)
              setSelectedEdgeId(null)
              setContextMenu(null)
            }}
            onEdgeClick={(_event, edge) => {
              setSelectedEdgeId(edge.id)
              selectNode(null)
              setContextMenu(null)
            }}
            onEdgeDoubleClick={(_event, edge) => {
              removeEdgeById(edge.id)
            }}
            onPaneClick={() => {
              selectNode(null)
              setSelectedEdgeId(null)
              setContextMenu(null)
            }}
            onPaneContextMenu={(event) => {
              setContextMenu(null)
              handlePaneContextMenu(event)
            }}
            onNodeContextMenu={handleNodeContextMenu}
            onEdgeContextMenu={handleEdgeContextMenu}
            fitView
            fitViewOptions={{ padding: 0.16 }}
            minZoom={0.2}
            maxZoom={1.8}
          >
            <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} />
            <Controls />
            <MiniMap
              pannable
              zoomable
              bgColor="var(--dsw-alias-bg-layer-2)"
              nodeColor={minimapNodeColor}
              nodeStrokeColor={minimapNodeStrokeColor}
              nodeStrokeWidth={2}
              nodeBorderRadius={4}
              maskColor="color-mix(in srgb, var(--dsw-alias-bg-base) 58%, transparent)"
              maskStrokeColor="var(--dsw-alias-state-business-primary)"
              maskStrokeWidth={2}
            />
          </ReactFlow>

          {contextMenu !== null && (
            <div
              className={css.contextMenu}
              style={{ left: `${String(contextMenu.x)}px`, top: `${String(contextMenu.y)}px` }}
              onClick={(event) => { event.stopPropagation() }}
            >
              {contextMenu.kind === 'edge' ? (
                <button
                  type="button"
                  className={`${css.contextMenuItem} ${css.contextMenuDanger}`}
                  onClick={() => {
                    removeEdgeById(contextMenu.edgeId)
                    setContextMenu(null)
                  }}
                >
                  {ui('disconnectWire')}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className={css.contextMenuItem}
                    onClick={() => {
                      handleInspectNode(contextMenu.nodeId)
                      setContextMenu(null)
                    }}
                  >
                    {ui('inspectNode')}
                  </button>
                  <button
                    type="button"
                    className={css.contextMenuItem}
                    onClick={() => {
                      handleOpenNodeHelp(contextMenu.nodeId)
                      setContextMenu(null)
                    }}
                  >
                    {ui('nodeHelpButton')}
                  </button>
                  <button
                    type="button"
                    className={css.contextMenuItem}
                    onClick={() => {
                      setRequestRenameId(contextMenu.nodeId)
                      setContextMenu(null)
                    }}
                  >
                    {ui('renameNode')}
                  </button>
                  <button
                    type="button"
                    className={css.contextMenuItem}
                    onClick={() => {
                      duplicateNode(contextMenu.nodeId)
                      setContextMenu(null)
                    }}
                  >
                    {ui('duplicateNode')}
                  </button>
                  <button
                    type="button"
                    className={css.contextMenuItem}
                    onClick={() => {
                      disconnectAllNodeEdges(contextMenu.nodeId)
                      setContextMenu(null)
                    }}
                  >
                    {ui('disconnectAllWires')}
                  </button>
                  <button
                    type="button"
                    className={`${css.contextMenuItem} ${css.contextMenuDanger}`}
                    onClick={() => {
                      deleteNode(contextMenu.nodeId)
                      setContextMenu(null)
                    }}
                  >
                    {ui('deleteNode')}
                  </button>
                </>
              )}
            </div>
          )}

          {addMenu !== null && (
            <div
              className={css.addNodeMenu}
              style={{ left: `${String(addMenu.x)}px`, top: `${String(addMenu.y)}px` }}
              onClick={(event) => { event.stopPropagation() }}
            >
              <input
                type="text"
                className={css.addNodeSearch}
                placeholder={ui('searchNodesPlaceholder')}
                value={nodeSearch}
                autoFocus
                onChange={(event: ChangeEvent<HTMLInputElement>) => { setNodeSearch(event.target.value) }}
              />
              <div className={css.addNodeList}>
                {filteredGroupedNodes.length === 0 ? (
                  <div className={css.addNodeEmpty}>{ui('noMatchingNodes')}</div>
                ) : (
                  filteredGroupedNodes.map(group => (
                    <div key={group.category} className={css.addNodeGroup}>
                      <div className={css.addNodeCategory}>{group.categoryLabel}</div>
                      {group.items.map(def => (
                        <button
                          key={def.type}
                          type="button"
                          className={css.addNodeItem}
                          onClick={() => {
                            addNode(def.type, { x: addMenu.flowX, y: addMenu.flowY })
                            setAddMenu(null)
                          }}
                        >
                          <span className={css.addNodeItemTitle}>{def.displayTitle}</span>
                          <span className={css.addNodeItemDesc}>{def.displayDescription}</span>
                        </button>
                      ))}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {inspectorOpen && (
          <TraceInspector
            t={ui}
            lang={lang}
            workflow={workflow}
            selectedNode={selectedNode}
            selectedNodeDef={selectedNode !== null ? defsByType.get(selectedNode.type) : undefined}
            requestedTab={inspectorTabReq.tab}
            requestedTabSeq={inspectorTabReq.seq}
            liveRun={state.liveRun}
            compareRun={state.compareRun}
            recentRuns={state.recentRuns}
            onLoadCompareRun={loadCompareRun}
            onClearCompareRun={clearCompareRun}
            onUpdateManifest={updateManifest}
            onClose={() => { setInspectorOpen(false) }}
          />
        )}
      </div>

      {pathPicker !== null && (
        <WorkspacePickerModal
          mode={pathPicker.mode}
          initialPath={pathPicker.initialPath}
          lang={lang}
          browseWorkspace={browseWorkspace}
          onSelect={(selectedRelPath) => {
            updateNodeParam(pathPicker.nodeId, pathPicker.key, selectedRelPath)
            // When the user browses for a file/folder on `input.document`, switch `sourceMode` automatically!
            if (pathPicker.key === 'filePath') {
              updateNodeParam(pathPicker.nodeId, 'sourceMode', 'file')
            } else if (pathPicker.key === 'folderPath') {
              updateNodeParam(pathPicker.nodeId, 'sourceMode', 'folder')
            } else if (pathPicker.key === 'outputPath') {
              updateNodeParam(pathPicker.nodeId, 'saveToFile', true)
            }
            setPathPicker(null)
          }}
          onClose={() => { setPathPicker(null) }}
        />
      )}

      {exportModalOpen && (
        <ExportStandaloneModal
          workflow={workflow}
          activeModel={effectiveModel}
          lang={lang}
          browseWorkspace={browseWorkspace}
          onExport={exportStandalone}
          onClose={() => { setExportModalOpen(false) }}
        />
      )}

      {saveAsOpen && (
        <div className={css.modalBackdrop} onClick={() => { setSaveAsOpen(false) }}>
          <div className={css.modalDialog} onClick={(event) => { event.stopPropagation() }}>
            <h2 className={css.modalTitle}>{ui('saveAs')}</h2>
            <p className={css.modalHint}>{ui('saveAsPrompt')}</p>
            <input
              type="text"
              className={css.widgetInput}
              value={saveAsName}
              onChange={(event: ChangeEvent<HTMLInputElement>) => { setSaveAsName(event.target.value) }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && saveAsName.trim().length > 0) {
                  saveWorkflowAs(saveAsName)
                  setSaveAsOpen(false)
                }
              }}
            />
            <div className={css.modalActions}>
              <button type="button" className={css.toolbarButton} onClick={() => { setSaveAsOpen(false) }}>
                {lang === 'sv' ? 'Avbryt' : 'Cancel'}
              </button>
              <button
                type="button"
                className={css.primaryButton}
                disabled={saveAsName.trim().length === 0}
                onClick={() => {
                  saveWorkflowAs(saveAsName)
                  setSaveAsOpen(false)
                }}
              >
                {ui('save')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
