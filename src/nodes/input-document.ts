/**
 * Node 1 — `Input: Text / Document Source`.
 * Loads raw text from inline notes, a workspace file (`.txt`, `.md`, `.docx`,
 * `.pdf`, `.xlsx`, `.pptx`, `.csv`, `.tsv`, `.vtt`, `.srt`, `.html`, `.xml`,
 * `.rtf`, `.json`, `.jsonl`, `.yaml`), or a workspace folder (batch read),
 * emitting `document` (DOCUMENT), `text` (TEXT), and `files` (JSON array).
 */

import type { DocumentPayload, LoadedFolderFile, NodeDefinition } from '../types.ts'

function readStringParam(params: Readonly<Record<string, unknown>>, key: string, fallback: string): string {
  const value = params[key]
  return typeof value === 'string' ? value : fallback
}

function readBoolParam(params: Readonly<Record<string, unknown>>, key: string, fallback: boolean): boolean {
  const value = params[key]
  return typeof value === 'boolean' ? value : fallback
}

function readNumParam(params: Readonly<Record<string, unknown>>, key: string, fallback: number): number {
  const value = params[key]
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return fallback
}

function countWords(text: string): number {
  const trimmed = text.trim()
  if (trimmed.length === 0) return 0
  return trimmed.split(/\s+/u).length
}

