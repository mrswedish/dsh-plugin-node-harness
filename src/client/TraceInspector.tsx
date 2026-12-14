/**
 * Transparency / Trace Inspector side panel.
 * Exposes every raw input, exact composed prompt, verbatim model response,
 * parsed output, deterministic gate errors, disk trace path, and editable
 * workflow manifest metadata. Nothing is a black box.
 */

import { useEffect, useMemo, useState, type ChangeEvent, type ReactNode } from 'react'
import type {
  LiveRunState,
  NodeDefinitionSummary,
  NodeLiveStream,
  NodeTraceRecord,
  RunHistoryEntry,
  WorkflowDocument,
  WorkflowManifest,
  WorkflowNodeInstance,
} from '../types.ts'
import { CATEGORY_LABELS, NODE_TYPE_I18N, type NodeHarnessLocaleKey, type NodeHarnessUiLang } from './locales.ts'
import { RichPreviewBox } from './RichPreviewBox.tsx'
import css from './NodeHarnessPage.module.css'

type LocalTranslateFn = (key: NodeHarnessLocaleKey, vars?: Readonly<Record<string, string>>) => string

export interface TraceInspectorProps {
  readonly t: LocalTranslateFn
  readonly lang: NodeHarnessUiLang
  readonly workflow: WorkflowDocument
  readonly selectedNode: WorkflowNodeInstance | null
  readonly selectedNodeDef?: NodeDefinitionSummary | undefined
  readonly requestedTab?: 'trace' | 'help' | undefined
  readonly requestedTabSeq?: number | undefined
  readonly liveRun: LiveRunState | null
  readonly compareRun: LiveRunState | null
  readonly recentRuns: readonly RunHistoryEntry[]
  readonly onLoadCompareRun: (workflowSlug: string, runId: string) => void
  readonly onClearCompareRun: () => void
  readonly onUpdateManifest: (manifest: WorkflowManifest) => void
  readonly onClose: () => void
}

type InspectorTab = 'trace' | 'output' | 'diff' | 'manifest' | 'help'

interface LineDiffRow {
  readonly kind: 'same' | 'add' | 'del'
  readonly text: string
}

/** Lightweight zero-dependency LCS line diff (capped safely for instant UI rendering). */
function computeLineDiff(beforeText: string, afterText: string): readonly LineDiffRow[] {
  const a = beforeText.replace(/\r\n/gu, '\n').split('\n').slice(0, 180)
  const b = afterText.replace(/\r\n/gu, '\n').split('\n').slice(0, 180)
  const m = a.length
  const n = b.length
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0))
  for (let i = m - 1; i >= 0; i -= 1) {
    const row = dp[i]
    const nextRow = dp[i + 1]
    if (row === undefined || nextRow === undefined) continue
    for (let j = n - 1; j >= 0; j -= 1) {
      row[j] = a[i] === b[j]
        ? (nextRow[j + 1] ?? 0) + 1
        : Math.max(nextRow[j] ?? 0, row[j + 1] ?? 0)
    }
  }
  const out: LineDiffRow[] = []
  let i = 0
  let j = 0
  while (i < m && j < n) {
    const lineA = a[i] ?? ''
    const lineB = b[j] ?? ''
    if (lineA === lineB) {
      out.push({ kind: 'same', text: lineA })
      i += 1
      j += 1
    } else if ((dp[i + 1]?.[j] ?? 0) >= (dp[i]?.[j + 1] ?? 0)) {
      out.push({ kind: 'del', text: lineA })
      i += 1
    } else {
      out.push({ kind: 'add', text: lineB })
      j += 1
    }
  }
  while (i < m) {
    out.push({ kind: 'del', text: a[i] ?? '' })
    i += 1
  }
  while (j < n) {
    out.push({ kind: 'add', text: b[j] ?? '' })
    j += 1
  }
  return out
}

function formatSignedDelta(delta: number, unit: string): string {
  if (delta === 0) return `0${unit}`
  const sign = delta > 0 ? '+' : ''
  return `${sign}${String(delta)}${unit}`
}

