/**
 * Modal dialog for 1-click export of the active workflow into a zero-dependency
 * standalone Node.js folder (`index.mjs` + `cli.mjs` + `server.mjs` + `runtime.mjs` + `assets/`).
 */

import { useState, type ChangeEvent, type ReactNode } from 'react'
import type { ExportStandaloneResult, ModelRef, WorkflowDocument, WorkspaceBrowseResult } from '../types.ts'
import { translateUi, type NodeHarnessUiLang } from './locales.ts'
import { WorkspacePickerModal } from './WorkspacePickerModal.tsx'
import css from './NodeHarnessPage.module.css'

export interface ExportStandaloneModalProps {
  readonly workflow: WorkflowDocument
  readonly activeModel: ModelRef
  readonly lang: NodeHarnessUiLang
  readonly browseWorkspace: (dir?: string) => Promise<WorkspaceBrowseResult>
  readonly onExport: (options: {
    readonly outputDir: string
    readonly defaultProvider: string
    readonly defaultModel: string
    readonly defaultBaseUrl: string
    readonly includeAssets: boolean
  }) => Promise<ExportStandaloneResult>
  readonly onClose: () => void
}

function defaultBaseUrlForProvider(provider: string): string {
  const lower = provider.toLowerCase()
  if (lower.includes('ollama')) return 'http://127.0.0.1:11434'
  if (lower.includes('deepseek')) return 'https://api.deepseek.com/v1'
  return 'https://api.openai.com/v1'
}

