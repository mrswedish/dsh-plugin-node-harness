/**
 * Shared embedding vector math, Reciprocal Rank Fusion (RRF), TF-IDF scoring,
 * and workspace-contained `sha256`-keyed disk caching (`.dsh-examples/*.embeddings.json`)
 * used by `context.embedding_retriever`, `model.embedding_classifier`, and
 * `eval.pareto_compare`.
 */

import { createHash } from 'node:crypto'
import type { NodeExecutionContext } from '../types.ts'

/** Normalized labeled example record shared across retrieval and classification nodes. */
export interface LabeledExample {
  readonly id: string
  readonly sha256?: string
  readonly title: string
  readonly input: string
  readonly output: string
  readonly label?: string
  readonly tags?: readonly string[]
  readonly metadata?: Readonly<Record<string, unknown>>
}

interface DiskEmbeddingCache {
  readonly schemaVersion: 1
  readonly entries: Record<string, readonly number[]>
}

const STOP_WORDS = new Set([
  'och', 'att', 'det', 'som', 'för', 'med', 'till', 'den', 'har', 'inte', 'var', 'jag', 'han', 'hon',
  'kan', 'ska', 'från', 'eller', 'men', 'ett', 'vid', 'om', 'på', 'av', 'är', 'vi', 'ni', 'de', 'dem',
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'was', 'were', 'not', 'but', 'you', 'our',
])

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Deterministic SHA-256 hex digest of normalized text. */
export function sha256Text(text: string): string {
  return createHash('sha256').update(text.trim()).digest('hex')
}

/** Parse a workspace `.dsh-examples/*.json` array into normalized {@link LabeledExample} records. */
export function parseLabeledExamples(raw: unknown): LabeledExample[] {
  if (!Array.isArray(raw)) return []
  const result: LabeledExample[] = []
  for (const item of raw) {
    if (!isPlainRecord(item)) continue
    if (typeof item.input !== 'string' || typeof item.output !== 'string') continue
    const label = typeof item.label === 'string' && item.label.trim().length > 0 ? item.label.trim() : undefined
    const title = typeof item.title === 'string' && item.title.trim().length > 0
      ? item.title.trim()
      : label !== undefined
        ? `[${label}] Example ${String(result.length + 1)}`
        : `Example ${String(result.length + 1)}`
    const tags = Array.isArray(item.tags) ? item.tags.filter((t): t is string => typeof t === 'string') : undefined
    const metadata = isPlainRecord(item.metadata) ? item.metadata : undefined
    result.push({
      id: typeof item.id === 'string' && item.id.trim().length > 0 ? item.id.trim() : `ex_${String(result.length + 1)}`,
      ...(typeof item.sha256 === 'string' ? { sha256: item.sha256 } : {}),
      title,
      input: item.input,
      output: item.output,
      ...(label !== undefined ? { label } : {}),
      ...(tags !== undefined ? { tags } : {}),
      ...(metadata !== undefined ? { metadata } : {}),
    })
  }
  return result
}

/** Cosine similarity between two equal-length dense vectors. */
export function denseCosine(a: readonly number[], b: readonly number[]): number {
  const len = Math.min(a.length, b.length)
  if (len === 0) return 0
  let dot = 0
  let normA = 0
  let normB = 0
  for (let i = 0; i < len; i += 1) {
    const va = a[i] ?? 0
    const vb = b[i] ?? 0
    dot += va * vb
    normA += va * va
    normB += vb * vb
  }
  if (normA === 0 || normB === 0) return 0
  return Number((dot / (Math.sqrt(normA) * Math.sqrt(normB))).toFixed(5))
}

/** Compute an L2-normalized centroid vector across one or more dense vectors. */
export function computeCentroid(vectors: readonly (readonly number[])[]): number[] {
  const first = vectors[0]
  if (first === undefined || first.length === 0) return []
  const dims = first.length
  const acc = new Array<number>(dims).fill(0)
  for (const vec of vectors) {
    for (let i = 0; i < dims; i += 1) {
      acc[i] = (acc[i] ?? 0) + (vec[i] ?? 0)
    }
  }
  let normSq = 0
  for (let i = 0; i < dims; i += 1) {
    const avg = (acc[i] ?? 0) / vectors.length
    acc[i] = avg
    normSq += avg * avg
  }
  const norm = Math.sqrt(normSq)
  if (norm === 0) return acc
  return acc.map(v => v / norm)
}