/** Input node providing pasted text, a multi-format workspace file, or a folder batch. */
export const inputDocumentNode: NodeDefinition = {
  type: 'input.document',
  category: 'Input',
  title: 'Input: Text / Document Source',
  description: 'Supplies source text from inline notes, a local file (.docx, .pdf, .xlsx, .pptx, .csv, .vtt, .srt, .html, .md, .txt, .json...), or a workspace folder.',
  inputs: [],
  outputs: [
    {
      id: 'document',
      label: 'Document',
      type: 'DOCUMENT',
      description: 'Source text paired with word count, line count, source file/folder, and timestamp.',
    },
    {
      id: 'text',
      label: 'Text',
      type: 'TEXT',
      description: 'Plain or combined extracted source text.',
    },
    {
      id: 'files',
      label: 'Files List',
      type: 'JSON',
      description: 'Array of extracted file objects (multi-file list when Source mode = folder, or 1-item array for file).',
    },
  ],
  widgets: [
    {
      key: 'sourceMode',
      label: 'Source mode',
      type: 'select',
      defaultValue: 'inline',
      options: [
        { value: 'inline', label: 'Inline text' },
        { value: 'file', label: 'Workspace file (DOCX, PDF, XLSX, PPTX, CSV, VTT, MD, TXT...)' },
        { value: 'folder', label: 'Workspace folder (batch read)' },
      ],
    },
    {
      key: 'filePath',
      label: 'Workspace file path',
      type: 'file',
      defaultValue: '',
      placeholder: 'notes/meeting.docx or transcript.vtt',
      description: 'Workspace-relative file path (used when Source mode = file).',
    },
    {
      key: 'folderPath',
      label: 'Workspace folder path',
      type: 'folder',
      defaultValue: '',
      placeholder: 'docs/meetings',
      description: 'Workspace-relative folder path (used when Source mode = folder).',
    },
    {
      key: 'text',
      label: 'Source text',
      type: 'textarea',
      defaultValue: '',
      rows: 7,
      placeholder: 'Paste meeting notes or source text here...',
    },
    {
      key: 'includeSubfolders',
      label: 'Include subfolders (folder mode)',
      type: 'boolean',
      defaultValue: false,
      advanced: true,
    },
    {
      key: 'maxFiles',
      label: 'Max files to read (folder mode)',
      type: 'number',
      defaultValue: 20,
      min: 1,
      max: 100,
      step: 1,
      advanced: true,
    },
  ],
  async execute(inputs, params, context) {
    const rawMode = readStringParam(params, 'sourceMode', 'inline').trim()
    const mode: 'inline' | 'file' | 'folder' = rawMode === 'file' || rawMode === 'folder' ? rawMode : 'inline'
    const filePath = readStringParam(params, 'filePath', '').trim()
    const folderPath = readStringParam(params, 'folderPath', '').trim()
    let text = ''
    let sourceFile: string | null = null
    let loadedFiles: readonly LoadedFolderFile[] = []
    const notes: string[] = []

    if (mode === 'file') {
      if (filePath.length === 0) {
        throw new Error('Source mode is set to file, but no workspace file path was provided.')
      }
      if (context.readWorkspaceDocument !== undefined) {
        const loaded = await context.readWorkspaceDocument(filePath)
        text = loaded.text
        sourceFile = filePath
        notes.push(...loaded.notes)
        notes.push(`Read ${String(text.length)} characters (${loaded.format}) from ${loaded.absolutePath}`)
        const dotIdx = filePath.lastIndexOf('.')
        const slashIdx = filePath.lastIndexOf('/')
        loadedFiles = [{
          filePath,
          fileName: slashIdx >= 0 ? filePath.slice(slashIdx + 1) : filePath,
          ext: dotIdx > slashIdx ? filePath.slice(dotIdx).toLowerCase() : '',
          format: loaded.format,
          wordCount: countWords(text),
          charCount: text.length,
          text,
          notes: loaded.notes,
        }]
      } else {
        const loaded = await context.readWorkspaceFile(filePath)
        text = loaded.content
        sourceFile = filePath
        notes.push(`Read ${String(text.length)} characters from ${loaded.absolutePath}`)
        loadedFiles = [{
          filePath,
          fileName: filePath.split('/').pop() ?? filePath,
          ext: '',
          format: 'text',
          wordCount: countWords(text),
          charCount: text.length,
          text,
          notes: [],
        }]
      }
    } else if (mode === 'folder') {
      if (context.readWorkspaceFolder === undefined) {
        throw new Error('Folder reading is not available in this execution context.')
      }
      const recursive = readBoolParam(params, 'includeSubfolders', false)
      const maxFiles = Math.max(1, Math.min(100, Math.round(readNumParam(params, 'maxFiles', 20))))
      const result = await context.readWorkspaceFolder(folderPath || '.', { recursive, maxFiles })
      loadedFiles = result.files
      sourceFile = folderPath || '.'
      if (result.files.length === 0) {
        notes.push(`No supported documents found in "${sourceFile}" (${String(result.skippedCount)} skipped).`)
      } else {
        text = result.files
          .map(f => `=== FILE: ${f.filePath} (${f.format}, ${String(f.wordCount)} words) ===\n${f.text}`)
          .join('\n\n')
        notes.push(
          `Loaded ${String(result.files.length)} file(s) from ${result.absoluteDir}${result.skippedCount > 0 ? ` (${String(result.skippedCount)} skipped)` : ''}.`,
        )
      }
    } else {
      text = readStringParam(params, 'text', '')
      if (text.trim().length === 0) {
        notes.push('Inline source text is empty.')
      }
    }

    const injectedMetadata = typeof params.__injectedMetadata === 'object' && params.__injectedMetadata !== null && !Array.isArray(params.__injectedMetadata)
      ? params.__injectedMetadata as Readonly<Record<string, unknown>>
      : undefined
    const metaSourceFile = typeof injectedMetadata?.currentPath === 'string' && injectedMetadata.currentPath.trim().length > 0
      ? injectedMetadata.currentPath.trim()
      : null

    const folderMetadata = mode === 'folder'
      ? {
          ...(injectedMetadata ?? {}),
          folderPath: sourceFile,
          fileCount: loadedFiles.length,
          filePaths: loadedFiles.map(f => f.filePath),
        }
      : injectedMetadata

    const lineCount = text.length === 0 ? 0 : text.split(/\r?\n/u).length
    const document: DocumentPayload = {
      text,
      wordCount: countWords(text),
      charCount: text.length,
      lineCount,
      sourceMode: mode,
      sourceFile: sourceFile ?? metaSourceFile,
      timestamp: new Date().toISOString(),
      ...(folderMetadata !== undefined ? { metadata: folderMetadata } : {}),
    }

    return {
      status: 'success',
      outputs: {
        document,
        text,
        files: loadedFiles,
      },
      trace: {
        inputs,
        parsedOutput: {
          ...document,
          loadedFileCount: loadedFiles.length,
        },
        notes,
      },
    }
  },
}
