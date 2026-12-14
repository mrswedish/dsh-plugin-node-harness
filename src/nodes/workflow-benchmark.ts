/**
 * Meta-Harness Prio 2 Node — `Eval: Workflow Multi-Trial Benchmark`.
 * Evaluates a complete saved `.dsh-workflows/*.json` node graph end-to-end
 * across a `.json`/`.jsonl` ground-truth dataset in N trials per document
 * (default 3) for noise reduction.
 *
 * - Runs the REAL DAG (including routers, TF-IDF retrieval, deterministic gates,
 *   and self-repair) via `context.runSubWorkflow()` with strict recursion guard.
 * - Matches landed outputs field-by-field against `expected` using 0 LLM tokens.
 * - Computes `allPassRate`, `pooledCriterionPassRate`, per-field accuracy,
 *   trial stability, and Pareto metrics (score vs tokens/latency).
 * - Emits `report` (Markdown for `output.rich_viewer`), `frontierMetrics` (JSON),
 *   and `failedTraces` (trace folder pointers ready for `meta.trace_analyzer`).
 */

import { slugify } from '../engine.ts'
import { workflowDocumentSchema } from '../protocol.ts'
import type {
  LiveRunState,
  MetricRecord,
  NodeDefinition,
  NodeTraceRecord,
  WorkflowDocument,
} from '../types.ts'

interface BenchmarkCase {
  readonly id: string
  readonly input: string
  readonly filePath?: string
  readonly metadata?: Readonly<Record<string, unknown>>
  readonly expected: Readonly<Record<string, unknown>>
}

interface FieldComparison {
  readonly field: string
  readonly expected: unknown
  readonly actual: unknown
  readonly passed: boolean
}

interface TrialOutcome {
  readonly caseId: string
  readonly trial: number
  readonly runId: string
  readonly workflowSlug: string
  readonly runDir: string
  readonly allPassed: boolean
  readonly matchedCriteria: number
  readonly totalCriteria: number
  readonly durationMs: number
  readonly totalTokens: number
  readonly inputTokens: number
  readonly outputTokens: number
  readonly outputNodeId: string | null
  readonly actualObject: Readonly<Record<string, unknown>> | null
  readonly fieldResults: readonly FieldComparison[]
  readonly failedFields: readonly string[]
  readonly error?: string
}

/** Pointer to a failed benchmark trial's raw filesystem trace folder. */
export interface FailedTracePointer {
  readonly caseId: string
  readonly trial: number
  readonly workflowSlug: string
  readonly runId: string
  readonly runDir: string
  readonly failedFields: readonly string[]
  readonly error?: string
  readonly actualOutput: unknown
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

function tryParseJsonObject(value: unknown): Record<string, unknown> | undefined {
  if (isPlainRecord(value)) return value
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (trimmed.length === 0) return undefined

  // Strip optional markdown code fence around JSON.
  const fenced = /```(?:json)?\s*([\s\S]*?)```/iu.exec(trimmed)
  const candidate = fenced?.[1]?.trim() ?? trimmed
  const firstBrace = candidate.indexOf('{')
  const lastBrace = candidate.lastIndexOf('}')
  if (firstBrace < 0 || lastBrace <= firstBrace) return undefined
  try {
    const parsed: unknown = JSON.parse(candidate.slice(firstBrace, lastBrace + 1))
    return isPlainRecord(parsed) ? parsed : undefined
  } catch {
    return undefined
  }
}

function detectCsvDelimiter(headerLine: string): ',' | ';' {
  let commas = 0
  let semis = 0
  let inQuotes = false
  for (const ch of headerLine) {
    if (ch === '"') inQuotes = !inQuotes
    else if (!inQuotes && ch === ',') commas += 1
    else if (!inQuotes && ch === ';') semis += 1
  }
  return semis > commas ? ';' : ','
}

function parseCsvRows(raw: string): string[][] {
  const clean = raw.replace(/^\uFEFF/u, '')
  const firstBreak = clean.indexOf('\n')
  const firstLine = (firstBreak >= 0 ? clean.slice(0, firstBreak) : clean).trim()
  const delimiter = detectCsvDelimiter(firstLine)
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let inQuotes = false

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i]
    if (ch === undefined) continue
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"'
          i += 1
        } else {
          inQuotes = false
        }
      } else {
        cell += ch
      }
      continue
    }
    if (ch === '"') {
      inQuotes = true
    } else if (ch === delimiter) {
      row.push(cell.trim())
      cell = ''
    } else if (ch === '\r') {
      // Ignore CR before LF.
    } else if (ch === '\n') {
      row.push(cell.trim())
      if (row.some(col => col.length > 0)) rows.push(row)
      row = []
      cell = ''
    } else {
      cell += ch
    }
  }
  row.push(cell.trim())
  if (row.some(col => col.length > 0)) rows.push(row)
  return rows
}

function parseCsvDataset(raw: string): unknown[] {
  const rows = parseCsvRows(raw)
  if (rows.length < 2) return []
  const headers = (rows[0] ?? []).map(h => h.trim())
  const objects: Record<string, unknown>[] = []

  for (let r = 1; r < rows.length; r += 1) {
    const cells = rows[r] ?? []
    const rowMap = new Map<string, string>()
    for (let c = 0; c < headers.length; c += 1) {
      const h = headers[c]
      if (h !== undefined && h.length > 0) {
        rowMap.set(h, (cells[c] ?? '').trim())
      }
    }

    const id = rowMap.get('id') || `case_${String(r)}`
    const title = rowMap.get('title') ?? ''
    const specialty = rowMap.get('specialty') ?? ''
    const filePath = rowMap.get('caseFile') || rowMap.get('filePath') || ''
    const input = rowMap.get('input') ?? ''

    const expected: Record<string, unknown> = {}
    const icd = rowMap.get('expectedIcd10Se') || rowMap.get('primaryIcd10Se') || ''
    if (icd.length > 0) expected.primaryIcd10Se = icd
    const triage = rowMap.get('expectedTriage') || rowMap.get('triageLevel') || ''
    if (triage.length > 0) expected.triageLevel = triage

    const reqKw = rowMap.get('requiredKeywords') ?? ''
    if (reqKw.length > 0) {
      expected.requiredKeywords = reqKw.split(';').map(s => s.trim()).filter(Boolean)
    }
    const redKw = rowMap.get('redFlagsKeywords') ?? ''
    if (redKw.length > 0) {
      expected.redFlagsKeywords = redKw.split(';').map(s => s.trim()).filter(Boolean)
    }

    for (const [colName, colVal] of rowMap) {
      if (colName.startsWith('expected.') && colVal.length > 0) {
        const key = colName.slice('expected.'.length).trim()
        if (key.length > 0) expected[key] = colVal
      }
    }

    const metadata: Record<string, unknown> = {}
    if (title.length > 0) metadata.title = title
    if (specialty.length > 0) metadata.specialty = specialty

    objects.push({
      id,
      input,
      ...(filePath.length > 0 ? { filePath } : {}),
      ...(Object.keys(metadata).length > 0 ? { metadata } : {}),
      expected,
    })
  }
  return objects
}

