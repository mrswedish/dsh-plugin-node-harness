/**
 * Meta-Harness Node A3 — `Context: TF-IDF Few-Shot & Contrastive Retriever`.
 * 100% deterministic zero-token example selection from a local workspace JSON
 * bank (or inline fallback list) supporting three Meta-Harness memory modes:
 * - `top_k` (default): backward-compatible label-agnostic TF-IDF top-K selection.
 * - `label_primed_contrastive`: Label Primer + 1-per-class Coverage Block +
 *   Query-Anchored Contrastive Pairs (`A.label !== B.label`).
 * - `confirm_challenge`: Draft Verification retrieval returning top-K_conf
 *   confirming examples (`label === draftLabel`) and top-K_chal challenging
 *   counter-examples (`label !== draftLabel`).
 */

import type { DocumentPayload, NodeDefinition } from '../types.ts'

/** Normalized few-shot example record supporting both legacy and class-labeled banks. */
interface FewShotExample {
  readonly id?: string
  readonly sha256?: string
  readonly title: string
  readonly input: string
  readonly output: string
  readonly label?: string
  readonly metadata?: Readonly<Record<string, unknown>>
  readonly tags?: readonly string[]
  readonly score?: number
}

interface TfidfVector {
  readonly weights: ReadonlyMap<string, number>
  readonly norm: number
}

interface ScoredExample {
  readonly index: number
  readonly example: FewShotExample
  readonly vector: TfidfVector
  readonly score: number
  readonly overlappingTerms: readonly string[]
}

/** One query-anchored contrastive boundary pair of examples with distinct labels. */
export interface ContrastivePairRecord {
  readonly labelA: string
  readonly labelB: string
  readonly querySimA: number
  readonly querySimB: number
  readonly pairSimAB: number
  readonly combinedScore: number
  readonly exampleA: {
    readonly id: string
    readonly title: string
    readonly label: string
    readonly input: string
    readonly output: string
  }
  readonly exampleB: {
    readonly id: string
    readonly title: string
    readonly label: string
    readonly input: string
    readonly output: string
  }
}

type RetrievalMode = 'top_k' | 'label_primed_contrastive' | 'confirm_challenge'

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

function readMode(params: Readonly<Record<string, unknown>>): RetrievalMode {
  const raw = readStr(params, 'mode', 'top_k').trim()
  if (raw === 'label_primed_contrastive' || raw === 'confirm_challenge') return raw
  return 'top_k'
}

const STOP_WORDS = new Set([
  'och', 'att', 'det', 'som', 'för', 'med', 'till', 'den', 'har', 'inte', 'var', 'jag', 'han', 'hon',
  'kan', 'ska', 'från', 'eller', 'men', 'ett', 'vid', 'om', 'på', 'av', 'är', 'vi', 'ni', 'de', 'dem',
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'was', 'were', 'not', 'but', 'you', 'our',
])

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFKC')
    .split(/[^a-z0-9åäöøæüéè]+/u)
    .filter(token => token.length >= 2 && !STOP_WORDS.has(token))
}

function termFrequency(tokens: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const token of tokens) {
    counts.set(token, (counts.get(token) ?? 0) + 1)
  }
  const len = Math.max(1, tokens.length)
  for (const [key, count] of counts) {
    counts.set(key, count / len)
  }
  return counts
}

function buildVector(tokens: readonly string[], idf: (term: string) => number): TfidfVector {
  const tf = termFrequency(tokens)
  const weights = new Map<string, number>()
  let normSq = 0
  for (const [term, freq] of tf) {
    const w = freq * idf(term)
    weights.set(term, w)
    normSq += w * w
  }
  return { weights, norm: Math.sqrt(normSq) }
}

function cosineSimilarity(a: TfidfVector, b: TfidfVector): { readonly score: number; readonly overlap: string[] } {
  if (a.norm === 0 || b.norm === 0) return { score: 0, overlap: [] }
  let dot = 0
  const overlap: string[] = []
  for (const [term, aWeight] of a.weights) {
    const bWeight = b.weights.get(term)
    if (bWeight !== undefined) {
      dot += aWeight * bWeight
      overlap.push(term)
    }
  }
  return {
    score: Number((dot / (a.norm * b.norm)).toFixed(4)),
    overlap,
  }
}

