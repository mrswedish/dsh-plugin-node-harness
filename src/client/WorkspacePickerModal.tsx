/**
 * Workspace-contained file & folder picker modal for Node Harness input, dataset,
 * example bank, and output save-path widgets.
 * Supports three modes:
 * - `file`: pick an existing workspace file (DOCX, PDF, XLSX, PPTX, CSV, VTT, MD, TXT, JSON, JSONL...)
 * - `folder`: pick a workspace directory (for batch folder reading)
 * - `save-file`: pick a destination folder and filename (auto-creates subfolders on run)
 */

import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type ReactNode } from 'react'
import type { WorkspaceBrowseEntry, WorkspaceBrowseResult } from '../types.ts'
import { translateUi, type NodeHarnessUiLang } from './locales.ts'
import css from './NodeHarnessPage.module.css'

export type WorkspacePickerMode = 'file' | 'folder' | 'save-file'

export interface WorkspacePickerModalProps {
  readonly mode: WorkspacePickerMode
  readonly initialPath: string
  readonly lang: NodeHarnessUiLang
  readonly browseWorkspace: (dir?: string) => Promise<WorkspaceBrowseResult>
  readonly onSelect: (relativePath: string) => void
  readonly onClose: () => void
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${String(bytes)} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function splitParentAndName(rawPath: string, mode: WorkspacePickerMode): { dir: string; fileName: string } {
  const cleaned = rawPath.trim().replace(/^\/+/u, '').replace(/\/+$/u, '')
  if (cleaned.length === 0 || cleaned === '.') {
    return { dir: '', fileName: mode === 'save-file' ? 'output.md' : '' }
  }
  if (mode === 'folder') {
    return { dir: cleaned, fileName: '' }
  }
  const slash = cleaned.lastIndexOf('/')
  if (slash < 0) {
    return { dir: '', fileName: cleaned }
  }
  return {
    dir: cleaned.slice(0, slash),
    fileName: cleaned.slice(slash + 1),
  }
}

function joinRelPath(dir: string, fileName: string): string {
  const cleanDir = dir.trim().replace(/^\/+|\/+$/gu, '')
  const cleanName = fileName.trim().replace(/^\/+/u, '')
  if (cleanName.includes('/')) return cleanName
  if (cleanDir.length === 0) return cleanName
  if (cleanName.length === 0) return cleanDir
  return `${cleanDir}/${cleanName}`
}

/** Modal file/folder browser bounded to the active DeepSeek Harness workspace. */
export function WorkspacePickerModal({
  mode,
  initialPath,
  lang,
  browseWorkspace,
  onSelect,
  onClose,
}: WorkspacePickerModalProps): ReactNode {
  const initial = useMemo(() => splitParentAndName(initialPath, mode), [initialPath, mode])
  const [listing, setListing] = useState<WorkspaceBrowseResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState('')
  const [selectedPath, setSelectedPath] = useState<string>(mode === 'file' ? initialPath.trim() : '')
  const [saveFileName, setSaveFileName] = useState<string>(
    mode === 'save-file' ? (initial.fileName || 'result.md') : '',
  )

  const loadDir = useCallback(async (dir: string, fallbackToRoot: boolean): Promise<void> => {
    setLoading(true)
    setError(null)
    try {
      const res = await browseWorkspace(dir)
      setListing(res)
    } catch (err: unknown) {
      if (fallbackToRoot && dir.length > 0) {
        try {
          const rootRes = await browseWorkspace('')
          setListing(rootRes)
          setLoading(false)
          return
        } catch (rootErr: unknown) {
          setError(rootErr instanceof Error ? rootErr.message : String(rootErr))
        }
      } else {
        setError(err instanceof Error ? err.message : String(err))
      }
    }
    setLoading(false)
  }, [browseWorkspace])

  useEffect(() => {
    void loadDir(initial.dir, true)
  }, [initial.dir, loadDir])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => { window.removeEventListener('keydown', onKeyDown) }
  }, [onClose])

  const filteredEntries = useMemo((): readonly WorkspaceBrowseEntry[] => {
    if (listing === null) return []
    const q = filter.trim().toLowerCase()
    return listing.entries.filter((entry) => {
      if (q.length > 0 && !entry.name.toLowerCase().includes(q)) return false
      return true
    })
  }, [listing, filter])

  const titleKey = mode === 'folder'
    ? 'pickerTitleFolder'
    : mode === 'save-file'
      ? 'pickerTitleSave'
      : 'pickerTitleFile'

  const currentDirDisplay = listing === null || listing.currentDir.length === 0
    ? '/'
    : `/${listing.currentDir}`

  const handleEntryClick = (entry: WorkspaceBrowseEntry): void => {
    if (entry.kind === 'dir') {
      setFilter('')
      void loadDir(entry.path, false)
      return
    }
    if (mode === 'file') {
      setSelectedPath(entry.path)
    } else if (mode === 'save-file') {
      setSaveFileName(entry.name)
    }
  }

  const handleEntryDoubleClick = (entry: WorkspaceBrowseEntry): void => {
    if (entry.kind === 'dir') {
      setFilter('')
      void loadDir(entry.path, false)
      return
    }
    if (mode === 'file') {
      onSelect(entry.path)
    } else if (mode === 'save-file') {
      onSelect(entry.path)
    }
  }

  const handleConfirm = (): void => {
    if (mode === 'folder') {
      const dir = listing?.currentDir ?? ''
      onSelect(dir.length > 0 ? dir : '.')
      return
    }
    if (mode === 'file') {
      if (selectedPath.trim().length > 0) onSelect(selectedPath.trim())
      return
    }
    const composed = joinRelPath(listing?.currentDir ?? '', saveFileName)
    if (composed.length > 0) onSelect(composed)
  }

  const canConfirm = mode === 'folder'
    ? listing !== null
    : mode === 'file'
      ? selectedPath.trim().length > 0
      : saveFileName.trim().length > 0

  return (
    <div className={css.modalBackdrop} onClick={onClose}>
      <div
        className={`${css.modalDialog} ${css.pickerModal}`}
        role="dialog"
        aria-modal="true"
        aria-label={translateUi(lang, titleKey)}
        onClick={(event) => { event.stopPropagation() }}
      >
        <div className={css.pickerHeader}>
          <div>
            <h2 className={css.modalTitle}>{translateUi(lang, titleKey)}</h2>
            {listing !== null && (
              <div className={css.pickerRootHint}>{listing.workspaceRoot}</div>
            )}
          </div>
          <button type="button" className={css.iconCloseButton} onClick={onClose} aria-label="Close">×</button>
        </div>

        <div className={css.pickerNavRow}>
          <button
            type="button"
            className={css.toolbarButton}
            disabled={loading || listing === null || listing.parentDir === null}
            onClick={() => {
              if (listing !== null && listing.parentDir !== null) {
                setFilter('')
                void loadDir(listing.parentDir, false)
              }
            }}
          >
            {translateUi(lang, 'pickerUpFolder')}
          </button>
          <code className={css.pickerPathBar}>{currentDirDisplay}</code>
          <input
            type="text"
            className={`${css.widgetInput} ${css.pickerFilterInput}`}
            value={filter}
            placeholder={translateUi(lang, 'pickerFilterPlaceholder')}
            onChange={(event: ChangeEvent<HTMLInputElement>) => { setFilter(event.target.value) }}
          />
        </div>

        {error !== null && <div className={css.errorBanner}>{error}</div>}

        <div className={css.pickerList}>
          {loading ? (
            <div className={css.pickerEmpty}>{translateUi(lang, 'loading')}</div>
          ) : filteredEntries.length === 0 ? (
            <div className={css.pickerEmpty}>{translateUi(lang, 'pickerEmptyFolder')}</div>
          ) : (
            filteredEntries.map((entry) => {
              const isSelected = mode === 'file' && entry.kind === 'file' && entry.path === selectedPath
              const isDimmed = mode === 'folder' && entry.kind === 'file'
              return (
                <button
                  key={entry.path}
                  type="button"
                  className={[
                    css.pickerRow,
                    isSelected ? css.pickerRowSelected : '',
                    isDimmed ? css.pickerRowMuted : '',
                  ].filter(Boolean).join(' ')}
                  onClick={() => { handleEntryClick(entry) }}
                  onDoubleClick={() => { handleEntryDoubleClick(entry) }}
                >
                  <span className={css.pickerRowIcon}>{entry.kind === 'dir' ? '📁' : '📄'}</span>
                  <span className={css.pickerRowName}>{entry.name}</span>
                  {entry.kind === 'file' && entry.ext.length > 0 && (
                    <span className={css.pickerExtBadge}>{entry.ext.slice(1).toUpperCase()}</span>
                  )}
                  <span className={css.pickerRowSize}>
                    {entry.kind === 'dir' ? '›' : formatFileSize(entry.sizeBytes)}
                  </span>
                </button>
              )
            })
          )}
        </div>

        {mode === 'save-file' && (
          <div className={css.pickerSaveRow}>
            <label className={css.widgetLabel}>{translateUi(lang, 'pickerFileNameLabel')}</label>
            <input
              type="text"
              className={css.widgetInput}
              value={saveFileName}
              placeholder="rapport.md"
              onChange={(event: ChangeEvent<HTMLInputElement>) => { setSaveFileName(event.target.value) }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && canConfirm) handleConfirm()
              }}
            />
            <div className={css.pickerSavePreview}>
              {joinRelPath(listing?.currentDir ?? '', saveFileName)}
            </div>
          </div>
        )}

        {mode === 'file' && selectedPath.trim().length > 0 && (
          <div className={css.pickerSelectedBar}>
            <code>{selectedPath}</code>
          </div>
        )}

        <div className={css.modalActions}>
          <button type="button" className={css.toolbarButton} onClick={onClose}>
            {lang === 'sv' ? 'Avbryt' : 'Cancel'}
          </button>
          <button
            type="button"
            className={css.primaryButton}
            disabled={!canConfirm}
            onClick={handleConfirm}
          >
            {mode === 'folder'
              ? translateUi(lang, 'pickerSelectFolder')
              : mode === 'save-file'
                ? translateUi(lang, 'pickerConfirmSave')
                : translateUi(lang, 'pickerConfirmFile')}
          </button>
        </div>
      </div>
    </div>
  )
}