function parseBenchmarkDataset(raw: unknown): BenchmarkCase[] {
  let items: unknown[] = []
  if (Array.isArray(raw)) {
    items = raw
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (trimmed.length === 0) return []
    if (trimmed.startsWith('[')) {
      const parsed: unknown = JSON.parse(trimmed)
      items = Array.isArray(parsed) ? parsed : []
    } else if (trimmed.startsWith('{')) {
      items = trimmed
        .split('\n')
        .map(line => line.trim())
        .filter(line => line.length > 0 && !line.startsWith('//'))
        .map(line => JSON.parse(line) as unknown)
    } else {
      items = parseCsvDataset(trimmed)
    }
  } else {
    return []
  }

  const cases: BenchmarkCase[] = []
  for (let i = 0; i < items.length; i += 1) {
    const entry = items[i]
    if (!isPlainRecord(entry)) continue
    const input = typeof entry.input === 'string' ? entry.input : ''
    const filePath = typeof entry.filePath === 'string' && entry.filePath.trim().length > 0
      ? entry.filePath.trim()
      : undefined
    if (input.trim().length === 0 && filePath === undefined) continue
    const expected = isPlainRecord(entry.expected) ? entry.expected : undefined
    if (expected === undefined || Object.keys(expected).length === 0) continue
    const metadata = isPlainRecord(entry.metadata) ? entry.metadata : undefined
    cases.push({
      id: typeof entry.id === 'string' && entry.id.trim().length > 0 ? entry.id.trim() : `case_${String(i + 1)}`,
      input,
      ...(filePath !== undefined ? { filePath } : {}),
      ...(metadata !== undefined ? { metadata } : {}),
      expected,
    })
  }
  return cases
}

function extractObjectFromTrace(trace: NodeTraceRecord): Record<string, unknown> | undefined {
  const parsed = trace.parsedOutput
  if (isPlainRecord(parsed)) {
    if (isPlainRecord(parsed.schemaData)) return parsed.schemaData
    const fromContent = tryParseJsonObject(parsed.content)
    if (fromContent !== undefined) return fromContent
    const fromResult = tryParseJsonObject(parsed.result)
    if (fromResult !== undefined) return fromResult
    // Avoid returning a ValidationReport wrapper itself unless it is the actual target schema.
    if (!('passed' in parsed && 'checkedHeadings' in parsed && 'missingHeadings' in parsed)) {
      return parsed
    }
  }
  const direct = tryParseJsonObject(parsed)
  if (direct !== undefined) return direct
  if (trace.rawModelResponse !== undefined) {
    return tryParseJsonObject(trace.rawModelResponse)
  }
  return undefined
}

/** Auto-detect the target workflow's landed output node and extract its structured JSON object. */
function extractTargetWorkflowOutput(
  run: LiveRunState,
  requestedOutputNodeId: string,
): { readonly nodeId: string | null; readonly object: Record<string, unknown> | null; readonly raw: unknown } {
  const traces = Object.values(run.tracesByNodeId).sort((a, b) => a.step - b.step)

  if (requestedOutputNodeId.length > 0) {
    const specific = run.tracesByNodeId[requestedOutputNodeId]
    if (specific === undefined) {
      return { nodeId: requestedOutputNodeId, object: null, raw: null }
    }
    return {
      nodeId: specific.nodeId,
      object: extractObjectFromTrace(specific) ?? null,
      raw: specific.parsedOutput,
    }
  }

  const executed = traces.filter(t => t.status !== 'skipped')

  // Priority 1: Primary `output.*` node that executed and produced structured JSON.
  for (let i = executed.length - 1; i >= 0; i -= 1) {
    const trace = executed[i]
    if (trace === undefined) continue
    if (trace.nodeType.startsWith('output.')) {
      const obj = extractObjectFromTrace(trace)
      if (obj !== undefined) return { nodeId: trace.nodeId, object: obj, raw: trace.parsedOutput }
    }
  }

  // Priority 2: Last executed `gate.schema_landing` or `gate.icd10_se_validator` node with `schemaData`.
  for (let i = executed.length - 1; i >= 0; i -= 1) {
    const trace = executed[i]
    if (trace === undefined) continue
    if (trace.nodeType === 'gate.schema_landing' || trace.nodeType === 'gate.icd10_se_validator') {
      const obj = extractObjectFromTrace(trace)
      if (obj !== undefined) return { nodeId: trace.nodeId, object: obj, raw: trace.parsedOutput }
    }
  }

  // Priority 3: `summary.finalOutput` if parseable as JSON object.
  if (run.summary?.finalOutput !== undefined) {
    const obj = tryParseJsonObject(run.summary.finalOutput)
    if (obj !== undefined) return { nodeId: 'finalOutput', object: obj, raw: run.summary.finalOutput }
  }

  // Priority 4: Any executed output.* node even if non-JSON (for diagnostics), or last executed node.
  for (let i = executed.length - 1; i >= 0; i -= 1) {
    const trace = executed[i]
    if (trace === undefined) continue
    const obj = extractObjectFromTrace(trace)
    if (obj !== undefined) return { nodeId: trace.nodeId, object: obj, raw: trace.parsedOutput }
  }

  const last = executed[executed.length - 1]
  return {
    nodeId: last?.nodeId ?? null,
    object: null,
    raw: last?.parsedOutput ?? run.summary?.finalOutput ?? null,
  }
}

function normalizeString(val: string): string {
  return val.trim().replace(/\s+/gu, ' ').toLowerCase()
}

