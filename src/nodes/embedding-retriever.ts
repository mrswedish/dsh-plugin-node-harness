/**
 * Meta-Harness Hybrid Retrieval Node — `Context: Hybrid Embedding + TF-IDF Retriever`.
 * Fuses local dense embeddings (Ollama `/api/embed`, e.g. `embeddinggemma-2:latest`
 * or `bge-m3`, with `sha256` disk cache) and sparse TF-IDF via Reciprocal Rank
 * Fusion (RRF) or weighted cosine. Drop-in port-compatible upgrade for
 * `context.tfidf_retriever` supporting `top_k`, `label_primed_contrastive`, and
 * `confirm_challenge`, with automatic graceful fallback to pure TF-IDF when no
 * embedding model is available.
 */

import type { DocumentPayload, NodeDefinition } from '../types.ts'
import {
  cachePathForExamplesFile,
  denseCosine,
  embedTextsWithCache,
  parseLabeledExamples,
  reciprocalRankFusion,
  scoreTfidfAgainstQuery,
  type LabeledExample,
} from './embedding-cache.ts'
import type { ContrastivePairRecord } from './tfidf-retriever.ts'

type RetrievalMode = 'top_k' | 'label_primed_contrastive' | 'confirm_challenge'
type FusionMethod = 'rrf' | 'weighted_cosine' | 'dense_only'

