/**
 * Meta-Harness Node B1 — `Gate: JSON Schema / Landing Gate`.
 * 100% deterministic zero-token JSON extraction, syntax repair, and schema
 * validation gate. Guarantees downstream consumers receive a strictly
 * validated object on `pass` or a structured error report on `fail`.
 */

import type { NodeDefinition, ValidationReport } from '../types.ts'

interface SimplePropertySchema {
  readonly type?: 'string' | 'number' | 'boolean' | 'array' | 'object'
  readonly enum?: readonly unknown[]
  readonly minItems?: number
  readonly minLength?: number
}

interface SimpleObjectSchema {
  readonly required?: readonly string[]
  readonly properties?: Readonly<Record<string, SimplePropertySchema>>
}

function readStr(params: Readonly<Record<string, unknown>>, key: string, fallback: string): string {
  const value = params[key]
  return typeof value === 'string' ? value : fallback
}

function readBool(params: Readonly<Record<string, unknown>>, key: string, fallback: boolean): boolean {
  const value = params[key]
  return typeof value === 'boolean' ? value : fallback
}

function extractCandidateJson(raw: string, extractFromMarkdown: boolean): { candidate: string; notes: string[] } {
  const notes: string[] = []
  let text = raw.trim()

  if (extractFromMarkdown) {
    const fenced = /```(?:json)?\s*\n([\s\S]*?)\n```/iu.exec(text)
    if (fenced?.[1] !== undefined) {
      text = fenced[1].trim()
      notes.push('Extracted JSON payload from fenced Markdown block.')
      return { candidate: text, notes }
    }
    // Extract first balanced-looking {...} or [...] block if prose surrounds the JSON.
    const firstObj = text.indexOf('{')
    const lastObj = text.lastIndexOf('}')
    if (firstObj !== -1 && lastObj > firstObj && (firstObj > 0 || lastObj < text.length - 1)) {
      text = text.slice(firstObj, lastObj + 1)
      notes.push('Extracted JSON object from surrounding prose.')
    }
  }
  return { candidate: text, notes }
}

function repairJsonSyntax(candidate: string): { text: string; repaired: boolean; notes: string[] } {
  const notes: string[] = []
  let text = candidate
  let repaired = false

  const withoutTrailingCommas = text.replace(/,\s*([}\]])/gu, '$1')
  if (withoutTrailingCommas !== text) {
    text = withoutTrailingCommas
    repaired = true
    notes.push('Removed trailing comma(s) in JSON.')
  }

  return { text, repaired, notes }
}

function matchesType(value: unknown, expected: SimplePropertySchema['type']): boolean {
  if (expected === undefined) return true
  if (expected === 'array') return Array.isArray(value)
  if (expected === 'object') return typeof value === 'object' && value !== null && !Array.isArray(value)
  return typeof value === expected
}

const DEFAULT_SCHEMA_JSON = JSON.stringify({
  required: ['category', 'summary', 'priority', 'action_items'],
  properties: {
    category: { type: 'string', enum: ['meeting', 'policy', 'support', 'other'] },
    summary: { type: 'string', minLength: 10 },
    priority: { type: 'string', enum: ['low', 'medium', 'high'] },
    action_items: { type: 'array' },
  },
}, null, 2)

