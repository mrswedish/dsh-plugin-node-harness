/**
 * ComfyUI-inspired custom React Flow node component.
 * Displays category accent bar, live execution badge (`running`, `success` + ms,
 * `fail`, `skipped`), color-coded typed input/output ports, and inline widgets.
 */

import { memo, useEffect, useState, type ChangeEvent, type ReactNode } from 'react'
import { Handle, NodeResizer, Position, type Node, type NodeProps } from '@xyflow/react'
import type {
  ModelCatalogOption,
  ModelRef,
  NodeCategory,
  NodeDefinitionSummary,
  NodeLiveStream,
  NodeRunStatus,
  NodeWidgetSpec,
  PortDataType,
  RichPreviewPayload,
  WorkflowListEntry,
} from '../types.ts'
import { CATEGORY_LABELS, translateUi, type NodeHarnessUiLang } from './locales.ts'
import { RichPreviewBox } from './RichPreviewBox.tsx'
import css from './NodeHarnessPage.module.css'

/** Runtime data attached to each React Flow node on the Node Harness canvas. */
export interface CanvasNodeData extends Record<string, unknown> {
  readonly definition: NodeDefinitionSummary
  readonly label: string
  readonly lang: NodeHarnessUiLang
  readonly params: Readonly<Record<string, unknown>>
  readonly status: NodeRunStatus
  readonly durationMs?: number
  readonly liveStream?: NodeLiveStream
  readonly preview?: RichPreviewPayload
  readonly activeModel: ModelRef
  readonly availableModels: readonly ModelCatalogOption[]
  readonly availableWorkflows: readonly WorkflowListEntry[]
  readonly onParamChange: (nodeId: string, key: string, value: unknown) => void
  readonly onOpenPathPicker: (nodeId: string, key: string, mode: 'file' | 'folder' | 'save-file', currentValue: string) => void
  readonly onRename: (nodeId: string, nextLabel: string) => void
  readonly editingTitleRequest?: boolean
  readonly onRenameRequestConsumed?: () => void
  readonly onDuplicate: (nodeId: string) => void
  readonly onDelete: (nodeId: string) => void
  readonly onInspect: (nodeId: string) => void
  readonly onOpenHelp: (nodeId: string) => void
}

export type CanvasNode = Node<CanvasNodeData, 'workflowNode'>

/** Map port data type to a CSS class name for color-coded handles and badges. */
export function portTypeClass(type: PortDataType): string {
  switch (type) {
    case 'TEXT':
      return css.portText ?? ''
    case 'DOCUMENT':
      return css.portDocument ?? ''
    case 'PROMPT':
      return css.portPrompt ?? ''
    case 'JSON':
      return css.portJson ?? ''
    case 'VALIDATION':
      return css.portValidation ?? ''
    case 'METRICS':
      return css.portMetrics ?? ''
    case 'ANY':
      return css.portAny ?? ''
  }
}

/** Map node category to its header accent class. */
function categoryAccentClass(category: NodeCategory): string {
  switch (category) {
    case 'Input':
      return css.catInput ?? ''
    case 'Prompt & Context':
      return css.catPrompt ?? ''
    case 'Routing & Flow':
      return css.catRouting ?? ''
    case 'LLM':
      return css.catLlm ?? ''
    case 'Gates & Code':
      return css.catGate ?? ''
    case 'Eval & Meta-Harness':
      return css.catEval ?? ''
    case 'Output':
      return css.catOutput ?? ''
  }
}

function statusBadgeClass(status: NodeRunStatus): string {
  switch (status) {
    case 'running':
      return css.statusRunning ?? ''
    case 'success':
      return css.statusSuccess ?? ''
    case 'fail':
      return css.statusFail ?? ''
    case 'skipped':
      return css.statusSkipped ?? ''
    case 'idle':
      return css.statusIdle ?? ''
  }
}

function formatElapsed(ms: number): string {
  if (ms < 1000) return `${String(ms)}ms`
  return `${(ms / 1000).toFixed(1)}s`
}