/** Reciprocal Rank Fusion across multiple index rank lists (0-indexed ranks). */
export function reciprocalRankFusion(
  rankLists: readonly (readonly number[])[],
  weights: readonly number[],
  k = 60,
): Map<number, number> {
  const fused = new Map<number, number>()
  for (let r = 0; r < rankLists.length; r += 1) {
    const list = rankLists[r] ?? []
    const weight = weights[r] ?? 1
    for (let pos = 0; pos < list.length; pos += 1) {
      const idx = list[pos]
      if (idx === undefined) continue
      fused.set(idx, (fused.get(idx) ?? 0) + weight / (k + pos + 1))
    }
  }
  return fused
}

/** Tokenize Swedish/English text for sparse TF-IDF scoring. */
export function tokenizeText(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFKC')
    .split(/[^a-z0-9åäöøæüéè]+/u)
    .filter(token => token.length >= 2 && !STOP_WORDS.has(token))
}

/** Compute TF-IDF cosine similarity between `queryText` and every candidate document text. */
export function scoreTfidfAgainstQuery(
  queryText: string,
  candidateTexts: readonly string[],
): { readonly scores: number[]; readonly overlaps: string[][]; readonly pairwiseVectors: { weights: Map<string, number>; norm: number }[] } {
  const queryTokens = tokenizeText(queryText)
  const docTokenLists = [queryTokens, ...candidateTexts.map(tokenizeText)]

  const docFreq = new Map<string, number>()
  for (const tokens of docTokenLists) {
    for (const uniq of new Set(tokens)) {
      docFreq.set(uniq, (docFreq.get(uniq) ?? 0) + 1)
    }
  }
  const totalDocs = docTokenLists.length
  const idf = (term: string): number => Math.log((totalDocs + 1) / ((docFreq.get(term) ?? 0) + 1)) + 1

  const toVec = (tokens: readonly string[]): { weights: Map<string, number>; norm: number } => {
    const counts = new Map<string, number>()
    for (const tok of tokens) counts.set(tok, (counts.get(tok) ?? 0) + 1)
    const len = Math.max(1, tokens.length)
    const weights = new Map<string, number>()
    let normSq = 0
    for (const [term, count] of counts) {
      const w = (count / len) * idf(term)
      weights.set(term, w)
      normSq += w * w
    }
    return { weights, norm: Math.sqrt(normSq) }
  }

  const queryVec = toVec(queryTokens)
  const pairwiseVectors: { weights: Map<string, number>; norm: number }[] = []
  const scores: number[] = []
  const overlaps: string[][] = []

  for (let i = 1; i < docTokenLists.length; i += 1) {
    const vec = toVec(docTokenLists[i] ?? [])
    pairwiseVectors.push(vec)
    if (queryVec.norm === 0 || vec.norm === 0) {
      scores.push(0)
      overlaps.push([])
      continue
    }
    let dot = 0
    const overlap: string[] = []
    for (const [term, qW] of queryVec.weights) {
      const dW = vec.weights.get(term)
      if (dW !== undefined) {
        dot += qW * dW
        overlap.push(term)
      }
    }
    scores.push(Number((dot / (queryVec.norm * vec.norm)).toFixed(5)))
    overlaps.push(overlap.slice(0, 12))
  }

  return { scores, overlaps, pairwiseVectors }
}

/** Derive the companion `.embeddings.json` cache path for an example bank JSON file. */
export function cachePathForExamplesFile(examplesFile: string): string {
  const clean = examplesFile.trim()
  if (clean.endsWith('.json')) {
    return `${clean.slice(0, -5)}.embeddings.json`
  }
  return `${clean}.embeddings.json`
}

/**
 * Embed a batch of texts using `context.callEmbedding` with optional disk caching
 * keyed by `${model}::${sha256(text)}`. Only uncached texts hit the embedding model.
 */