function stringifyPretty(value: unknown): string {
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

function renderTraceBody(trace: NodeTraceRecord, runDir: string, t: LocalTranslateFn): ReactNode {
  return (
    <div className={css.inspectorBody}>
      <div className={css.traceMetricsGrid}>
        <div className={css.metricBox}>
          <span className={css.metricLabel}>{t('sectionLatency')}</span>
          <span className={css.metricValue}>{`${String(trace.durationMs)} ms`}</span>
        </div>
        <div className={css.metricBox}>
          <span className={css.metricLabel}>Status</span>
          <span className={css.metricValue}>{trace.status.toUpperCase()}</span>
        </div>
        {trace.modelUsed !== undefined && (
          <div className={css.metricBox}>
            <span className={css.metricLabel}>{t('sectionModelUsed')}</span>
            <span className={css.metricValue}>{`${trace.modelUsed.provider}/${trace.modelUsed.model}`}</span>
          </div>
        )}
        {trace.tokenUsage !== undefined && (
          <div className={css.metricBox}>
            <span className={css.metricLabel}>{t('sectionTokens')}</span>
            <span className={css.metricValue}>
              {`${String(trace.tokenUsage.inputTokens)} in / ${String(trace.tokenUsage.outputTokens)} out (${String(trace.tokenUsage.totalTokens)})`}
            </span>
          </div>
        )}
      </div>

      {trace.metrics !== undefined && Object.keys(trace.metrics).length > 0 && (
        <div className={css.traceSection}>
          <div className={css.traceSectionTitle}>Meta-Harness metrics</div>
          <div className={css.traceMetricsGrid}>
            {Object.entries(trace.metrics).map(([key, val]) => (
              <div key={key} className={css.metricBox}>
                <span className={css.metricLabel}>{key}</span>
                <span className={css.metricValue}>{String(val)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {trace.activeOutputPorts.length > 0 && (
        <div className={css.traceSection}>
          <div className={css.traceSectionTitle}>{t('sectionActivePorts')}</div>
          <div className={css.portChipsRow}>
            {trace.activeOutputPorts.map(port => (
              <span key={port} className={css.activePortBadge}>{port}</span>
            ))}
          </div>
        </div>
      )}

      {trace.validationErrors.length > 0 && (
        <div className={css.traceSection}>
          <div className={`${css.traceSectionTitle} ${css.traceErrorTitle}`}>{t('sectionValidationErrors')}</div>
          <ul className={css.errorList}>
            {trace.validationErrors.map((err, idx) => (
              <li key={idx}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {trace.preview !== undefined && (
        <div className={css.traceSection}>
          <div className={css.traceSectionTitle}>Formatted preview</div>
          <RichPreviewBox preview={trace.preview} />
        </div>
      )}

      {trace.savedFilePath !== undefined && (
        <div className={css.traceSection}>
          <div className={css.traceSectionTitle}>{t('sectionSavedFile')}</div>
          <code className={css.pathBlock}>{trace.savedFilePath}</code>
        </div>
      )}

      {trace.composedPrompt !== undefined && (
        <div className={css.traceSection}>
          <div className={css.traceSectionTitle}>{t('sectionComposedPrompt')}</div>
          {trace.composedPrompt.system !== undefined && trace.composedPrompt.system.length > 0 && (
            <>
              <div className={css.traceSubLabel}>{t('sectionSystemPrompt')}</div>
              <pre className={css.tracePre}>{trace.composedPrompt.system}</pre>
            </>
          )}
          <div className={css.traceSubLabel}>{t('sectionUserPrompt')}</div>
          <pre className={css.tracePre}>{trace.composedPrompt.user}</pre>
        </div>
      )}

      {trace.reasoning !== undefined && trace.reasoning.length > 0 && (
        <div className={css.traceSection}>
          <div className={css.traceSectionTitle}>{t('sectionReasoning')}</div>
          <pre className={css.tracePre}>{trace.reasoning}</pre>
        </div>
      )}

      {trace.rawModelResponse !== undefined && (
        <div className={css.traceSection}>
          <div className={css.traceSectionTitle}>{t('sectionRawResponse')}</div>
          <pre className={css.tracePre}>{trace.rawModelResponse}</pre>
        </div>
      )}

      <div className={css.traceSection}>
        <div className={css.traceSectionTitle}>{t('sectionParsedOutput')}</div>
        <pre className={css.tracePre}>{stringifyPretty(trace.parsedOutput)}</pre>
      </div>

      <div className={css.traceSection}>
        <div className={css.traceSectionTitle}>{t('sectionInputs')}</div>
        <pre className={css.tracePre}>{stringifyPretty(trace.inputs)}</pre>
      </div>

      {trace.notes !== undefined && trace.notes.length > 0 && (
        <div className={css.traceSection}>
          <div className={css.traceSectionTitle}>{t('sectionNotes')}</div>
          <ul className={css.notesList}>
            {trace.notes.map((note, idx) => (
              <li key={idx}>{note}</li>
            ))}
          </ul>
        </div>
      )}

      {runDir.length > 0 && (
        <div className={css.traceSection}>
          <div className={css.traceSectionTitle}>{t('sectionTracePath')}</div>
          <code className={css.pathBlock}>{runDir}</code>
        </div>
      )}
    </div>
  )
}

function renderLiveStreamBody(stream: NodeLiveStream, t: LocalTranslateFn): ReactNode {
  const phaseText = stream.phase === 'thinking'
    ? '● LIVE · Thinking / Reasoning…'
    : stream.phase === 'generating'
      ? '● LIVE · Generating response…'
      : '● LIVE · Preparing model call…'
  return (
    <div className={css.inspectorBody}>
      <div className={css.liveBanner}>{phaseText}</div>
      {stream.warning !== undefined && stream.warning.length > 0 && (
        <div className={css.liveWarningBox} role="alert">{`⚠ ${stream.warning}`}</div>
      )}
      <div className={css.traceMetricsGrid}>
        <div className={css.metricBox}>
          <span className={css.metricLabel}>{t('sectionLatency')}</span>
          <span className={css.metricValue}>{`${(stream.elapsedMs / 1000).toFixed(1)} s`}</span>
        </div>
        {stream.model !== undefined && (
          <div className={css.metricBox}>
            <span className={css.metricLabel}>{t('sectionModelUsed')}</span>
            <span className={css.metricValue}>{`${stream.model.provider}/${stream.model.model}`}</span>
          </div>
        )}
        <div className={css.metricBox}>
          <span className={css.metricLabel}>Thinking chars</span>
          <span className={css.metricValue}>{String(stream.reasoningChars)}</span>
        </div>
        <div className={css.metricBox}>
          <span className={css.metricLabel}>Response chars</span>
          <span className={css.metricValue}>{String(stream.responseChars)}</span>
        </div>
      </div>

      {stream.responseText.length > 0 && (
        <div className={css.traceSection}>
          <div className={css.traceSectionTitle}>{`${t('sectionRawResponse')} (live)`}</div>
          <pre className={css.tracePre}>{stream.responseText}</pre>
        </div>
      )}

      {stream.reasoningText.length > 0 && (
        <div className={css.traceSection}>
          <div className={css.traceSectionTitle}>{`${t('sectionReasoning')} (live)`}</div>
          <pre className={css.tracePre}>{stream.reasoningText}</pre>
        </div>
      )}
    </div>
  )
}

/** Right-side Transparency Inspector with Node Trace, Final Output, Run Diff, and Manifest tabs. */
export function TraceInspector({
  t,
  lang,
  workflow,
  selectedNode,
  selectedNodeDef,
  requestedTab,
  requestedTabSeq,
  liveRun,
  compareRun,
  recentRuns,
  onLoadCompareRun,
  onClearCompareRun,
  onUpdateManifest,
  onClose,
}: TraceInspectorProps): ReactNode {
  const [tab, setTab] = useState<InspectorTab>('trace')
  useEffect(() => {
    if (requestedTab !== undefined && requestedTabSeq !== undefined && requestedTabSeq > 0) {
      setTab(requestedTab)
    }
  }, [requestedTab, requestedTabSeq])
  const selectedTrace = selectedNode !== null ? liveRun?.tracesByNodeId[selectedNode.id] : undefined
  const selectedStatus = selectedNode !== null ? liveRun?.nodeStatuses[selectedNode.id] : undefined
  const selectedLiveStream = selectedNode !== null ? liveRun?.liveStreamsByNodeId?.[selectedNode.id] : undefined
  const manifest = workflow.manifest

  const comparableRuns = useMemo(() => (
    recentRuns.filter(r => liveRun === null || r.runId !== liveRun.runId)
  ), [recentRuns, liveRun])

  const previousSameWorkflowRun = useMemo(() => {
    if (liveRun === null) return comparableRuns[0]
    return comparableRuns.find(r => r.workflowSlug === liveRun.workflowSlug) ?? comparableRuns[0]
  }, [comparableRuns, liveRun])

  const outputDiffRows = useMemo(() => {
    if (liveRun === null || compareRun === null) return []
    const aText = compareRun.summary?.finalOutput !== undefined ? stringifyPretty(compareRun.summary.finalOutput) : ''
    const bText = liveRun.summary?.finalOutput !== undefined ? stringifyPretty(liveRun.summary.finalOutput) : ''
    return computeLineDiff(aText, bText)
  }, [liveRun, compareRun])

  const updateManifestField = (patch: Partial<WorkflowManifest>): void => {
    onUpdateManifest({
      ...manifest,
      ...patch,
    })
  }

  const updateTargetModel = (patch: Partial<WorkflowManifest['targetModel']>): void => {
    onUpdateManifest({
      ...manifest,
      targetModel: {
        ...manifest.targetModel,
        ...patch,
      },
    })
  }

  return (
    <aside className={css.inspectorPanel} aria-label={t('inspectorTitle')}>
      <div className={css.inspectorHeader}>
        <div className={css.inspectorHeaderTitle}>
          <span>{t('inspectorTitle')}</span>
          {selectedNode !== null && (tab === 'trace' || tab === 'help') && (
            <span className={css.inspectorNodeBadge} title={selectedNode.label ?? selectedNode.id}>
              {selectedNode.label ?? selectedNode.id}
            </span>
          )}
        </div>
        <button type="button" className={css.iconCloseButton} onClick={onClose} aria-label="Close inspector">
          ×
        </button>
      </div>

      <div className={css.inspectorTabs} role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'trace'}
          className={`${css.inspectorTab} ${tab === 'trace' ? css.inspectorTabActive : ''}`}
          onClick={() => { setTab('trace') }}
        >
          {t('inspectorTabTrace')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'output'}
          className={`${css.inspectorTab} ${tab === 'output' ? css.inspectorTabActive : ''}`}
          onClick={() => { setTab('output') }}
        >
          {t('inspectorTabOutput')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'diff'}
          className={`${css.inspectorTab} ${tab === 'diff' ? css.inspectorTabActive : ''}`}
          onClick={() => { setTab('diff') }}
        >
          {t('inspectorTabDiff')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'manifest'}
          className={`${css.inspectorTab} ${tab === 'manifest' ? css.inspectorTabActive : ''}`}
          onClick={() => { setTab('manifest') }}
        >
          {t('inspectorTabManifest')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'help'}
          className={`${css.inspectorTab} ${tab === 'help' ? css.inspectorTabActive : ''}`}
          onClick={() => { setTab('help') }}
        >
          {t('inspectorTabHelp')}
        </button>
      </div>

      {tab === 'trace' && (
        selectedNode === null
          ? <div className={css.inspectorEmpty}>{t('selectNodeHint')}</div>
          : selectedStatus === 'running' && selectedLiveStream !== undefined
            ? renderLiveStreamBody(selectedLiveStream, t)
            : selectedTrace === undefined
              ? (
                <div className={css.inspectorEmpty}>
                  <p>{t('noTraceForNode')}</p>
                  <div className={css.traceSection}>
                    <div className={css.traceSectionTitle}>{t('nodeConfigTitle')}</div>
                    <pre className={css.tracePre}>{stringifyPretty(selectedNode.params)}</pre>
                  </div>
                </div>
              )
              : renderTraceBody(selectedTrace, liveRun?.runDir ?? '', t)
      )}

      {tab === 'output' && (
        <div className={css.inspectorBody}>
          {liveRun?.summary === undefined ? (
            <div className={css.inspectorEmpty}>{t('noFinalOutputYet')}</div>
          ) : (
            <>
              <div className={css.traceMetricsGrid}>
                <div className={css.metricBox}>
                  <span className={css.metricLabel}>Run status</span>
                  <span className={css.metricValue}>{liveRun.summary.status.toUpperCase()}</span>
                </div>
                <div className={css.metricBox}>
                  <span className={css.metricLabel}>{t('sectionLatency')}</span>
                  <span className={css.metricValue}>{`${String(liveRun.summary.totalDurationMs)} ms`}</span>
                </div>
                <div className={css.metricBox}>
                  <span className={css.metricLabel}>{t('sectionTokens')}</span>
                  <span className={css.metricValue}>{String(liveRun.summary.tokenUsage.totalTokens)}</span>
                </div>
                <div className={css.metricBox}>
                  <span className={css.metricLabel}>{t('sectionModelUsed')}</span>
                  <span className={css.metricValue}>{`${liveRun.summary.activeModel.provider}/${liveRun.summary.activeModel.model}`}</span>
                </div>
              </div>

              {liveRun.summary.metrics !== undefined && Object.keys(liveRun.summary.metrics).length > 0 && (
                <div className={css.traceSection}>
                  <div className={css.traceSectionTitle}>Meta-Harness eval metrics</div>
                  <div className={css.traceMetricsGrid}>
                    {Object.entries(liveRun.summary.metrics).map(([key, val]) => (
                      <div key={key} className={css.metricBox}>
                        <span className={css.metricLabel}>{key}</span>
                        <span className={css.metricValue}>{String(val)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {liveRun.summary.savedFiles.length > 0 && (
                <div className={css.traceSection}>
                  <div className={css.traceSectionTitle}>{t('sectionSavedFile')}</div>
                  {liveRun.summary.savedFiles.map(file => (
                    <code key={file} className={css.pathBlock}>{file}</code>
                  ))}
                </div>
              )}

              {liveRun.summary.error !== undefined && (
                <div className={css.traceSection}>
                  <div className={`${css.traceSectionTitle} ${css.traceErrorTitle}`}>Run error</div>
                  <pre className={css.tracePre}>{liveRun.summary.error}</pre>
                </div>
              )}

              <div className={css.traceSection}>
                <div className={css.traceSectionTitle}>{t('inspectorTabOutput')}</div>
                <pre className={css.outputRenderedBox}>
                  {liveRun.summary.finalOutput !== undefined
                    ? stringifyPretty(liveRun.summary.finalOutput)
                    : 'No output node was activated during this run.'}
                </pre>
              </div>

              <div className={css.traceSection}>
                <div className={css.traceSectionTitle}>{t('sectionTracePath')}</div>
                <code className={css.pathBlock}>{liveRun.summary.runDir}</code>
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'diff' && (
        <div className={css.inspectorBody}>
          {liveRun === null ? (
            <div className={css.inspectorEmpty}>{t('diffNoRuns')}</div>
          ) : (
            <>
              <div className={css.traceSection}>
                <label className={css.widgetLabel}>{t('diffSelectBaseline')}</label>
                <div className={css.widgetPathRow}>
                  <select
                    className={`${css.widgetSelect} ${css.widgetPathInput}`}
                    value={compareRun !== null ? `${compareRun.workflowSlug}::${compareRun.runId}` : ''}
                    onChange={(event: ChangeEvent<HTMLSelectElement>) => {
                      const raw = event.target.value
                      if (raw.length === 0) {
                        onClearCompareRun()
                        return
                      }
                      const [slug, runId] = raw.split('::')
                      if (slug && runId) onLoadCompareRun(slug, runId)
                    }}
                  >
                    <option value="">{comparableRuns.length > 0 ? '— Select baseline run (A) —' : t('noRunsYet')}</option>
                    {comparableRuns.map(run => (
                      <option key={`${run.workflowSlug}::${run.runId}`} value={`${run.workflowSlug}::${run.runId}`}>
                        {`${run.status.toUpperCase()} · ${run.workflowName} · ${run.runId}`}
                      </option>
                    ))}
                  </select>
                  {previousSameWorkflowRun !== undefined && compareRun?.runId !== previousSameWorkflowRun.runId && (
                    <button
                      type="button"
                      className={css.widgetBrowseButton}
                      onClick={() => { onLoadCompareRun(previousSameWorkflowRun.workflowSlug, previousSameWorkflowRun.runId) }}
                    >
                      {t('diffComparePrevious')}
                    </button>
                  )}
                </div>
              </div>

              {compareRun === null ? (
                <div className={css.inspectorEmpty}>
                  {comparableRuns.length === 0 ? t('diffNoRuns') : t('diffComparePrevious')}
                </div>
              ) : (
                <>
                  <div className={css.traceMetricsGrid}>
                    <div className={css.metricBox}>
                      <span className={css.metricLabel}>Status (A → B)</span>
                      <span className={css.metricValue}>{`${compareRun.status.toUpperCase()} → ${liveRun.status.toUpperCase()}`}</span>
                    </div>
                    <div className={css.metricBox}>
                      <span className={css.metricLabel}>{`${t('sectionLatency')} Δ`}</span>
                      {(() => {
                        const delta = liveRun.totalDurationMs - compareRun.totalDurationMs
                        return (
                          <span className={`${css.metricValue} ${delta < 0 ? css.diffBetter : delta > 0 ? css.diffWorse : ''}`}>
                            {`${String(compareRun.totalDurationMs)} → ${String(liveRun.totalDurationMs)} ms (${formatSignedDelta(delta, ' ms')})`}
                          </span>
                        )
                      })()}
                    </div>
                    <div className={css.metricBox}>
                      <span className={css.metricLabel}>{`${t('sectionTokens')} Δ`}</span>
                      {(() => {
                        const tokA = compareRun.summary?.tokenUsage.totalTokens ?? 0
                        const tokB = liveRun.summary?.tokenUsage.totalTokens ?? 0
                        const delta = tokB - tokA
                        return (
                          <span className={`${css.metricValue} ${delta < 0 ? css.diffBetter : delta > 0 ? css.diffWorse : ''}`}>
                            {`${String(tokA)} → ${String(tokB)} (${formatSignedDelta(delta, '')})`}
                          </span>
                        )
                      })()}
                    </div>
                    <div className={css.metricBox}>
                      <span className={css.metricLabel}>Models (A → B)</span>
                      <span className={css.metricValue}>{`${compareRun.activeModel.model} → ${liveRun.activeModel.model}`}</span>
                    </div>
                  </div>

                  {(() => {
                    const keys = new Set([
                      ...Object.keys(compareRun.summary?.metrics ?? {}),
                      ...Object.keys(liveRun.summary?.metrics ?? {}),
                    ])
                    if (keys.size === 0) return null
                    return (
                      <div className={css.traceSection}>
                        <div className={css.traceSectionTitle}>Meta-Harness metrics Δ</div>
                        <div className={css.diffNodeList}>
                          {[...keys].map((key) => {
                            const va = compareRun.summary?.metrics?.[key]
                            const vb = liveRun.summary?.metrics?.[key]
                            const numDelta = typeof va === 'number' && typeof vb === 'number'
                              ? Number((vb - va).toFixed(4))
                              : null
                            return (
                              <div key={key} className={css.diffNodeRow}>
                                <span className={css.diffNodeName}>{key}</span>
                                <span className={css.diffNodeMeta}>
                                  {`${String(va ?? '—')} → ${String(vb ?? '—')}`}
                                  {numDelta !== null && numDelta !== 0 ? ` (${numDelta > 0 ? '+' : ''}${String(numDelta)})` : ''}
                                </span>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    )
                  })()}

                  <div className={css.traceSection}>
                    <div className={css.traceSectionTitle}>{t('diffPerNodeTitle')}</div>
                    <div className={css.diffNodeList}>
                      {[...new Set([
                        ...Object.keys(compareRun.tracesByNodeId),
                        ...Object.keys(liveRun.tracesByNodeId),
                      ])].map((nodeId) => {
                        const ta = compareRun.tracesByNodeId[nodeId]
                        const tb = liveRun.tracesByNodeId[nodeId]
                        const stA = ta?.status ?? '—'
                        const stB = tb?.status ?? '—'
                        const changed = stA !== stB
                        const msA = ta?.durationMs ?? 0
                        const msB = tb?.durationMs ?? 0
                        return (
                          <div key={nodeId} className={`${css.diffNodeRow} ${changed ? css.diffNodeRowChanged : ''}`}>
                            <span className={css.diffNodeName}>{tb?.nodeTitle ?? ta?.nodeTitle ?? nodeId}</span>
                            <span className={css.diffNodeMeta}>
                              {`${stA} (${String(msA)}ms) → ${stB} (${String(msB)}ms)`}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  </div>

                  <div className={css.traceSection}>
                    <div className={css.traceSectionTitle}>{t('diffOutputTitle')}</div>
                    {outputDiffRows.every(r => r.kind === 'same') ? (
                      <div className={css.inspectorEmpty}>{t('diffIdentical')}</div>
                    ) : (
                      <pre className={css.diffPre}>
                        {outputDiffRows.map((row, idx) => (
                          <div
                            key={idx}
                            className={
                              row.kind === 'add'
                                ? css.diffLineAdd
                                : row.kind === 'del'
                                  ? css.diffLineDel
                                  : css.diffLineSame
                            }
                          >
                            {`${row.kind === 'add' ? '+ ' : row.kind === 'del' ? '- ' : '  '}${row.text}`}
                          </div>
                        ))}
                      </pre>
                    )}
                  </div>
                </>
              )}
            </>
          )}
        </div>
      )}

      {tab === 'manifest' && (
        <div className={css.inspectorBody}>
          <div className={css.manifestForm}>
            <label className={css.manifestField}>
              <span className={css.widgetLabel}>{t('manifestName')}</span>
              <input
                type="text"
                className={css.widgetInput}
                value={manifest.name}
                onChange={(e: ChangeEvent<HTMLInputElement>) => { updateManifestField({ name: e.target.value }) }}
              />
            </label>
            <div className={css.manifestRow}>
              <label className={css.manifestField}>
                <span className={css.widgetLabel}>{t('manifestVersion')}</span>
                <input
                  type="text"
                  className={css.widgetInput}
                  value={manifest.version}
                  onChange={(e: ChangeEvent<HTMLInputElement>) => { updateManifestField({ version: e.target.value }) }}
                />
              </label>
              <label className={css.manifestField}>
                <span className={css.widgetLabel}>{t('manifestAuthor')}</span>
                <input
                  type="text"
                  className={css.widgetInput}
                  value={manifest.author}
                  onChange={(e: ChangeEvent<HTMLInputElement>) => { updateManifestField({ author: e.target.value }) }}
                />
              </label>
            </div>
            <label className={css.manifestField}>
              <span className={css.widgetLabel}>{t('manifestDescription')}</span>
              <textarea
                rows={3}
                className={css.widgetTextarea}
                value={manifest.description}
                onChange={(e: ChangeEvent<HTMLTextAreaElement>) => { updateManifestField({ description: e.target.value }) }}
              />
            </label>
            <label className={css.manifestField}>
              <span className={css.widgetLabel}>{t('manifestTargetModel')}</span>
              <input
                type="text"
                className={css.widgetInput}
                value={manifest.targetModel.optimizedForModel}
                onChange={(e: ChangeEvent<HTMLInputElement>) => { updateTargetModel({ optimizedForModel: e.target.value }) }}
              />
            </label>
            <label className={css.manifestField}>
              <span className={css.widgetLabel}>{t('manifestFamilies')}</span>
              <input
                type="text"
                className={css.widgetInput}
                value={manifest.targetModel.compatibleFamilies.join(', ')}
                onChange={(e: ChangeEvent<HTMLInputElement>) => {
                  const families = e.target.value.split(',').map(item => item.trim()).filter(Boolean)
                  updateTargetModel({ compatibleFamilies: families })
                }}
              />
            </label>
            <label className={css.manifestField}>
              <span className={css.widgetLabel}>{t('manifestNotes')}</span>
              <textarea
                rows={5}
                className={css.widgetTextarea}
                value={manifest.targetModel.optimizationNotes}
                onChange={(e: ChangeEvent<HTMLTextAreaElement>) => { updateTargetModel({ optimizationNotes: e.target.value }) }}
              />
            </label>
          </div>
        </div>
      )}
      {tab === 'help' && (
        <div className={css.inspectorBody}>
          {selectedNode === null || selectedNodeDef === undefined ? (
            <div className={css.inspectorEmpty}>{t('selectNodeHint')}</div>
          ) : (
            (() => {
              const i18nEntry = NODE_TYPE_I18N[lang][selectedNodeDef.type]
              const displayTitle = i18nEntry?.title ?? selectedNodeDef.title
              const primaryDesc = i18nEntry?.description ?? selectedNodeDef.description
              const secondaryDesc = i18nEntry !== undefined && i18nEntry.description !== selectedNodeDef.description
                ? selectedNodeDef.description
                : undefined
              return (
                <>
                  <div className={css.helpHeroCard}>
                    <div className={css.helpCategory}>{CATEGORY_LABELS[lang][selectedNodeDef.category]}</div>
                    <div className={css.helpTitle}>{displayTitle}</div>
                    <code className={css.helpTypeId}>{selectedNodeDef.type}</code>
                    <p className={css.helpDesc}>{primaryDesc}</p>
                    {secondaryDesc !== undefined && (
                      <p className={css.helpSubDesc}>{secondaryDesc}</p>
                    )}
                  </div>

                  <div className={css.traceSection}>
                    <div className={css.traceSectionTitle}>{`${t('helpInputsTitle')} (${String(selectedNodeDef.inputs.length)})`}</div>
                    {selectedNodeDef.inputs.length === 0 ? (
                      <div className={css.helpEmptyLine}>{t('helpNoInputs')}</div>
                    ) : (
                      <div className={css.helpItemList}>
                        {selectedNodeDef.inputs.map(port => (
                          <div key={port.id} className={css.helpItemCard}>
                            <div className={css.helpItemHeader}>
                              <span className={css.helpItemName}>{port.label}</span>
                              <span className={css.helpItemMeta}>{port.type}</span>
                              {port.required === true && (
                                <span className={css.helpRequiredPill}>{t('helpRequiredBadge')}</span>
                              )}
                            </div>
                            <code className={css.helpItemKey}>{`port: ${port.id}`}</code>
                            {port.description !== undefined && (
                              <div className={css.helpItemDesc}>{port.description}</div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className={css.traceSection}>
                    <div className={css.traceSectionTitle}>{`${t('helpOutputsTitle')} (${String(selectedNodeDef.outputs.length)})`}</div>
                    {selectedNodeDef.outputs.length === 0 ? (
                      <div className={css.helpEmptyLine}>{t('helpNoOutputs')}</div>
                    ) : (
                      <div className={css.helpItemList}>
                        {selectedNodeDef.outputs.map(port => (
                          <div key={port.id} className={css.helpItemCard}>
                            <div className={css.helpItemHeader}>
                              <span className={css.helpItemName}>{port.label}</span>
                              <span className={css.helpItemMeta}>{port.type}</span>
                            </div>
                            <code className={css.helpItemKey}>{`port: ${port.id}`}</code>
                            {port.description !== undefined && (
                              <div className={css.helpItemDesc}>{port.description}</div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className={css.traceSection}>
                    <div className={css.traceSectionTitle}>{`${t('helpSettingsTitle')} (${String(selectedNodeDef.widgets.length)})`}</div>
                    {selectedNodeDef.widgets.length === 0 ? (
                      <div className={css.helpEmptyLine}>{t('helpNoSettings')}</div>
                    ) : (
                      <div className={css.helpItemList}>
                        {selectedNodeDef.widgets.map((widget) => {
                          const defStr = typeof widget.defaultValue === 'string'
                            ? (widget.defaultValue.length > 0 ? widget.defaultValue : '""')
                            : String(widget.defaultValue)
                          return (
                            <div key={widget.key} className={css.helpItemCard}>
                              <div className={css.helpItemHeader}>
                                <span className={css.helpItemName}>{widget.label}</span>
                                <span className={css.helpItemMeta}>{widget.type}</span>
                                {widget.advanced === true && (
                                  <span className={css.helpAdvPill}>{t('advancedLabel')}</span>
                                )}
                              </div>
                              <code className={css.helpItemKey}>{`${widget.key} · ${t('helpDefaultLabel')}: ${defStr}`}</code>
                              {widget.description !== undefined && (
                                <div className={css.helpItemDesc}>{widget.description}</div>
                              )}
                              {widget.options !== undefined && widget.options.length > 0 && (
                                <div className={css.helpOptionsLine}>
                                  {`${t('helpOptionsLabel')}: ${widget.options.map(o => `${o.value} (${o.label})`).join(', ')}`}
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                </>
              )
            })()
          )}
        </div>
      )}
    </aside>
  )
}
