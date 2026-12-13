/**
 * Meta-Harness Comparison & Pareto Node — `Eval: Model & Workflow Pareto Comparator`.
 * Compares two candidate models or workflows head-to-head on the exact same
 * ground-truth `.jsonl`/`.json` dataset:
 * - `embedding_models` mode (0 generative LLM tokens, ~1–2s): compares two local
 *   embedding models (e.g. `embeddinggemma-2:latest` vs `bge-m3`) on Top-1 accuracy,
 *   mean confidence, mean margin (top1 - top2), latency, vector dimensions, and
 *   per-document agreement/disagreement.
 * - `workflow_ab` mode: executes two complete workflows (or the same workflow with
 *   two different LLM/embedding overrides) end-to-end across N trials per case,
 *   computing All-Pass %, Pooled Criterion %, 0-LLM Bypass %, token cost, latency,
 *   and Pareto dominance.
 */

import { slugify } from '../engine.ts'
import { workflowDocumentSchema } from '../protocol.ts'
import type { LiveRunState, ModelRef, NodeDefinition, WorkflowDocument } from '../types.ts'
import {
  cachePathForExamplesFile,
  classifyFromEmbeddings,
  embedTextsWithCache,
  parseLabeledExamples,
} from './embedding-cache.ts'
import { valuesMatchGroundTruth } from './workflow-benchmark.ts'