/** Zero-token deterministic JSON extraction and schema validation gate. */
export const schemaLandingGateNode: NodeDefinition = {
  type: 'gate.schema_landing',
  category: 'Gates & Code',
  title: 'Gate: JSON Schema / Landing',
  description: 'Zero-token JSON extractor, syntax repairer, and schema validator. Routes valid structured objects to pass and malformed payloads to fail.',
  inputs: [
    {
      id: 'content',
      label: 'Raw Text',
      type: 'TEXT',
      description: 'Raw model text containing JSON (may include Markdown fences or surrounding prose).',
    },
    {
      id: 'json',
      label: 'JSON Input',
      type: 'JSON',
      description: 'Pre-parsed JSON object if already available.',
    },
  ],
  outputs: [
    { id: 'pass', label: 'Pass (JSON)', type: 'JSON', description: 'Validated and optionally normalized JSON object.' },
    { id: 'passText', label: 'Pass (Text)', type: 'TEXT', description: 'Pretty-printed JSON string when passed.' },
    { id: 'fail', label: 'Fail', type: 'VALIDATION', description: 'Structured validation error report when schema checks fail.' },
    { id: 'report', label: 'Report', type: 'VALIDATION', description: 'Always emitted validation report.' },
    { id: 'metrics', label: 'Metrics', type: 'METRICS', description: 'Schema validation metrics for Meta-Harness evaluation.' },
  ],
  widgets: [
    {
      key: 'schemaSpec',
      label: 'JSON schema contract',
      type: 'textarea',
      defaultValue: DEFAULT_SCHEMA_JSON,
      rows: 7,
      placeholder: '{"required":["..."],"properties":{"field":{"type":"string"}}}',
    },
    {
      key: 'extractFromMarkdown',
      label: 'Extract JSON from Markdown fences / prose',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'repairTrailingCommas',
      label: 'Repair trailing commas',
      type: 'boolean',
      defaultValue: true,
      advanced: true,
    },
    {
      key: 'stripUnknownFields',
      label: 'Strip undeclared fields not in properties',
      type: 'boolean',
      defaultValue: false,
      advanced: true,
    },
    {
      key: 'failureMode',
      label: 'On schema violation',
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
    const extractFromMarkdown = readBool(params, 'extractFromMarkdown', true)
    const repairTrailing = readBool(params, 'repairTrailingCommas', true)
    const stripUnknown = readBool(params, 'stripUnknownFields', false)
    const warnOnly = readStr(params, 'failureMode', 'fail') === 'warn'
    const schemaText = readStr(params, 'schemaSpec', DEFAULT_SCHEMA_JSON).trim()

    const errors: string[] = []
    const warnings: string[] = []
    const repairNotes: string[] = []
    let repaired = false

    let schema: SimpleObjectSchema = {}
    if (schemaText.length > 0) {
      try {
        schema = JSON.parse(schemaText) as SimpleObjectSchema
      } catch (error: unknown) {
        errors.push(`Invalid schemaSpec JSON: ${error instanceof Error ? error.message : String(error)}`)
      }
    }

    let parsedValue: unknown
    let rawSource = ''
    if (typeof inputs.content === 'string' && inputs.content.trim().length > 0) {
      rawSource = inputs.content
      const extracted = extractCandidateJson(rawSource, extractFromMarkdown)
      if (extracted.notes.length > 0) {
        repaired = true
        repairNotes.push(...extracted.notes)
      }
      const syntax = repairTrailing
        ? repairJsonSyntax(extracted.candidate)
        : { text: extracted.candidate, repaired: false, notes: [] }
      if (syntax.repaired) {
        repaired = true
        repairNotes.push(...syntax.notes)
      }
      try {
        parsedValue = JSON.parse(syntax.text)
      } catch (error: unknown) {
        errors.push(`JSON parse failed: ${error instanceof Error ? error.message : String(error)}`)
      }
    } else if (inputs.json !== undefined) {
      parsedValue = inputs.json
      rawSource = JSON.stringify(inputs.json, null, 2)
    } else {
      errors.push('No JSON or text content received.')
    }

    const checkedFields: string[] = []
    const missingFields: string[] = []
    let normalizedValue = parsedValue

    if (errors.length === 0) {
      if (typeof parsedValue !== 'object' || parsedValue === null || Array.isArray(parsedValue)) {
        errors.push('Expected a top-level JSON object.')
      } else {
        const record = parsedValue as Record<string, unknown>
        for (const reqKey of schema.required ?? []) {
          checkedFields.push(reqKey)
          const val = record[reqKey]
          if (val === undefined || val === null || (typeof val === 'string' && val.trim().length === 0)) {
            missingFields.push(reqKey)
          }
        }
        if (missingFields.length > 0) {
          errors.push(`Missing required JSON field(s): ${missingFields.join(', ')}`)
        }

        const props = schema.properties ?? {}
        for (const [propName, propRule] of Object.entries(props)) {
          const val = record[propName]
          if (val === undefined || val === null) continue
          if (!matchesType(val, propRule.type)) {
            errors.push(`Field "${propName}" expected type "${String(propRule.type)}", got "${Array.isArray(val) ? 'array' : typeof val}".`)
          }
          if (propRule.enum !== undefined && !propRule.enum.includes(val)) {
            errors.push(`Field "${propName}" value ${JSON.stringify(val)} is not in allowed enum [${propRule.enum.map(v => JSON.stringify(v)).join(', ')}].`)
          }
          if (propRule.minItems !== undefined && Array.isArray(val) && val.length < propRule.minItems) {
            errors.push(`Field "${propName}" requires at least ${String(propRule.minItems)} item(s).`)
          }
          if (propRule.minLength !== undefined && typeof val === 'string' && val.trim().length < propRule.minLength) {
            errors.push(`Field "${propName}" must be at least ${String(propRule.minLength)} characters.`)
          }
        }

        if (stripUnknown && Object.keys(props).length > 0) {
          const allowed = new Set([...Object.keys(props), ...(schema.required ?? [])])
          const cleanedObj: Record<string, unknown> = {}
          for (const [key, val] of Object.entries(record)) {
            if (allowed.has(key)) cleanedObj[key] = val
            else repairNotes.push(`Stripped undeclared field "${key}".`)
          }
          normalizedValue = cleanedObj
        }
      }
    }

    const strictPassed = errors.length === 0
    const passed = strictPassed || warnOnly
    const effectiveErrors = warnOnly ? [] : errors
    const effectiveWarnings = !strictPassed && warnOnly ? [...warnings, ...errors.map(err => `[Warn-only] ${err}`)] : warnings
    const prettyText = normalizedValue !== undefined ? JSON.stringify(normalizedValue, null, 2) : rawSource

    const report: ValidationReport = {
      passed,
      repaired,
      repairNotes,
      checkedHeadings: checkedFields,
      missingHeadings: missingFields,
      checkedKeywords: [],
      missingKeywords: [],
      errors: effectiveErrors,
      warnings: effectiveWarnings,
      content: prettyText,
      schemaData: normalizedValue,
    }

    const metrics = {
      schemaPassed: strictPassed,
      schemaRepaired: repaired,
      schemaErrorCount: errors.length,
    }

    return {
      status: passed ? 'success' : 'fail',
      outputs: passed
        ? { pass: normalizedValue ?? {}, passText: prettyText, report, metrics }
        : { fail: report, report, metrics },
      trace: {
        inputs,
        parsedOutput: report,
        validationErrors: effectiveErrors,
        notes: [
          ...repairNotes,
          ...effectiveWarnings,
          passed ? 'Schema Landing Gate PASSED.' : `Schema Landing Gate FAILED with ${String(effectiveErrors.length)} error(s).`,
        ],
        metrics,
      },
    }
  },
}
