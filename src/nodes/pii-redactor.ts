/**
 * Zero-Token Compliance Node — `Gate: PII Redactor & Restorer`.
 * Deterministically masks Swedish `personnummer` / `samordningsnummer`,
 * email addresses, phone numbers, IBAN / Bankgiro / PlusGiro / bank accounts,
 * and optional custom regex rules BEFORE text ever leaves the local machine
 * to a cloud LLM — and optionally restores exact original values locally on
 * a downstream `mode: "restore"` node using the emitted `redactionMap`.
 */

import type { DocumentPayload, NodeDefinition, ValidationReport } from '../types.ts'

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

function readBool(params: Readonly<Record<string, unknown>>, key: string, fallback: boolean): boolean {
  const value = params[key]
  return typeof value === 'boolean' ? value : fallback
}

/** Validate Swedish 10-digit Luhn checksum (or 12-digit YYYYMMDDXXXX by slicing century). */
function isValidSwedishPnrDigits(digits: string): boolean {
  const ten = digits.length === 12 ? digits.slice(2) : digits
  if (ten.length !== 10 || !/^\d{10}$/u.test(ten)) return false
  const month = Number(ten.slice(2, 4))
  const day = Number(ten.slice(4, 6))
  // Standard personnummer day 01..31, samordningsnummer day 61..91
  const validDay = (day >= 1 && day <= 31) || (day >= 61 && day <= 91)
  if (month < 1 || month > 12 || !validDay) return false
  let sum = 0
  for (let i = 0; i < 9; i += 1) {
    let n = Number(ten[i]) * (i % 2 === 0 ? 2 : 1)
    if (n > 9) n -= 9
    sum += n
  }
  const expectedCheck = (10 - (sum % 10)) % 10
  return expectedCheck === Number(ten[9])
}

interface RedactionVault {
  readonly tokenToOriginal: Readonly<Record<string, string>>
  readonly countsByType: Readonly<Record<string, number>>
  readonly totalRedactions: number
}

function parseVault(raw: unknown): Record<string, string> {
  if (!isPlainRecord(raw)) return {}
  const nested = isPlainRecord(raw.tokenToOriginal) ? raw.tokenToOriginal : raw
  const map: Record<string, string> = {}
  for (const [k, v] of Object.entries(nested)) {
    if (typeof v === 'string' && k.startsWith('[') && k.endsWith(']')) {
      map[k] = v
    }
  }
  return map
}

function replaceWithTokens(
  input: string,
  pattern: RegExp,
  tag: string,
  valueToToken: Map<string, string>,
  tokenToOriginal: Record<string, string>,
  counters: Record<string, number>,
  predicate?: (match: string) => boolean,
): string {
  return input.replace(pattern, (match) => {
    if (predicate !== undefined && !predicate(match)) return match
    const normalized = match.trim()
    const existing = valueToToken.get(normalized)
    if (existing !== undefined) {
      counters[tag] = (counters[tag] ?? 0) + 1
      return existing
    }
    const nextIdx = Object.keys(tokenToOriginal).filter(k => k.startsWith(`[${tag}_`)).length + 1
    const token = `[${tag}_${String(nextIdx)}]`
    valueToToken.set(normalized, token)
    tokenToOriginal[token] = normalized
    counters[tag] = (counters[tag] ?? 0) + 1
    return token
  })
}