export async function embedTextsWithCache(options: {
  readonly texts: readonly string[]
  readonly model: string
  readonly cachePath?: string
  readonly useDiskCache: boolean
  readonly context: NodeExecutionContext
}): Promise<{
  readonly vectors: readonly (readonly number[])[]
  readonly dimensions: number
  readonly cacheHits: number
  readonly cacheMisses: number
  readonly durationMs: number
}> {
  const startedMs = Date.now()
  if (options.context.callEmbedding === undefined) {
    throw new Error('Embedding runtime hook (`context.callEmbedding`) is unavailable in this execution context.')
  }

  const cacheEntries: Record<string, readonly number[]> = {}
  if (options.useDiskCache && options.cachePath !== undefined && options.cachePath.length > 0) {
    try {
      const loaded = await options.context.readWorkspaceFile(options.cachePath)
      const parsed: unknown = JSON.parse(loaded.content)
      if (isPlainRecord(parsed) && isPlainRecord(parsed.entries)) {
        for (const [k, v] of Object.entries(parsed.entries)) {
          if (Array.isArray(v)) {
            cacheEntries[k] = v.filter((n): n is number => typeof n === 'number')
          }
        }
      }
    } catch {
      // Cache does not exist yet — will be created after first miss batch.
    }
  }

  const keys = options.texts.map(text => `${options.model}::${sha256Text(text)}`)
  const missingTexts: string[] = []
  const missingIndices: number[] = []
  const missingKeys: string[] = []
  const resolved: (readonly number[] | undefined)[] = Array.from({ length: options.texts.length }, () => undefined)

  let cacheHits = 0
  for (let i = 0; i < options.texts.length; i += 1) {
    const key = keys[i] ?? ''
    const hit = options.useDiskCache ? cacheEntries[key] : undefined
    if (hit !== undefined && hit.length > 0) {
      resolved[i] = hit
      cacheHits += 1
    } else {
      missingIndices.push(i)
      missingTexts.push(options.texts[i] ?? '')
      missingKeys.push(key)
    }
  }

  let embedDurationMs = 0
  if (missingTexts.length > 0) {
    const resp = await options.context.callEmbedding({
      model: options.model,
      texts: missingTexts,
    })
    embedDurationMs = resp.durationMs
    for (let m = 0; m < missingIndices.length; m += 1) {
      const targetIdx = missingIndices[m]
      const vec = resp.vectors[m]
      const key = missingKeys[m]
      if (targetIdx !== undefined && vec !== undefined) {
        resolved[targetIdx] = vec
        if (options.useDiskCache && key !== undefined) {
          cacheEntries[key] = vec
        }
      }
    }
    if (options.useDiskCache && options.cachePath !== undefined && options.cachePath.length > 0) {
      const payload: DiskEmbeddingCache = { schemaVersion: 1, entries: cacheEntries }
      try {
        await options.context.writeWorkspaceFile(options.cachePath, `${JSON.stringify(payload)}\n`)
      } catch {
        // Non-fatal: cache write failure must not abort retrieval.
      }
    }
  }

  const vectors = resolved.map(v => v ?? [])
  return {
    vectors,
    dimensions: vectors.find(v => v.length > 0)?.length ?? 0,
    cacheHits,
    cacheMisses: missingTexts.length,
    durationMs: embedDurationMs > 0 ? embedDurationMs : (Date.now() - startedMs),
  }
}

/**
 * Zero-LLM prototype / kNN embedding classifier helper shared by `model.embedding_classifier`
 * and `eval.pareto_compare` (`embedding_models` comparison mode).
 */