function isDocumentPayload(value: unknown): value is DocumentPayload {
  return typeof value === 'object' && value !== null && 'text' in value && typeof value.text === 'string'
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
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

function readBool(params: Readonly<Record<string, unknown>>, key: string, fallback: boolean): boolean {
  const value = params[key]
  return typeof value === 'boolean' ? value : fallback
}

function normalizeLabel(label: string): string {
  return label.trim().toLowerCase()
}

const DRAFT_LABEL_KEYS = ['draftLabel', 'predictedLabel', 'label', 'classification', 'documentType', 'category', 'securityClass', 'class']

function extractDraftLabel(raw: unknown): string | undefined {
  if (raw === undefined || raw === null) return undefined
  if (isPlainRecord(raw)) {
    for (const key of DRAFT_LABEL_KEYS) {
      const val = raw[key]
      if (typeof val === 'string' && val.trim().length > 0) return val.trim()
    }
    return undefined
  }
  if (typeof raw !== 'string') return undefined
  const trimmed = raw.trim()
  if (trimmed.length === 0) return undefined
  if (trimmed.startsWith('{')) {
    try {
      const parsed: unknown = JSON.parse(trimmed)
      if (isPlainRecord(parsed)) return extractDraftLabel(parsed)
    } catch {
      // Fall through to plain text cleanup.
    }
  }
  const firstLine = trimmed.split(/\r?\n/u).map(l => l.trim()).find(Boolean) ?? ''
  return firstLine.replace(/^["'`]+|["'`.,;:]+$/gu, '').trim() || undefined
}

/** Hybrid local-embedding + TF-IDF retriever supporting contrastive and confirm/challenge modes. */
export const embeddingRetrieverNode: NodeDefinition = {
  type: 'context.embedding_retriever',
  category: 'Prompt & Context',
  title: 'Context: Hybrid Embedding + TF-IDF Retriever',
  description: 'Combines local dense embeddings (Ollama /api/embed + disk cache) with TF-IDF via RRF or weighted cosine. Supports top_k, label_primed_contrastive, and confirm_challenge with automatic TF-IDF fallback.',
  inputs: [
    { id: 'document', label: 'Document', type: 'DOCUMENT', description: 'Query document to match examples against.' },
    { id: 'text', label: 'Query Text', type: 'TEXT', description: 'Plain text query fallback.' },
    { id: 'draftLabel', label: 'Draft Label', type: 'ANY', description: 'Optional preliminary class label (string or Decision/Classifier JSON) used in confirm_challenge mode.' },
  ],
  outputs: [
    { id: 'examples', label: 'Few-Shot Block', type: 'TEXT', description: 'Formatted examples ready to wire into Prompt Builder ({{extra}}).' },
    { id: 'matches', label: 'Ranked Matches', type: 'JSON', description: 'Hybrid, dense, and TF-IDF similarity scores per selected example.' },
    { id: 'labelPrimer', label: 'Label Primer', type: 'TEXT', description: 'Overview list of all unique valid classes.' },
    { id: 'contrastivePairs', label: 'Contrastive Pairs', type: 'JSON', description: 'Structured boundary pairs of semantically similar texts with different class labels.' },
  ],
  widgets: [
    {
      key: 'mode',
      label: 'Retrieval strategy',
      type: 'select',
      defaultValue: 'label_primed_contrastive',
      options: [
        { value: 'label_primed_contrastive', label: 'Label-Primed + Contrastive Pairs' },
        { value: 'confirm_challenge', label: 'Confirm / Challenge Draft Verification' },
        { value: 'top_k', label: 'Top-K Hybrid Similarity' },
      ],
    },
    {
      key: 'embeddingModel',
      label: 'Local embedding model (Ollama)',
      type: 'text',
      defaultValue: 'embeddinggemma-2:latest',
      placeholder: 'embeddinggemma-2:latest or bge-m3',
    },
    {
      key: 'fusionMethod',
      label: 'Fusion method',
      type: 'select',
      defaultValue: 'rrf',
      options: [
        { value: 'rrf', label: 'Hybrid RRF (Dense + TF-IDF)' },
        { value: 'weighted_cosine', label: 'Weighted Cosine (Dense + TF-IDF)' },
        { value: 'dense_only', label: 'Dense Embeddings Only' },
      ],
    },
    {
      key: 'examplesFile',
      label: 'Workspace examples JSON path',
      type: 'file',
      defaultValue: '.dsh-examples/doc_classification_seed.json',
      placeholder: '.dsh-examples/doc_classification_seed.json',
    },
    {
      key: 'denseWeight',
      label: 'Dense weight (0.0 – 1.0)',
      type: 'number',
      defaultValue: 0.65,
      min: 0,
      max: 1,
      step: 0.05,
      advanced: true,
    },
    {
      key: 'topK',
      label: 'Top-K examples (top_k mode)',
      type: 'number',
      defaultValue: 3,
      min: 1,
      max: 10,
      step: 1,
      advanced: true,
    },
    {
      key: 'pairCount',
      label: 'Contrastive pairs (P)',
      type: 'number',
      defaultValue: 2,
      min: 1,
      max: 8,
      step: 1,
      advanced: true,
    },
    {
      key: 'confirmCount',
      label: 'Confirmers count (K_conf)',
      type: 'number',
      defaultValue: 3,
      min: 1,
      max: 10,
      step: 1,
      advanced: true,
    },
    {
      key: 'challengeCount',
      label: 'Challengers count (K_chal)',
      type: 'number',
      defaultValue: 3,
      min: 1,
      max: 10,
      step: 1,
      advanced: true,
    },
    {
      key: 'validLabels',
      label: 'Valid labels override (optional)',
      type: 'text',
      defaultValue: '',
      placeholder: 'Auto-detected from bank when blank',
      advanced: true,
    },
    {
      key: 'draftLabelOverride',
      label: 'Draft label override (optional)',
      type: 'text',
      defaultValue: '',
      advanced: true,
    },
    {
      key: 'useDiskCache',
      label: 'Cache embeddings on disk (sha256)',
      type: 'boolean',
      defaultValue: true,
      advanced: true,
    },
    {
      key: 'fallbackToTfidf',
      label: 'Fallback to pure TF-IDF if embedding fails',
      type: 'boolean',
      defaultValue: true,
      advanced: true,
    },
    {
      key: 'maxCharsPerExample',
      label: 'Max chars per example',
      type: 'number',
      defaultValue: 1000,
      min: 100,
      max: 10000,
      step: 100,
      advanced: true,
    },
  ],
  async execute(inputs, params, context) {
    const requestedModeRaw = readStr(params, 'mode', 'label_primed_contrastive').trim()
    const requestedMode: RetrievalMode = requestedModeRaw === 'top_k' || requestedModeRaw === 'confirm_challenge'
      ? requestedModeRaw
      : 'label_primed_contrastive'
    const fusionRaw = readStr(params, 'fusionMethod', 'rrf').trim()
    const fusionMethod: FusionMethod = fusionRaw === 'weighted_cosine' || fusionRaw === 'dense_only' ? fusionRaw : 'rrf'
    const embeddingModel = readStr(params, 'embeddingModel', 'embeddinggemma-2:latest').trim()
    const examplesFile = readStr(params, 'examplesFile', '.dsh-examples/doc_classification_seed.json').trim()
    const denseWeight = Math.max(0, Math.min(1, readNum(params, 'denseWeight', 0.65)))
    const topK = Math.max(1, Math.round(readNum(params, 'topK', 3)))
    const pairCount = Math.max(1, Math.round(readNum(params, 'pairCount', 2)))
    const confirmCount = Math.max(1, Math.round(readNum(params, 'confirmCount', 3)))
    const challengeCount = Math.max(1, Math.round(readNum(params, 'challengeCount', 3)))
    const validLabelsRaw = readStr(params, 'validLabels', '').trim()
    const useDiskCache = readBool(params, 'useDiskCache', true)
    const fallbackToTfidf = readBool(params, 'fallbackToTfidf', true)
    const maxChars = Math.max(100, Math.round(readNum(params, 'maxCharsPerExample', 1000)))

    const doc = isDocumentPayload(inputs.document) ? inputs.document : undefined
    const queryText = doc?.text ?? (typeof inputs.text === 'string' ? inputs.text : '')
    const draftLabel = extractDraftLabel(inputs.draftLabel) ?? extractDraftLabel(readStr(params, 'draftLabelOverride', ''))

    const notes: string[] = []
    const loaded = await context.readWorkspaceFile(examplesFile)
    const examples: LabeledExample[] = parseLabeledExamples(JSON.parse(loaded.content))
    if (examples.length === 0) {
      throw new Error(`No valid examples found in "${examplesFile}".`)
    }
    notes.push(`Loaded ${String(examples.length)} example(s) from ${examplesFile}.`)

    const candidateTexts = examples.map(ex => [ex.title, ...(ex.tags ?? []), ex.input].join(' '))
    const tfidfResult = scoreTfidfAgainstQuery(queryText, candidateTexts)

    let denseQueryVec: readonly number[] = []
    let denseExampleVecs: readonly (readonly number[])[] = []
    let denseScores: number[] = examples.map(() => 0)
    let embedDimensions = 0
    let embedCacheHits = 0
    let embedCacheMisses = 0
    let embedDurationMs = 0
    let embedFallbackUsed = false

    try {
      const cachePath = cachePathForExamplesFile(examplesFile)
      const embedded = await embedTextsWithCache({
        texts: [queryText, ...candidateTexts],
        model: embeddingModel,
        cachePath,
        useDiskCache,
        context,
      })
      denseQueryVec = embedded.vectors[0] ?? []
      denseExampleVecs = embedded.vectors.slice(1)
      denseScores = denseExampleVecs.map(vec => denseCosine(denseQueryVec, vec))
      embedDimensions = embedded.dimensions
      embedCacheHits = embedded.cacheHits
      embedCacheMisses = embedded.cacheMisses
      embedDurationMs = embedded.durationMs
      notes.push(
        `Embedded with "${embeddingModel}" (${String(embedDimensions)}d · ${String(embedCacheHits)} cache hits / ${String(embedCacheMisses)} misses · ${String(embedDurationMs)}ms).`,
      )
    } catch (error: unknown) {
      if (!fallbackToTfidf) throw error
      embedFallbackUsed = true
      notes.push(`Embedding model "${embeddingModel}" unavailable (${error instanceof Error ? error.message : String(error)}); gracefully fell back to pure TF-IDF.`)
    }

    // Fuse dense & sparse scores into a single hybrid score per example.
    const hybridScores: number[] = examples.map(() => 0)
    if (embedFallbackUsed) {
      for (let i = 0; i < examples.length; i += 1) {
        hybridScores[i] = tfidfResult.scores[i] ?? 0
      }
    } else if (fusionMethod === 'dense_only') {
      for (let i = 0; i < examples.length; i += 1) {
        hybridScores[i] = denseScores[i] ?? 0
      }
    } else if (fusionMethod === 'weighted_cosine') {
      for (let i = 0; i < examples.length; i += 1) {
        hybridScores[i] = Number((denseWeight * (denseScores[i] ?? 0) + (1 - denseWeight) * (tfidfResult.scores[i] ?? 0)).toFixed(4))
      }
    } else {
      const denseRank = examples.map((_, i) => i).sort((a, b) => (denseScores[b] ?? 0) - (denseScores[a] ?? 0))
      const sparseRank = examples.map((_, i) => i).sort((a, b) => (tfidfResult.scores[b] ?? 0) - (tfidfResult.scores[a] ?? 0))
      const rrf = reciprocalRankFusion([denseRank, sparseRank], [denseWeight, 1 - denseWeight], 60)
      const maxRrf = Math.max(...rrf.values(), 1e-6)
      for (let i = 0; i < examples.length; i += 1) {
        hybridScores[i] = Number(((rrf.get(i) ?? 0) / maxRrf).toFixed(4))
      }
    }

    const scored = examples.map((example, index) => ({
      index,
      example,
      score: hybridScores[index] ?? 0,
      denseScore: Number((denseScores[index] ?? 0).toFixed(4)),
      tfidfScore: Number((tfidfResult.scores[index] ?? 0).toFixed(4)),
      overlappingTerms: tfidfResult.overlaps[index] ?? [],
    }))

    // Collect valid classes for Label Primer.
    const countsByNorm = new Map<string, number>()
    const canonicalLabels = new Map<string, string>()
    for (const ex of examples) {
      if (ex.label === undefined) continue
      const norm = normalizeLabel(ex.label)
      if (!canonicalLabels.has(norm)) canonicalLabels.set(norm, ex.label)
      countsByNorm.set(norm, (countsByNorm.get(norm) ?? 0) + 1)
    }
    const validLabels = validLabelsRaw.length > 0
      ? validLabelsRaw.split(/[\n,;]+/u).map(s => s.trim()).filter(Boolean)
      : [...canonicalLabels.values()]
    const labelPrimer = validLabels.length === 0
      ? ''
      : [
          '[GILTIGA KLASSER]',
          ...validLabels.map((lbl) => {
            const count = countsByNorm.get(normalizeLabel(lbl)) ?? 0
            return count > 0 ? `- ${lbl} (${String(count)} exempel i banken)` : `- ${lbl}`
          }),
        ].join('\n')

    let effectiveMode: RetrievalMode = requestedMode
    const labeledScored = scored.filter(s => s.example.label !== undefined)
    if (requestedMode === 'label_primed_contrastive' && labeledScored.length === 0) {
      effectiveMode = 'top_k'
      notes.push('No labeled examples found; fell back to top_k.')
    } else if (requestedMode === 'confirm_challenge' && (draftLabel === undefined || labeledScored.length === 0)) {
      effectiveMode = 'top_k'
      notes.push('Missing draftLabel or labeled examples; fell back to top_k.')
    }

    const clip = (str: string): string => (str.length <= maxChars ? str : `${str.slice(0, maxChars).trimEnd()}…`)

    const pairwiseSim = (idxA: number, idxB: number): number => {
      if (!embedFallbackUsed) {
        return Number(denseCosine(denseExampleVecs[idxA] ?? [], denseExampleVecs[idxB] ?? []).toFixed(4))
      }
      const vecA = tfidfResult.pairwiseVectors[idxA]
      const vecB = tfidfResult.pairwiseVectors[idxB]
      if (vecA === undefined || vecB === undefined || vecA.norm === 0 || vecB.norm === 0) return 0
      let dot = 0
      for (const [term, wA] of vecA.weights) {
        const wB = vecB.weights.get(term)
        if (wB !== undefined) dot += wA * wB
      }
      return Number((dot / (vecA.norm * vecB.norm)).toFixed(4))
    }

    let formatted = ''
    let matchesPayload: Record<string, unknown>[] = []
    const contrastivePairs: ContrastivePairRecord[] = []

    if (effectiveMode === 'top_k') {
      const selected = [...scored].sort((a, b) => b.score - a.score).slice(0, topK)
      formatted = selected.map((item, idx) => [
        `### Referensexempel ${String(idx + 1)}: ${item.example.title} (Hybrid: ${String(item.score)} · Dense: ${String(item.denseScore)} · TF-IDF: ${String(item.tfidfScore)})`,
        `Källutdrag:\n${clip(item.example.input)}`,
        `Beslut / Output:\n${clip(item.example.output)}`,
      ].join('\n\n')).join('\n\n---\n\n')
      matchesPayload = selected.map(item => ({
        id: item.example.id,
        title: item.example.title,
        label: item.example.label,
        score: item.score,
        denseScore: item.denseScore,
        tfidfScore: item.tfidfScore,
        overlappingTerms: item.overlappingTerms,
      }))
    } else if (effectiveMode === 'label_primed_contrastive') {
      const byScore = [...labeledScored].sort((a, b) => b.score - a.score)
      const coverage: typeof byScore = []
      for (const lbl of validLabels) {
        const best = byScore.find(item => item.example.label !== undefined && normalizeLabel(item.example.label) === normalizeLabel(lbl))
        if (best !== undefined) coverage.push(best)
      }
      coverage.sort((a, b) => b.score - a.score)

      const pool = byScore.slice(0, Math.min(byScore.length, Math.max(16, pairCount * 8)))
      const candidates: { anchor: typeof byScore[number]; contrast: typeof byScore[number]; pairSim: number; combined: number }[] = []
      for (let i = 0; i < pool.length; i += 1) {
        const a = pool[i]
        if (a?.example.label === undefined) continue
        for (let j = i + 1; j < pool.length; j += 1) {
          const b = pool[j]
          if (b?.example.label === undefined) continue
          if (normalizeLabel(a.example.label) === normalizeLabel(b.example.label)) continue
          const [anchor, contrast] = a.score >= b.score ? [a, b] : [b, a]
          const pairSim = pairwiseSim(anchor.index, contrast.index)
          const combined = Number((0.4 * anchor.score + 0.25 * contrast.score + 0.35 * pairSim).toFixed(4))
          candidates.push({ anchor, contrast, pairSim, combined })
        }
      }
      candidates.sort((a, b) => (b.combined - a.combined) || (b.pairSim - a.pairSim))

      const usedKeys = new Set<string>()
      const usedIds = new Set<number>()
      for (const pass of ['diverse', 'any'] as const) {
        for (const cand of candidates) {
          if (contrastivePairs.length >= pairCount) break
          const key = [cand.anchor.index, cand.contrast.index].sort((a, b) => a - b).join(':')
          if (usedKeys.has(key)) continue
          if (pass === 'diverse' && (usedIds.has(cand.anchor.index) || usedIds.has(cand.contrast.index))) continue
          usedKeys.add(key)
          usedIds.add(cand.anchor.index)
          usedIds.add(cand.contrast.index)
          contrastivePairs.push({
            labelA: cand.anchor.example.label ?? '',
            labelB: cand.contrast.example.label ?? '',
            querySimA: cand.anchor.score,
            querySimB: cand.contrast.score,
            pairSimAB: cand.pairSim,
            combinedScore: cand.combined,
            exampleA: {
              id: cand.anchor.example.id,
              title: cand.anchor.example.title,
              label: cand.anchor.example.label ?? '',
              input: clip(cand.anchor.example.input),
              output: clip(cand.anchor.example.output),
            },
            exampleB: {
              id: cand.contrast.example.id,
              title: cand.contrast.example.title,
              label: cand.contrast.example.label ?? '',
              input: clip(cand.contrast.example.input),
              output: clip(cand.contrast.example.output),
            },
          })
        }
      }

      const blocks: string[] = []
      if (labelPrimer.length > 0) blocks.push(labelPrimer)
      blocks.push([
        '[REPRESENTATIVA EXEMPEL PER KLASS]',
        ...coverage.map(item => [
          `### Klass: ${item.example.label ?? ''} — ${item.example.title} (Hybrid: ${String(item.score)} · Dense: ${String(item.denseScore)})`,
          `Källutdrag:\n${clip(item.example.input)}`,
          `Beslut / Output:\n${clip(item.example.output)}`,
        ].join('\n\n')),
      ].join('\n\n'))
      if (contrastivePairs.length > 0) {
        blocks.push([
          '[KONTRASTIVA GRÄNSFALL (LIKNANDE TEXT, OLIKA BESLUT)]',
          ...contrastivePairs.map((pair, idx) => [
            `### Gränsfallspar ${String(idx + 1)}: ${pair.labelA} vs ${pair.labelB} (Query: ${String(pair.querySimA)} / ${String(pair.querySimB)} · Inbördes likhet: ${String(pair.pairSimAB)})`,
            `**Exempel A [${pair.labelA}] — ${pair.exampleA.title}**\nKällutdrag:\n${pair.exampleA.input}\nBeslut / Output:\n${pair.exampleA.output}`,
            `**Exempel B [${pair.labelB}] — ${pair.exampleB.title}**\nKällutdrag:\n${pair.exampleB.input}\nBeslut / Output:\n${pair.exampleB.output}`,
          ].join('\n\n')),
        ].join('\n\n'))
      }
      formatted = blocks.join('\n\n---\n\n')
      matchesPayload = coverage.map(item => ({
        id: item.example.id,
        title: item.example.title,
        label: item.example.label,
        role: 'coverage',
        score: item.score,
        denseScore: item.denseScore,
        tfidfScore: item.tfidfScore,
      }))
    } else {
      const resolvedDraft = draftLabel ?? ''
      const normDraft = normalizeLabel(resolvedDraft)
      const confirmers = labeledScored
        .filter(item => item.example.label !== undefined && normalizeLabel(item.example.label) === normDraft)
        .sort((a, b) => b.score - a.score)
        .slice(0, confirmCount)
      const challengers = labeledScored
        .filter(item => item.example.label !== undefined && normalizeLabel(item.example.label) !== normDraft)
        .sort((a, b) => b.score - a.score)
        .slice(0, challengeCount)

      const formatList = (list: typeof confirmers, emptyText: string): string => (
        list.length === 0
          ? emptyText
          : list.map((item, idx) => [
              `### ${String(idx + 1)}. [${item.example.label ?? ''}] ${item.example.title} (Hybrid: ${String(item.score)} · Dense: ${String(item.denseScore)})`,
              `Källutdrag:\n${clip(item.example.input)}`,
              `Beslut / Output:\n${clip(item.example.output)}`,
            ].join('\n\n')).join('\n\n')
      )

      formatted = [
        `[PRELIMINÄRT UTKAST: ${resolvedDraft}]`,
        `Verifiera om dokumentet verkligen tillhör "${resolvedDraft}" eller om något av de semantiskt närmaste motexemplen nedan stämmer bättre.`,
        '',
        `[TALAR FÖR ${resolvedDraft} (CONFIRMERS)]`,
        formatList(confirmers, `Inga bekräftande exempel för "${resolvedDraft}".`),
        '',
        '[UTMANANDE MOTEXEMPEL (CHALLENGERS)]',
        formatList(challengers, 'Inga motexempel hittades.'),
      ].join('\n\n')

      matchesPayload = [
        ...confirmers.map(item => ({
          id: item.example.id,
          title: item.example.title,
          label: item.example.label,
          role: 'confirmer',
          score: item.score,
          denseScore: item.denseScore,
          tfidfScore: item.tfidfScore,
        })),
        ...challengers.map(item => ({
          id: item.example.id,
          title: item.example.title,
          label: item.example.label,
          role: 'challenger',
          score: item.score,
          denseScore: item.denseScore,
          tfidfScore: item.tfidfScore,
        })),
      ]
    }

    const metrics = {
      embedRetrieverMode: effectiveMode,
      embedModel: embeddingModel,
      embedFusion: embedFallbackUsed ? 'tfidf_fallback' : fusionMethod,
      embedDimensions,
      embedCacheHits,
      embedCacheMisses,
      embedFallbackUsed,
      embedTopScore: (matchesPayload[0]?.score as number | undefined) ?? 0,
    }

    return {
      status: 'success',
      outputs: {
        examples: formatted,
        matches: matchesPayload,
        labelPrimer,
        contrastivePairs,
      },
      trace: {
        inputs,
        parsedOutput: {
          mode: effectiveMode,
          embeddingModel,
          fusionMethod: embedFallbackUsed ? 'tfidf_fallback' : fusionMethod,
          embedDimensions,
          embedCacheHits,
          embedCacheMisses,
          matches: matchesPayload,
          contrastivePairs,
        },
        notes,
        metrics,
      },
    }
  },
}
