/**
 * Meta-Harness Node — `Flow: Chunk Map-Reduce`.
 * Takes the `chunks` array emitted by `Transform: Cleaner & Chunker` (or plain
 * text fallback), runs a focused Map LLM pass per chunk with live progress
 * streaming, and synthesizes all chunk extracts into one unified Reduce output —
 * ideal for 1–2 hour transcripts on local 12B models.
 */

import type { NodeDefinition } from '../types.ts'

interface ChunkEntry {
  readonly index: number
  readonly text: string
}

function parseModelOverride(raw: unknown): { provider?: string; model?: string } {
  if (typeof raw !== 'string') return {}
  const trimmed = raw.trim()
  if (trimmed.length === 0 || trimmed === 'inherit') return {}
  const slash = trimmed.indexOf('/')
  if (slash > 0 && slash < trimmed.length - 1) {
    return { provider: trimmed.slice(0, slash).trim(), model: trimmed.slice(slash + 1).trim() }
  }
  return { model: trimmed }
}

function readStr(params: Readonly<Record<string, unknown>>, key: string, fallback: string): string {
  const value = params[key]
  return typeof value === 'string' ? value : fallback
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

function extractChunks(chunksInput: unknown, textInput: unknown): ChunkEntry[] {
  if (Array.isArray(chunksInput)) {
    const list: ChunkEntry[] = []
    for (let i = 0; i < chunksInput.length; i += 1) {
      const item: unknown = chunksInput[i]
      if (typeof item === 'string') {
        list.push({ index: i, text: item })
      } else if (typeof item === 'object' && item !== null && 'text' in item) {
        const candidate = (item as { readonly text?: unknown }).text
        if (typeof candidate === 'string') {
          list.push({ index: i, text: candidate })
        }
      }
    }
    if (list.length > 0) return list
  }
  if (typeof textInput === 'string' && textInput.trim().length > 0) {
    return [{ index: 0, text: textInput }]
  }
  return []
}

/** Map-Reduce node over document chunks with live per-chunk progress streaming. */
export const mapReduceChunksNode: NodeDefinition = {
  type: 'flow.map_reduce_chunks',
  category: 'Routing & Flow',
  title: 'Flow: Chunk Map-Reduce',
  description: 'Runs a Map LLM extraction over each chunk from Cleaner & Chunker and synthesizes them in a final Reduce pass — ideal for very long transcripts.',
  inputs: [
    { id: 'chunks', label: 'Chunks', type: 'JSON', description: 'Chunk array from Transform: Cleaner & Chunker.' },
    { id: 'text', label: 'Fallback Text', type: 'TEXT', description: 'Single text block if Chunks is unconnected.' },
  ],
  outputs: [
    { id: 'reduced', label: 'Synthesized Output', type: 'TEXT', description: 'Final unified output after Reduce pass.' },
    { id: 'mapOutputs', label: 'Map Extracts', type: 'JSON', description: 'Per-chunk intermediate summaries for full transparency.' },
  ],
  widgets: [
    {
      key: 'mapPrompt',
      label: 'Map instruction (per chunk)',
      type: 'textarea',
      defaultValue: 'Extrahera sakligt nyckelpunkter, beslut, ansvariga personer och öppna frågor från detta delavsnitt (behåll exakta namn och datum):\n\n{{chunk}}',
      rows: 3,
    },
    {
      key: 'reducePrompt',
      label: 'Reduce instruction (final merge)',
      type: 'textarea',
      defaultValue: 'Slå ihop följande delsammanfattningar till en sammanhängande svensk mötessammanfattning utan dubbletter. Använd rubrikerna ## Syfte & Kontext, ## Fattade beslut, ## Åtgärdspunkter med ansvarig och ## Öppna frågor:\n\n{{extracts}}',
      rows: 4,
    },
    {
      key: 'modelOverride',
      label: 'Model override',
      type: 'model',
      defaultValue: '',
    },
    {
      key: 'maxChunks',
      label: 'Max chunks to process',
      type: 'number',
      defaultValue: 8,
      min: 1,
      max: 50,
      step: 1,
      advanced: true,
    },
    {
      key: 'reasoningEffort',
      label: 'Thinking / reasoning effort',
      type: 'select',
      defaultValue: 'inherit',
      advanced: true,
      options: [
        { value: 'inherit', label: 'Model default' },
        { value: 'off', label: 'Off' },
        { value: 'low', label: 'Low' },
        { value: 'medium', label: 'Medium' },
        { value: 'high', label: 'High' },
      ],
    },
  ],
  async execute(inputs, params, context) {
    const allChunks = extractChunks(inputs.chunks, inputs.text)
    if (allChunks.length === 0) {
      throw new Error('Flow: Chunk Map-Reduce received no chunks or text.')
    }

    const maxChunks = Math.max(1, Math.round(readNum(params, 'maxChunks', 8)))
    const chunks = allChunks.slice(0, maxChunks)
    const mapTemplate = readStr(params, 'mapPrompt', '{{chunk}}')
    const reduceTemplate = readStr(params, 'reducePrompt', '{{extracts}}')
    const override = parseModelOverride(params.modelOverride)
    const reasoningEffort = typeof params.reasoningEffort === 'string' && params.reasoningEffort !== 'inherit'
      ? params.reasoningEffort
      : undefined

    const startedMs = Date.now()
    let totalIn = 0
    let totalOut = 0
    const mapResults: { index: number; extract: string; durationMs: number }[] = []

    for (let i = 0; i < chunks.length; i += 1) {
      const entry = chunks[i]
      if (entry === undefined) continue
      const prompt = mapTemplate.includes('{{chunk}}')
        ? mapTemplate.replaceAll('{{chunk}}', entry.text)
        : `${mapTemplate}\n\n${entry.text}`

      context.emitStream({
        phase: 'generating',
        elapsedMs: Date.now() - startedMs,
        reasoningChars: 0,
        responseChars: mapResults.reduce((acc, m) => acc + m.extract.length, 0),
        reasoningText: '',
        responseText: `Map pass ${String(i + 1)}/${String(chunks.length)}…`,
      })

      const res = await context.callLlm({
        ...(override.provider !== undefined ? { provider: override.provider } : {}),
        ...(override.model !== undefined ? { model: override.model } : {}),
        system: 'Du är en källtrogen extraktionsassistent. Hitta aldrig på fakta utanför delavsnittet.',
        prompt,
        temperature: 0.15,
        maxTokens: 1024,
        ...(reasoningEffort !== undefined ? { reasoningEffort } : {}),
      })
      totalIn += res.usage.inputTokens
      totalOut += res.usage.outputTokens
      mapResults.push({ index: entry.index, extract: res.text.trim(), durationMs: res.durationMs })
    }

    const combinedExtracts = mapResults
      .map(item => `### Del ${String(item.index + 1)}\n${item.extract}`)
      .join('\n\n')

    const reducePrompt = reduceTemplate.includes('{{extracts}}')
      ? reduceTemplate.replaceAll('{{extracts}}', combinedExtracts)
      : `${reduceTemplate}\n\n${combinedExtracts}`

    const reducedRes = await context.callLlm({
      ...(override.provider !== undefined ? { provider: override.provider } : {}),
      ...(override.model !== undefined ? { model: override.model } : {}),
      system: 'Du är en källtrogen svensk mötessekreterare som slår ihop delsammanfattningar utan att tappa eller hitta på fakta.',
      prompt: reducePrompt,
      temperature: 0.2,
      maxTokens: 2048,
      ...(reasoningEffort !== undefined ? { reasoningEffort } : {}),
      onStream: update => context.emitStream(update),
    })

    totalIn += reducedRes.usage.inputTokens
    totalOut += reducedRes.usage.outputTokens

    return {
      status: 'success',
      outputs: {
        reduced: reducedRes.text,
        mapOutputs: mapResults,
      },
      trace: {
        inputs,
        composedPrompt: { user: reducePrompt },
        rawModelResponse: reducedRes.text,
        ...(reducedRes.reasoning !== undefined ? { reasoning: reducedRes.reasoning } : {}),
        parsedOutput: {
          chunkCount: chunks.length,
          mapOutputs: mapResults,
          reduced: reducedRes.text,
        },
        tokenUsage: { inputTokens: totalIn, outputTokens: totalOut, totalTokens: totalIn + totalOut },
        modelUsed: { provider: reducedRes.provider, model: reducedRes.model },
        notes: [`Mapped ${String(chunks.length)} chunk(s) and synthesized final output.`],
        metrics: {
          mapReduceChunks: chunks.length,
        },
      },
    }
  },
}