function statusLabel(
  status: NodeRunStatus,
  durationMs: number | undefined,
  liveStream: NodeLiveStream | undefined,
  lang: NodeHarnessUiLang,
): string {
  switch (status) {
    case 'running': {
      const elapsed = liveStream?.elapsedMs ?? durationMs
      const suffix = elapsed !== undefined ? ` ${formatElapsed(elapsed)}` : ''
      if (liveStream?.phase === 'thinking') return `${lang === 'sv' ? '● Tänker…' : '● Thinking…'}${suffix}`
      if (liveStream?.phase === 'generating') return `${lang === 'sv' ? '● Genererar…' : '● Generating…'}${suffix}`
      return `${lang === 'sv' ? '● Kör…' : '● Running…'}${suffix}`
    }
    case 'success':
      return durationMs !== undefined
        ? `${translateUi(lang, 'statusSuccess')} · ${formatElapsed(durationMs)}`
        : translateUi(lang, 'statusSuccess')
    case 'fail':
      return durationMs !== undefined
        ? `${translateUi(lang, 'statusFail')} · ${formatElapsed(durationMs)}`
        : translateUi(lang, 'statusFail')
    case 'skipped':
      return translateUi(lang, 'statusSkipped')
    case 'idle':
      return translateUi(lang, 'statusIdle')
  }
}

function tailPreview(text: string, maxChars = 220): string {
  const trimmed = text.trim()
  if (trimmed.length <= maxChars) return trimmed
  return `…${trimmed.slice(-maxChars)}`
}