function lookupField(obj: Readonly<Record<string, unknown>>, key: string): unknown {
  if (Object.prototype.hasOwnProperty.call(obj, key)) return obj[key]
  const target = key.toLowerCase()
  for (const [k, v] of Object.entries(obj)) {
    if (k.toLowerCase() === target) return v
  }
  return undefined
}

/** Deterministic 0-token value equality against ground-truth expectations. */
export function valuesMatchGroundTruth(expected: unknown, actual: unknown): boolean {
  if (expected === null) {
    return actual === null || actual === undefined
  }
  if (typeof expected === 'boolean') {
    if (typeof actual === 'boolean') return actual === expected
    if (typeof actual === 'string') {
      const norm = normalizeString(actual)
      if (norm === 'true' || norm === 'ja' || norm === 'yes') return expected
      if (norm === 'false' || norm === 'nej' || norm === 'no') return !expected
    }
    return false
  }
  if (typeof expected === 'number') {
    if (typeof actual === 'number' && Number.isFinite(actual)) {
      return Math.abs(actual - expected) <= 1e-6
    }
    if (typeof actual === 'string' && actual.trim().length > 0) {
      const num = Number(actual.trim())
      if (Number.isFinite(num)) return Math.abs(num - expected) <= 1e-6
    }
    return false
  }
  if (typeof expected === 'string') {
    if (typeof actual === 'string') {
      return normalizeString(actual) === normalizeString(expected)
    }
    if (typeof actual === 'number' || typeof actual === 'boolean') {
      return normalizeString(String(actual)) === normalizeString(expected)
    }
    return false
  }
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || actual.length !== expected.length) return false
    const unmatched: unknown[] = [...(actual as readonly unknown[])]
    for (const expItem of expected) {
      const idx = unmatched.findIndex(actItem => valuesMatchGroundTruth(expItem, actItem))
      if (idx < 0) return false
      unmatched.splice(idx, 1)
    }
    return true
  }
  if (isPlainRecord(expected)) {
    if (!isPlainRecord(actual)) return false
    for (const [k, expVal] of Object.entries(expected)) {
      if (!valuesMatchGroundTruth(expVal, lookupField(actual, k))) return false
    }
    return true
  }
  return Object.is(expected, actual)
}

function parseModelOverride(raw: string, fallbackProvider: string): { provider: string; model: string } | undefined {
  const trimmed = raw.trim()
  if (trimmed.length === 0 || trimmed === 'inherit') return undefined
  const slash = trimmed.indexOf('/')
  if (slash > 0 && slash < trimmed.length - 1) {
    return { provider: trimmed.slice(0, slash).trim(), model: trimmed.slice(slash + 1).trim() }
  }
  return { provider: fallbackProvider, model: trimmed }
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function buildBenchmarkHtmlReport(opts: {
  readonly workflowName: string
  readonly workflowId: string
  readonly datasetSource: string
  readonly modelLabel: string
  readonly trialsPerCase: number
  readonly totalTrials: number
  readonly allPassCount: number
  readonly allPassRate: number
  readonly pooledCriterionPassRate: number
  readonly meanTokensPerTrial: number
  readonly meanLatencyMs: number
  readonly icdStat?: { readonly matched: number; readonly total: number; readonly accuracy: number }
  readonly triageStat?: { readonly matched: number; readonly total: number; readonly accuracy: number }
  readonly cases: readonly {
    readonly id: string
    readonly title: string
    readonly passedTrials: number
    readonly totalTrials: number
    readonly stability: string
    readonly criterionPassRate: number
    readonly meanTokens: number
    readonly meanLatencyMs: number
    readonly failedSummary: string
  }[]
}): string {
  const rowsHtml = opts.cases.map(c => `
    <tr>
      <td><strong>${escapeHtml(c.id)}</strong>${c.title.length > 0 ? `<br /><span class="muted">${escapeHtml(c.title)}</span>` : ''}</td>
      <td><span class="pill ${c.stability === 'stable_pass' ? 'badge-green' : c.stability === 'flaky' ? 'badge-amber' : 'badge-red'}">${String(c.passedTrials)}/${String(c.totalTrials)}</span></td>
      <td>${escapeHtml(formatPct(c.criterionPassRate))}</td>
      <td>${String(c.meanTokens)}</td>
      <td>${String(c.meanLatencyMs)} ms</td>
      <td>${escapeHtml(c.failedSummary || 'Alla kriterier godkända')}</td>
    </tr>`).join('')

  return `<!doctype html>
<html lang="sv">
<head>
  <meta charset="utf-8" />
  <title>Benchmark-rapport — ${escapeHtml(opts.workflowName)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f6f8fb; color: #162133; margin: 0; padding: 28px 20px; line-height: 1.5; }
    .wrap { max-width: 1080px; margin: 0 auto; }
    .card { background: #fff; border: 1px solid #dbe3ee; border-radius: 10px; padding: 18px; margin-bottom: 18px; }
    h1 { margin: 0 0 6px; font-size: 22px; }
    .muted { color: #5a6a82; font-size: 13px; }
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; margin-top: 12px; }
    .kpi { background: #f8fafc; border: 1px solid #e6edf5; border-radius: 8px; padding: 12px; }
    .kpi-label { font-size: 12px; text-transform: uppercase; color: #5a6a82; font-weight: 600; }
    .kpi-val { font-size: 22px; font-weight: 700; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; font-size: 14px; }
    th, td { text-align: left; padding: 10px 8px; border-bottom: 1px solid #e6edf5; vertical-align: top; }
    th { font-size: 12px; text-transform: uppercase; color: #5a6a82; }
    .pill { display: inline-block; padding: 2px 9px; border-radius: 999px; font-size: 12px; font-weight: 600; }
    .badge-green { background: #e8f7ee; color: #165e33; }
    .badge-amber { background: #fff5e5; color: #8a4b00; }
    .badge-red { background: #fdecea; color: #8c1d18; }
    @media print { body { background: #fff; padding: 0; } }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <h1>${escapeHtml(opts.workflowName)}</h1>
      <div class="muted">Flöde: <code>${escapeHtml(opts.workflowId)}</code> · Dataset: <code>${escapeHtml(opts.datasetSource)}</code> · Modell: <code>${escapeHtml(opts.modelLabel)}</code> · ${String(opts.cases.length)} fall × ${String(opts.trialsPerCase)} trial(s) = ${String(opts.totalTrials)} körningar</div>
      <div class="kpis">
        <div class="kpi"><div class="kpi-label">Helt godkända (All-Pass)</div><div class="kpi-val">${escapeHtml(formatPct(opts.allPassRate))}</div><div class="muted">${String(opts.allPassCount)} av ${String(opts.totalTrials)}</div></div>
        ${opts.icdStat !== undefined ? `<div class="kpi"><div class="kpi-label">Rätt svensk ICD-10-SE</div><div class="kpi-val">${escapeHtml(formatPct(opts.icdStat.accuracy))}</div><div class="muted">${String(opts.icdStat.matched)} av ${String(opts.icdStat.total)}</div></div>` : ''}
        ${opts.triageStat !== undefined ? `<div class="kpi"><div class="kpi-label">Rätt triagenivå</div><div class="kpi-val">${escapeHtml(formatPct(opts.triageStat.accuracy))}</div><div class="muted">${String(opts.triageStat.matched)} av ${String(opts.triageStat.total)}</div></div>` : ''}
        <div class="kpi"><div class="kpi-label">Snitt-tid / fall</div><div class="kpi-val">${String(opts.meanLatencyMs)} ms</div><div class="muted">${String(opts.meanTokensPerTrial)} tokens/körning</div></div>
      </div>
    </div>
    <div class="card">
      <table>
        <thead><tr><th>Patientfall</th><th>Godkänd</th><th>Fältträff</th><th>Snitt-tokens</th><th>Snitt-tid</th><th>Avvikelser</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
  </div>
</body>
</html>
`
}

function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))
  return sorted[idx] ?? 0
}