/** Deterministic zero-token Swedish & international PII redaction and restoration node. */
export const piiRedactorNode: NodeDefinition = {
  type: 'gate.pii_redactor',
  category: 'Gates & Code',
  title: 'Gate: PII Redactor & Restorer',
  description: 'Zero-token privacy guard that masks Swedish personnummer, emails, phone numbers, IBAN/Bankgiro/PlusGiro accounts, and custom patterns before cloud LLM calls — and can restore them locally afterward.',
  inputs: [
    {
      id: 'document',
      label: 'Document',
      type: 'DOCUMENT',
      description: 'Source document to scrub before prompting.',
    },
    {
      id: 'text',
      label: 'Text',
      type: 'TEXT',
      description: 'Plain text input (or LLM response text when mode = restore).',
    },
    {
      id: 'redactionMap',
      label: 'Redaction Map',
      type: 'JSON',
      description: 'Redaction vault from an upstream PII Redactor (required in restore mode).',
    },
  ],
  outputs: [
    {
      id: 'clean',
      label: 'Clean / Restored Text',
      type: 'TEXT',
      description: 'Scrubbed text safe for cloud LLMs (or restored text in restore mode).',
    },
    {
      id: 'document',
      label: 'Clean Document',
      type: 'DOCUMENT',
      description: 'Updated DocumentPayload with scrubbed/restored text.',
    },
    {
      id: 'redactionMap',
      label: 'Redaction Map',
      type: 'JSON',
      description: 'Local placeholder-to-original map (wire to a downstream restore node).',
    },
    {
      id: 'report',
      label: 'Audit Report',
      type: 'VALIDATION',
      description: 'Deterministic PII audit report listing counts per category.',
    },
    {
      id: 'fail',
      label: 'Blocked (PII Found)',
      type: 'VALIDATION',
      description: 'Activated only when "Block if PII detected" is enabled and PII was found.',
    },
    {
      id: 'metrics',
      label: 'Metrics',
      type: 'METRICS',
      description: 'PII redaction/restoration counts for eval_metrics.json.',
    },
  ],
  widgets: [
    {
      key: 'mode',
      label: 'Mode',
      type: 'select',
      defaultValue: 'redact',
      options: [
        { value: 'redact', label: 'Redact PII before LLM (0 tokens)' },
        { value: 'restore', label: 'Restore placeholders locally (0 tokens)' },
      ],
    },
    {
      key: 'redactPersonnummer',
      label: 'Mask Swedish personnummer / samordningsnummer',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'redactEmail',
      label: 'Mask email addresses ([EPOST_N])',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'redactPhone',
      label: 'Mask phone numbers ([TELEFON_N])',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'redactBankAccount',
      label: 'Mask IBAN / Bankgiro / PlusGiro / bank accounts ([KONTO_N])',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'strictPersonnummerLuhn',
      label: 'Require valid Luhn checksum for 10/12-digit personnummer',
      type: 'boolean',
      defaultValue: false,
      advanced: true,
    },
    {
      key: 'customRegex',
      label: 'Custom rules (one TAG=regex per line)',
      type: 'textarea',
      defaultValue: '',
      rows: 3,
      placeholder: 'KUNDNR=KND-\\d{6}\nORGNR=\\b55\\d{4}-\\d{4}\\b',
      advanced: true,
    },
    {
      key: 'blockIfPiiDetected',
      label: 'Strict compliance gate: block on fail port if PII found',
      type: 'boolean',
      defaultValue: false,
      advanced: true,
    },
  ],
  async execute(inputs, params) {
    const mode = readStr(params, 'mode', 'redact').trim() === 'restore' ? 'restore' : 'redact'
    const doc = isDocumentPayload(inputs.document) ? inputs.document : undefined
    const rawText = typeof inputs.text === 'string'
      ? inputs.text
      : (doc?.text ?? '')

    const notes: string[] = []

    // =========================================================================
    // MODE: RESTORE (put original values back locally after LLM response)
    // =========================================================================
    if (mode === 'restore') {
      const vault = parseVault(inputs.redactionMap)
      const tokens = Object.keys(vault).sort((a, b) => b.length - a.length)
      let restored = rawText
      let restoredCount = 0

      for (const token of tokens) {
        const original = vault[token]
        if (original === undefined) continue
        if (restored.includes(token)) {
          const occurrences = restored.split(token).length - 1
          restored = restored.replaceAll(token, original)
          restoredCount += occurrences
        }
      }

      notes.push(`Restored ${String(restoredCount)} placeholder occurrence(s) from ${String(tokens.length)} vault key(s).`)

      const outDoc: DocumentPayload = doc !== undefined
        ? {
            ...doc,
            text: restored,
            wordCount: restored.trim().length > 0 ? restored.trim().split(/\s+/u).length : 0,
            charCount: restored.length,
            lineCount: restored.length === 0 ? 0 : restored.split(/\r?\n/u).length,
          }
        : {
            text: restored,
            wordCount: restored.trim().length > 0 ? restored.trim().split(/\s+/u).length : 0,
            charCount: restored.length,
            lineCount: restored.length === 0 ? 0 : restored.split(/\r?\n/u).length,
            sourceMode: 'inline',
            sourceFile: null,
            timestamp: new Date().toISOString(),
          }

      const report: ValidationReport = {
        passed: true,
        repaired: restoredCount > 0,
        repairNotes: notes,
        checkedHeadings: [],
        missingHeadings: [],
        checkedKeywords: [],
        missingKeywords: [],
        errors: [],
        warnings: tokens.length === 0 ? ['Redaction Map input was empty — no placeholders were restored.'] : [],
        content: restored,
      }

      const metrics = { mode: 'restore', piiCount: 0, piiDetected: false, restoredCount }

      return {
        status: 'success',
        outputs: {
          clean: restored,
          document: outDoc,
          redactionMap: inputs.redactionMap ?? { tokenToOriginal: vault, countsByType: {}, totalRedactions: 0 },
          report,
          metrics,
        },
        trace: {
          inputs: { mode, textChars: rawText.length, vaultKeys: tokens.length },
          parsedOutput: { mode, restoredCount, vaultKeys: tokens.length },
          metrics,
          notes,
        },
      }
    }

    // =========================================================================
    // MODE: REDACT (deterministic 0-token scrubbing before LLM)
    // =========================================================================
    const redactPnr = readBool(params, 'redactPersonnummer', true)
    const redactEmail = readBool(params, 'redactEmail', true)
    const redactPhone = readBool(params, 'redactPhone', true)
    const redactBank = readBool(params, 'redactBankAccount', true)
    const strictLuhn = readBool(params, 'strictPersonnummerLuhn', false)
    const customRegexRaw = readStr(params, 'customRegex', '').trim()
    const blockIfPiiDetected = readBool(params, 'blockIfPiiDetected', false)

    const tokenToOriginal: Record<string, string> = {}
    const valueToToken = new Map<string, string>()
    const countsByType: Record<string, number> = {}

    let clean = rawText

    if (redactPnr) {
      // Matches Swedish personnummer / samordningsnummer: YYYYMMDD-XXXX, YYMMDD-XXXX, YYMMDD+XXXX
      const pnrRegex = /\b(?:(?:19|20)\d{2}|[0-9]{2})(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01]|6[1-9]|[78]\d|9[01])[-+]\d{4}\b/gu
      clean = replaceWithTokens(
        clean,
        pnrRegex,
        'PERSONNUMMER',
        valueToToken,
        tokenToOriginal,
        countsByType,
        (match) => {
          if (!strictLuhn) return true
          return isValidSwedishPnrDigits(match.replace(/[-+]/gu, ''))
        },
      )
    }

    if (redactEmail) {
      const emailRegex = /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/gu
      clean = replaceWithTokens(clean, emailRegex, 'EPOST', valueToToken, tokenToOriginal, countsByType)
    }

    if (redactBank) {
      // IBAN (e.g. SE45 5000 0000 0583 9825 7466)
      const ibanRegex = /\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,6}(?:\s?[A-Z0-9]{1,4})?\b/gu
      clean = replaceWithTokens(clean, ibanRegex, 'KONTO', valueToToken, tokenToOriginal, countsByType)
      // Bankgiro / PlusGiro (e.g. BG 5123-4567, Bankgiro: 123-4567, Plusgiro 12 34 56-7)
      const giroRegex = /\b(?:bankgiro|plusgiro|bg|pg)\s*:?\s*\d{2,4}(?:[\s-]\d{2,4}){1,2}-\d\b/giu
      clean = replaceWithTokens(clean, giroRegex, 'KONTO', valueToToken, tokenToOriginal, countsByType)
      // Swedish clearing + account (e.g. 8327-9, 123 456 789-0)
      const swedishAccRegex = /\b\d{4}(?:-\d)?,\s*\d{3}\s?\d{3}\s?\d{3,4}(?:-\d)?\b/gu
      clean = replaceWithTokens(clean, swedishAccRegex, 'KONTO', valueToToken, tokenToOriginal, countsByType)
    }

    if (redactPhone) {
      // Swedish & international phone numbers (+46 70 123 45 67, 070-123 45 67, 08-555 123 45)
      const phoneRegex = /(?:\+46|0046|0)\s?(?:7[02369]|[1-9]\d{0,2})[\s-]?\d{2,3}[\s-]?\d{2}[\s-]?\d{2}\b/gu
      clean = replaceWithTokens(
        clean,
        phoneRegex,
        'TELEFON',
        valueToToken,
        tokenToOriginal,
        countsByType,
        match => match.replace(/\D/gu, '').length >= 8,
      )
    }

    if (customRegexRaw.length > 0) {
      for (const rawLine of customRegexRaw.split('\n')) {
        const line = rawLine.trim()
        if (line.length === 0 || line.startsWith('#')) continue
        const eq = line.indexOf('=')
        if (eq <= 0) continue
        const tag = line.slice(0, eq).trim().toUpperCase().replace(/[^A-Z0-9_]/gu, '_')
        const expr = line.slice(eq + 1).trim()
        if (tag.length === 0 || expr.length === 0) continue
        try {
          const compiled = new RegExp(expr, 'gu')
          clean = replaceWithTokens(clean, compiled, tag, valueToToken, tokenToOriginal, countsByType)
        } catch (err: unknown) {
          notes.push(`Skipped invalid custom regex "${tag}": ${err instanceof Error ? err.message : String(err)}`)
        }
      }
    }

    const totalRedactions = Object.values(countsByType).reduce((acc, n) => acc + n, 0)
    const piiDetected = totalRedactions > 0

    if (piiDetected) {
      const breakdown = Object.entries(countsByType).map(([k, v]) => `${k}: ${String(v)}`).join(', ')
      notes.push(`Redacted ${String(totalRedactions)} PII item(s) (${breakdown}).`)
    } else {
      notes.push('No PII patterns matched in input text.')
    }

    const vault: RedactionVault = {
      tokenToOriginal,
      countsByType,
      totalRedactions,
    }

    const outDoc: DocumentPayload = doc !== undefined
      ? {
          ...doc,
          text: clean,
          wordCount: clean.trim().length > 0 ? clean.trim().split(/\s+/u).length : 0,
          charCount: clean.length,
          lineCount: clean.length === 0 ? 0 : clean.split(/\r?\n/u).length,
          metadata: {
            ...(doc.metadata ?? {}),
            piiRedacted: piiDetected,
            piiRedactionCount: totalRedactions,
          },
        }
      : {
          text: clean,
          wordCount: clean.trim().length > 0 ? clean.trim().split(/\s+/u).length : 0,
          charCount: clean.length,
          lineCount: clean.length === 0 ? 0 : clean.split(/\r?\n/u).length,
          sourceMode: 'inline',
          sourceFile: null,
          timestamp: new Date().toISOString(),
          metadata: { piiRedacted: piiDetected, piiRedactionCount: totalRedactions },
        }

    const blocked = blockIfPiiDetected && piiDetected
    const report: ValidationReport = {
      passed: !blocked,
      repaired: piiDetected,
      repairNotes: notes,
      checkedHeadings: [],
      missingHeadings: [],
      checkedKeywords: [],
      missingKeywords: [],
      errors: blocked ? [`Strict PII compliance gate blocked transmission (${String(totalRedactions)} sensitive item(s) detected).`] : [],
      warnings: !blocked && piiDetected ? notes : [],
      content: clean,
    }

    const metrics = {
      mode: 'redact',
      piiCount: totalRedactions,
      piiDetected,
      restoredCount: 0,
    }

    return {
      status: blocked ? 'fail' : 'success',
      outputs: blocked
        ? { fail: report, report, redactionMap: vault, metrics }
        : { clean, document: outDoc, redactionMap: vault, report, metrics },
      trace: {
        inputs: { mode, textChars: rawText.length },
        parsedOutput: {
          mode,
          piiDetected,
          totalRedactions,
          countsByType,
          blocked,
          uniqueTokens: Object.keys(tokenToOriginal),
        },
        validationErrors: report.errors,
        metrics,
        notes,
      },
    }
  },
}
