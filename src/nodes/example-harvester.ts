/**
 * Meta-Harness Learning Node 1 — `Memory: Self-Updating Few-Shot Harvester`.
 * Zero-token deterministic learning-loop node: when an evaluated workflow run
 * meets the quality threshold (from Deterministic Scorer or LLM Judge), appends
 * the verified `(input, output)` pair — with optional class `label`, `sha256`
 * deduplication, metadata, and score — into `.dsh-examples/*.json` so future
 * `TF-IDF Few-Shot Retriever` runs (including `label_primed_contrastive` and
 * `confirm_challenge` modes) automatically improve from real approved runs.
 */

import { createHash } from 'node:crypto'
import type { DocumentPayload, MetricRecord, NodeDefinition } from '../types.ts'

/** Stored example record supporting both legacy fields and class-aware Meta-Harness fields. */
export interface HarvestedExample {
  readonly id: string
  readonly sha256?: string
  readonly title: string
  readonly input: string
  readonly output: string
  readonly label?: string
  readonly metadata?: Readonly<Record<string, unknown>>
  readonly tags?: readonly string[]
  readonly score?: number
  readonly createdAt?: string
  readonly harvestedAt?: string
  readonly sourceRunId?: string
}

function isDocumentPayload(value: unknown): value is DocumentPayload {
  return typeof value === 'object' && value !== null && 'text' in value && typeof value.text === 'string'
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isMetricRecord(value: unknown): value is MetricRecord {
  return isPlainRecord(value)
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

function extractNormalizedScore(metrics: MetricRecord | undefined): number | undefined {
  if (metrics === undefined) return undefined
  if (typeof metrics.overallScore === 'number') return metrics.overallScore
  if (typeof metrics.groundingScore === 'number') return metrics.groundingScore
  if (typeof metrics.allPassRate === 'number') return metrics.allPassRate
  if (typeof metrics.judgeAverage === 'number') return Number((metrics.judgeAverage / 5).toFixed(4))
  return undefined
}

/** Try to parse a JSON object from either an existing object or a raw/fenced JSON string. */
function tryParseJsonObject(value: unknown): Record<string, unknown> | undefined {
  if (isPlainRecord(value)) return value
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (trimmed.length === 0) return undefined
  const fenced = /^```(?:json)?\s*([\s\S]*?)```$/iu.exec(trimmed)
  const candidate = fenced?.[1]?.trim() ?? trimmed
  if (!candidate.startsWith('{')) return undefined
  try {
    const parsed: unknown = JSON.parse(candidate)
    return isPlainRecord(parsed) ? parsed : undefined
  } catch {
    return undefined
  }
}

/** Resolve a dot-separated path (e.g. `classification` or `result.securityClass`) from a JSON object. */
function getByJsonPath(obj: Record<string, unknown>, path: string): unknown {
  const segments = path.split('.').map(s => s.trim()).filter(Boolean)
  let current: unknown = obj
  for (const segment of segments) {
    if (!isPlainRecord(current)) return undefined
    current = current[segment]
  }
  return current
}

function stringifyLabelValue(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const clean = value.trim()
    return clean.length > 0 ? clean : undefined
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value)
  }
  return undefined
}

const COMMON_LABEL_KEYS = ['label', 'classification', 'documentType', 'category', 'securityClass', 'class', 'decision']

/** Extract a clean class label from `inputs.label` or from JSON `inputs.output` via `labelJsonPath`. */
function resolveHarvestLabel(
  labelInput: unknown,
  outputInput: unknown,
  labelJsonPath: string,
): string | undefined {
  const cleanPath = labelJsonPath.trim()

  // 1. Explicit `label` port (string or JSON object).
  if (labelInput !== undefined && labelInput !== null) {
    const labelObj = tryParseJsonObject(labelInput)
    if (labelObj !== undefined) {
      if (cleanPath.length > 0) {
        const fromPath = stringifyLabelValue(getByJsonPath(labelObj, cleanPath))
        if (fromPath !== undefined) return fromPath
      }
      for (const key of COMMON_LABEL_KEYS) {
        const found = stringifyLabelValue(labelObj[key])
        if (found !== undefined) return found
      }
    } else {
      const direct = stringifyLabelValue(labelInput)
      if (direct !== undefined) return direct
    }
  }

  // 2. Extract from `output` JSON using configured `labelJsonPath`.
  if (cleanPath.length > 0) {
    const outputObj = tryParseJsonObject(outputInput)
    if (outputObj !== undefined) {
      const fromPath = stringifyLabelValue(getByJsonPath(outputObj, cleanPath))
      if (fromPath !== undefined) return fromPath
    }
  }

  return undefined
}

