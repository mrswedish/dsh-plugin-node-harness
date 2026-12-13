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
  NodeCategory,
  NodeDefinitionSummary,
  PortDataType,
  WorkflowEdgeInstance,
  WorkflowManifest,
  WorkflowNodeInstance,
} from '../types.ts'
import { isModelMismatch, resolveEffectiveModel, type NodeHarnessState } from './controller.ts'
import { TraceInspector } from './TraceInspector.tsx'
import { WorkflowNodeCard, type CanvasNode } from './WorkflowNodeCard.tsx'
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
  readonly setGraphNodesAndEdges: (nodes: readonly WorkflowNodeInstance[], edges: readonly WorkflowEdgeInstance[]) => void
  readonly updateManifest: (manifest: WorkflowManifest) => void
  readonly addNode: (type: string, position: { readonly x: number; readonly y: number }) => void
  readonly deleteNode: (nodeId: string) => void
  readonly selectNode: (nodeId: string | null) => void
  readonly startRun: () => void
  readonly cancelRun: () => void
  readonly loadRun: (workflowSlug: string, runId: string) => void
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
  setGraphNodesAndEdges,
  updateManifest,
  addNode,
  deleteNode,
  selectNode,
  startRun,
  cancelRun,
  loadRun,
}: NodeHarnessPageProps): ReactNode {
  const colorScheme = useTheme(snapshot => snapshot.active.colorScheme)
  const state = useHarness(snapshot => snapshot)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const flowRef = useRef<ReactFlowInstance<CanvasNode, Edge> | null>(null)

  const [inspectorOpen, setInspectorOpen] = useState(true)
  const [notesExpanded, setNotesExpanded] = useState(false)
  const [addMenu, setAddMenu] = useState<AddNodeMenuState | null>(null)
  const [nodeSearch, setNodeSearch] = useState('')
  const [saveAsOpen, setSaveAsOpen] = useState(false)
  const [saveAsName, setSaveAsName] = useState('')
  const [measuredDims, setMeasuredDims] = useState<Record<string, { readonly width: number; readonly height: number }>>({})

  const effectiveModel = useMemo(() => resolveEffectiveModel(state), [state.sessionActiveModel, state.hostDefaultModel])
  const defsByType = useMemo(() => {
    const map = new Map<string, NodeDefinitionSummary>()
    for (const def of state.nodeDefinitions) map.set(def.type, def)
    return map
  }, [state.nodeDefinitions])

  const handleInspectNode = useCallback((nodeId: string): void => {
    selectNode(nodeId)
    setInspectorOpen(true)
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
          label: node.label ?? definition.title,
          params: node.params,
          status,
          ...(durationMs !== undefined ? { durationMs } : {}),
          ...(liveStream !== undefined ? { liveStream } : {}),
          ...(preview !== undefined ? { preview } : {}),
          activeModel: effectiveModel,
          availableModels: state.availableModels,
          availableWorkflows: state.workflows,
          onParamChange: updateNodeParam,
          onDelete: deleteNode,
          onInspect: handleInspectNode,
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
    defsByType,
    effectiveModel,
    updateNodeParam,
    deleteNode,
    handleInspectNode,
  ])

  const flowEdges: Edge[] = useMemo(() => {
    if (state.workflow === null) return []
    const nodeById = new Map(state.workflow.nodes.map(node => [node.id, node]))
    return state.workflow.edges.map((edge): Edge => {
      const sourceNode = nodeById.get(edge.source)
      const def = sourceNode !== undefined ? defsByType.get(sourceNode.type) : undefined
      const sourcePort = def?.outputs.find(port => port.id === edge.sourceHandle)
      const isFailEdge = edge.sourceHandle === 'fail'
      const stroke = isFailEdge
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
        animated: isRunning || activeBranch,
        style: {
          stroke,
          strokeWidth: activeBranch ? 2.6 : 1.8,
          opacity: sourceTrace !== undefined && !activeBranch ? 0.35 : 0.92,
        },
      }
    })
  }, [state.workflow, state.liveRun, defsByType])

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

  const handleEdgesChange = useCallback((changes: EdgeChange<Edge>[]): void => {
    if (state.workflow === null) return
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
  }, [state.workflow, flowEdges, setGraphNodesAndEdges])

  const handleConnect = useCallback((connection: Connection): void => {
    if (state.workflow === null) return
    const created = addEdge(connection, flowEdges)
    const nextEdges: WorkflowEdgeInstance[] = created.map(edge => ({
      id: edge.id,
      source: edge.source,
      sourceHandle: edge.sourceHandle ?? 'output',
      target: edge.target,
      targetHandle: edge.targetHandle ?? 'input',
    }))
    setGraphNodesAndEdges(state.workflow.nodes, nextEdges)
  }, [state.workflow, flowEdges, setGraphNodesAndEdges])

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
    const matches = state.nodeDefinitions.filter((def) => {
      if (query.length === 0) return true
      return (
        def.title.toLowerCase().includes(query)
        || def.category.toLowerCase().includes(query)
        || def.description.toLowerCase().includes(query)
        || def.type.toLowerCase().includes(query)
      )
    })
    return CATEGORY_ORDER
      .map(category => ({
        category,
        items: matches.filter(def => def.category === category),
      }))
      .filter(group => group.items.length > 0)
  }, [state.nodeDefinitions, nodeSearch])

  if (state.phase === 'loading' && state.workflow === null) {
    return (
      <div className={css.pageRoot}>
        <div className={css.centerMessage}>{t('loading')}</div>
      </div>
    )
  }

  if (state.phase === 'error' && state.workflow === null) {
    return (
      <div className={css.pageRoot}>
        <div className={css.centerMessage}>
          <p>{state.error ?? 'Failed to load Node Harness'}</p>
          <button type="button" className={css.primaryButton} onClick={retry}>{t('retry')}</button>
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
    <div className={css.pageRoot}>
      <header className={css.headerShell}>
        <div className={css.workflowInfoCard}>
          <div className={css.workflowTitleBlock}>
            <div className={css.workflowTitleRow}>
              <h1 className={css.workflowName}>{workflow.manifest.name}</h1>
              <span className={css.versionPill}>{`v${workflow.manifest.version}`}</span>
              {state.dirty && <span className={css.dirtyPill}>{t('unsavedChanges')}</span>}
            </div>
            <p className={css.workflowDescription}>{workflow.manifest.description}</p>
          </div>

          <div className={css.modelBadgesBlock}>
            <div className={css.badgeRow}>
              <span className={css.targetModelBadge}>
                {t('optimizedFor', { model: workflow.manifest.targetModel.optimizedForModel })}
              </span>
              <span className={css.activeModelBadge}>
                {t('runningWith', { model: `${effectiveModel.provider}/${effectiveModel.model}` })}
              </span>
              <button
                type="button"
                className={css.subtleButton}
                onClick={() => { setNotesExpanded(prev => !prev) }}
              >
                {t('toggleNotes')}
              </button>
            </div>
            {mismatch && (
              <div className={css.mismatchWarning} role="status">
                {t('modelMismatch', {
                  expected: workflow.manifest.targetModel.optimizedForModel,
                  actual: `${effectiveModel.provider}/${effectiveModel.model}`,
                })}
              </div>
            )}
          </div>
        </div>

        {notesExpanded && (
          <div className={css.optimizationNotesDrawer}>
            <div className={css.notesDrawerLine}>
              <strong>{`${t('optimizationNotesTitle')}: `}</strong>
              <span>{workflow.manifest.targetModel.optimizationNotes}</span>
            </div>
            <div className={css.notesDrawerLine}>
              <strong>{`${t('compatibleFamilies')}: `}</strong>
              <span>{workflow.manifest.targetModel.compatibleFamilies.join(', ')}</span>
            </div>
          </div>
        )}

        <div className={css.toolbar}>
          <div className={css.toolbarGroup}>
            <label className={css.toolbarSelectWrap}>
              <span className={css.toolbarLabel}>{t('workflowSelectLabel')}</span>
              <select
                className={css.toolbarSelect}
                value={workflow.id}
                onChange={(event: ChangeEvent<HTMLSelectElement>) => {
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
            </label>

            <button type="button" className={css.toolbarButton} disabled={state.saving} onClick={saveWorkflow}>
              {state.saving ? t('saving') : t('save')}
            </button>
            <button
              type="button"
              className={css.toolbarButton}
              onClick={() => {
                setSaveAsName(`${workflow.manifest.name} (Copy)`)
                setSaveAsOpen(true)
              }}
            >
              {t('saveAs')}
            </button>
            <button
              type="button"
              className={css.toolbarButton}
              onClick={() => { fileInputRef.current?.click() }}
            >
              {t('importJson')}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className={css.hiddenFileInput}
              onChange={handleImportFile}
            />
            <button type="button" className={css.toolbarButton} onClick={handleExportJson}>
              {t('exportJson')}
            </button>
          </div>

          <div className={css.toolbarGroup}>
            <button type="button" className={css.toolbarButton} onClick={openAddMenuAtToolbar}>
              {`+ ${t('addNode')}`}
            </button>

            <select
              className={css.toolbarSelectCompact}
              aria-label={t('runHistory')}
              value={state.liveRun ? `${state.liveRun.workflowSlug}::${state.liveRun.runId}` : ''}
              onChange={(event: ChangeEvent<HTMLSelectElement>) => {
                const raw = event.target.value
                if (raw.length === 0) return
                const [slug, runId] = raw.split('::')
                if (slug && runId) loadRun(slug, runId)
              }}
            >
              <option value="">{state.recentRuns.length > 0 ? `${t('runHistory')} (${String(state.recentRuns.length)})` : t('noRunsYet')}</option>
              {state.recentRuns.map(run => (
                <option key={`${run.workflowSlug}::${run.runId}`} value={`${run.workflowSlug}::${run.runId}`}>
                  {`${run.status.toUpperCase()} · ${run.workflowName} · ${run.runId}`}
                </option>
              ))}
            </select>

            <button
              type="button"
              className={css.toolbarButton}
              onClick={() => { void flowRef.current?.fitView({ padding: 0.16, duration: 250 }) }}
            >
              {t('fitView')}
            </button>

            <button
              type="button"
              className={`${css.toolbarButton} ${inspectorOpen ? css.toolbarButtonActive : ''}`}
              onClick={() => { setInspectorOpen(prev => !prev) }}
            >
              {t('toggleInspector')}
            </button>

            {isRunning ? (
              <button type="button" className={css.dangerButton} onClick={cancelRun}>
                {t('stopRun')}
              </button>
            ) : (
              <button type="button" className={css.primaryButton} onClick={startRun}>
                {t('runWorkflow')}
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
                {t('runStatusSummary', {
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
          }}
        >
          <ReactFlow<CanvasNode, Edge>
            nodes={flowNodes}
            edges={flowEdges}
            nodeTypes={NODE_TYPES}
            colorMode={colorScheme}
            onInit={(instance) => { flowRef.current = instance }}
            onNodesChange={handleNodesChange}
            onEdgesChange={handleEdgesChange}
            onConnect={handleConnect}
            onNodeClick={(_event, node) => { selectNode(node.id) }}
            onPaneContextMenu={handlePaneContextMenu}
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

          {addMenu !== null && (
            <div
              className={css.addNodeMenu}
              style={{ left: `${String(addMenu.x)}px`, top: `${String(addMenu.y)}px` }}
              onClick={(event) => { event.stopPropagation() }}
            >
              <input
                type="text"
                className={css.addNodeSearch}
                placeholder={t('searchNodesPlaceholder')}
                value={nodeSearch}
                autoFocus
                onChange={(event: ChangeEvent<HTMLInputElement>) => { setNodeSearch(event.target.value) }}
              />
              <div className={css.addNodeList}>
                {filteredGroupedNodes.length === 0 ? (
                  <div className={css.addNodeEmpty}>{t('noMatchingNodes')}</div>
                ) : (
                  filteredGroupedNodes.map(group => (
                    <div key={group.category} className={css.addNodeGroup}>
                      <div className={css.addNodeCategory}>{group.category}</div>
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
                          <span className={css.addNodeItemTitle}>{def.title}</span>
                          <span className={css.addNodeItemDesc}>{def.description}</span>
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
            t={t}
            workflow={workflow}
            selectedNode={selectedNode}
            liveRun={state.liveRun}
            onUpdateManifest={updateManifest}
            onClose={() => { setInspectorOpen(false) }}
          />
        )}
      </div>

      {saveAsOpen && (
        <div className={css.modalBackdrop} onClick={() => { setSaveAsOpen(false) }}>
          <div className={css.modalDialog} onClick={(event) => { event.stopPropagation() }}>
            <h2 className={css.modalTitle}>{t('saveAs')}</h2>
            <p className={css.modalHint}>{t('saveAsPrompt')}</p>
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
                Cancel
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
                {t('save')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
