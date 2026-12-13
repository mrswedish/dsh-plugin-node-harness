/**
 * Meta-Harness Node A1 — `Transform: Transcript & Document Cleaner / Chunker`.
 * 100% deterministic (zero LLM tokens) text normalization for raw transcripts
 * and long documents: strips timestamps, collapses noisy line breaks, enforces
 * optional character caps, and emits overlapping chunks with token estimates.
 */

import type { DocumentPayload, NodeDefinition } from '../types.ts'

function isDocumentPayload(value: unknown): value is DocumentPayload {
  return typeof value === 'object' && value !== null && 'text' in value && typeof value.text === 'string'
}

function readBool(params: Readonly<Record<string, unknown>>, key: string, fallback: boolean): boolean {
  const value = params[key]
  return typeof value === 'boolean' ? value : fallback
}

function readNum(params: Readonly<Record<string, unknown>>, key: string, fallback: number): number {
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
  return trimmed.length === 0 ? 0 : trimmed.split(/\s+/u).length
}

function splitChunks(text: string, chunkSize: number, overlap: number): { index: number; text: string; chars: number; approxTokens: number }[] {
  if (chunkSize <= 0 || text.length <= chunkSize) {
    return [{ index: 0, text, chars: text.length, approxTokens: Math.ceil(text.length / 4) }]
  }
  const safeOverlap = Math.max(0, Math.min(overlap, Math.floor(chunkSize / 2)))
  const step = Math.max(1, chunkSize - safeOverlap)
  const chunks: { index: number; text: string; chars: number; approxTokens: number }[] = []
  for (let start = 0, idx = 0; start < text.length; start += step, idx += 1) {
    const slice = text.slice(start, start + chunkSize)
    chunks.push({
      index: idx,
      text: slice,
      chars: slice.length,
      approxTokens: Math.ceil(slice.length / 4),
    })
    if (start + chunkSize >= text.length) break
  }
  return chunks
}

/** Deterministic transcript/document cleaner and chunker node (0 LLM tokens). */
export const textPreprocessorNode: NodeDefinition = {
  type: 'transform.text_preprocessor',
  category: 'Prompt & Context',
  title: 'Transform: Cleaner & Chunker',
  description: 'Deterministically cleans raw transcripts (timestamps, broken whitespace), caps length if needed, and splits long documents into overlapping chunks.',
  inputs: [
    {
      id: 'document',
      label: 'Document',
      type: 'DOCUMENT',
      description: 'Structured document from Input node.',
    },
    {
      id: 'text',
      label: 'Text',
      type: 'TEXT',
      description: 'Plain text fallback when Document is unconnected.',
    },
  ],
  outputs: [
    {
      id: 'document',
      label: 'Clean Document',
      type: 'DOCUMENT',
      description: 'Cleaned document with updated counts and metadata.',
    },
    {
      id: 'text',
      label: 'Clean Text',
      type: 'TEXT',
      description: 'Cleaned plain text.',
    },
    {
      id: 'chunks',
      label: 'Chunks',
      type: 'JSON',
      description: 'Array of text chunks with character and approximate token counts.',
    },
  ],
  widgets: [
    {
      key: 'stripTimestamps',
      label: 'Strip transcript timestamps ([00:12:34] / 00:12)',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'collapseWhitespace',
      label: 'Normalize whitespace and excess blank lines',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'maxChars',
      label: 'Max characters (0 = unlimited)',
      type: 'number',
      defaultValue: 0,
      min: 0,
      max: 200000,
      step: 500,
    },
    {
      key: 'chunkSizeChars',
      label: 'Chunk size in chars (0 = single block)',
      type: 'number',
      defaultValue: 0,
      min: 0,
      max: 50000,
      step: 500,
      advanced: true,
    },
    {
      key: 'chunkOverlapChars',
      label: 'Chunk overlap in chars',
      type: 'number',
      defaultValue: 200,
      min: 0,
      max: 5000,
      step: 50,
      advanced: true,
    },
  ],
  async execute(inputs, params) {
    const doc = isDocumentPayload(inputs.document) ? inputs.document : undefined
    const raw = doc?.text ?? (typeof inputs.text === 'string' ? inputs.text : '')
    const originalChars = raw.length

    const stripTimestamps = readBool(params, 'stripTimestamps', true)
    const collapseWhitespace = readBool(params, 'collapseWhitespace', true)
    const maxChars = readNum(params, 'maxChars', 0)
    const chunkSize = readNum(params, 'chunkSizeChars', 0)
    const chunkOverlap = readNum(params, 'chunkOverlapChars', 200)

    let text = raw.replace(/\r\n/gu, '\n')
    const notes: string[] = []

    if (stripTimestamps) {
      const before = text.length
      text = text
        .replace(/^\s*[\[(]?\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?[\])]?\s*[-–]?\s*/gmu, '')
        .replace(/\b\d{1,2}:\d{2}:\d{2}(?:[.,]\d{1,3})?\s*-->\s*\d{1,2}:\d{2}:\d{2}(?:[.,]\d{1,3})?\b/gu, '')
      if (text.length !== before) {
        notes.push(`Stripped ${String(before - text.length)} characters of timestamps.`)
      }
    }

    if (collapseWhitespace) {
      text = text
        .replace(/[ \t]+/gu, ' ')
        .replace(/ *\n */gu, '\n')
        .replace(/\n{3,}/gu, '\n\n')
        .trim()
    }

    let truncated = false
    if (maxChars > 0 && text.length > maxChars) {
      text = `${text.slice(0, maxChars).trimEnd()}\n… [truncated from ${String(text.length)} chars]`
      truncated = true
      notes.push(`Truncated cleaned text to ${String(maxChars)} chars.`)
    }

    const chunks = splitChunks(text, chunkSize, chunkOverlap)
    const cleanedDoc: DocumentPayload = {
      text,
      wordCount: countWords(text),
      charCount: text.length,
      lineCount: text.length === 0 ? 0 : text.split('\n').length,
      sourceMode: doc?.sourceMode ?? 'inline',
      sourceFile: doc?.sourceFile ?? null,
      timestamp: doc?.timestamp ?? new Date().toISOString(),
    }

    const reductionPct = originalChars > 0
      ? Math.round(((originalChars - text.length) / originalChars) * 100)
      : 0

    return {
      status: 'success',
      outputs: {
        document: cleanedDoc,
        text,
        chunks,
      },
      trace: {
        inputs,
        parsedOutput: {
          originalChars,
          cleanedChars: text.length,
          reductionPct,
          truncated,
          chunkCount: chunks.length,
          approxTokens: Math.ceil(text.length / 4),
        },
        notes,
        metrics: {
          preprocessOriginalChars: originalChars,
          preprocessCleanedChars: text.length,
          preprocessChunks: chunks.length,
        },
      },
    }
  },
}
