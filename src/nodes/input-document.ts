/**
 * Node 1 — `Input: Text / Document Source`.
 * Loads raw text either directly from the inline editor widget or from a
 * workspace-relative `.txt` / `.md` file and emits both a structured DOCUMENT
 * payload (with word/line/char counts and timestamp) and a plain TEXT stream.
 */

import type { DocumentPayload, NodeDefinition } from '../types.ts'

function readStringParam(params: Readonly<Record<string, unknown>>, key: string, fallback: string): string {
  const value = params[key]
  return typeof value === 'string' ? value : fallback
}

function countWords(text: string): number {
  const trimmed = text.trim()
  if (trimmed.length === 0) return 0
  return trimmed.split(/\s+/u).length
}

/** Input node providing pasted text or a workspace `.txt`/`.md` file. */
export const inputDocumentNode: NodeDefinition = {
  type: 'input.document',
  category: 'Input',
  title: 'Input: Text / Document Source',
  description: 'Supplies source text from inline notes or a local .txt/.md file in the workspace along with simple document metadata.',
  inputs: [],
  outputs: [
    {
      id: 'document',
      label: 'Document',
      type: 'DOCUMENT',
      description: 'Source text paired with word count, line count, source file, and timestamp.',
    },
    {
      id: 'text',
      label: 'Text',
      type: 'TEXT',
      description: 'Plain source text.',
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
        { value: 'file', label: 'Workspace file (.txt / .md)' },
      ],
    },
    {
      key: 'filePath',
      label: 'Workspace file path',
      type: 'text',
      defaultValue: '',
      placeholder: 'notes/meeting.md',
      description: 'Relative path inside the active workspace (used when Source mode = file).',
    },
    {
      key: 'text',
      label: 'Source text',
      type: 'textarea',
      defaultValue: '',
      rows: 7,
      placeholder: 'Paste meeting notes or source text here...',
    },
  ],
  async execute(inputs, params, context) {
    const mode = readStringParam(params, 'sourceMode', 'inline') === 'file' ? 'file' : 'inline'
    const filePath = readStringParam(params, 'filePath', '').trim()
    let text = ''
    let sourceFile: string | null = null
    const notes: string[] = []

    if (mode === 'file') {
      if (filePath.length === 0) {
        throw new Error('Source mode is set to file, but no workspace file path was provided.')
      }
      if (!/\.(?:txt|md|markdown|json)$/iu.test(filePath)) {
        notes.push(`Loaded file "${filePath}" (non-standard extension).`)
      }
      const loaded = await context.readWorkspaceFile(filePath)
      text = loaded.content
      sourceFile = filePath
      notes.push(`Read ${text.length} characters from ${loaded.absolutePath}`)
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

    const lineCount = text.length === 0 ? 0 : text.split(/\r?\n/u).length
    const document: DocumentPayload = {
      text,
      wordCount: countWords(text),
      charCount: text.length,
      lineCount,
      sourceMode: mode,
      sourceFile: sourceFile ?? metaSourceFile,
      timestamp: new Date().toISOString(),
      ...(injectedMetadata !== undefined ? { metadata: injectedMetadata } : {}),
    }

    return {
      status: 'success',
      outputs: {
        document,
        text,
      },
      trace: {
        inputs,
        parsedOutput: document,
        notes,
      },
    }
  },
}
