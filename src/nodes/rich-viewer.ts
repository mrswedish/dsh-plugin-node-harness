/**
 * Meta-Harness Output Node — `Output: Rich Preview Viewer (Markdown / JSON / Image)`.
 * Connects directly to `Output: Result Viewer & File Saver` (`result` -> `content`)
 * or any upstream node to render formatted Markdown, pretty JSON, or images
 * (`data:image/...`, HTTP(S) URLs, or local workspace images) directly inline
 * inside the resizable node card on the canvas as well as in Trace Inspector.
 */

import type { NodeDefinition, RichPreviewPayload } from '../types.ts'

function readStr(params: Readonly<Record<string, unknown>>, key: string, fallback: string): string {
  const value = params[key]
  return typeof value === 'string' ? value : fallback
}

function detectImageUrl(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (/^data:image\/[a-z0-9.+-]+;base64,/iu.test(trimmed)) return trimmed
    if (/^https?:\/\/\S+\.(?:png|jpe?g|webp|gif|svg)(?:\?\S*)?$/iu.test(trimmed)) return trimmed
  }
  if (typeof value === 'object' && value !== null) {
    const rec = value as Record<string, unknown>
    if (typeof rec.imageUrl === 'string') return rec.imageUrl
    if (typeof rec.url === 'string' && /^https?:\/\/|^data:image\//iu.test(rec.url)) return rec.url
  }
  return undefined
}

function detectPreviewKind(
  mode: string,
  rawValue: unknown,
  text: string,
): { kind: RichPreviewPayload['kind']; imageUrl?: string; formatted: string } {
  const detectedImage = detectImageUrl(rawValue) ?? detectImageUrl(text)
  if (mode === 'image' || (mode === 'auto' && detectedImage !== undefined)) {
    return {
      kind: 'image',
      ...(detectedImage !== undefined ? { imageUrl: detectedImage } : {}),
      formatted: detectedImage ?? text,
    }
  }
  if (mode === 'json') {
    try {
      const parsed: unknown = typeof rawValue === 'string' ? JSON.parse(rawValue) : rawValue
      return { kind: 'json', formatted: JSON.stringify(parsed, null, 2) }
    } catch {
      return { kind: 'json', formatted: text }
    }
  }
  if (mode === 'text') {
    return { kind: 'text', formatted: text }
  }
  if (mode === 'auto') {
    const trimmed = text.trim()
    if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
      try {
        const parsed: unknown = JSON.parse(trimmed)
        return { kind: 'json', formatted: JSON.stringify(parsed, null, 2) }
      } catch {
        // Fall through to Markdown.
      }
    }
  }
  return { kind: 'markdown', formatted: text }
}

/** Inline resizable Rich Preview Viewer node for formatted Markdown, JSON, and future images. */
export const richPreviewViewerNode: NodeDefinition = {
  type: 'output.rich_viewer',
  category: 'Output',
  title: 'Output: Rich Preview Viewer',
  description: 'Renders formatted Markdown, pretty JSON, or images directly inside the resizable node card on the canvas (connect after Output Saver or any node).',
  inputs: [
    { id: 'content', label: 'Text / Markdown', type: 'TEXT', description: 'Formatted Markdown, plain text, or image URL/data-URI.' },
    { id: 'json', label: 'JSON / Media', type: 'JSON', description: 'Structured JSON object or media payload (`{ imageUrl, caption }`).' },
    { id: 'any', label: 'Any', type: 'ANY', description: 'Fallback input accepting any data type.' },
  ],
  outputs: [
    { id: 'passthrough', label: 'Passthrough', type: 'TEXT', description: 'Forwards rendered text unchanged to any downstream node.' },
  ],
  widgets: [
    {
      key: 'renderMode',
      label: 'Display format',
      type: 'select',
      defaultValue: 'auto',
      options: [
        { value: 'auto', label: 'Auto-detect (Markdown / JSON / Image)' },
        { value: 'markdown', label: 'Formatted Markdown' },
        { value: 'json', label: 'Pretty JSON' },
        { value: 'image', label: 'Image preview (URL / base64)' },
        { value: 'text', label: 'Plain text' },
      ],
    },
    {
      key: 'caption',
      label: 'Preview title / caption (optional)',
      type: 'text',
      defaultValue: '',
      placeholder: 'e.g. Färdig mötessammanfattning',
    },
  ],
  async execute(inputs, params) {
    const mode = readStr(params, 'renderMode', 'auto')
    const caption = readStr(params, 'caption', '').trim()
    const rawValue = inputs.content ?? inputs.json ?? inputs.any
    const text = typeof rawValue === 'string'
      ? rawValue
      : rawValue === undefined
        ? ''
        : JSON.stringify(rawValue, null, 2)

    const detected = detectPreviewKind(mode, rawValue, text)
    const preview: RichPreviewPayload = {
      kind: detected.kind,
      ...(caption.length > 0 ? { title: caption, caption } : {}),
      content: detected.formatted,
      ...(detected.imageUrl !== undefined ? { imageUrl: detected.imageUrl } : {}),
    }

    return {
      status: 'success',
      outputs: {
        passthrough: detected.formatted,
      },
      trace: {
        inputs,
        parsedOutput: preview,
        preview,
        notes: [`Rendered inline ${detected.kind} preview (${String(detected.formatted.length)} chars).`],
      },
    }
  },
}