function formatPct(rate: number): string {
  return `${(rate * 100).toFixed(1)}%`
}

/** End-to-end multi-trial workflow benchmark node for Meta-Harness optimization. */
export const workflowBenchmarkNode: NodeDefinition = {
  type: 'eval.workflow_benchmark',
  category: 'Eval & Meta-Harness',
  title: 'Eval: Workflow Multi-Trial Benchmark',
  description: 'Runs an entire saved .dsh-workflows/*.json graph end-to-end against a ground-truth .jsonl/.json dataset across N trials per case (0 tokens for scoring), logging raw traces and Pareto metrics.',
  inputs: [
    {
      id: 'workflowOverride',
      label: 'Workflow JSON',
      type: 'JSON',
      description: 'Optional dynamic workflow graph JSON overriding targetWorkflowPath.',
    },
    {
      id: 'datasetOverride',
      label: 'Dataset Override',
      type: 'ANY',
      description: 'Optional JSON array or JSONL string overriding datasetPath.',
    },
  ],
  outputs: [
    {
      id: 'report',
      label: 'Benchmark Report (MD)',
      type: 'TEXT',
      description: 'Markdown benchmark report ready for output.rich_viewer (case table, trial stability, field accuracy, error analysis).',
    },
    {
      id: 'frontierMetrics',
      label: 'Frontier Metrics',
      type: 'JSON',
      description: 'Structured aggregate metrics, field accuracies, Pareto frontier stats, and baseline delta.',
    },
    {
      id: 'failedTraces',
      label: 'Failed Traces',
      type: 'JSON',
      description: 'List of raw trace folder pointers for failed trials — wire directly into Meta: Trace Analyzer.',
    },
    {
      id: 'metrics',
      label: 'Metrics',
      type: 'METRICS',
      description: 'Scalar metrics persisted into eval_metrics.json and run_summary.json.',
    },
  ],
  widgets: [
    {
      key: 'targetWorkflowPath',
      label: 'Target workflow (.dsh-workflows/*.json)',
      type: 'workflow',
      defaultValue: '.dsh-workflows/doc-classify-contrastive-baseline.json',
      placeholder: '.dsh-workflows/doc-classify-contrastive-baseline.json',
    },
    {
      key: 'datasetPath',
      label: 'Ground-truth dataset (.csv / .jsonl / .json)',
      type: 'file',
      defaultValue: '.dsh-evals/doc_classification_dev.jsonl',
      placeholder: '.dsh-evals/doc_classification_dev.jsonl',
    },
    {
      key: 'modelOverride',
      label: 'Model to benchmark (blank = inherit active DSH model)',
      type: 'model',
      defaultValue: '',
      placeholder: 'Inherit active DSH model (or choose MedGemma 2 / Gemma 4)',
    },
    {
      key: 'trialsPerCase',
      label: 'Trials per case (1–10)',
      type: 'number',
      defaultValue: 3,
      min: 1,
      max: 10,
      step: 1,
    },
    {
      key: 'saveHtmlReport',
      label: 'Save printable HTML report to workspace',
      type: 'boolean',
      defaultValue: false,
    },
    {
      key: 'htmlOutputPath',
      label: 'HTML report output path',
      type: 'save-file',
      defaultValue: 'output/klinisk-benchmark-rapport.html',
      placeholder: 'output/klinisk-benchmark-rapport.html',
    },
    {
      key: 'outputNodeId',
      label: 'Target output node ID (blank = auto)',
      type: 'text',
      defaultValue: '',
      placeholder: 'Auto: primary output.* or last gate.schema_landing',
    },
    {
      key: 'minPromotionDelta',
      label: 'Min promotion delta (percentage points)',
      type: 'number',
      defaultValue: 1.0,
      min: 0,
      max: 100,
      step: 0.5,
    },
    {
      key: 'inlineDatasetJsonl',
      label: 'Inline JSONL / JSON dataset (optional fallback)',
      type: 'textarea',
      defaultValue: '',
      rows: 5,
      placeholder: '{"id":"doc_001","input":"...","expected":{"documentType":"Avtal","securityClass":"GUL"}}',
      advanced: true,
    },
    {
      key: 'baselineMetricsPath',
      label: 'Baseline metrics JSON path (optional)',
      type: 'save-file',
      defaultValue: '',
      placeholder: '.dsh-evals/baseline-metrics.json',
      advanced: true,
    },
    {
      key: 'saveBaselineOnPromote',
      label: 'Update baseline JSON when promoted',
      type: 'boolean',
      defaultValue: false,
      advanced: true,
    },
    {
      key: 'maxCases',
      label: 'Max dataset cases to run',
      type: 'number',
      defaultValue: 20,
      min: 1,
      max: 200,
      step: 1,
      advanced: true,
    },
  ],
  async execute(inputs, params, context) {
    if (context.runSubWorkflow === undefined) {
      throw new Error('WorkflowEngine sub-workflow execution hook is unavailable in this execution context.')
    }

    const targetWorkflowPath = readStr(params, 'targetWorkflowPath', '.dsh-workflows/doc-classify-contrastive-baseline.json').trim()
    const datasetPath = readStr(params, 'datasetPath', '.dsh-evals/doc_classification_dev.jsonl').trim()
    const inlineDataset = readStr(params, 'inlineDatasetJsonl', '').trim()
    const modelOverrideRef = parseModelOverride(readStr(params, 'modelOverride', ''), context.activeModel.provider)
    const effectiveModel = modelOverrideRef ?? context.activeModel
    const trialsPerCase = Math.max(1, Math.min(10, Math.round(readNum(params, 'trialsPerCase', 3))))
    const outputNodeId = readStr(params, 'outputNodeId', '').trim()
    const minPromotionDelta = Math.max(0, readNum(params, 'minPromotionDelta', 1.0))
    const saveHtmlReport = readBool(params, 'saveHtmlReport', false)
    const htmlOutputPath = readStr(params, 'htmlOutputPath', 'output/klinisk-benchmark-rapport.html').trim()
    const baselineMetricsPath = readStr(params, 'baselineMetricsPath', '').trim()
    const saveBaselineOnPromote = readBool(params, 'saveBaselineOnPromote', false)
    const maxCases = Math.max(1, Math.round(readNum(params, 'maxCases', 20)))

    const notes: string[] = []

    // 1. Load target workflow document (dynamic override or saved workspace file).
    let targetWorkflow: WorkflowDocument
    if (inputs.workflowOverride !== undefined && inputs.workflowOverride !== null) {
      const parsedRaw: unknown = typeof inputs.workflowOverride === 'string'
        ? JSON.parse(inputs.workflowOverride)
        : inputs.workflowOverride
      targetWorkflow = workflowDocumentSchema.parse(parsedRaw)
      notes.push(`Using workflowOverride graph "${targetWorkflow.id}" (${String(targetWorkflow.nodes.length)} nodes).`)
    } else {
      if (targetWorkflowPath.length === 0) {
        throw new Error('Eval: Workflow Multi-Trial Benchmark requires targetWorkflowPath or workflowOverride.')
      }
      if (context.loadWorkflow !== undefined) {
        targetWorkflow = await context.loadWorkflow(targetWorkflowPath)
      } else {
        const loaded = await context.readWorkspaceFile(targetWorkflowPath)
        targetWorkflow = workflowDocumentSchema.parse(JSON.parse(loaded.content))
      }
      notes.push(`Loaded target workflow "${targetWorkflow.id}" from "${targetWorkflowPath}".`)
    }

    // Explicit recursion guard before starting any trial.
    const targetSlug = slugify(targetWorkflow.id || targetWorkflow.manifest.name)
    const activeStack = context.activeWorkflowStack ?? [context.workflowSlug]
    if (activeStack.includes(targetSlug)) {
      throw new Error(
        `Recursion guard: target workflow "${targetSlug}" is already in the active execution stack [${activeStack.join(' -> ')}]. Point targetWorkflowPath to a different workflow.`,
      )
    }
    if (targetWorkflow.nodes.some(n => n.type === 'eval.workflow_benchmark')) {
      throw new Error(
        `Recursion guard: target workflow "${targetSlug}" contains an eval.workflow_benchmark node and cannot be benchmarked recursively.`,
      )
    }

    // 2. Load ground-truth dataset (override -> file -> inline).
    let cases: BenchmarkCase[] = []
    let datasetSource = 'inline'
    if (inputs.datasetOverride !== undefined && inputs.datasetOverride !== null) {
      cases = parseBenchmarkDataset(inputs.datasetOverride)
      datasetSource = 'datasetOverride'
      notes.push(`Loaded ${String(cases.length)} case(s) from datasetOverride.`)
    }
    if (cases.length === 0 && datasetPath.length > 0) {
      try {
        const loaded = await context.readWorkspaceFile(datasetPath)
        cases = parseBenchmarkDataset(loaded.content)
        datasetSource = datasetPath
        notes.push(`Loaded ${String(cases.length)} case(s) from ${datasetPath}.`)
      } catch {
        notes.push(`Dataset file "${datasetPath}" not found or unreadable; checking inlineDatasetJsonl.`)
      }
    }
    if (cases.length === 0 && inlineDataset.length > 0) {
      cases = parseBenchmarkDataset(inlineDataset)
      datasetSource = 'inlineDatasetJsonl'
      notes.push(`Loaded ${String(cases.length)} case(s) from inlineDatasetJsonl.`)
    }

    const subset = cases.slice(0, maxCases)
    if (subset.length === 0) {
      throw new Error('Eval: Workflow Multi-Trial Benchmark has no valid ground-truth test cases (each case needs "input"/"filePath" and an "expected" object).')
    }

    // 3. Execute all (case × trial) runs through the real target workflow graph.
    const benchmarkStartMs = Date.now()
    const totalPlannedTrials = subset.length * trialsPerCase
    const trialOutcomes: TrialOutcome[] = []
    const failedTraces: FailedTracePointer[] = []
    const fieldStats = new Map<string, { matched: number; total: number }>()

    let completedTrials = 0
    for (let caseIdx = 0; caseIdx < subset.length; caseIdx += 1) {
      const testCase = subset[caseIdx]
      if (testCase === undefined) continue

      // Resolve document text: support explicit filePath (including DOCX/PDF/XLSX/VTT) or single-line relative workspace file reference.
      let caseInputText = testCase.input
      if (testCase.filePath !== undefined) {
        if (context.readWorkspaceDocument !== undefined) {
          const loadedDoc = await context.readWorkspaceDocument(testCase.filePath)
          caseInputText = loadedDoc.text
        } else {
          const loadedDoc = await context.readWorkspaceFile(testCase.filePath)
          caseInputText = loadedDoc.content
        }
      } else if (
        !caseInputText.includes('\n')
        && /\.(?:txt|md|markdown|docx|pdf|xlsx|pptx|csv|tsv|vtt|srt|html|htm|xml|rtf)$/iu.test(caseInputText.trim())
      ) {
        try {
          if (context.readWorkspaceDocument !== undefined) {
            const loadedDoc = await context.readWorkspaceDocument(caseInputText.trim())
            caseInputText = loadedDoc.text
          } else {
            const loadedDoc = await context.readWorkspaceFile(caseInputText.trim())
            caseInputText = loadedDoc.content
          }
        } catch {
          // Treat as literal inline input if file does not exist.
        }
      }

      for (let trial = 1; trial <= trialsPerCase; trial += 1) {
        if (context.signal.aborted) {
          throw new Error('Workflow benchmark was cancelled.')
        }

        context.emitStream({
          phase: 'generating',
          elapsedMs: Date.now() - benchmarkStartMs,
          reasoningChars: completedTrials,
          responseChars: totalPlannedTrials,
          reasoningText: `Benchmarking "${targetWorkflow.manifest.name}"`,
          responseText: `Case ${String(caseIdx + 1)}/${String(subset.length)} (${testCase.id}) · Trial ${String(trial)}/${String(trialsPerCase)} (${String(completedTrials)}/${String(totalPlannedTrials)} done)…`,
        })

        const subRunId = `${context.runId}_${slugify(testCase.id)}_t${String(trial)}`
        const runStart = Date.now()
        const subRun = await context.runSubWorkflow(targetWorkflow, {
          runId: subRunId,
          inputText: caseInputText,
          ...(testCase.metadata !== undefined ? { inputMetadata: testCase.metadata } : {}),
          ...(modelOverrideRef !== undefined ? { activeModelOverride: modelOverrideRef } : {}),
        })

        completedTrials += 1
        const extracted = extractTargetWorkflowOutput(subRun, outputNodeId)
        const fieldResults: FieldComparison[] = []
        const expectedEntries = Object.entries(testCase.expected)

        for (const [fieldKey, expectedVal] of expectedEntries) {
          let actualVal: unknown
          let matched = false
          if ((fieldKey === 'requiredKeywords' || fieldKey === 'redFlagsKeywords') && Array.isArray(expectedVal)) {
            const keywords = expectedVal.filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
            const haystackSource = fieldKey === 'redFlagsKeywords'
              ? lookupField(extracted.object ?? {}, 'redFlags')
              : extracted.object
            const haystack = haystackSource === undefined || haystackSource === null
              ? ''
              : typeof haystackSource === 'string'
                ? haystackSource.toLowerCase()
                : JSON.stringify(haystackSource).toLowerCase()
            actualVal = haystackSource
            matched = extracted.object !== null && keywords.every((pattern) => {
              const aliases = pattern.split('|').map(a => a.trim().toLowerCase()).filter(Boolean)
              return aliases.some(alias => haystack.includes(alias))
            })
          } else {
            actualVal = extracted.object !== null ? lookupField(extracted.object, fieldKey) : undefined
            matched = extracted.object !== null && valuesMatchGroundTruth(expectedVal, actualVal)
          }
          fieldResults.push({
            field: fieldKey,
            expected: expectedVal,
            actual: actualVal,
            passed: matched,
          })
          const stat = fieldStats.get(fieldKey) ?? { matched: 0, total: 0 }
          stat.total += 1
          if (matched) stat.matched += 1
          fieldStats.set(fieldKey, stat)
        }

        const matchedCriteria = fieldResults.filter(f => f.passed).length
        const totalCriteria = fieldResults.length
        const failedFields = fieldResults.filter(f => !f.passed).map(f => f.field)
        const errorMessage = extracted.object === null
          ? (subRun.error ?? `No parseable JSON object produced by output node (${extracted.nodeId ?? 'auto'}).`)
          : undefined
        const allPassed = extracted.object !== null && failedFields.length === 0

        const usage = subRun.summary?.tokenUsage ?? { inputTokens: 0, outputTokens: 0, totalTokens: 0 }
        const durationMs = subRun.totalDurationMs > 0 ? subRun.totalDurationMs : (Date.now() - runStart)

        const outcome: TrialOutcome = {
          caseId: testCase.id,
          trial,
          runId: subRun.runId,
          workflowSlug: subRun.workflowSlug,
          runDir: subRun.runDir,
          allPassed,
          matchedCriteria,
          totalCriteria,
          durationMs,
          totalTokens: usage.totalTokens,
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
          outputNodeId: extracted.nodeId,
          actualObject: extracted.object,
          fieldResults,
          failedFields,
          ...(errorMessage !== undefined ? { error: errorMessage } : {}),
        }
        trialOutcomes.push(outcome)

        if (!allPassed) {
          failedTraces.push({
            caseId: testCase.id,
            trial,
            workflowSlug: subRun.workflowSlug,
            runId: subRun.runId,
            runDir: subRun.runDir,
            failedFields,
            ...(errorMessage !== undefined ? { error: errorMessage } : {}),
            actualOutput: extracted.object ?? extracted.raw,
          })
        }
      }
    }

    // 4. Aggregate metrics, per-case stability, per-field accuracy, and Pareto frontier stats.
    const totalTrials = trialOutcomes.length
    const allPassCount = trialOutcomes.filter(t => t.allPassed).length
    const allPassRate = Number((allPassCount / Math.max(1, totalTrials)).toFixed(4))
    const matchedCriteriaSum = trialOutcomes.reduce((acc, t) => acc + t.matchedCriteria, 0)
    const totalCriteriaSum = trialOutcomes.reduce((acc, t) => acc + t.totalCriteria, 0)
    const pooledCriterionPassRate = Number((matchedCriteriaSum / Math.max(1, totalCriteriaSum)).toFixed(4))

    const totalInputTokens = trialOutcomes.reduce((acc, t) => acc + t.inputTokens, 0)
    const totalOutputTokens = trialOutcomes.reduce((acc, t) => acc + t.outputTokens, 0)
    const totalTokens = trialOutcomes.reduce((acc, t) => acc + t.totalTokens, 0)
    const meanTokensPerTrial = Math.round(totalTokens / Math.max(1, totalTrials))
    const durations = trialOutcomes.map(t => t.durationMs)
    const meanLatencyMs = Math.round(durations.reduce((acc, d) => acc + d, 0) / Math.max(1, totalTrials))
    const p95LatencyMs = Math.round(percentile(durations, 95))
    const totalDurationMs = Date.now() - benchmarkStartMs

    const fieldAccuracy: Record<string, { readonly matched: number; readonly total: number; readonly accuracy: number }> = {}
    for (const [field, stat] of fieldStats) {
      fieldAccuracy[field] = {
        matched: stat.matched,
        total: stat.total,
        accuracy: Number((stat.matched / Math.max(1, stat.total)).toFixed(4)),
      }
    }

    const perCaseSummary = subset.map((testCase) => {
      const trials = trialOutcomes.filter(t => t.caseId === testCase.id)
      const passed = trials.filter(t => t.allPassed).length
      const matched = trials.reduce((acc, t) => acc + t.matchedCriteria, 0)
      const total = trials.reduce((acc, t) => acc + t.totalCriteria, 0)
      const avgTokens = Math.round(trials.reduce((acc, t) => acc + t.totalTokens, 0) / Math.max(1, trials.length))
      const avgMs = Math.round(trials.reduce((acc, t) => acc + t.durationMs, 0) / Math.max(1, trials.length))
      const failedFieldCounts = new Map<string, number>()
      for (const tr of trials) {
        for (const f of tr.failedFields) {
          failedFieldCounts.set(f, (failedFieldCounts.get(f) ?? 0) + 1)
        }
      }
      const failedSummary = [...failedFieldCounts.entries()]
        .map(([f, count]) => `${f} (${String(count)}/${String(trials.length)})`)
        .join(', ')
      return {
        id: testCase.id,
        title: typeof testCase.metadata?.title === 'string' ? testCase.metadata.title : '',
        passedTrials: passed,
        totalTrials: trials.length,
        stability: passed === trials.length ? 'stable_pass' : passed === 0 ? 'stable_fail' : 'flaky',
        criterionPassRate: Number((matched / Math.max(1, total)).toFixed(4)),
        meanTokens: avgTokens,
        meanLatencyMs: avgMs,
        failedSummary,
        trials,
      }
    })

    // 5. Optional baseline comparison & promotion check (`minPromotionDelta` in percentage points).
    let baselineComparison: {
      readonly baselinePath: string
      readonly baselineAllPassRate: number
      readonly baselinePooledCriterionPassRate: number
      readonly deltaAllPassPct: number
      readonly deltaPooledPct: number
      readonly minPromotionDelta: number
      readonly promoted: boolean
      readonly savedNewBaseline: boolean
    } | undefined

    if (baselineMetricsPath.length > 0) {
      let prevAllPass: number | undefined
      let prevPooled: number | undefined
      try {
        const rawBase = await context.readWorkspaceFile(baselineMetricsPath)
        const parsedBase: unknown = JSON.parse(rawBase.content)
        if (isPlainRecord(parsedBase)) {
          if (typeof parsedBase.allPassRate === 'number') prevAllPass = parsedBase.allPassRate
          if (typeof parsedBase.pooledCriterionPassRate === 'number') prevPooled = parsedBase.pooledCriterionPassRate
        }
      } catch {
        notes.push(`Baseline file "${baselineMetricsPath}" does not exist yet; current run will establish baseline if saveBaselineOnPromote is enabled.`)
      }

      const baseAll = prevAllPass ?? 0
      const basePooled = prevPooled ?? 0
      const deltaAllPassPct = Number(((allPassRate - baseAll) * 100).toFixed(2))
      const deltaPooledPct = Number(((pooledCriterionPassRate - basePooled) * 100).toFixed(2))
      const promoted = prevAllPass === undefined
        ? true
        : (deltaAllPassPct >= minPromotionDelta || (deltaAllPassPct >= 0 && deltaPooledPct >= minPromotionDelta))

      let savedNewBaseline = false
      if (saveBaselineOnPromote && promoted) {
        await context.writeWorkspaceFile(
          baselineMetricsPath,
          `${JSON.stringify({
            updatedAt: new Date().toISOString(),
            targetWorkflowId: targetWorkflow.id,
            activeModel: effectiveModel,
            allPassRate,
            pooledCriterionPassRate,
            meanTokensPerTrial,
            meanLatencyMs,
          }, null, 2)}\n`,
        )
        savedNewBaseline = true
        notes.push(`Saved promoted baseline metrics to ${baselineMetricsPath}.`)
      }

      baselineComparison = {
        baselinePath: baselineMetricsPath,
        baselineAllPassRate: baseAll,
        baselinePooledCriterionPassRate: basePooled,
        deltaAllPassPct,
        deltaPooledPct,
        minPromotionDelta,
        promoted,
        savedNewBaseline,
      }
    }

    const frontierMetrics = {
      targetWorkflowId: targetWorkflow.id,
      targetWorkflowName: targetWorkflow.manifest.name,
      targetWorkflowSlug: targetSlug,
      datasetSource,
      activeModel: effectiveModel,
      caseCount: subset.length,
      trialsPerCase,
      totalTrials,
      allPassCount,
      allPassRate,
      matchedCriteria: matchedCriteriaSum,
      totalCriteria: totalCriteriaSum,
      pooledCriterionPassRate,
      fieldAccuracy,
      pareto: {
        allPassRate,
        pooledCriterionPassRate,
        meanTokensPerTrial,
        totalTokens,
        meanLatencyMs,
        p95LatencyMs,
        totalDurationMs,
      },
      ...(baselineComparison !== undefined ? { baselineComparison } : {}),
      cases: perCaseSummary,
    }

    const icdStat = fieldAccuracy.primaryIcd10Se
    const triageStat = fieldAccuracy.triageLevel

    let savedHtmlPath: string | undefined
    let savedHtmlAbsPath: string | undefined
    if (saveHtmlReport && htmlOutputPath.length > 0) {
      const htmlContent = buildBenchmarkHtmlReport({
        workflowName: targetWorkflow.manifest.name,
        workflowId: targetWorkflow.id,
        datasetSource,
        modelLabel: `${effectiveModel.provider}/${effectiveModel.model}`,
        trialsPerCase,
        totalTrials,
        allPassCount,
        allPassRate,
        pooledCriterionPassRate,
        meanTokensPerTrial,
        meanLatencyMs,
        ...(icdStat !== undefined ? { icdStat } : {}),
        ...(triageStat !== undefined ? { triageStat } : {}),
        cases: perCaseSummary,
      })
      const writtenHtml = await context.writeWorkspaceFile(htmlOutputPath, htmlContent)
      savedHtmlPath = htmlOutputPath
      savedHtmlAbsPath = writtenHtml.absolutePath
      notes.push(`Saved printable HTML benchmark report (${String(writtenHtml.bytes)} bytes) to ${writtenHtml.absolutePath}`)
    }

    // 6. Build readable Markdown report for `output.rich_viewer` & Trace Inspector.
    const reportLines: string[] = [
      `# Workflow Multi-Trial Benchmark: ${targetWorkflow.manifest.name}`,
      '',
      `- **Target workflow:** \`${targetWorkflow.id}\` (${String(targetWorkflow.nodes.length)} noder)`,
      `- **Dataset:** \`${datasetSource}\` (${String(subset.length)} fall × ${String(trialsPerCase)} trials = **${String(totalTrials)} körningar**)`,
      `- **Testad modell:** \`${effectiveModel.provider}/${effectiveModel.model}\``,
      `- **All-Pass Rate (alla fält rätt):** **${formatPct(allPassRate)}** (${String(allPassCount)}/${String(totalTrials)})`,
      `- **Pooled Criterion Pass Rate (fältträff):** **${formatPct(pooledCriterionPassRate)}** (${String(matchedCriteriaSum)}/${String(totalCriteriaSum)})`,
      `- **Pareto (kostnad & latens):** ${String(meanTokensPerTrial)} tokens/trial (totalt ${String(totalTokens)}) · snitt ${String(meanLatencyMs)} ms · P95 ${String(p95LatencyMs)} ms`,
    ]

    if (savedHtmlPath !== undefined) {
      reportLines.push(
        `> 📄 **Utskriftsvänlig HTML-rapport sparad:** \`${savedHtmlPath}\`${savedHtmlAbsPath !== undefined ? ` (\`${savedHtmlAbsPath}\`)` : ''}`,
      )
    }

    if (baselineComparison !== undefined) {
      const sign = baselineComparison.deltaAllPassPct >= 0 ? '+' : ''
      reportLines.push(
        `- **Baseline-jämförelse (\`${baselineComparison.baselinePath}\`):** ${sign}${String(baselineComparison.deltaAllPassPct)} pp All-Pass (tröskel ${String(baselineComparison.minPromotionDelta)} pp) → **${baselineComparison.promoted ? 'PROMOTE' : 'HOLD'}**`,
      )
    }

    if (icdStat !== undefined || triageStat !== undefined) {
      reportLines.push(
        '',
        '## Klinisk sammanfattning för vårdgranskare',
        '',
        ...(icdStat !== undefined ? [`- **Rätt svensk ICD-10-SE-diagnoskod:** **${formatPct(icdStat.accuracy)}** (${String(icdStat.matched)}/${String(icdStat.total)} bedömningar)`] : []),
        ...(triageStat !== undefined ? [`- **Rätt prioriteringsnivå (triage):** **${formatPct(triageStat.accuracy)}** (${String(triageStat.matched)}/${String(triageStat.total)} bedömningar)`] : []),
        `- **Helt godkända bedömningar (kod + triage + nyckelord):** **${formatPct(allPassRate)}** (${String(allPassCount)}/${String(totalTrials)})`,
      )
    }

    reportLines.push(
      '',
      '## Resultat per testfall & trial-stabilitet',
      '',
      '| Fall | Pass (Trials) | Stabilitet | Fältträff | Snitt-tokens | Snitt-tid | Felande fält |',
      '|---|---|---|---:|---:|---:|---|',
      ...perCaseSummary.map(c => (
        `| ${c.title.length > 0 ? `${c.id} (${c.title})` : c.id} | ${String(c.passedTrials)}/${String(c.totalTrials)} | ${c.stability} | ${formatPct(c.criterionPassRate)} | ${String(c.meanTokens)} | ${String(c.meanLatencyMs)} ms | ${c.failedSummary || '—'} |`
      )),
      '',
      '## Träffsäkerhet per fält (0 LLM-tokens)',
      '',
      '| Fält | Matchade / Totalt | Träffsäkerhet |',
      '|---|---:|---:|',
      ...Object.entries(fieldAccuracy).map(([field, stat]) => (
        `| \`${field}\` | ${String(stat.matched)}/${String(stat.total)} | ${formatPct(stat.accuracy)} |`
      )),
    )

    if (failedTraces.length > 0) {
      reportLines.push(
        '',
        `## Felanalys & råa traces (${String(failedTraces.length)} misslyckade trials)`,
        '',
        ...failedTraces.slice(0, 12).map(ft => (
          `- **${ft.caseId} (trial ${String(ft.trial)})**: felande fält [${ft.failedFields.join(', ') || 'parse-error'}]${ft.error !== undefined ? ` — ${ft.error}` : ''} → \`${ft.runDir}\``
        )),
      )
    } else {
      reportLines.push('', '## Felanalys', '', 'Alla trials matchade facit på samtliga fält.')
    }

    const reportMarkdown = reportLines.join('\n')

    const scalarMetrics: MetricRecord = {
      benchmarkAllPassRate: allPassRate,
      benchmarkPooledCriterionPassRate: pooledCriterionPassRate,
      benchmarkCaseCount: subset.length,
      benchmarkTrialsPerCase: trialsPerCase,
      benchmarkTotalTrials: totalTrials,
      benchmarkFailedTrials: failedTraces.length,
      benchmarkMeanTokens: meanTokensPerTrial,
      benchmarkMeanLatencyMs: meanLatencyMs,
      benchmarkP95LatencyMs: p95LatencyMs,
      ...(baselineComparison !== undefined
        ? {
            benchmarkDeltaAllPassPct: baselineComparison.deltaAllPassPct,
            benchmarkPromoted: baselineComparison.promoted,
          }
        : {}),
    }

    notes.push(
      `Completed ${String(totalTrials)} end-to-end trial(s) on "${targetWorkflow.id}": allPassRate=${formatPct(allPassRate)}, pooledCriterionPassRate=${formatPct(pooledCriterionPassRate)}.`,
    )

    return {
      status: allPassRate > 0 || pooledCriterionPassRate >= 0.5 ? 'success' : 'fail',
      outputs: {
        report: reportMarkdown,
        frontierMetrics,
        failedTraces,
        metrics: scalarMetrics,
      },
      trace: {
        inputs,
        parsedOutput: frontierMetrics,
        ...(savedHtmlPath !== undefined ? { savedFilePath: savedHtmlPath } : {}),
        tokenUsage: {
          inputTokens: totalInputTokens,
          outputTokens: totalOutputTokens,
          totalTokens,
        },
        notes,
        metrics: scalarMetrics,
        preview: {
          kind: 'markdown',
          title: `Workflow Benchmark: ${targetWorkflow.manifest.name}`,
          content: reportMarkdown,
        },
      },
    }
  },
}