/** Interactive dialog exporting the current workflow into a self-contained CLI + REST-API module. */
export function ExportStandaloneModal({
  workflow,
  activeModel,
  lang,
  browseWorkspace,
  onExport,
  onClose,
}: ExportStandaloneModalProps): ReactNode {
  const [outputDir, setOutputDir] = useState(`exports/${workflow.id}`)
  const [defaultProvider, setDefaultProvider] = useState(activeModel.provider)
  const [defaultModel, setDefaultModel] = useState(activeModel.model)
  const [defaultBaseUrl, setDefaultBaseUrl] = useState(defaultBaseUrlForProvider(activeModel.provider))
  const [includeAssets, setIncludeAssets] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<ExportStandaloneResult | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [folderPickerOpen, setFolderPickerOpen] = useState(false)

  const handleRunExport = async (): Promise<void> => {
    setExporting(true)
    setError(null)
    try {
      const res = await onExport({
        outputDir: outputDir.trim() || `exports/${workflow.id}`,
        defaultProvider: defaultProvider.trim() || activeModel.provider,
        defaultModel: defaultModel.trim() || activeModel.model,
        defaultBaseUrl: defaultBaseUrl.trim(),
        includeAssets,
      })
      setResult(res)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setExporting(false)
    }
  }

  const copyCommand = (key: string, text: string): void => {
    void navigator.clipboard.writeText(text).catch(() => {})
    setCopiedKey(key)
    setTimeout(() => { setCopiedKey(prev => (prev === key ? null : prev)) }, 1800)
  }

  return (
    <div className={css.modalBackdrop} onClick={onClose}>
      <div
        className={`${css.modalDialog} ${css.exportModal}`}
        role="dialog"
        aria-modal="true"
        aria-label={translateUi(lang, 'exportModuleTitle')}
        onClick={(event) => { event.stopPropagation() }}
      >
        <div className={css.pickerHeader}>
          <div>
            <h2 className={css.modalTitle}>{translateUi(lang, 'exportModuleTitle')}</h2>
            <p className={css.modalHint}>{translateUi(lang, 'exportModuleSubtitle')}</p>
          </div>
          <button type="button" className={css.iconCloseButton} onClick={onClose} aria-label="Close">×</button>
        </div>

        {error !== null && <div className={css.errorBanner}>{error}</div>}

        {result === null ? (
          <>
            <div className={css.widgetField}>
              <label className={css.widgetLabel}>{translateUi(lang, 'exportTargetDir')}</label>
              <div className={css.widgetPathRow}>
                <input
                  type="text"
                  className={`${css.widgetInput} ${css.widgetPathInput}`}
                  value={outputDir}
                  onChange={(e: ChangeEvent<HTMLInputElement>) => { setOutputDir(e.target.value) }}
                />
                <button
                  type="button"
                  className={css.widgetBrowseButton}
                  onClick={() => { setFolderPickerOpen(true) }}
                >
                  {translateUi(lang, 'browseButton')}
                </button>
              </div>
            </div>

            <div className={css.manifestRow}>
              <label className={css.widgetField}>
                <span className={css.widgetLabel}>{translateUi(lang, 'exportDefaultProvider')}</span>
                <input
                  type="text"
                  className={css.widgetInput}
                  value={defaultProvider}
                  onChange={(e: ChangeEvent<HTMLInputElement>) => {
                    const next = e.target.value
                    setDefaultProvider(next)
                    setDefaultBaseUrl(defaultBaseUrlForProvider(next))
                  }}
                />
              </label>
              <label className={css.widgetField}>
                <span className={css.widgetLabel}>{translateUi(lang, 'exportDefaultModel')}</span>
                <input
                  type="text"
                  className={css.widgetInput}
                  value={defaultModel}
                  onChange={(e: ChangeEvent<HTMLInputElement>) => { setDefaultModel(e.target.value) }}
                />
              </label>
            </div>

            <label className={css.widgetField}>
              <span className={css.widgetLabel}>{translateUi(lang, 'exportDefaultBaseUrl')}</span>
              <input
                type="text"
                className={css.widgetInput}
                value={defaultBaseUrl}
                onChange={(e: ChangeEvent<HTMLInputElement>) => { setDefaultBaseUrl(e.target.value) }}
              />
            </label>

            <label className={css.widgetCheckboxRow}>
              <input
                type="checkbox"
                checked={includeAssets}
                onChange={(e: ChangeEvent<HTMLInputElement>) => { setIncludeAssets(e.target.checked) }}
              />
              <span className={css.widgetCheckboxLabel}>{translateUi(lang, 'exportIncludeAssets')}</span>
            </label>

            <div className={css.modalActions}>
              <button type="button" className={css.toolbarButton} onClick={onClose}>
                {lang === 'sv' ? 'Avbryt' : 'Cancel'}
              </button>
              <button
                type="button"
                className={css.primaryButton}
                disabled={exporting || outputDir.trim().length === 0}
                onClick={() => { void handleRunExport() }}
              >
                {exporting ? translateUi(lang, 'exportingModule') : translateUi(lang, 'exportModuleConfirm')}
              </button>
            </div>
          </>
        ) : (
          <div className={css.exportResultBody}>
            <div className={css.noticeBanner}>
              {`${translateUi(lang, 'exportSuccessBanner')} ${result.outputDir} (${String(result.files.length)} files, 0 npm deps)`}
            </div>

            <div className={css.traceSection}>
              <div className={css.traceSectionTitle}>
                {lang === 'sv' ? '1. Starta fristående webb-testformulär & REST-API' : '1. Start standalone web test UI & REST API'}
              </div>
              <div className={css.exportCmdRow}>
                <code className={css.exportCmdCode}>{result.serverCommand}</code>
                <button
                  type="button"
                  className={css.widgetBrowseButton}
                  onClick={() => { copyCommand('server', result.serverCommand) }}
                >
                  {copiedKey === 'server' ? '✓' : translateUi(lang, 'copyLabel')}
                </button>
              </div>
              <div className={css.pickerRootHint}>
                {lang === 'sv'
                  ? 'Öppna sedan http://127.0.0.1:8787 i webbläsaren för att testa flödet helt utan DeepSeek Harness.'
                  : 'Then open http://127.0.0.1:8787 in your browser to test the workflow completely outside DeepSeek Harness.'}
              </div>
            </div>

            <div className={css.traceSection}>
              <div className={css.traceSectionTitle}>
                {lang === 'sv' ? '2. Kör direkt på en lokal fil i terminalen (CLI)' : '2. Run directly on a local file via CLI'}
              </div>
              <div className={css.exportCmdRow}>
                <code className={css.exportCmdCode}>{result.cliCommand}</code>
                <button
                  type="button"
                  className={css.widgetBrowseButton}
                  onClick={() => { copyCommand('cli', result.cliCommand) }}
                >
                  {copiedKey === 'cli' ? '✓' : translateUi(lang, 'copyLabel')}
                </button>
              </div>
            </div>

            <div className={css.traceSection}>
              <div className={css.traceSectionTitle}>
                {lang === 'sv' ? '3. Anropa från curl / n8n / annan app' : '3. Call from curl / n8n / another app'}
              </div>
              <div className={css.exportCmdRow}>
                <code className={css.exportCmdCode}>{result.curlCommand}</code>
                <button
                  type="button"
                  className={css.widgetBrowseButton}
                  onClick={() => { copyCommand('curl', result.curlCommand) }}
                >
                  {copiedKey === 'curl' ? '✓' : translateUi(lang, 'copyLabel')}
                </button>
              </div>
            </div>

            <div className={css.traceSection}>
              <div className={css.traceSectionTitle}>
                {lang === 'sv' ? 'Skapade filer' : 'Generated files'}
              </div>
              <div className={css.portChipsRow}>
                {result.files.map(file => (
                  <span key={file} className={css.inspectorNodeBadge}>{file}</span>
                ))}
              </div>
            </div>

            <div className={css.modalActions}>
              <button type="button" className={css.primaryButton} onClick={onClose}>
                {lang === 'sv' ? 'Stäng' : 'Done'}
              </button>
            </div>
          </div>
        )}
      </div>

      {folderPickerOpen && (
        <WorkspacePickerModal
          mode="folder"
          initialPath={outputDir}
          lang={lang}
          browseWorkspace={browseWorkspace}
          onSelect={(dir) => {
            const clean = dir === '.' ? `exports/${workflow.id}` : `${dir.replace(/\/+$/u, '')}/${workflow.id}`
            setOutputDir(clean)
            setFolderPickerOpen(false)
          }}
          onClose={() => { setFolderPickerOpen(false) }}
        />
      )}
    </div>
  )
}