export function classifyFromEmbeddings(options: {
  readonly queryVector: readonly number[]
  readonly exampleVectors: readonly (readonly number[])[]
  readonly examples: readonly LabeledExample[]
  readonly method: 'hybrid_centroid_knn' | 'weighted_knn' | 'nearest_centroid'
  readonly kNeighbors: number
  readonly temperature: number
}): {
  readonly predictedLabel: string | null
  readonly secondBestLabel: string | null
  readonly confidence: number
  readonly margin: number
  readonly scoresByClass: Readonly<Record<string, number>>
  readonly rawSimilaritiesByClass: Readonly<Record<string, number>>
  readonly nearestExamples: readonly {
    readonly id: string
    readonly title: string
    readonly label: string
    readonly similarity: number
  }[]
} {
  const labeledIndices: number[] = []
  const byClass = new Map<string, number[]>()
  for (let i = 0; i < options.examples.length; i += 1) {
    const ex = options.examples[i]
    if (ex?.label === undefined) continue
    labeledIndices.push(i)
    const arr = byClass.get(ex.label) ?? []
    arr.push(i)
    byClass.set(ex.label, arr)
  }

  if (byClass.size === 0) {
    return {
      predictedLabel: null,
      secondBestLabel: null,
      confidence: 0,
      margin: 0,
      scoresByClass: {},
      rawSimilaritiesByClass: {},
      nearestExamples: [],
    }
  }

  const neighborSims = labeledIndices.flatMap((idx) => {
    const ex = options.examples[idx]
    if (ex === undefined || ex.label === undefined) return []
    const sim = denseCosine(options.queryVector, options.exampleVectors[idx] ?? [])
    return [{ idx, id: ex.id, title: ex.title, label: ex.label, similarity: sim }]
  }).sort((a, b) => b.similarity - a.similarity)

  const topK = neighborSims.slice(0, Math.max(1, options.kNeighbors))

  // Compute centroid similarity per class.
  const centroidSimByClass = new Map<string, number>()
  for (const [label, indices] of byClass) {
    const classVecs = indices.map(i => options.exampleVectors[i] ?? []).filter(v => v.length > 0)
    const cent = computeCentroid(classVecs)
    centroidSimByClass.set(label, denseCosine(options.queryVector, cent))
  }

  // Compute distance-weighted kNN class affinity (normalized over topK).
  const knnWeightByClass = new Map<string, number>()
  let totalKnnWeight = 0
  for (const neighbor of topK) {
    const w = Math.max(0, neighbor.similarity) ** 2
    knnWeightByClass.set(neighbor.label, (knnWeightByClass.get(neighbor.label) ?? 0) + w)
    totalKnnWeight += w
  }

  const rawScoreByClass = new Map<string, number>()
  for (const label of byClass.keys()) {
    const centSim = centroidSimByClass.get(label) ?? 0
    const knnShare = totalKnnWeight > 0 ? (knnWeightByClass.get(label) ?? 0) / totalKnnWeight : 0
    if (options.method === 'nearest_centroid') {
      rawScoreByClass.set(label, centSim)
    } else if (options.method === 'weighted_knn') {
      rawScoreByClass.set(label, knnShare)
    } else {
      rawScoreByClass.set(label, 0.55 * centSim + 0.45 * knnShare)
    }
  }

  // Temperature-scaled softmax for calibrated probabilities.
  const temp = Math.max(0.01, options.temperature)
  const entries = [...rawScoreByClass.entries()]
  const maxRaw = Math.max(...entries.map(([, v]) => v))
  const expEntries = entries.map(([label, raw]) => [label, Math.exp((raw - maxRaw) / temp)] as const)
  const expSum = expEntries.reduce((acc, [, v]) => acc + v, 0) || 1

  const ranked = expEntries
    .map(([label, expVal]) => ({
      label,
      prob: Number((expVal / expSum).toFixed(4)),
      raw: Number((rawScoreByClass.get(label) ?? 0).toFixed(4)),
    }))
    .sort((a, b) => (b.prob - a.prob) || (b.raw - a.raw))

  const top1 = ranked[0]
  const top2 = ranked[1]
  const scoresByClass: Record<string, number> = {}
  const rawSimilaritiesByClass: Record<string, number> = {}
  for (const item of ranked) {
    scoresByClass[item.label] = item.prob
    rawSimilaritiesByClass[item.label] = item.raw
  }

  return {
    predictedLabel: top1?.label ?? null,
    secondBestLabel: top2?.label ?? null,
    confidence: top1?.prob ?? 0,
    margin: Number(Math.max(0, (top1?.prob ?? 0) - (top2?.prob ?? 0)).toFixed(4)),
    scoresByClass,
    rawSimilaritiesByClass,
    nearestExamples: topK.map(n => ({
      id: n.id,
      title: n.title,
      label: n.label,
      similarity: Number(n.similarity.toFixed(4)),
    })),
  }
}