function normalizeLabel(label: string): string {
  return label.trim().toLowerCase()
}

const DRAFT_LABEL_KEYS = ['label', 'classification', 'documentType', 'category', 'securityClass', 'class', 'decision', 'route']

/** Cleanly extract a draft class label from a string, fenced JSON, or structured object. */
function extractDraftLabel(raw: unknown): string | undefined {
  if (raw === undefined || raw === null) return undefined
  if (isPlainRecord(raw)) {
    for (const key of DRAFT_LABEL_KEYS) {
      const val = raw[key]
      if (typeof val === 'string' && val.trim().length > 0) return val.trim()
      if (typeof val === 'number' || typeof val === 'boolean') return String(val)
    }
    return undefined
  }
  if (typeof raw !== 'string') return undefined
  const trimmed = raw.trim()
  if (trimmed.length === 0) return undefined

  // Check for fenced or raw JSON object.
  const fenced = /^```(?:json)?\s*([\s\S]*?)```$/iu.exec(trimmed)
  const candidate = fenced?.[1]?.trim() ?? trimmed
  if (candidate.startsWith('{')) {
    try {
      const parsed: unknown = JSON.parse(candidate)
      if (isPlainRecord(parsed)) {
        const extracted = extractDraftLabel(parsed)
        if (extracted !== undefined) return extracted
      }
    } catch {
      // Not valid JSON; fall through to plain-text extraction.
    }
  }

  // Plain text cleanup: first non-empty line, strip prefixes like "Klass:" / "Label:" and surrounding quotes.
  const firstLine = candidate.split(/\r?\n/u).map(l => l.trim()).find(Boolean) ?? ''
  const stripped = firstLine
    .replace(/^(?:[-*•]\s*)?(?:klass|label|classification|category|documentType|utkast|draft)\s*[:=-]\s*/iu, '')
    .replace(/^["'`[\]()]+|["'`[\]().,;:]+$/gu, '')
    .trim()
  return stripped.length > 0 ? stripped : undefined
}

function parseExamples(raw: unknown): FewShotExample[] {
  if (!Array.isArray(raw)) return []
  const result: FewShotExample[] = []
  for (const item of raw) {
    if (!isPlainRecord(item)) continue
    if (typeof item.input !== 'string' || typeof item.output !== 'string') continue
    const title = typeof item.title === 'string' && item.title.trim().length > 0
      ? item.title.trim()
      : typeof item.label === 'string' && item.label.trim().length > 0
        ? `[${item.label.trim()}] Example ${String(result.length + 1)}`
        : `Example ${String(result.length + 1)}`
    const tags = Array.isArray(item.tags) ? item.tags.filter((t): t is string => typeof t === 'string') : undefined
    const label = typeof item.label === 'string' && item.label.trim().length > 0 ? item.label.trim() : undefined
    const metadata = isPlainRecord(item.metadata) ? item.metadata : undefined
    result.push({
      ...(typeof item.id === 'string' ? { id: item.id } : {}),
      ...(typeof item.sha256 === 'string' ? { sha256: item.sha256 } : {}),
      title,
      input: item.input,
      output: item.output,
      ...(label !== undefined ? { label } : {}),
      ...(metadata !== undefined ? { metadata } : {}),
      ...(tags !== undefined ? { tags } : {}),
      ...(typeof item.score === 'number' ? { score: item.score } : {}),
    })
  }
  return result
}

const BUILTIN_MEETING_EXAMPLES: readonly FewShotExample[] = [
  {
    id: 'ex_innovation_workshop',
    title: 'Innovations- & strategimöte (Svenska)',
    tags: ['innovation', 'strategi', 'verksamhet', 'plattform'],
    input: 'Vi diskuterade hur innovationsplattformen ska stötta verksamheterna utan att äga allt själva. Beslut: flytta coachning ut i verksamheten och använda innovationsfonden som stimulans. Åtgärd: Martina utreder testmiljöer. Fråga: hur hanterar vi förvaltning efter pilot?',
    output: [
      '## Syfte & Kontext',
      '- Genomgång av innovationsplattformens roll som möjliggörare ute i verksamheterna snarare än centralt ägande.',
      '',
      '## Fattade beslut',
      '- Coachning och lärande ska flyttas närmare verksamheterna.',
      '- Innovationsfonden används som riktat stimulansmedel.',
      '',
      '## Åtgärdspunkter med ansvarig',
      '- Martina: Utreda testmiljöer för verksamheter och externa aktörer (tidsplan: framgår ej av underlaget).',
      '',
      '## Öppna frågor',
      '- Hur ska långsiktig förvaltning och drift organiseras efter avslutad pilot?',
    ].join('\n'),
  },
  {
    id: 'ex_tech_planning',
    title: 'Tekniskt planeringsmöte & AI-pilot (Svenska)',
    tags: ['ai', 'pilot', 'säkerhet', 'gdpr', 'modell', 'teknik'],
    input: 'Genomgång av AI-pilot för dokumentgranskning. Handläggare vill se källspårbarhet. Sara betonade att personuppgifter inte får lämna intern miljö. Beslut: starta med deterministiska kodkontroller innan utökad pilot. Erik levererar prototyp 18 dec.',
    output: [
      '## Syfte & Kontext',
      '- Planering av AI-stöd för dokumentgranskning med fokus på spårbarhet och informationssäkerhet.',
      '',
      '## Fattade beslut',
      '- Införa deterministiska kodkontroller innan pilotgruppen utökas.',
      '',
      '## Åtgärdspunkter med ansvarig',
      '- Erik: Leverera prototyp med spårbarhetsloggning senast 18 december.',
      '',
      '## Öppna frågor',
      '- Vilken lokal modell ska väljas som produktionsstandard?',
    ].join('\n'),
  },
]

function buildLabelPrimer(labels: readonly string[], countsByNorm: ReadonlyMap<string, number>): string {
  if (labels.length === 0) return ''
  const lines = [
    '[GILTIGA KLASSER]',
    ...labels.map((label) => {
      const count = countsByNorm.get(normalizeLabel(label)) ?? 0
      return count > 0 ? `- ${label} (${String(count)} exempel i banken)` : `- ${label}`
    }),
  ]
  return lines.join('\n')
}

function collectValidLabels(
  examples: readonly FewShotExample[],
  validLabelsRaw: string,
): { readonly labels: string[]; readonly countsByNorm: Map<string, number> } {
  const countsByNorm = new Map<string, number>()
  const canonicalByNorm = new Map<string, string>()

  for (const ex of examples) {
    if (ex.label === undefined) continue
    const norm = normalizeLabel(ex.label)
    if (!canonicalByNorm.has(norm)) canonicalByNorm.set(norm, ex.label)
    countsByNorm.set(norm, (countsByNorm.get(norm) ?? 0) + 1)
  }

  const explicit = validLabelsRaw
    .split(/[\n,;]+/u)
    .map(s => s.trim())
    .filter(Boolean)

  if (explicit.length > 0) {
    const seen = new Set<string>()
    const ordered: string[] = []
    for (const label of explicit) {
      const norm = normalizeLabel(label)
      if (seen.has(norm)) continue
      seen.add(norm)
      ordered.push(label)
    }
    return { labels: ordered, countsByNorm }
  }

  return { labels: [...canonicalByNorm.values()], countsByNorm }
}

/** Zero-token deterministic TF-IDF few-shot, contrastive, and confirm/challenge retriever node. */
export const tfidfRetrieverNode: NodeDefinition = {
  type: 'context.tfidf_retriever',
  category: 'Prompt & Context',
  title: 'Context: TF-IDF Few-Shot Retriever',
  description: 'Ranks few-shot examples via TF-IDF (0 tokens) in three modes: top_k (default), label_primed_contrastive (Label Primer + Coverage + Contrastive Pairs), or confirm_challenge (Draft Verification).',
  inputs: [
    {
      id: 'document',
      label: 'Document',
      type: 'DOCUMENT',
      description: 'Query document to match examples against.',
    },
    {
      id: 'text',
      label: 'Query Text',
      type: 'TEXT',
      description: 'Plain text query fallback.',
    },
    {
      id: 'draftLabel',
      label: 'Draft Label',
      type: 'ANY',
      description: 'Optional preliminary class label (string or JSON) used in confirm_challenge mode.',
    },
  ],
  outputs: [
    {
      id: 'examples',
      label: 'Few-Shot Block',
      type: 'TEXT',
      description: 'Formatted examples ready to wire into Prompt Builder (Extra Context / {{extra}}).',
    },
    {
      id: 'matches',
      label: 'Ranked Matches',
      type: 'JSON',
      description: 'Detailed TF-IDF similarity scores, labels, roles, and overlapping terms per example.',
    },
    {
      id: 'labelPrimer',
      label: 'Label Primer',
      type: 'TEXT',
      description: 'Overview list of all unique valid classes discovered in the bank (or validLabels widget).',
    },
    {
      id: 'contrastivePairs',
      label: 'Contrastive Pairs',
      type: 'JSON',
      description: 'Structured boundary pairs of similar texts that have different class labels.',
    },
  ],
  widgets: [
    {
      key: 'mode',
      label: 'Retrieval strategy',
      type: 'select',
      defaultValue: 'top_k',
      options: [
        { value: 'top_k', label: 'Top-K similarity (default)' },
        { value: 'label_primed_contrastive', label: 'Label-Primed + Contrastive Pairs (0 tokens)' },
        { value: 'confirm_challenge', label: 'Confirm / Challenge Draft Verification (0 tokens)' },
      ],
    },
    {
      key: 'examplesFile',
      label: 'Workspace examples JSON path',
      type: 'text',
      defaultValue: '.dsh-examples/meeting-examples.json',
      placeholder: '.dsh-examples/doc-classification-examples.json',
    },
    {
      key: 'topK',
      label: 'Top-K examples (top_k mode)',
      type: 'number',
      defaultValue: 2,
      min: 1,
      max: 10,
      step: 1,
    },
    {
      key: 'validLabels',
      label: 'Valid labels override (optional)',
      type: 'text',
      defaultValue: '',
      placeholder: 'Avtal, Faktura, Policy, Övrigt',
      description: 'Optional comma-separated class list for Label Primer (auto-detected from bank when blank).',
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
      key: 'draftLabelOverride',
      label: 'Draft label override (for testing confirm_challenge)',
      type: 'text',
      defaultValue: '',
      placeholder: 'Used only if Draft Label port is unconnected',
      advanced: true,
    },
    {
      key: 'minScore',
      label: 'Minimum TF-IDF cosine score (top_k)',
      type: 'number',
      defaultValue: 0.01,
      min: 0,
      max: 1,
      step: 0.01,
      advanced: true,
    },
    {
      key: 'maxCharsPerExample',
      label: 'Max chars per example',
      type: 'number',
      defaultValue: 1200,
      min: 100,
      max: 10000,
      step: 100,
      advanced: true,
    },
    {
      key: 'inlineExamplesJson',
      label: 'Inline fallback examples JSON (optional)',
      type: 'textarea',
      defaultValue: '',
      rows: 4,
      placeholder: '[{"title":"...","label":"Avtal","input":"...","output":"..."}]',
      advanced: true,
    },
  ],
  async execute(inputs, params, context) {
    const requestedMode = readMode(params)
    const doc = isDocumentPayload(inputs.document) ? inputs.document : undefined
    const queryText = doc?.text ?? (typeof inputs.text === 'string' ? inputs.text : '')
    const examplesFile = readStr(params, 'examplesFile', '').trim()
    const inlineRaw = readStr(params, 'inlineExamplesJson', '').trim()
    const validLabelsRaw = readStr(params, 'validLabels', '').trim()
    const topK = Math.max(1, Math.round(readNum(params, 'topK', 2)))
    const pairCount = Math.max(1, Math.round(readNum(params, 'pairCount', 2)))
    const confirmCount = Math.max(1, Math.round(readNum(params, 'confirmCount', 3)))
    const challengeCount = Math.max(1, Math.round(readNum(params, 'challengeCount', 3)))
    const minScore = readNum(params, 'minScore', 0.01)
    const maxChars = Math.max(100, Math.round(readNum(params, 'maxCharsPerExample', 1200)))
    const draftLabel = extractDraftLabel(inputs.draftLabel) ?? extractDraftLabel(readStr(params, 'draftLabelOverride', ''))

    const notes: string[] = []
    let examples: FewShotExample[] = []
    let sourceLabel = 'builtin'

    if (examplesFile.length > 0) {
      try {
        const loaded = await context.readWorkspaceFile(examplesFile)
        const parsed = parseExamples(JSON.parse(loaded.content))
        if (parsed.length > 0) {
          examples = parsed
          sourceLabel = examplesFile
          notes.push(`Loaded ${String(parsed.length)} example(s) from ${examplesFile}.`)
        }
      } catch {
        notes.push(`Workspace examples file "${examplesFile}" not found or unreadable; falling back.`)
      }
    }

    if (examples.length === 0 && inlineRaw.length > 0) {
      try {
        const parsed = parseExamples(JSON.parse(inlineRaw))
        if (parsed.length > 0) {
          examples = parsed
          sourceLabel = 'inline'
          notes.push(`Loaded ${String(parsed.length)} inline example(s).`)
        }
      } catch {
        notes.push('Inline examples JSON failed to parse; using built-in Swedish reference examples.')
      }
    }

    if (examples.length === 0) {
      examples = [...BUILTIN_MEETING_EXAMPLES]
      sourceLabel = 'builtin'
      notes.push(`Using ${String(examples.length)} built-in reference example(s).`)
    }

    const { labels: validLabels, countsByNorm } = collectValidLabels(examples, validLabelsRaw)
    const labelPrimer = buildLabelPrimer(validLabels, countsByNorm)
    const labeledExamplesCount = examples.filter(ex => ex.label !== undefined).length

    // Resolve effective mode with safe fallback to `top_k` when class metadata or draftLabel is absent.
    let effectiveMode: RetrievalMode = requestedMode
    if (requestedMode === 'label_primed_contrastive' && labeledExamplesCount === 0) {
      effectiveMode = 'top_k'
      notes.push('Requested mode "label_primed_contrastive" but example bank has no labeled examples; safely fell back to "top_k".')
    } else if (requestedMode === 'confirm_challenge') {
      if (draftLabel === undefined) {
        effectiveMode = 'top_k'
        notes.push('Requested mode "confirm_challenge" without a draftLabel; safely fell back to "top_k".')
      } else if (labeledExamplesCount === 0) {
        effectiveMode = 'top_k'
        notes.push('Requested mode "confirm_challenge" but example bank has no labeled examples; safely fell back to "top_k".')
      }
    }

    // Build TF-IDF vectors.
    // In `top_k`, index title + tags + input + output (exact legacy behavior).
    // In class-aware modes, index input + title + tags so document similarity is not distorted by output label text.
    const queryTokens = tokenize(queryText)
    const corpusTokens = [
      queryTokens,
      ...examples.map(ex => tokenize(
        effectiveMode === 'top_k'
          ? [ex.title, ...(ex.tags ?? []), ex.input, ex.output].join(' ')
          : [ex.title, ...(ex.tags ?? []), ex.input].join(' '),
      )),
    ]

    const docFreq = new Map<string, number>()
    for (const tokens of corpusTokens) {
      for (const unique of new Set(tokens)) {
        docFreq.set(unique, (docFreq.get(unique) ?? 0) + 1)
      }
    }
    const totalDocs = corpusTokens.length
    const idf = (term: string): number => Math.log((totalDocs + 1) / ((docFreq.get(term) ?? 0) + 1)) + 1

    const queryVec = buildVector(queryTokens, idf)
    const scored: ScoredExample[] = examples.map((example, index) => {
      const exTokens = corpusTokens[index + 1] ?? []
      const vector = buildVector(exTokens, idf)
      const sim = cosineSimilarity(queryVec, vector)
      return {
        index,
        example,
        vector,
        score: sim.score,
        overlappingTerms: sim.overlap.slice(0, 12),
      }
    })

    const clip = (str: string): string => (str.length <= maxChars ? str : `${str.slice(0, maxChars).trimEnd()}…`)

    // -----------------------------------------------------------------------
    // Mode 1: `top_k` (default, 100% backward compatible)
    // -----------------------------------------------------------------------
    if (effectiveMode === 'top_k') {
      const selected = scored
        .filter(item => item.score >= minScore)
        .sort((a, b) => b.score - a.score)
        .slice(0, topK)

      const formatted = selected.length === 0
        ? ''
        : selected
            .map((item, idx) => [
              `### Referensexempel ${String(idx + 1)}: ${item.example.title} (TF-IDF: ${String(item.score)})`,
              `Källutdrag:\n${clip(item.example.input)}`,
              `Önskat format:\n${clip(item.example.output)}`,
            ].join('\n\n'))
            .join('\n\n---\n\n')

      const matchesPayload = selected.map(item => ({
        id: item.example.id ?? item.example.title,
        title: item.example.title,
        ...(item.example.label !== undefined ? { label: item.example.label } : {}),
        score: item.score,
        overlappingTerms: item.overlappingTerms,
      }))

      return {
        status: 'success',
        outputs: {
          examples: formatted,
          matches: matchesPayload,
          labelPrimer,
          contrastivePairs: [],
        },
        trace: {
          inputs,
          parsedOutput: {
            mode: effectiveMode,
            requestedMode,
            source: sourceLabel,
            candidateCount: examples.length,
            selectedCount: selected.length,
            matches: matchesPayload,
          },
          notes,
          metrics: {
            tfidfMode: effectiveMode,
            tfidfSelectedCount: selected.length,
            tfidfTopScore: selected[0]?.score ?? 0,
          },
        },
      }
    }

    // -----------------------------------------------------------------------
    // Mode 2: `label_primed_contrastive` (Label Primer + Coverage + Pairs)
    // -----------------------------------------------------------------------
    if (effectiveMode === 'label_primed_contrastive') {
      const labeledScored = scored.filter(item => item.example.label !== undefined)
      const byQuerySimDesc = [...labeledScored].sort((a, b) => b.score - a.score)

      // 1. Coverage Block: 1 highest-scoring example per unique class label.
      const coverage: ScoredExample[] = []
      const labelOrder = validLabels.length > 0 ? validLabels : [...new Set(labeledScored.map(i => i.example.label ?? ''))].filter(Boolean)
      for (const targetLabel of labelOrder) {
        const normTarget = normalizeLabel(targetLabel)
        const best = byQuerySimDesc.find(item => item.example.label !== undefined && normalizeLabel(item.example.label) === normTarget)
        if (best !== undefined) coverage.push(best)
      }
      coverage.sort((a, b) => b.score - a.score)

      // 2. Query-Anchored Contrastive Pairs: pairs (A, B) with A.label !== B.label
      // that have high similarity to the query AND high similarity to each other.
      const candidatePool = byQuerySimDesc.slice(0, Math.min(byQuerySimDesc.length, Math.max(16, pairCount * 8)))
      interface RawPairCandidate {
        readonly anchor: ScoredExample
        readonly contrast: ScoredExample
        readonly pairSim: number
        readonly combined: number
      }
      const pairCandidates: RawPairCandidate[] = []
      for (let i = 0; i < candidatePool.length; i += 1) {
        const itemI = candidatePool[i]
        if (itemI === undefined || itemI.example.label === undefined) continue
        for (let j = i + 1; j < candidatePool.length; j += 1) {
          const itemJ = candidatePool[j]
          if (itemJ === undefined || itemJ.example.label === undefined) continue
          if (normalizeLabel(itemI.example.label) === normalizeLabel(itemJ.example.label)) continue

          const [anchor, contrast] = itemI.score >= itemJ.score ? [itemI, itemJ] : [itemJ, itemI]
          const pairSim = cosineSimilarity(anchor.vector, contrast.vector).score
          // Query-anchored contrastive score rewards both query proximity and mutual boundary similarity.
          const combined = Number((0.4 * anchor.score + 0.25 * contrast.score + 0.35 * pairSim).toFixed(4))
          pairCandidates.push({ anchor, contrast, pairSim, combined })
        }
      }

      pairCandidates.sort((a, b) => (b.combined - a.combined) || (b.pairSim - a.pairSim))

      const selectedPairs: ContrastivePairRecord[] = []
      const usedPairKeys = new Set<string>()
      const usedExampleIds = new Set<number>()

      // First pass: prefer diverse examples across contrastive pairs.
      for (const pass of ['diverse', 'any'] as const) {
        for (const cand of pairCandidates) {
          if (selectedPairs.length >= pairCount) break
          const pairKey = [cand.anchor.index, cand.contrast.index].sort((a, b) => a - b).join(':')
          if (usedPairKeys.has(pairKey)) continue
          if (pass === 'diverse' && (usedExampleIds.has(cand.anchor.index) || usedExampleIds.has(cand.contrast.index))) {
            continue
          }
          usedPairKeys.add(pairKey)
          usedExampleIds.add(cand.anchor.index)
          usedExampleIds.add(cand.contrast.index)
          selectedPairs.push({
            labelA: cand.anchor.example.label ?? '',
            labelB: cand.contrast.example.label ?? '',
            querySimA: cand.anchor.score,
            querySimB: cand.contrast.score,
            pairSimAB: cand.pairSim,
            combinedScore: cand.combined,
            exampleA: {
              id: cand.anchor.example.id ?? cand.anchor.example.title,
              title: cand.anchor.example.title,
              label: cand.anchor.example.label ?? '',
              input: clip(cand.anchor.example.input),
              output: clip(cand.anchor.example.output),
            },
            exampleB: {
              id: cand.contrast.example.id ?? cand.contrast.example.title,
              title: cand.contrast.example.title,
              label: cand.contrast.example.label ?? '',
              input: clip(cand.contrast.example.input),
              output: clip(cand.contrast.example.output),
            },
          })
        }
      }

      const sections: string[] = []
      if (labelPrimer.length > 0) {
        sections.push(labelPrimer)
      }

      const coverageLines = [
        '[REPRESENTATIVA EXEMPEL PER KLASS]',
        ...coverage.map(item => [
          `### Klass: ${item.example.label ?? 'Okänd'} — ${item.example.title} (TF-IDF: ${String(item.score)})`,
          `Källutdrag:\n${clip(item.example.input)}`,
          `Beslut / Output:\n${clip(item.example.output)}`,
        ].join('\n\n')),
      ]
      sections.push(coverageLines.join('\n\n'))

      if (selectedPairs.length > 0) {
        const pairBlocks = selectedPairs.map((pair, idx) => [
          `### Gränsfallspar ${String(idx + 1)}: ${pair.labelA} vs ${pair.labelB} (Query-likhet: ${String(pair.querySimA)} / ${String(pair.querySimB)} · Inbördes likhet: ${String(pair.pairSimAB)})`,
          `**Exempel A [${pair.labelA}] — ${pair.exampleA.title}**\nKällutdrag:\n${pair.exampleA.input}\nBeslut / Output:\n${pair.exampleA.output}`,
          `**Exempel B [${pair.labelB}] — ${pair.exampleB.title}**\nKällutdrag:\n${pair.exampleB.input}\nBeslut / Output:\n${pair.exampleB.output}`,
        ].join('\n\n'))
        sections.push(['[KONTRASTIVA GRÄNSFALL (LIKNANDE TEXT, OLIKA BESLUT)]', ...pairBlocks].join('\n\n'))
      }

      const formatted = sections.join('\n\n---\n\n')
      const matchesPayload = coverage.map(item => ({
        id: item.example.id ?? item.example.title,
        title: item.example.title,
        label: item.example.label,
        role: 'coverage',
        score: item.score,
        overlappingTerms: item.overlappingTerms,
      }))

      notes.push(
        `Label-Primed Contrastive retrieval: ${String(validLabels.length)} class(es), ${String(coverage.length)} coverage example(s), ${String(selectedPairs.length)} contrastive pair(s).`,
      )

      return {
        status: 'success',
        outputs: {
          examples: formatted,
          matches: matchesPayload,
          labelPrimer,
          contrastivePairs: selectedPairs,
        },
        trace: {
          inputs,
          parsedOutput: {
            mode: effectiveMode,
            source: sourceLabel,
            validLabels,
            coverageCount: coverage.length,
            contrastivePairCount: selectedPairs.length,
            matches: matchesPayload,
            contrastivePairs: selectedPairs,
          },
          notes,
          metrics: {
            tfidfMode: effectiveMode,
            tfidfClassCount: validLabels.length,
            tfidfCoverageCount: coverage.length,
            tfidfContrastivePairCount: selectedPairs.length,
            tfidfTopScore: coverage[0]?.score ?? 0,
          },
        },
      }
    }

    // -----------------------------------------------------------------------
    // Mode 3: `confirm_challenge` (Draft Verification: Confirmers + Challengers)
    // -----------------------------------------------------------------------
    const resolvedDraft = draftLabel ?? ''
    const normDraft = normalizeLabel(resolvedDraft)
    const labeledScored = scored.filter(item => item.example.label !== undefined)

    const confirmers = labeledScored
      .filter(item => item.example.label !== undefined && normalizeLabel(item.example.label) === normDraft)
      .sort((a, b) => b.score - a.score)
      .slice(0, confirmCount)

    const challengers = labeledScored
      .filter(item => item.example.label !== undefined && normalizeLabel(item.example.label) !== normDraft)
      .sort((a, b) => b.score - a.score)
      .slice(0, challengeCount)

    const formatGroup = (items: readonly ScoredExample[], emptyHint: string): string => {
      if (items.length === 0) return emptyHint
      return items
        .map((item, idx) => [
          `### ${String(idx + 1)}. [${item.example.label ?? 'Okänd'}] ${item.example.title} (TF-IDF: ${String(item.score)})`,
          `Källutdrag:\n${clip(item.example.input)}`,
          `Beslut / Output:\n${clip(item.example.output)}`,
        ].join('\n\n'))
        .join('\n\n')
    }

    const formatted = [
      `[PRELIMINÄRT UTKAST: ${resolvedDraft}]`,
      `Granska om dokumentet verkligen tillhör klassen "${resolvedDraft}" genom att väga bekräftande exempel mot de mest närliggande motexemplen nedan.`,
      '',
      `[TALAR FÖR ${resolvedDraft} (CONFIRMERS)]`,
      formatGroup(confirmers, `Inga bekräftande exempel hittades i banken för "${resolvedDraft}".`),
      '',
      '[UTMANANDE MOTEXEMPEL (CHALLENGERS)]',
      formatGroup(challengers, 'Inga utmanande motexempel från andra klasser hittades i banken.'),
    ].join('\n\n')

    const matchesPayload = [
      ...confirmers.map(item => ({
        id: item.example.id ?? item.example.title,
        title: item.example.title,
        label: item.example.label,
        role: 'confirmer' as const,
        score: item.score,
        overlappingTerms: item.overlappingTerms,
      })),
      ...challengers.map(item => ({
        id: item.example.id ?? item.example.title,
        title: item.example.title,
        label: item.example.label,
        role: 'challenger' as const,
        score: item.score,
        overlappingTerms: item.overlappingTerms,
      })),
    ]

    // Also expose contrastive pairs between the top confirmer and top challengers for inspection.
    const verifyPairs: ContrastivePairRecord[] = []
    const topConfirmer = confirmers[0]
    if (topConfirmer !== undefined) {
      for (const chal of challengers.slice(0, pairCount)) {
        const pairSim = cosineSimilarity(topConfirmer.vector, chal.vector).score
        verifyPairs.push({
          labelA: topConfirmer.example.label ?? resolvedDraft,
          labelB: chal.example.label ?? '',
          querySimA: topConfirmer.score,
          querySimB: chal.score,
          pairSimAB: pairSim,
          combinedScore: Number((0.4 * topConfirmer.score + 0.3 * chal.score + 0.3 * pairSim).toFixed(4)),
          exampleA: {
            id: topConfirmer.example.id ?? topConfirmer.example.title,
            title: topConfirmer.example.title,
            label: topConfirmer.example.label ?? resolvedDraft,
            input: clip(topConfirmer.example.input),
            output: clip(topConfirmer.example.output),
          },
          exampleB: {
            id: chal.example.id ?? chal.example.title,
            title: chal.example.title,
            label: chal.example.label ?? '',
            input: clip(chal.example.input),
            output: clip(chal.example.output),
          },
        })
      }
    }

    notes.push(
      `Confirm/Challenge retrieval for draftLabel="${resolvedDraft}": ${String(confirmers.length)} confirmer(s), ${String(challengers.length)} challenger(s).`,
    )

    return {
      status: 'success',
      outputs: {
        examples: formatted,
        matches: matchesPayload,
        labelPrimer,
        contrastivePairs: verifyPairs,
      },
      trace: {
        inputs,
        parsedOutput: {
          mode: effectiveMode,
          source: sourceLabel,
          draftLabel: resolvedDraft,
          confirmerCount: confirmers.length,
          challengerCount: challengers.length,
          matches: matchesPayload,
        },
        notes,
        metrics: {
          tfidfMode: effectiveMode,
          tfidfDraftLabel: resolvedDraft,
          tfidfConfirmerCount: confirmers.length,
          tfidfChallengerCount: challengers.length,
          tfidfTopConfirmerScore: confirmers[0]?.score ?? 0,
          tfidfTopChallengerScore: challengers[0]?.score ?? 0,
        },
      },
    }
  },
}
