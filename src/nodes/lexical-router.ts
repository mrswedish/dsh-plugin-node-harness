/**
 * Meta-Harness Node A2 — `Router: Deterministic Lexical & Regex Router`.
 * 100% code-based zero-token routing across up to three named keyword/regex
 * rules plus a fallback port. Only the winning output port fires downstream,
 * so inactive branches stay cleanly skipped at zero LLM cost.
 */

import type { DocumentPayload, NodeDefinition } from '../types.ts'

function isDocumentPayload(value: unknown): value is DocumentPayload {
  return typeof value === 'object' && value !== null && 'text' in value && typeof value.text === 'string'
}

function readStr(params: Readonly<Record<string, unknown>>, key: string, fallback: string): string {
  const value = params[key]
  return typeof value === 'string' ? value : fallback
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

interface RouteScore {
  readonly port: 'route_a' | 'route_b' | 'route_c'
  readonly label: string
  readonly hits: number
  readonly matchedRules: readonly string[]
}

function evaluateRoute(
  text: string,
  port: 'route_a' | 'route_b' | 'route_c',
  label: string,
  rawRules: string,
  caseSensitive: boolean,
): RouteScore {
  const rules = rawRules
    .split(/[\n,;]+/u)
    .map(item => item.trim())
    .filter(item => item.length > 0)

  const haystack = caseSensitive ? text : text.toLowerCase()
  const matchedRules: string[] = []
  let hits = 0

  for (const rule of rules) {
    const regexMatch = /^\/(.+)\/([gimsuy]*)$/u.exec(rule)
    if (regexMatch?.[1] !== undefined) {
      try {
        const flags = regexMatch[2] ?? (caseSensitive ? 'gu' : 'giu')
        const effectiveFlags = flags.includes('g') ? flags : `${flags}g`
        const re = new RegExp(regexMatch[1], effectiveFlags)
        const found = text.match(re)
        if (found !== null && found.length > 0) {
          hits += found.length
          matchedRules.push(`${rule} (${String(found.length)})`)
        }
      } catch {
        // Ignore malformed user regex rather than crashing the workflow.
      }
      continue
    }

    const needle = caseSensitive ? rule : rule.toLowerCase()
    let count = 0
    let offset = 0
    while (needle.length > 0) {
      const idx = haystack.indexOf(needle, offset)
      if (idx === -1) break
      count += 1
      offset = idx + needle.length
    }
    if (count > 0) {
      hits += count
      matchedRules.push(`${rule} (${String(count)})`)
    }
  }

  return { port, label, hits, matchedRules }
}

/** Deterministic zero-token keyword & regex router activating only the winning branch. */
export const lexicalRouterNode: NodeDefinition = {
  type: 'router.lexical',
  category: 'Routing & Flow',
  title: 'Router: Lexical & Regex',
  description: 'Zero-token deterministic classifier that scores keyword/regex rules and activates only the matching branch (route_a, route_b, route_c, or fallback).',
  inputs: [
    {
      id: 'document',
      label: 'Document',
      type: 'DOCUMENT',
      description: 'Document to inspect and route.',
    },
    {
      id: 'text',
      label: 'Text',
      type: 'TEXT',
      description: 'Plain text fallback when Document is unconnected.',
    },
  ],
  outputs: [
    { id: 'route_a', label: 'Route A', type: 'DOCUMENT', description: 'Activated when Route A wins.' },
    { id: 'route_b', label: 'Route B', type: 'DOCUMENT', description: 'Activated when Route B wins.' },
    { id: 'route_c', label: 'Route C', type: 'DOCUMENT', description: 'Activated when Route C wins.' },
    { id: 'fallback', label: 'Fallback', type: 'DOCUMENT', description: 'Activated when no route meets minMatchCount.' },
    { id: 'decision', label: 'Decision', type: 'JSON', description: 'Always emitted routing breakdown with rule hit counts.' },
  ],
  widgets: [
    {
      key: 'routeALabel',
      label: 'Route A label',
      type: 'text',
      defaultValue: 'Möte / Protokoll',
    },
    {
      key: 'routeAKeywords',
      label: 'Route A keywords / /regex/',
      type: 'text',
      defaultValue: 'möte, beslut, deltagare, åtgärd, protokoll, agenda',
      placeholder: 'Comma-separated keywords or /regex/',
    },
    {
      key: 'routeBLabel',
      label: 'Route B label',
      type: 'text',
      defaultValue: 'Avtal / Policy / Juridik',
    },
    {
      key: 'routeBKeywords',
      label: 'Route B keywords / /regex/',
      type: 'text',
      defaultValue: 'avtal, paragraf, gdpr, personuppgift, policy, upphandling, sekretess',
      placeholder: 'Comma-separated keywords or /regex/',
    },
    {
      key: 'routeCLabel',
      label: 'Route C label',
      type: 'text',
      defaultValue: 'Kundärende / Incident',
      advanced: true,
    },
    {
      key: 'routeCKeywords',
      label: 'Route C keywords / /regex/',
      type: 'text',
      defaultValue: 'felanmälan, incident, bugg, kundärende, support, driftsstörning',
      advanced: true,
    },
    {
      key: 'minMatchCount',
      label: 'Minimum keyword hits to match',
      type: 'number',
      defaultValue: 1,
      min: 1,
      max: 50,
      step: 1,
      advanced: true,
    },
    {
      key: 'caseSensitive',
      label: 'Case-sensitive matching',
      type: 'boolean',
      defaultValue: false,
      advanced: true,
    },
  ],
  async execute(inputs, params) {
    const incomingDoc = isDocumentPayload(inputs.document) ? inputs.document : undefined
    const text = incomingDoc?.text ?? (typeof inputs.text === 'string' ? inputs.text : '')
    const payload: DocumentPayload = incomingDoc ?? {
      text,
      wordCount: text.trim().length === 0 ? 0 : text.trim().split(/\s+/u).length,
      charCount: text.length,
      lineCount: text.length === 0 ? 0 : text.split(/\r?\n/u).length,
      sourceMode: 'inline',
      sourceFile: null,
      timestamp: new Date().toISOString(),
    }

    const caseSensitive = readBool(params, 'caseSensitive', false)
    const minHits = readNum(params, 'minMatchCount', 1)

    const scores: RouteScore[] = [
      evaluateRoute(text, 'route_a', readStr(params, 'routeALabel', 'Route A'), readStr(params, 'routeAKeywords', ''), caseSensitive),
      evaluateRoute(text, 'route_b', readStr(params, 'routeBLabel', 'Route B'), readStr(params, 'routeBKeywords', ''), caseSensitive),
      evaluateRoute(text, 'route_c', readStr(params, 'routeCLabel', 'Route C'), readStr(params, 'routeCKeywords', ''), caseSensitive),
    ]

    const ranked = [...scores].sort((a, b) => b.hits - a.hits)
    const best = ranked[0]
    const selectedPort: 'route_a' | 'route_b' | 'route_c' | 'fallback' =
      best !== undefined && best.hits >= minHits ? best.port : 'fallback'
    const selectedLabel = selectedPort === 'fallback' ? 'Fallback' : (best?.label ?? selectedPort)

    const decision = {
      selectedPort,
      selectedLabel,
      minHits,
      scores,
    }

    return {
      status: 'success',
      outputs: {
        [selectedPort]: payload,
        decision,
      },
      trace: {
        inputs,
        parsedOutput: decision,
        notes: [
          `Routed to "${selectedPort}" (${selectedLabel}) with ${String(best?.hits ?? 0)} hit(s).`,
        ],
        metrics: {
          routedBranch: selectedPort,
          routedLabel: selectedLabel,
          routerTopHits: best?.hits ?? 0,
        },
      },
    }
  },
}
