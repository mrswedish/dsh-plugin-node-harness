/**
 * Classical ML / Zero-LLM Node — `Model: Embedding kNN / Prototype Classifier`.
 * Classifies incoming documents in ~20ms with ZERO generative LLM tokens using
 * local embeddings (Ollama `/api/embed` + `sha256` disk cache), computing
 * calibrated class probabilities, confidence, and top1-vs-top2 decision margin.
 * Plugs directly into `Decision: Policy & Confidence Escalation` (`router.decision_model`)
 * and `Context: Hybrid Embedding + TF-IDF Retriever` (`confirm_challenge`).
 */

import type { DocumentPayload, NodeDefinition } from '../types.ts'
import {
  cachePathForExamplesFile,
  classifyFromEmbeddings,
  embedTextsWithCache,
  parseLabeledExamples,
  scoreTfidfAgainstQuery,
} from './embedding-cache.ts'

function isDocumentPayload(value: unknown): value is DocumentPayload {
  return typeof value === 'object' && value !== null && 'text' in value && typeof value.text === 'string'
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

/** Zero-generative-LLM embedding kNN & prototype classifier node. */
export const embeddingClassifierNode: NodeDefinition = {
  type: 'model.embedding_classifier',
  category: 'Routing & Flow',
  title: 'Model: Embedding kNN Classifier',
  description: 'Classifies documents with 0 generative LLM tokens (~20ms) via local embeddings (centroid + weighted kNN), emitting predictedLabel, confidence, margin (top1 - top2), and draftLabel.',
  inputs: [
    { id: 'document', label: 'Document', type: 'DOCUMENT', description: 'Document to classify.' },
    { id: 'text', label: 'Text', type: 'TEXT', description: 'Plain text fallback.' },
  ],
  outputs: [
    { id: 'prediction', label: 'Prediction JSON', type: 'JSON', description: 'Structured class probabilities, confidence, margin, and nearest neighbors.' },
    { id: 'draftLabel', label: 'Draft Label', type: 'TEXT', description: 'Winning class label (wire to confirm_challenge or Decision Model).' },
    { id: 'summary', label: 'Summary (MD)', type: 'TEXT', description: 'Readable Markdown breakdown of class probabilities and nearest examples.' },
    { id: 'metrics', label: 'Metrics', type: 'METRICS', description: 'Predicted label, confidence, margin, and embedding latency.' },
  ],
  widgets: [
    {
      key: 'embeddingModel',
      label: 'Local embedding model (Ollama)',
      type: 'text',
      defaultValue: 'embeddinggemma-2:latest',
      placeholder: 'embeddinggemma-2:latest or bge-m3',
    },
    {
      key: 'examplesFile',
      label: 'Labeled example bank JSON',
      type: 'file',
      defaultValue: '.dsh-examples/doc_classification_seed.json',
      placeholder: '.dsh-examples/doc_classification_seed.json',
    },
    {
      key: 'method',
      label: 'Classification algorithm',
      type: 'select',
      defaultValue: 'hybrid_centroid_knn',
      options: [
        { value: 'hybrid_centroid_knn', label: 'Hybrid Centroid + Weighted kNN (recommended)' },
        { value: 'weighted_knn', label: 'Weighted k-Nearest Neighbors (kNN)' },
        { value: 'nearest_centroid', label: 'Nearest Class Centroid (Prototype)' },
      ],
    },
    {
      key: 'kNeighbors',
      label: 'k Neighbors',
      type: 'number',
      defaultValue: 5,
      min: 1,
      max: 25,
      step: 1,
    },
    {
      key: 'temperature',
      label: 'Softmax calibration temperature',
      type: 'number',
      defaultValue: 0.15,
      min: 0.01,
      max: 2,
      step: 0.02,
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
      label: 'Fallback to TF-IDF prototype if embedding fails',
      type: 'boolean',
      defaultValue: true,
      advanced: true,
    },
  ],
  async execute(inputs, params, context) {
    const doc = isDocumentPayload(inputs.document) ? inputs.document : undefined
    const queryText = doc?.text ?? (typeof inputs.text === 'string' ? inputs.text : '')
    const embeddingModel = readStr(params, 'embeddingModel', 'embeddinggemma-2:latest').trim()
    const examplesFile = readStr(params, 'examplesFile', '.dsh-examples/doc_classification_seed.json').trim()
    const methodRaw = readStr(params, 'method', 'hybrid_centroid_knn').trim()
    const method = methodRaw === 'weighted_knn' || methodRaw === 'nearest_centroid' ? methodRaw : 'hybrid_centroid_knn'
    const kNeighbors = Math.max(1, Math.round(readNum(params, 'kNeighbors', 5)))
    const temperature = Math.max(0.01, readNum(params, 'temperature', 0.15))
    const useDiskCache = readBool(params, 'useDiskCache', true)
    const fallbackToTfidf = readBool(params, 'fallbackToTfidf', true)

    const loaded = await context.readWorkspaceFile(examplesFile)
    const examples = parseLabeledExamples(JSON.parse(loaded.content)).filter(ex => ex.label !== undefined)
    if (examples.length === 0) {
      throw new Error(`Model: Embedding kNN Classifier requires labeled examples in "${examplesFile}".`)
    }

    const candidateTexts = examples.map(ex => [ex.title, ...(ex.tags ?? []), ex.input].join(' '))
    const notes: string[] = []
    let dimensions = 0
    let cacheHits = 0
    let cacheMisses = 0
    let durationMs = 0
    let fallbackUsed = false

    let result: ReturnType<typeof classifyFromEmbeddings>

    try {
      const embedded = await embedTextsWithCache({
        texts: [queryText, ...candidateTexts],
        model: embeddingModel,
        cachePath: cachePathForExamplesFile(examplesFile),
        useDiskCache,
        context,
      })
      dimensions = embedded.dimensions
      cacheHits = embedded.cacheHits
      cacheMisses = embedded.cacheMisses
      durationMs = embedded.durationMs
      result = classifyFromEmbeddings({
        queryVector: embedded.vectors[0] ?? [],
        exampleVectors: embedded.vectors.slice(1),
        examples,
        method,
        kNeighbors,
        temperature,
      })
      notes.push(`Classified using "${embeddingModel}" (${String(dimensions)}d, ${String(cacheHits)} hits / ${String(cacheMisses)} misses, ${String(durationMs)}ms).`)
    } catch (error: unknown) {
      if (!fallbackToTfidf) throw error
      fallbackUsed = true
      const tfidf = scoreTfidfAgainstQuery(queryText, candidateTexts)
      // Construct synthetic sparse-similarity pseudo-vectors per class via one-hot neighbor scores.
      const classMax = new Map<string, number>()
      const nearest = examples.map((ex, i) => ({
        id: ex.id,
        title: ex.title,
        label: ex.label ?? '',
        similarity: tfidf.scores[i] ?? 0,
      })).sort((a, b) => b.similarity - a.similarity)
      for (const item of nearest) {
        classMax.set(item.label, Math.max(classMax.get(item.label) ?? 0, item.similarity))
      }
      const entries = [...classMax.entries()]
      const maxVal = Math.max(...entries.map(([, v]) => v), 0)
      const exps = entries.map(([label, v]) => [label, Math.exp((v - maxVal) / temperature)] as const)
      const sum = exps.reduce((a, [, b]) => a + b, 0) || 1
      const ranked = exps.map(([label, e]) => ({ label, prob: Number((e / sum).toFixed(4)), raw: Number((classMax.get(label) ?? 0).toFixed(4)) }))
        .sort((a, b) => b.prob - a.prob)
      const scoresByClass: Record<string, number> = {}
      const rawSimilaritiesByClass: Record<string, number> = {}
      for (const item of ranked) {
        scoresByClass[item.label] = item.prob
        rawSimilaritiesByClass[item.label] = item.raw
      }
      result = {
        predictedLabel: ranked[0]?.label ?? null,
        secondBestLabel: ranked[1]?.label ?? null,
        confidence: ranked[0]?.prob ?? 0,
        margin: Number(Math.max(0, (ranked[0]?.prob ?? 0) - (ranked[1]?.prob ?? 0)).toFixed(4)),
        scoresByClass,
        rawSimilaritiesByClass,
        nearestExamples: nearest.slice(0, kNeighbors),
      }
      notes.push(`Embedding model "${embeddingModel}" failed (${error instanceof Error ? error.message : String(error)}); fell back to TF-IDF classifier.`)
    }

    const prediction = {
      ...result,
      method,
      embeddingModel: fallbackUsed ? 'tfidf_fallback' : embeddingModel,
      requestedModel: embeddingModel,
      dimensions,
      cacheHits,
      cacheMisses,
      durationMs,
      fallbackUsed,
    }

    const summary = [
      `# Embedding Classifier: **${result.predictedLabel ?? 'Okänd'}**`,
      '',
      `- **Modell:** \`${prediction.embeddingModel}\` (${String(dimensions)}d · ${String(durationMs)} ms · 0 LLM-tokens)`,
      `- **Konfidens:** **${(result.confidence * 100).toFixed(1)}%** · **Marginal mot tvåan (\`${result.secondBestLabel ?? '—'}\`):** **${(result.margin * 100).toFixed(1)} pp**`,
      '',
      '| Klass | Sannolikhet | Rå likhet |',
      '|---|---:|---:|',
      ...Object.entries(result.scoresByClass).map(([cls, prob]) => (
        `| ${cls} | ${(prob * 100).toFixed(1)}% | ${String(result.rawSimilaritiesByClass[cls] ?? 0)} |`
      )),
      '',
      '### Närmaste grannar i exempelbanken',
      ...result.nearestExamples.map((n, idx) => `${String(idx + 1)}. **[${n.label}]** ${n.title} (cos=${String(n.similarity)})`),
    ].join('\n')

    const metrics = {
      embedClassifierLabel: result.predictedLabel ?? '',
      embedClassifierConfidence: result.confidence,
      embedClassifierMargin: result.margin,
      embedClassifierModel: prediction.embeddingModel,
      embedClassifierDurationMs: durationMs,
      embedClassifierFallback: fallbackUsed,
    }

    return {
      status: 'success',
      outputs: {
        prediction,
        draftLabel: result.predictedLabel ?? '',
        summary,
        metrics,
      },
      trace: {
        inputs,
        parsedOutput: prediction,
        notes,
        metrics,
        preview: {
          kind: 'markdown',
          title: `Embedding kNN (${prediction.embeddingModel})`,
          content: summary,
        },
      },
    }
  },
}