/** Zero-token self-updating few-shot example harvester closing the TF-IDF learning loop. */
export const exampleHarvesterNode: NodeDefinition = {
  type: 'memory.example_harvester',
  category: 'Eval & Meta-Harness',
  title: 'Memory: Few-Shot Harvester',
  description: 'Self-updating learning loop (0 tokens): saves high-scoring (input, output, label) examples with sha256 deduplication into .dsh-examples/*.json for future class-aware TF-IDF retrieval.',
  inputs: [
    { id: 'source', label: 'Source Doc', type: 'DOCUMENT', required: true, description: 'Original source input text.' },
    { id: 'output', label: 'Approved Output', type: 'TEXT', required: true, description: 'Verified output text or JSON to harvest.' },
    { id: 'label', label: 'Label / Class', type: 'ANY', description: 'Optional class label (string or JSON object) stored on the harvested example.' },
    { id: 'metrics', label: 'Eval Metrics', type: 'METRICS', description: 'Optional evaluation metrics used to gate harvesting.' },
  ],
  outputs: [
    { id: 'saved', label: 'Harvested', type: 'JSON', description: 'Emitted when the example was saved (or already present).' },
    { id: 'skipped', label: 'Below Threshold', type: 'VALIDATION', description: 'Emitted when the score did not meet minScoreToHarvest.' },
    { id: 'metrics', label: 'Metrics', type: 'METRICS', description: 'Harvest status, extracted label, and updated bank size.' },
  ],
  widgets: [
    {
      key: 'examplesFile',
      label: 'Target examples JSON file',
      type: 'save-file',
      defaultValue: '.dsh-examples/meeting-examples.json',
      placeholder: '.dsh-examples/meeting-examples.json',
    },
    {
      key: 'labelJsonPath',
      label: 'Label JSON path (optional)',
      type: 'text',
      defaultValue: '',
      placeholder: 'classification or securityClass',
      description: 'Dot-path used to extract class label automatically when output or label input is JSON.',
    },
    {
      key: 'minScoreToHarvest',
      label: 'Minimum normalized score (0.0 – 1.0)',
      type: 'number',
      defaultValue: 0.85,
      min: 0,
      max: 1,
      step: 0.05,
    },
    {
      key: 'tags',
      label: 'Tags for harvested example',
      type: 'text',
      defaultValue: 'harvested, verified',
      placeholder: 'Comma-separated tags',
    },
    {
      key: 'maxBankSize',
      label: 'Max examples kept in bank',
      type: 'number',
      defaultValue: 50,
      min: 5,
      max: 500,
      step: 5,
      advanced: true,
    },
    {
      key: 'dryRun',
      label: 'Dry run (preview without writing to disk)',
      type: 'boolean',
      defaultValue: false,
      advanced: true,
    },
  ],
  async execute(inputs, params, context) {
    const docPayload = isDocumentPayload(inputs.source) ? inputs.source : undefined
    const sourceText = docPayload !== undefined
      ? docPayload.text
      : typeof inputs.source === 'string'
        ? inputs.source
        : ''
    const outputText = typeof inputs.output === 'string'
      ? inputs.output
      : inputs.output === undefined
        ? ''
        : JSON.stringify(inputs.output, null, 2)

    const examplesFile = readStr(params, 'examplesFile', '.dsh-examples/meeting-examples.json').trim()
    const labelJsonPath = readStr(params, 'labelJsonPath', '').trim()
    const minScore = Math.max(0, Math.min(1, readNum(params, 'minScoreToHarvest', 0.85)))
    const maxBankSize = Math.max(5, Math.round(readNum(params, 'maxBankSize', 50)))
    const dryRun = readBool(params, 'dryRun', false)
    const tags = readStr(params, 'tags', 'harvested')
      .split(/[\n,;]+/u)
      .map(t => t.trim())
      .filter(Boolean)

    const incomingMetrics = isMetricRecord(inputs.metrics) ? inputs.metrics : undefined
    const score = extractNormalizedScore(incomingMetrics)

    if (sourceText.trim().length === 0 || outputText.trim().length === 0) {
      const report = {
        passed: false,
        repaired: false,
        repairNotes: [],
        checkedHeadings: [],
        missingHeadings: [],
        checkedKeywords: [],
        missingKeywords: [],
        errors: ['Cannot harvest example: source or output text is empty.'],
        warnings: [],
        content: outputText,
      }
      return {
        status: 'fail',
        outputs: { skipped: report, metrics: { harvested: false, harvestReason: 'empty' } },
        trace: { inputs, parsedOutput: report, validationErrors: report.errors, metrics: { harvested: false } },
      }
    }

    if (score !== undefined && score < minScore) {
      const msg = `Score ${String(score)} is below harvest threshold ${String(minScore)}; skipping example bank update.`
      const report = {
        passed: false,
        repaired: false,
        repairNotes: [],
        checkedHeadings: [],
        missingHeadings: [],
        checkedKeywords: [],
        missingKeywords: [],
        errors: [msg],
        warnings: [],
        content: outputText,
      }
      return {
        status: 'success',
        outputs: { skipped: report, metrics: { harvested: false, harvestScore: score } },
        trace: { inputs, parsedOutput: report, notes: [msg], metrics: { harvested: false, harvestScore: score } },
      }
    }

    let existing: HarvestedExample[] = []
    try {
      const loaded = await context.readWorkspaceFile(examplesFile)
      const parsed: unknown = JSON.parse(loaded.content)
      if (Array.isArray(parsed)) existing = parsed as HarvestedExample[]
    } catch {
      // New example bank will be created on first write.
    }

    const extractedLabel = resolveHarvestLabel(inputs.label, inputs.output, labelJsonPath)
    const fullSha256 = createHash('sha256')
      .update(`${sourceText.trim()}\n---\n${outputText.trim()}\n---\n${extractedLabel ?? ''}`)
      .digest('hex')
    const exampleId = `harvest_${fullSha256.slice(0, 12)}`
    const duplicate = existing.some(
      item => item.sha256 === fullSha256 || item.id === exampleId,
    )

    const nowIso = new Date().toISOString()
    const parsedOutputObj = tryParseJsonObject(inputs.output)
    const metadata: Record<string, unknown> = {
      sourceRunId: context.runId,
      workflowSlug: context.workflowSlug,
      ...(docPayload?.sourceFile !== null && docPayload?.sourceFile !== undefined
        ? { sourceFile: docPayload.sourceFile }
        : {}),
      ...(parsedOutputObj !== undefined ? { structuredFields: parsedOutputObj } : {}),
    }

    const firstLine = sourceText.trim().split('\n')[0]?.slice(0, 64) ?? 'Harvested example'
    const entry: HarvestedExample = {
      id: exampleId,
      sha256: fullSha256,
      title: extractedLabel !== undefined ? `[${extractedLabel}] ${firstLine}` : `Auto-harvested: ${firstLine}`,
      input: sourceText.trim().slice(0, 3000),
      output: outputText.trim().slice(0, 4000),
      ...(extractedLabel !== undefined ? { label: extractedLabel } : {}),
      metadata,
      tags,
      ...(score !== undefined ? { score } : {}),
      createdAt: nowIso,
      harvestedAt: nowIso,
      sourceRunId: context.runId,
    }

    const nextBank = duplicate
      ? existing
      : [...existing, entry].slice(-maxBankSize)

    const notes: string[] = []
    if (extractedLabel !== undefined) {
      notes.push(`Resolved class label "${extractedLabel}"${labelJsonPath.length > 0 ? ` (labelJsonPath="${labelJsonPath}")` : ''}.`)
    }
    if (duplicate) {
      notes.push(`Duplicate example (${exampleId}) already exists in ${examplesFile}.`)
    } else if (dryRun) {
      notes.push(`Dry run enabled: would append ${exampleId} to ${examplesFile} (bank size ${String(nextBank.length)}).`)
    } else {
      await context.writeWorkspaceFile(examplesFile, `${JSON.stringify(nextBank, null, 2)}\n`)
      notes.push(`Appended ${exampleId} to ${examplesFile} (bank now holds ${String(nextBank.length)} example(s)).`)
    }

    const outMetrics: MetricRecord = {
      harvested: !duplicate && !dryRun,
      harvestDuplicate: duplicate,
      harvestBankSize: nextBank.length,
      ...(extractedLabel !== undefined ? { harvestLabel: extractedLabel } : {}),
      ...(score !== undefined ? { harvestScore: score } : {}),
    }

    return {
      status: 'success',
      outputs: {
        saved: { entry, bankSize: nextBank.length, duplicate, dryRun, examplesFile },
        metrics: outMetrics,
      },
      trace: {
        inputs,
        parsedOutput: { entry, bankSize: nextBank.length, duplicate, dryRun, examplesFile },
        ...(duplicate || dryRun ? {} : { savedFilePath: examplesFile }),
        notes,
        metrics: outMetrics,
      },
    }
  },
}