function renderWidget(
  nodeId: string,
  widget: NodeWidgetSpec,
  rawValue: unknown,
  lang: NodeHarnessUiLang,
  activeModel: ModelRef,
  availableModels: readonly ModelCatalogOption[],
  availableWorkflows: readonly WorkflowListEntry[],
  onChange: (nodeId: string, key: string, value: unknown) => void,
  onOpenPathPicker: (nodeId: string, key: string, mode: 'file' | 'folder' | 'save-file', currentValue: string) => void,
): ReactNode {
  const value = rawValue ?? widget.defaultValue

  if (widget.type === 'boolean') {
    const checked = typeof value === 'boolean' ? value : Boolean(widget.defaultValue)
    return (
      <label key={widget.key} className={`${css.widgetCheckboxRow} nodrag`} title={widget.description ?? widget.placeholder ?? widget.label}>
        <input
          type="checkbox"
          checked={checked}
          onChange={(event: ChangeEvent<HTMLInputElement>) => {
            onChange(nodeId, widget.key, event.target.checked)
          }}
        />
        <span className={css.widgetCheckboxLabel}>{widget.label}</span>
      </label>
    )
  }

  if (widget.type === 'select') {
    const strVal = typeof value === 'string' ? value : String(widget.defaultValue)
    return (
      <div key={widget.key} className={`${css.widgetField} nodrag`}>
        <label className={css.widgetLabel} title={widget.description ?? widget.placeholder ?? widget.label}>{widget.label}</label>
        <select
          className={css.widgetSelect}
          value={strVal}
          onChange={(event: ChangeEvent<HTMLSelectElement>) => {
            onChange(nodeId, widget.key, event.target.value)
          }}
        >
          {(widget.options ?? []).map(opt => (
            <option key={opt.value} value={opt.value}>{opt.label}</option>
          ))}
        </select>
      </div>
    )
  }

  if (widget.type === 'model') {
    const strVal = typeof value === 'string' ? value : ''
    const activeLabel = `${activeModel.provider}/${activeModel.model}`
    return (
      <div key={widget.key} className={`${css.widgetField} nodrag`}>
        <label className={css.widgetLabel} title={widget.description ?? widget.placeholder ?? widget.label}>{widget.label}</label>
        <select
          className={css.widgetSelect}
          value={strVal}
          onChange={(event: ChangeEvent<HTMLSelectElement>) => {
            onChange(nodeId, widget.key, event.target.value)
          }}
        >
          <option value="">{translateUi(lang, 'inheritActiveModel', { model: activeLabel })}</option>
          {availableModels.map((entry) => {
            const route = `${entry.provider}/${entry.model}`
            return (
              <option key={route} value={route}>{entry.label}</option>
            )
          })}
          {strVal.length > 0 && !availableModels.some(e => `${e.provider}/${e.model}` === strVal) && (
            <option value={strVal}>{strVal}</option>
          )}
        </select>
      </div>
    )
  }

  if (widget.type === 'workflow') {
    const strVal = typeof value === 'string' ? value : String(widget.defaultValue)
    const workflowPaths = availableWorkflows.map(entry => ({
      path: `.dsh-workflows/${entry.fileName}`,
      label: `${entry.manifest.name} (.dsh-workflows/${entry.fileName})`,
    }))
    return (
      <div key={widget.key} className={`${css.widgetField} nodrag`}>
        <label className={css.widgetLabel}>{widget.label}</label>
        <select
          className={css.widgetSelect}
          value={strVal}
          onChange={(event: ChangeEvent<HTMLSelectElement>) => {
            onChange(nodeId, widget.key, event.target.value)
          }}
        >
          {workflowPaths.map(item => (
            <option key={item.path} value={item.path}>{item.label}</option>
          ))}
          {strVal.length > 0 && !workflowPaths.some(item => item.path === strVal) && (
            <option value={strVal}>{strVal}</option>
          )}
        </select>
      </div>
    )
  }

  if (widget.type === 'number') {
    const numVal = typeof value === 'number' ? String(value) : String(widget.defaultValue)
    return (
      <div key={widget.key} className={`${css.widgetField} nodrag`}>
        <label className={css.widgetLabel}>{widget.label}</label>
        <input
          type="number"
          className={css.widgetInput}
          value={numVal}
          min={widget.min}
          max={widget.max}
          step={widget.step}
          onChange={(event: ChangeEvent<HTMLInputElement>) => {
            const parsed = Number(event.target.value)
            onChange(nodeId, widget.key, Number.isFinite(parsed) ? parsed : widget.defaultValue)
          }}
        />
      </div>
    )
  }

  if (widget.type === 'textarea') {
    const strVal = typeof value === 'string' ? value : String(widget.defaultValue)
    return (
      <div key={widget.key} className={`${css.widgetField} nodrag nowheel`}>
        <label className={css.widgetLabel}>{widget.label}</label>
        <textarea
          className={css.widgetTextarea}
          rows={widget.rows ?? 4}
          value={strVal}
          placeholder={widget.placeholder}
          onChange={(event: ChangeEvent<HTMLTextAreaElement>) => {
            onChange(nodeId, widget.key, event.target.value)
          }}
        />
      </div>
    )
  }

  if (widget.type === 'file' || widget.type === 'folder' || widget.type === 'save-file') {
    const strVal = typeof value === 'string' ? value : String(widget.defaultValue)
    const pickerMode = widget.type
    return (
      <div key={widget.key} className={`${css.widgetField} nodrag`}>
        <label className={css.widgetLabel}>{widget.label}</label>
        <div className={css.widgetPathRow}>
          <input
            type="text"
            className={`${css.widgetInput} ${css.widgetPathInput}`}
            value={strVal}
            placeholder={widget.placeholder}
            onChange={(event: ChangeEvent<HTMLInputElement>) => {
              onChange(nodeId, widget.key, event.target.value)
            }}
          />
          <button
            type="button"
            className={`${css.widgetBrowseButton} nodrag nopan`}
            onPointerDown={(event) => { event.stopPropagation() }}
            onMouseDown={(event) => { event.stopPropagation() }}
            onClick={(event) => {
              event.stopPropagation()
              onOpenPathPicker(nodeId, widget.key, pickerMode, strVal)
            }}
          >
            {translateUi(lang, 'browseButton')}
          </button>
        </div>
      </div>
    )
  }

  const strVal = typeof value === 'string' ? value : String(widget.defaultValue)
  return (
    <div key={widget.key} className={`${css.widgetField} nodrag`}>
      <label className={css.widgetLabel} title={widget.description ?? widget.placeholder ?? widget.label}>{widget.label}</label>
      <input
        type="text"
        className={css.widgetInput}
        value={strVal}
        placeholder={widget.placeholder}
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          onChange(nodeId, widget.key, event.target.value)
        }}
      />
    </div>
  )
}