interface GroundTruthCase {
  readonly id: string
  readonly input: string
  readonly metadata?: Readonly<Record<string, unknown>>
  readonly expected: Readonly<Record<string, unknown>>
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

function parseModelRef(raw: string): ModelRef | undefined {
  const trimmed = raw.trim()
  if (trimmed.length === 0 || trimmed === 'inherit') return undefined
  const slash = trimmed.indexOf('/')
  if (slash > 0 && slash < trimmed.length - 1) {
    return { provider: trimmed.slice(0, slash).trim(), model: trimmed.slice(slash + 1).trim() }
  }
  return undefined
}

function parseCases(raw: unknown): GroundTruthCase[] {
  let items: unknown[] = []
  if (Array.isArray(raw)) {
    items = raw
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (trimmed.length === 0) return []
    if (trimmed.startsWith('[')) {
      const parsed: unknown = JSON.parse(trimmed)
      items = Array.isArray(parsed) ? parsed : []
    } else {
      items = trimmed.split('\n').map(l => l.trim()).filter(Boolean).map(l => JSON.parse(l) as unknown)
    }
  }
  const result: GroundTruthCase[] = []
  for (let i = 0; i < items.length; i += 1) {
    const row = items[i]
    if (!isPlainRecord(row) || typeof row.input !== 'string' || !isPlainRecord(row.expected)) continue
    result.push({
      id: typeof row.id === 'string' && row.id.trim().length > 0 ? row.id.trim() : `case_${String(i + 1)}`,
      input: row.input,
      ...(isPlainRecord(row.metadata) ? { metadata: row.metadata } : {}),
      expected: row.expected,
    })
  }
  return result
}

function tryParseObject(val: unknown): Record<string, unknown> | undefined {
  if (isPlainRecord(val)) return val
  if (typeof val !== 'string') return undefined
  const fenced = /```(?:json)?\s*([\s\S]*?)```/iu.exec(val.trim())
  const candidate = fenced?.[1]?.trim() ?? val.trim()
  const a = candidate.indexOf('{')
  const b = candidate.lastIndexOf('}')
  if (a < 0 || b <= a) return undefined
  try {
    const parsed: unknown = JSON.parse(candidate.slice(a, b + 1))
    return isPlainRecord(parsed) ? parsed : undefined
  } catch {
    return undefined
  }
}

function extractOutputObject(run: LiveRunState): Record<string, unknown> | null {
  const traces = Object.values(run.tracesByNodeId)
    .filter(t => t.status !== 'skipped')
    .sort((a, b) => b.step - a.step)
  for (const tr of traces) {
    if (tr.nodeType.startsWith('output.') || tr.nodeType === 'gate.schema_landing') {
      const parsed = tr.parsedOutput
      if (isPlainRecord(parsed)) {
        if (isPlainRecord(parsed.schemaData)) return parsed.schemaData
        const fromContent = tryParseObject(parsed.content)
        if (fromContent !== undefined) return fromContent
        const fromResult = tryParseObject(parsed.result)
        if (fromResult !== undefined) return fromResult
      }
      const direct = tryParseObject(parsed)
      if (direct !== undefined) return direct
    }
  }
  return tryParseObject(run.summary?.finalOutput) ?? null
}

function expectedLabelOf(expected: Readonly<Record<string, unknown>>): string {
  for (const key of ['documentType', 'label', 'classification', 'category']) {
    const val = expected[key]
    if (typeof val === 'string' && val.trim().length > 0) return val.trim()
  }
  const firstStr = Object.values(expected).find((v): v is string => typeof v === 'string' && v.trim().length > 0)
  return firstStr?.trim() ?? ''
}

function fmtPct(rate: number): string {
  return `${(rate * 100).toFixed(1)}%`
}

/** Head-to-head embedding model or full-workflow Pareto comparator node. */
export const paretoCompareNode: NodeDefinition = {
  type: 'eval.pareto_compare',
  category: 'Eval & Meta-Harness',
  title: 'Eval: Model & Workflow Pareto Comparator',
  description: 'Compares two embedding models (e.g. embeddinggemma-2 vs bge-m3 at 0 LLM tokens) or two full workflows/LLMs head-to-head on the exact same .jsonl ground-truth suite with Pareto metrics.',
  inputs: [
    { id: 'datasetOverride', label: 'Dataset Override', type: 'ANY', description: 'Optional JSON array or JSONL ground-truth dataset.' },
  ],
  outputs: [
    { id: 'report', label: 'Comparison Report (MD)', type: 'TEXT', description: 'Side-by-side Markdown comparison & Pareto table ready for output.rich_viewer.' },
    { id: 'comparison', label: 'Comparison JSON', type: 'JSON', description: 'Structured per-candidate and per-case metrics.' },
    { id: 'winner', label: 'Winner', type: 'TEXT', description: 'Name of the winning candidate on the Pareto frontier.' },
    { id: 'metrics', label: 'Metrics', type: 'METRICS', description: 'Key scalar accuracies, deltas, and latencies for eval_metrics.json.' },
  ],
  widgets: [
    {
      key: 'compareMode',
      label: 'Comparison mode',
      type: 'select',
      defaultValue: 'embedding_models',
      options: [
        { value: 'embedding_models', label: 'Compare 2 Embedding Models (0 LLM tokens)' },
        { value: 'workflow_ab', label: 'Compare 2 Workflows / LLM Models (End-to-End)' },
      ],
    },
    {
      key: 'datasetPath',
      label: 'Ground-truth dataset (.jsonl / .json)',
      type: 'file',
      defaultValue: '.dsh-evals/doc_classification_dev.jsonl',
    },
    {
      key: 'examplesFile',
      label: 'Labeled example bank JSON (embedding mode)',
      type: 'file',
      defaultValue: '.dsh-examples/doc_classification_seed.json',
    },
    {
      key: 'candidateALabel',
      label: 'Candidate A name',
      type: 'text',
      defaultValue: 'EmbeddingGemma 2',
    },
    {
      key: 'candidateAModel',
      label: 'Candidate A model (Ollama embed or provider/llm)',
      type: 'text',
      defaultValue: 'embeddinggemma-2:latest',
    },
    {
      key: 'candidateBLabel',
      label: 'Candidate B name',
      type: 'text',
      defaultValue: 'BGE-M3',
    },
    {
      key: 'candidateBModel',
      label: 'Candidate B model (Ollama embed or provider/llm)',
      type: 'text',
      defaultValue: 'bge-m3',
    },
    {
      key: 'workflowAPath',
      label: 'Workflow A (workflow_ab mode)',
      type: 'workflow',
      defaultValue: '.dsh-workflows/doc-classify-contrastive-baseline.json',
      advanced: true,
    },
    {
      key: 'workflowBPath',
      label: 'Workflow B (workflow_ab mode)',
      type: 'workflow',
      defaultValue: '.dsh-workflows/doc-classify-hybrid-cascade.json',
      advanced: true,
    },
    {
      key: 'trialsPerCase',
      label: 'Trials per case (workflow_ab mode)',
      type: 'number',
      defaultValue: 1,
      min: 1,
      max: 5,
      step: 1,
      advanced: true,
    },
    {
      key: 'classifierMethod',
      label: 'Embedding classifier method',
      type: 'select',
      defaultValue: 'hybrid_centroid_knn',
      advanced: true,
      options: [
        { value: 'hybrid_centroid_knn', label: 'Hybrid Centroid + Weighted kNN' },
        { value: 'weighted_knn', label: 'Weighted kNN' },
        { value: 'nearest_centroid', label: 'Nearest Centroid' },
      ],
    },
    {
      key: 'useDiskCache',
      label: 'Cache embeddings on disk (sha256)',
      type: 'boolean',
      defaultValue: true,
      advanced: true,
    },
  ],
  async execute(inputs, params, context) {
    const compareMode = readStr(params, 'compareMode', 'embedding_models').trim() === 'workflow_ab'
      ? 'workflow_ab'
      : 'embedding_models'
    const datasetPath = readStr(params, 'datasetPath', '.dsh-evals/doc_classification_dev.jsonl').trim()
    const examplesFile = readStr(params, 'examplesFile', '.dsh-examples/doc_classification_seed.json').trim()
    const labelA = readStr(params, 'candidateALabel', 'Candidate A').trim() || 'Candidate A'
    const modelA = readStr(params, 'candidateAModel', 'embeddinggemma-2:latest').trim()
    const labelB = readStr(params, 'candidateBLabel', 'Candidate B').trim() || 'Candidate B'
    const modelB = readStr(params, 'candidateBModel', 'bge-m3').trim()
    const useDiskCache = readBool(params, 'useDiskCache', true)

    let cases: GroundTruthCase[] = []
    if (inputs.datasetOverride !== undefined && inputs.datasetOverride !== null) {
      cases = parseCases(inputs.datasetOverride)
    }
    if (cases.length === 0) {
      const loaded = await context.readWorkspaceFile(datasetPath)
      cases = parseCases(loaded.content)
    }
    if (cases.length === 0) {
      throw new Error(`Eval: Pareto Comparator found no valid cases in "${datasetPath}".`)
    }

    const startedMs = Date.now()

    // =========================================================================
    // MODE 1: `embedding_models` (e.g. embeddinggemma-2:latest vs bge-m3, 0 LLM tokens)
    // =========================================================================
    if (compareMode === 'embedding_models') {
      const loadedExamples = await context.readWorkspaceFile(examplesFile)
      const examples = parseLabeledExamples(JSON.parse(loadedExamples.content)).filter(e => e.label !== undefined)
      if (examples.length === 0) {
        throw new Error(`No labeled examples found in "${examplesFile}".`)
      }

      const methodRaw = readStr(params, 'classifierMethod', 'hybrid_centroid_knn').trim()
      const method = methodRaw === 'weighted_knn' || methodRaw === 'nearest_centroid' ? methodRaw : 'hybrid_centroid_knn'
      const candidateTexts = examples.map(ex => [ex.title, ...(ex.tags ?? []), ex.input].join(' '))
      const cachePath = cachePathForExamplesFile(examplesFile)

      interface EmbedEvalResult {
        readonly label: string
        readonly model: string
        readonly ok: boolean
        readonly error?: string
        readonly dimensions: number
        readonly totalDurationMs: number
        readonly meanLatencyMs: number
        readonly accuracy: number
        readonly correctCount: number
        readonly meanConfidence: number
        readonly meanMargin: number
        readonly cacheHits: number
        readonly cacheMisses: number
        readonly perCase: readonly {
          readonly id: string
          readonly expected: string
          readonly predicted: string
          readonly correct: boolean
          readonly confidence: number
          readonly margin: number
        }[]
      }

      const evaluateEmbedModel = async (name: string, modelName: string): Promise<EmbedEvalResult> => {
        context.emitStream({
          phase: 'generating',
          elapsedMs: Date.now() - startedMs,
          reasoningChars: 0,
          responseChars: 0,
          reasoningText: `Benchmarking ${name}`,
          responseText: `Embedding ${String(examples.length)} seed examples + ${String(cases.length)} test cases with "${modelName}"…`,
        })

        const t0 = Date.now()
        try {
          const allTexts = [...candidateTexts, ...cases.map(c => c.input)]
          const embedded = await embedTextsWithCache({
            texts: allTexts,
            model: modelName,
            cachePath,
            useDiskCache,
            context,
          })
          const exampleVecs = embedded.vectors.slice(0, examples.length)
          const queryVecs = embedded.vectors.slice(examples.length)

          const perCase = cases.map((testCase, idx) => {
            const expected = expectedLabelOf(testCase.expected)
            const pred = classifyFromEmbeddings({
              queryVector: queryVecs[idx] ?? [],
              exampleVectors: exampleVecs,
              examples,
              method,
              kNeighbors: 5,
              temperature: 0.15,
            })
            const predicted = pred.predictedLabel ?? ''
            const correct = valuesMatchGroundTruth(expected, predicted)
            return {
              id: testCase.id,
              expected,
              predicted,
              correct,
              confidence: pred.confidence,
              margin: pred.margin,
            }
          })

          const correctCount = perCase.filter(c => c.correct).length
          const totalDurationMs = Date.now() - t0
          return {
            label: name,
            model: modelName,
            ok: true,
            dimensions: embedded.dimensions,
            totalDurationMs,
            meanLatencyMs: Math.round(totalDurationMs / Math.max(1, cases.length)),
            accuracy: Number((correctCount / Math.max(1, cases.length)).toFixed(4)),
            correctCount,
            meanConfidence: Number((perCase.reduce((a, b) => a + b.confidence, 0) / Math.max(1, perCase.length)).toFixed(4)),
            meanMargin: Number((perCase.reduce((a, b) => a + b.margin, 0) / Math.max(1, perCase.length)).toFixed(4)),
            cacheHits: embedded.cacheHits,
            cacheMisses: embedded.cacheMisses,
            perCase,
          }
        } catch (error: unknown) {
          return {
            label: name,
            model: modelName,
            ok: false,
            error: error instanceof Error ? error.message : String(error),
            dimensions: 0,
            totalDurationMs: Date.now() - t0,
            meanLatencyMs: 0,
            accuracy: 0,
            correctCount: 0,
            meanConfidence: 0,
            meanMargin: 0,
            cacheHits: 0,
            cacheMisses: 0,
            perCase: cases.map(c => ({
              id: c.id,
              expected: expectedLabelOf(c.expected),
              predicted: 'ERROR',
              correct: false,
              confidence: 0,
              margin: 0,
            })),
          }
        }
      }

      const resA = await evaluateEmbedModel(labelA, modelA)
      const resB = await evaluateEmbedModel(labelB, modelB)

      const winner = !resA.ok && resB.ok
        ? resB.label
        : resA.ok && !resB.ok
          ? resA.label
          : resA.accuracy > resB.accuracy
            ? resA.label
            : resB.accuracy > resA.accuracy
              ? resB.label
              : resA.meanMargin >= resB.meanMargin
                ? resA.label
                : resB.label

      const accuracyDeltaPct = Number(((resA.accuracy - resB.accuracy) * 100).toFixed(1))
      const reportLines = [
        `# Embedding-jämförelse (0 LLM-tokens): ${labelA} vs ${labelB}`,
        '',
        `- **Dataset:** \`${datasetPath}\` (${String(cases.length)} testdokument) · **Fröbank:** \`${examplesFile}\` (${String(examples.length)} exempel) · **Metod:** \`${method}\``,
        `- **Vinnare (Träffsäkerhet → Marginal):** **${winner}**`,
        '',
        '| Modell | Status | Top-1 Träffsäkerhet | Snitt-konfidens | Snitt-marginal (top1–top2) | Dimensioner | Tid totalt |',
        '|---|---|---:|---:|---:|---:|---:|',
        `| **${resA.label}** (\`${resA.model}\`) | ${resA.ok ? 'OK' : 'EJ TILLGÄNGLIG'} | **${fmtPct(resA.accuracy)}** (${String(resA.correctCount)}/${String(cases.length)}) | ${fmtPct(resA.meanConfidence)} | ${(resA.meanMargin * 100).toFixed(1)} pp | ${String(resA.dimensions)}d | ${String(resA.totalDurationMs)} ms |`,
        `| **${resB.label}** (\`${resB.model}\`) | ${resB.ok ? 'OK' : 'EJ TILLGÄNGLIG'} | **${fmtPct(resB.accuracy)}** (${String(resB.correctCount)}/${String(cases.length)}) | ${fmtPct(resB.meanConfidence)} | ${(resB.meanMargin * 100).toFixed(1)} pp | ${String(resB.dimensions)}d | ${String(resB.totalDurationMs)} ms |`,
      ]

      if (!resA.ok) reportLines.push('', `> **OBS (${resA.label}):** ${resA.error ?? 'Kunde inte nå modellen.'}`)
      if (!resB.ok) reportLines.push('', `> **OBS (${resB.label}):** ${resB.error ?? 'Kunde inte nå modellen.'}`)

      reportLines.push(
        '',
        '## Jämförelse per dokument',
        '',
        `| Dokument | Facit | ${labelA} | ${labelB} |`,
        '|---|---|---|---|',
        ...cases.map((c, idx) => {
          const a = resA.perCase[idx]
          const b = resB.perCase[idx]
          const cellA = a === undefined ? '—' : `${a.correct ? '✅' : '❌'} ${a.predicted} (${(a.margin * 100).toFixed(0)}pp)`
          const cellB = b === undefined ? '—' : `${b.correct ? '✅' : '❌'} ${b.predicted} (${(b.margin * 100).toFixed(0)}pp)`
          return `| ${c.id} | ${expectedLabelOf(c.expected)} | ${cellA} | ${cellB} |`
        }),
      )

      const report = reportLines.join('\n')
      const metrics = {
        paretoMode: 'embedding_models',
        paretoWinner: winner,
        candidateAAccuracy: resA.accuracy,
        candidateBAccuracy: resB.accuracy,
        accuracyDeltaPct,
        candidateAMeanMargin: resA.meanMargin,
        candidateBMeanMargin: resB.meanMargin,
        candidateADurationMs: resA.totalDurationMs,
        candidateBDurationMs: resB.totalDurationMs,
      }

      return {
        status: resA.ok || resB.ok ? 'success' : 'fail',
        outputs: {
          report,
          comparison: { mode: 'embedding_models', winner, candidateA: resA, candidateB: resB },
          winner,
          metrics,
        },
        trace: {
          inputs,
          parsedOutput: { mode: 'embedding_models', winner, candidateA: resA, candidateB: resB },
          notes: [`Compared ${modelA} (${fmtPct(resA.accuracy)}) vs ${modelB} (${fmtPct(resB.accuracy)}) across ${String(cases.length)} cases with 0 LLM tokens.`],
          metrics,
          preview: {
            kind: 'markdown',
            title: `${labelA} vs ${labelB}`,
            content: report,
          },
        },
      }
    }

    // =========================================================================
    // MODE 2: `workflow_ab` (End-to-End Pareto Comparison of 2 Workflows / Models)
    // =========================================================================
    const runSubWorkflow = context.runSubWorkflow
    if (runSubWorkflow === undefined) {
      throw new Error('WorkflowEngine sub-workflow hook is required for workflow_ab comparison.')
    }

    const workflowAPath = readStr(params, 'workflowAPath', '.dsh-workflows/doc-classify-contrastive-baseline.json').trim()
    const workflowBPath = readStr(params, 'workflowBPath', '.dsh-workflows/doc-classify-hybrid-cascade.json').trim()
    const trialsPerCase = Math.max(1, Math.min(5, Math.round(readNum(params, 'trialsPerCase', 1))))

    const loadWf = async (pathOrId: string): Promise<WorkflowDocument> => {
      if (context.loadWorkflow !== undefined) return context.loadWorkflow(pathOrId)
      const loaded = await context.readWorkspaceFile(pathOrId)
      return workflowDocumentSchema.parse(JSON.parse(loaded.content))
    }

    const wfA = await loadWf(workflowAPath)
    const wfB = await loadWf(workflowBPath)

    const evalWorkflowCandidate = async (
      name: string,
      wf: WorkflowDocument,
      modelSpec: string,
    ) => {
      const llmOverride = parseModelRef(modelSpec)
      const embedOverride = llmOverride === undefined && modelSpec.length > 0 && modelSpec !== 'inherit'
        ? modelSpec
        : undefined
      let allPass = 0
      let matchedCriteria = 0
      let totalCriteria = 0
      let bypassedCount = 0
      let totalTokens = 0
      const latencies: number[] = []

      for (let i = 0; i < cases.length; i += 1) {
        const testCase = cases[i]
        if (testCase === undefined) continue
        for (let t = 1; t <= trialsPerCase; t += 1) {
          context.emitStream({
            phase: 'generating',
            elapsedMs: Date.now() - startedMs,
            reasoningChars: i,
            responseChars: cases.length,
            reasoningText: `Pareto eval: ${name}`,
            responseText: `${name}: case ${String(i + 1)}/${String(cases.length)} (${testCase.id}) trial ${String(t)}/${String(trialsPerCase)}…`,
          })
          const subRun = await runSubWorkflow(wf, {
            runId: `${context.runId}_${slugify(name)}_${slugify(testCase.id)}_t${String(t)}`,
            inputText: testCase.input,
            ...(testCase.metadata !== undefined ? { inputMetadata: testCase.metadata } : {}),
            ...(llmOverride !== undefined ? { activeModelOverride: llmOverride } : {}),
            ...(embedOverride !== undefined ? { embeddingModelOverride: embedOverride } : {}),
          })
          const outObj = extractOutputObject(subRun)
          let caseMatched = 0
          const expectedEntries = Object.entries(testCase.expected)
          for (const [k, expVal] of expectedEntries) {
            totalCriteria += 1
            if (outObj !== null && valuesMatchGroundTruth(expVal, outObj[k])) {
              caseMatched += 1
              matchedCriteria += 1
            }
          }
          if (outObj !== null && caseMatched === expectedEntries.length) allPass += 1
          if (subRun.summary?.metrics?.decisionLlmBypassed === true) bypassedCount += 1
          totalTokens += subRun.summary?.tokenUsage.totalTokens ?? 0
          latencies.push(subRun.totalDurationMs)
        }
      }

      const totalTrials = cases.length * trialsPerCase
      const allPassRate = Number((allPass / Math.max(1, totalTrials)).toFixed(4))
      const pooledRate = Number((matchedCriteria / Math.max(1, totalCriteria)).toFixed(4))
      const llmBypassRate = Number((bypassedCount / Math.max(1, totalTrials)).toFixed(4))
      const meanTokens = Math.round(totalTokens / Math.max(1, totalTrials))
      const meanLatencyMs = Math.round(latencies.reduce((a, b) => a + b, 0) / Math.max(1, latencies.length))

      return {
        label: name,
        workflowId: wf.id,
        modelSpec: modelSpec || `${context.activeModel.provider}/${context.activeModel.model}`,
        totalTrials,
        allPassRate,
        pooledCriterionPassRate: pooledRate,
        llmBypassRate,
        meanTokens,
        totalTokens,
        meanLatencyMs,
      }
    }

    const resA = await evalWorkflowCandidate(labelA, wfA, modelA)
    const resB = await evalWorkflowCandidate(labelB, wfB, modelB)

    const winner = resA.allPassRate > resB.allPassRate
      ? resA.label
      : resB.allPassRate > resA.allPassRate
        ? resB.label
        : resA.meanTokens <= resB.meanTokens
          ? resA.label
          : resB.label

    const report = [
      `# Pareto & Governance Comparison: ${resA.label} vs ${resB.label}`,
      '',
      `- **Dataset:** \`${datasetPath}\` (${String(cases.length)} fall × ${String(trialsPerCase)} trials)`,
      `- **Pareto-vinnare:** **${winner}**`,
      '',
      '| Kandidat | Workflow | All-Pass % | Pooled Fält % | 0-LLM Bypass % | Snitt-tokens | Snitt-latens |',
      '|---|---|---:|---:|---:|---:|---:|',
      `| **${resA.label}** | \`${resA.workflowId}\` | **${fmtPct(resA.allPassRate)}** | ${fmtPct(resA.pooledCriterionPassRate)} | ${fmtPct(resA.llmBypassRate)} | ${String(resA.meanTokens)} | ${String(resA.meanLatencyMs)} ms |`,
      `| **${resB.label}** | \`${resB.workflowId}\` | **${fmtPct(resB.allPassRate)}** | ${fmtPct(resB.pooledCriterionPassRate)} | ${fmtPct(resB.llmBypassRate)} | ${String(resB.meanTokens)} | ${String(resB.meanLatencyMs)} ms |`,
    ].join('\n')

    const metrics = {
      paretoMode: 'workflow_ab',
      paretoWinner: winner,
      candidateAAccuracy: resA.allPassRate,
      candidateBAccuracy: resB.allPassRate,
      accuracyDeltaPct: Number(((resA.allPassRate - resB.allPassRate) * 100).toFixed(1)),
      candidateALlmBypassRate: resA.llmBypassRate,
      candidateBLlmBypassRate: resB.llmBypassRate,
      candidateAMeanTokens: resA.meanTokens,
      candidateBMeanTokens: resB.meanTokens,
      candidateAMeanLatencyMs: resA.meanLatencyMs,
      candidateBMeanLatencyMs: resB.meanLatencyMs,
    }

    return {
      status: 'success',
      outputs: {
        report,
        comparison: { mode: 'workflow_ab', winner, candidateA: resA, candidateB: resB },
        winner,
        metrics,
      },
      trace: {
        inputs,
        parsedOutput: { mode: 'workflow_ab', winner, candidateA: resA, candidateB: resB },
        tokenUsage: { inputTokens: 0, outputTokens: 0, totalTokens: resA.totalTokens + resB.totalTokens },
        notes: [`Pareto compared ${resA.label} vs ${resB.label}: winner=${winner}.`],
        metrics,
        preview: {
          kind: 'markdown',
          title: `Pareto: ${resA.label} vs ${resB.label}`,
          content: report,
        },
      },
    }
  },
}
