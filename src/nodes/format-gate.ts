/**
 * Node 4 — `Gate: Deterministic Format & Source Check`.
 * 100% deterministic code gate (zero LLM tokens):
 * - Repairs wrapped or unclosed markdown/JSON code fences when enabled.
 * - Verifies all required headings (or JSON keys) are present in the output.
 * - Runs a source sanity check (non-empty, minimum length, optional required keywords).
 * - Routes data strictly through `pass` when valid, or through `fail` with a
 *   structured validation report when any check fails.
 */

import type { DocumentPayload, NodeDefinition, PromptPayload, ValidationReport } from '../types.ts'

function readString(params: Readonly<Record<string, unknown>>, key: string, fallback: string): string {
  const value = params[key]
  return typeof value === 'string' ? value : fallback
}

function readBoolean(params: Readonly<Record<string, unknown>>, key: string, fallback: boolean): boolean {
  const value = params[key]
  return typeof value === 'boolean' ? value : fallback
}

function readNumber(params: Readonly<Record<string, unknown>>, key: string, fallback: number): number {
  const value = params[key]
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return fallback
}

function parseList(raw: string): string[] {
  return raw
    .split(/[\n,;]+/u)
    .map(item => item.trim())
    .filter(item => item.length > 0)
}

function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[*_`#:]/gu, '')
    .replace(/\s+/gu, ' ')
    .trim()
}

function isPromptPayload(value: unknown): value is PromptPayload {
  return typeof value === 'object' && value !== null && 'requiredSections' in value && Array.isArray(value.requiredSections)
}

function isDocumentPayload(value: unknown): value is DocumentPayload {
  return typeof value === 'object' && value !== null && 'text' in value && typeof value.text === 'string'
}

/**
 * Repair common markdown/JSON code-fence wrapping defects deterministically.
 */
function repairMarkdownOrJsonFences(raw: string): { content: string; repaired: boolean; notes: string[] } {
  let content = raw.replace(/\r\n/gu, '\n').trim()
  let repaired = false
  const notes: string[] = []

  // Strip an outer ```markdown / ```md / ```json wrapper when the whole output was fenced.
  const fullFence = /^```(?:markdown|md|json)?\s*\n([\s\S]*?)\n```\s*$/iu.exec(content)
  if (fullFence?.[1] !== undefined) {
    content = fullFence[1].trim()
    repaired = true
    notes.push('Unwrapped redundant outer code fence.')
  } else if (/^```(?:markdown|md|json)?\s*\n/iu.test(content) && !/\n```\s*$/u.test(content)) {
    // Unclosed opening fence at start of output.
    content = content.replace(/^```(?:markdown|md|json)?\s*\n/iu, '').trim()
    repaired = true
    notes.push('Removed unclosed leading code fence.')
  }

  // Balance any remaining odd number of ``` fence markers.
  const fenceMatches = content.match(/^```/gmu)
  if (fenceMatches !== null && fenceMatches.length % 2 === 1) {
    content = `${content}\n\`\`\``
    repaired = true
    notes.push('Closed unbalanced trailing code fence.')
  }

  // Normalize missing space after markdown heading hashes (e.g. "##Beslut" -> "## Beslut").
  const normalizedHeadings = content.replace(/^(#{1,6})([^\s#])/gmu, '$1 $2')
  if (normalizedHeadings !== content) {
    content = normalizedHeadings
    repaired = true
    notes.push('Normalized spacing after Markdown heading markers.')
  }

  return { content, repaired, notes }
}

/**
 * Check whether a required heading spec (supporting `|` aliases, e.g.
 * `Syfte & Kontext | Syfte & Kontent`) matches any heading or top-level JSON key.
 */
function matchHeadingSpec(content: string, spec: string): { matched: boolean; matchedAlias?: string } {
  const aliases = spec.split('|').map(item => item.trim()).filter(item => item.length > 0)
  if (aliases.length === 0) return { matched: true }
  for (const alias of aliases) {
    if (hasRequiredHeadingOrKey(content, alias)) {
      return { matched: true, matchedAlias: alias }
    }
  }
  return { matched: false }
}
function hasRequiredHeadingOrKey(content: string, heading: string): boolean {
  const target = normalizeForMatch(heading)
  if (target.length === 0) return true

  // Check JSON top-level keys if content parses as a JSON object.
  try {
    const parsed: unknown = JSON.parse(content)
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      const keys = Object.keys(parsed).map(normalizeForMatch)
      if (keys.some(key => key === target || key.includes(target))) return true
    }
  } catch {
    // Not JSON — check Markdown headings and bold section headers below.
  }

  const lines = content.split('\n')
  for (const line of lines) {
    const trimmed = line.trim()
    const isHeadingLine = /^#{1,6}\s+/u.test(trimmed) || /^\*\*[^*]+\*\*:?$/u.test(trimmed) || /^[A-ZÅÄÖ][^:\n]{1,60}:$/u.test(trimmed)
    if (!isHeadingLine) continue
    const normalized = normalizeForMatch(trimmed)
    if (normalized === target || normalized.includes(target)) return true
  }
  return false
}

/** Zero-token deterministic validation and fence-repair gate node. */
export const formatSourceGateNode: NodeDefinition = {
  type: 'gate.format_source_check',
  category: 'Gates & Code',
  title: 'Gate: Deterministic Format & Source Check',
  description: 'Zero-token deterministic code gate that repairs broken fences, checks required headings/fields and keywords, and routes to pass or fail.',
  inputs: [
    {
      id: 'content',
      label: 'Content',
      type: 'TEXT',
      required: true,
      description: 'Model output text to repair and validate.',
    },
    {
      id: 'source',
      label: 'Source Doc',
      type: 'DOCUMENT',
      description: 'Optional original source document for sanity cross-checks.',
    },
    {
      id: 'prompt',
      label: 'Prompt Spec',
      type: 'PROMPT',
      description: 'Optional upstream Prompt Builder payload to inherit required sections from.',
    },
  ],
  outputs: [
    {
      id: 'pass',
      label: 'Pass',
      type: 'TEXT',
      description: 'Emitted ONLY when all deterministic checks pass (cleaned output).',
    },
    {
      id: 'fail',
      label: 'Fail',
      type: 'VALIDATION',
      description: 'Emitted ONLY when validation fails (structured error report).',
    },
    {
      id: 'report',
      label: 'Report',
      type: 'VALIDATION',
      description: 'Always emitted structured validation report for logging or auditing.',
    },
  ],
  widgets: [
    {
      key: 'requiredHeadings',
      label: 'Required headings / keys (use | for aliases)',
      type: 'textarea',
      defaultValue: '',
      rows: 4,
      placeholder: 'One heading per line (e.g. Syfte & Kontext | Syfte & Kontent)',
    },
    {
      key: 'requiredKeywords',
      label: 'Required keywords (optional)',
      type: 'text',
      defaultValue: '',
      placeholder: 'Comma-separated keywords that must appear in output',
    },
    {
      key: 'minLength',
      label: 'Minimum characters',
      type: 'number',
      defaultValue: 40,
      min: 0,
      max: 10000,
      step: 10,
      advanced: true,
    },
    {
      key: 'autoRepairFences',
      label: 'Auto-repair broken markdown/JSON fences',
      type: 'boolean',
      defaultValue: true,
      advanced: true,
    },
    {
      key: 'requireNonEmpty',
      label: 'Require non-empty output',
      type: 'boolean',
      defaultValue: true,
      advanced: true,
    },
    {
      key: 'failureMode',
      label: 'On check mismatch',
      type: 'select',
      defaultValue: 'fail',
      advanced: true,
      options: [
        { value: 'fail', label: 'Hard fail (route to fail port)' },
        { value: 'warn', label: 'Warn only (pass with warnings)' },
      ],
    },
  ],
  async execute(inputs, params) {
    const rawContent = typeof inputs.content === 'string'
      ? inputs.content
      : inputs.content === undefined
        ? ''
        : JSON.stringify(inputs.content, null, 2)

    const autoRepair = readBoolean(params, 'autoRepairFences', true)
    const requireNonEmpty = readBoolean(params, 'requireNonEmpty', true)
    const minLength = readNumber(params, 'minLength', 40)
    const warnOnly = readString(params, 'failureMode', 'fail') === 'warn'

    const repairResult = autoRepair
      ? repairMarkdownOrJsonFences(rawContent)
      : { content: rawContent.trim(), repaired: false, notes: [] }

    const cleaned = repairResult.content
    const explicitHeadings = parseList(readString(params, 'requiredHeadings', ''))
    const inheritedHeadings = isPromptPayload(inputs.prompt) ? [...inputs.prompt.requiredSections] : []
    const checkedHeadings = explicitHeadings.length > 0 ? explicitHeadings : inheritedHeadings
    const checkedKeywords = parseList(readString(params, 'requiredKeywords', ''))

    const errors: string[] = []
    const warnings: string[] = []
    const missingHeadings: string[] = []
    const missingKeywords: string[] = []

    if (requireNonEmpty && cleaned.length === 0) {
      errors.push('Output is empty.')
    } else if (cleaned.length < minLength) {
      errors.push(`Output length (${String(cleaned.length)} chars) is shorter than minimum (${String(minLength)} chars).`)
    }

    for (const heading of checkedHeadings) {
      const result = matchHeadingSpec(cleaned, heading)
      if (!result.matched) {
        missingHeadings.push(heading)
      }
    }
    if (missingHeadings.length > 0) {
      errors.push(`Missing required section(s): ${missingHeadings.join(', ')}`)
    }

    const lowered = cleaned.toLowerCase()
    for (const keyword of checkedKeywords) {
      if (!lowered.includes(keyword.toLowerCase())) {
        missingKeywords.push(keyword)
      }
    }
    if (missingKeywords.length > 0) {
      errors.push(`Missing required keyword(s): ${missingKeywords.join(', ')}`)
    }

    if (isDocumentPayload(inputs.source) && inputs.source.wordCount > 0 && cleaned.length > inputs.source.charCount * 4) {
      warnings.push('Summary is unusually long compared to the original source document (>4x source length).')
    }

    const strictPassed = errors.length === 0
    const passed = strictPassed || warnOnly
    const effectiveWarnings = !strictPassed && warnOnly ? [...warnings, ...errors.map(err => `[Warn-only] ${err}`)] : warnings
    const effectiveErrors = warnOnly ? [] : errors

    const report: ValidationReport = {
      passed,
      repaired: repairResult.repaired,
      repairNotes: repairResult.notes,
      checkedHeadings,
      missingHeadings,
      checkedKeywords,
      missingKeywords,
      errors: effectiveErrors,
      warnings: effectiveWarnings,
      content: cleaned,
    }

    return {
      status: passed ? 'success' : 'fail',
      outputs: passed
        ? { pass: cleaned, report }
        : { fail: report, report },
      trace: {
        inputs,
        parsedOutput: report,
        validationErrors: effectiveErrors,
        notes: [
          ...repairResult.notes,
          ...effectiveWarnings,
          passed
            ? `Deterministic gate PASSED (${String(checkedHeadings.length)} headings, ${String(checkedKeywords.length)} keywords checked${warnOnly && !strictPassed ? ', warn-only mode' : ''}).`
            : `Deterministic gate FAILED with ${String(effectiveErrors.length)} error(s).`,
        ],
      },
    }
  },
}