/** Custom ComfyUI-style graph node rendered inside `@xyflow/react`. */
export const WorkflowNodeCard = memo(function WorkflowNodeCard({ id, data, selected }: NodeProps<CanvasNode>): ReactNode {
  const {
    definition,
    label,
    lang,
    params,
    status,
    durationMs,
    liveStream,
    preview,
    activeModel,
    availableModels,
    availableWorkflows,
    onParamChange,
    onOpenPathPicker,
    onRename,
    editingTitleRequest,
    onRenameRequestConsumed,
    onDuplicate,
    onDelete,
    onInspect,
    onOpenHelp,
  } = data
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [editingTitle, setEditingTitle] = useState(false)
  const [draftTitle, setDraftTitle] = useState(label)

  useEffect(() => {
    if (editingTitleRequest === true) {
      setDraftTitle(label)
      setEditingTitle(true)
      onRenameRequestConsumed?.()
    }
  }, [editingTitleRequest, label, onRenameRequestConsumed])

  const commitTitle = (): void => {
    setEditingTitle(false)
    if (draftTitle.trim() !== label.trim()) {
      onRename(id, draftTitle)
    }
  }

  const primaryWidgets = definition.widgets.filter(widget => widget.advanced !== true)
  const advancedWidgets = definition.widgets.filter(widget => widget.advanced === true)

  const activeLiveText = liveStream === undefined
    ? ''
    : liveStream.phase === 'generating' && liveStream.responseText.length > 0
      ? tailPreview(liveStream.responseText)
      : liveStream.reasoningText.length > 0
        ? tailPreview(liveStream.reasoningText)
        : ''

  return (
    <div
      className={[
        css.nodeCard,
        selected ? css.nodeCardSelected : '',
        status === 'running' ? css.nodeCardRunning : '',
        status === 'success' ? css.nodeCardSuccess : '',
        status === 'fail' ? css.nodeCardFail : '',
        status === 'skipped' ? css.nodeCardSkipped : '',
      ].filter(Boolean).join(' ')}
    >
      <NodeResizer
        minWidth={290}
        minHeight={170}
        isVisible={selected}
        lineClassName={css.resizerLine ?? ''}
        handleClassName={css.resizerHandle ?? ''}
      />
      <div className={`${css.nodeHeader} ${categoryAccentClass(definition.category)}`}>
        <div className={css.nodeHeaderTop}>
          <span className={css.nodeCategoryTag}>{CATEGORY_LABELS[lang][definition.category]}</span>
          <div className={css.nodeHeaderActions}>
            <span
              className={`${css.nodeStatusPill} ${statusBadgeClass(status)}`}
              title={status === 'skipped' ? translateUi(lang, 'statusSkippedDetail') : undefined}
            >
              {statusLabel(status, durationMs, liveStream, lang)}
            </span>
            <button
              type="button"
              className={`${css.nodeMiniButton} nodrag nopan`}
              title={translateUi(lang, 'nodeHelpButton')}
              aria-label={translateUi(lang, 'nodeHelpButton')}
              onPointerDown={(event) => { event.stopPropagation() }}
              onMouseDown={(event) => { event.stopPropagation() }}
              onClick={(event) => {
                event.stopPropagation()
                onOpenHelp(id)
              }}
            >
              ?
            </button>
            <button
              type="button"
              className={`${css.nodeMiniButton} nodrag nopan`}
              title={translateUi(lang, 'inspectNode')}
              onPointerDown={(event) => { event.stopPropagation() }}
              onMouseDown={(event) => { event.stopPropagation() }}
              onClick={(event) => {
                event.stopPropagation()
                onInspect(id)
              }}
            >
              {translateUi(lang, 'traceButton')}
            </button>
            <button
              type="button"
              className={`${css.nodeMiniButton} nodrag nopan`}
              title={`${translateUi(lang, 'duplicateNode')} (⌘D)`}
              aria-label={translateUi(lang, 'duplicateNode')}
              onPointerDown={(event) => { event.stopPropagation() }}
              onMouseDown={(event) => { event.stopPropagation() }}
              onClick={(event) => {
                event.stopPropagation()
                onDuplicate(id)
              }}
            >
              ⧉
            </button>
            <button
              type="button"
              className={`${css.nodeMiniButton} ${css.nodeMiniDanger} nodrag nopan`}
              title={translateUi(lang, 'deleteNode')}
              aria-label={translateUi(lang, 'deleteNode')}
              onPointerDown={(event) => { event.stopPropagation() }}
              onMouseDown={(event) => { event.stopPropagation() }}
              onClick={(event) => {
                event.stopPropagation()
                onDelete(id)
              }}
            >
              ×
            </button>
          </div>
        </div>
        {editingTitle ? (
          <input
            type="text"
            className={`${css.nodeTitleInput} nodrag nopan`}
            value={draftTitle}
            autoFocus
            onPointerDown={(event) => { event.stopPropagation() }}
            onMouseDown={(event) => { event.stopPropagation() }}
            onChange={(event: ChangeEvent<HTMLInputElement>) => { setDraftTitle(event.target.value) }}
            onBlur={commitTitle}
            onKeyDown={(event) => {
              event.stopPropagation()
              if (event.key === 'Enter') commitTitle()
              if (event.key === 'Escape') {
                setDraftTitle(label)
                setEditingTitle(false)
              }
            }}
          />
        ) : (
          <div
            className={css.nodeTitle}
            title={translateUi(lang, 'renameHint')}
            onDoubleClick={(event) => {
              event.stopPropagation()
              setDraftTitle(label)
              setEditingTitle(true)
            }}
          >
            {label}
          </div>
        )}
        <div className={css.nodeTypeId}>{definition.type}</div>
      </div>

      {status === 'running' && liveStream !== undefined && (
        <div
          className={`${css.liveStreamBox} nodrag`}
          onClick={(event) => {
            event.stopPropagation()
            onInspect(id)
          }}
        >
          <div className={css.liveStreamMeta}>
            <span className={css.livePhaseLabel}>
              {liveStream.phase === 'thinking'
                ? 'Thinking / Reasoning'
                : liveStream.phase === 'generating'
                  ? 'Generating response'
                  : 'Connecting to model…'}
            </span>
            <span className={css.liveCounters}>
              {`${String(liveStream.reasoningChars)} think · ${String(liveStream.responseChars)} out`}
            </span>
          </div>
          {liveStream.warning !== undefined && liveStream.warning.length > 0 && (
            <div className={css.liveWarningBox} role="alert">{`⚠ ${liveStream.warning}`}</div>
          )}
          {activeLiveText.length > 0 && (
            <pre className={css.liveStreamPreview}>{activeLiveText}</pre>
          )}
        </div>
      )}

      <div className={css.portsSection}>
        <div className={css.portsColumn}>
          {definition.inputs.map(port => (
            <div key={port.id} className={css.portRowInput} title={port.description ?? port.type}>
              <Handle
                type="target"
                position={Position.Left}
                id={port.id}
                className={`${css.portHandle} ${portTypeClass(port.type)}`}
              />
              <span className={css.portLabel}>{port.label}</span>
              <span className={`${css.portTypeChip} ${portTypeClass(port.type)}`}>{port.type}</span>
            </div>
          ))}
        </div>

        <div className={css.portsColumnRight}>
          {definition.outputs.map(port => (
            <div key={port.id} className={css.portRowOutput} title={port.description ?? port.type}>
              <span className={`${css.portTypeChip} ${portTypeClass(port.type)}`}>{port.type}</span>
              <span className={css.portLabel}>{port.label}</span>
              <Handle
                type="source"
                position={Position.Right}
                id={port.id}
                className={`${css.portHandle} ${portTypeClass(port.type)}`}
              />
            </div>
          ))}
        </div>
      </div>

      {preview !== undefined && (
        <div className={css.inlinePreviewWrapper}>
          <RichPreviewBox preview={preview} compact />
        </div>
      )}

      {(primaryWidgets.length > 0 || advancedWidgets.length > 0) && (
        <div className={css.widgetsSection}>
          {primaryWidgets.map(widget => (
            renderWidget(id, widget, params[widget.key], lang, activeModel, availableModels, availableWorkflows, onParamChange, onOpenPathPicker)
          ))}
          {advancedWidgets.length > 0 && (
            <div className={`${css.advancedBlock} nodrag`}>
              <button
                type="button"
                className={css.advancedToggle}
                onClick={(event) => {
                  event.stopPropagation()
                  setAdvancedOpen(prev => !prev)
                }}
              >
                <span>{`${advancedOpen ? '▾' : '▸'} ${translateUi(lang, 'advancedLabel')} (${String(advancedWidgets.length)})`}</span>
              </button>
              {advancedOpen && (
                <div className={css.advancedSection}>
                  {advancedWidgets.map(widget => (
                    renderWidget(id, widget, params[widget.key], lang, activeModel, availableModels, availableWorkflows, onParamChange, onOpenPathPicker)
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
})
