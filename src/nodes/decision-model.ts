/**
 * Deterministic Decision & Escalation Node — `Decision: Policy & Confidence Escalation`.
 * Combines classical ML confidence/margin signals (from `model.embedding_classifier`
 * or `router.lexical`) with explicit governance/regex policy rules (0 LLM tokens)
 * to route documents across three conditional cascade tiers:
 * - `auto_accept` / `autoAcceptText`: high confidence, wide margin, no high-risk override (0 LLM tokens!).
 * - `escalate_llm` / `draftLabel`: ambiguous margin or policy conflict -> sends to `confirm_challenge` + LLM.
 * - `human_review`: low confidence or mandatory human-in-the-loop risk policy.
 */

import type { DecisionVerdict, DocumentPayload, NodeDefinition } from '../types.ts'

interface PolicyRule {
  readonly id: string
  readonly pattern: string
  readonly description?: string
  readonly forceSecurityClass?: string
  readonly forceArchiveRequired?: boolean
  readonly forceDocumentType?: string
  readonly action?: 'escalate_llm' | 'human_review' | 'override_only'
}

interface DefaultClassFields {
  readonly securityClass: string
  readonly archiveRequired: boolean
}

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

function readBool(params: Readonly<Record<string, unknown>>, key: string, fallback: boolean): boolean {
  const value = params[key]
  return typeof value === 'boolean' ? value : fallback
}

const DEFAULT_POLICY_RULES: readonly PolicyRule[] = [
  {
    id: 'swedish_personnummer',
    pattern: '\\b(?:19|20)?\\d{6}[-+]\\d{4}\\b',
    description: 'Svenskt personnummer upptäckt -> RÖD säkerhetsklass, får ej auto-accepteras utan LLM-verifiering.',
    forceSecurityClass: 'RÖD',
    forceArchiveRequired: true,
    action: 'escalate_llm',
  },
  {
    id: 'imy_security_breach',
    pattern: '\\b(?:IMY|dataläcka|obehörig åtkomst|säkerhetsincident|SEC-\\d{4})\\b',
    description: 'Säkerhetsincident / IMY-anmälan -> RÖD säkerhetsklass och arkivkrav.',
    forceSecurityClass: 'RÖD',
    forceArchiveRequired: true,
    action: 'escalate_llm',
  },
  {
    id: 'security_protection_nda',
    pattern: '\\b(?:säkerhetsskydd|skyddsobjekt|NDA|sekretessförbindelse)\\b',
    description: 'Säkerhetsskydd / NDA -> RÖD säkerhetsklass, kräver LLM-kontroll.',
    forceSecurityClass: 'RÖD',
    forceArchiveRequired: true,
    action: 'escalate_llm',
  },
]

const DEFAULT_CLASS_FIELD_MAP: Readonly<Record<string, DefaultClassFields>> = {
  'Avtal & Juridik': { securityClass: 'GUL', archiveRequired: true },
  'HR & Personuppgifter': { securityClass: 'GUL', archiveRequired: false },
  'Mötesprotokoll / APT': { securityClass: 'ÖPPEN', archiveRequired: true },
  'IT- & Driftavvikelse': { securityClass: 'GUL', archiveRequired: false },
}

function parsePolicyRules(raw: string): PolicyRule[] {
  const trimmed = raw.trim()
  if (trimmed.length === 0) return []
  const parsed: unknown = JSON.parse(trimmed)
  if (!Array.isArray(parsed)) return []
  return parsed.filter((item): item is PolicyRule => (
    isPlainRecord(item) && typeof item.id === 'string' && typeof item.pattern === 'string'
  ))
}

function parseFieldMap(raw: string): Record<string, DefaultClassFields> {
  const trimmed = raw.trim()
  if (trimmed.length === 0) return { ...DEFAULT_CLASS_FIELD_MAP }
  const parsed: unknown = JSON.parse(trimmed)
  if (!isPlainRecord(parsed)) return { ...DEFAULT_CLASS_FIELD_MAP }
  const out: Record<string, DefaultClassFields> = {}
  for (const [cls, val] of Object.entries(parsed)) {
    if (isPlainRecord(val) && typeof val.securityClass === 'string' && typeof val.archiveRequired === 'boolean') {
      out[cls] = { securityClass: val.securityClass, archiveRequired: val.archiveRequired }
    }
  }
  return out
}

/** Deterministic zero-token policy & confidence escalation model for hybrid AI cascades. */
export const decisionModelNode: NodeDefinition = {
  type: 'router.decision_model',
  category: 'Routing & Flow',
  title: 'Decision: Policy & Confidence Escalation',
  description: 'Zero-token deterministic decision model combining classifier confidence/margin with governance regex policies. Routes to auto_accept (0 LLM tokens), escalate_llm (confirm_challenge), or human_review.',
  inputs: [
    { id: 'document', label: 'Document', type: 'DOCUMENT', description: 'Source document scanned by deterministic policy rules.' },
    { id: 'prediction', label: 'Classifier Prediction', type: 'JSON', required: true, description: 'Prediction JSON from Model: Embedding kNN Classifier (confidence, margin, predictedLabel).' },
  ],
  outputs: [
    { id: 'auto_accept', label: 'Auto-Accept (JSON)', type: 'JSON', description: 'Emitted ONLY when confidence & margin exceed thresholds with no blocking policy rules (0 LLM tokens!).' },
    { id: 'autoAcceptText', label: 'Auto-Accept (Text)', type: 'TEXT', description: 'Pretty JSON string of auto_accept ready for Branch Merge.' },
    { id: 'escalate_llm', label: 'Escalate to LLM', type: 'JSON', description: 'Emitted when ambiguous or policy-flagged; carries draftLabel + conflict reasons.' },
    { id: 'escalateDoc', label: 'Escalate Doc', type: 'DOCUMENT', description: 'Source document forwarded ONLY on escalate_llm so downstream LLM nodes stay skipped on auto_accept.' },
    { id: 'draftLabel', label: 'Draft Label (Escalate)', type: 'TEXT', description: 'Preliminary label emitted ONLY on escalate_llm (wire to confirm_challenge retriever).' },
    { id: 'human_review', label: 'Human Review', type: 'VALIDATION', description: 'Emitted when confidence is too low or a mandatory human_review policy triggered.' },
    { id: 'verdict', label: 'Verdict (Always)', type: 'JSON', description: 'Always-emitted structured DecisionVerdict for auditability.' },
    { id: 'metrics', label: 'Metrics', type: 'METRICS', description: 'Decision outcome, llmBypassed flag, confidence, margin, and triggered rule count.' },
  ],
  widgets: [
    {
      key: 'autoAcceptMinConfidence',
      label: 'Auto-accept min confidence (0.0 – 1.0)',
      type: 'number',
      defaultValue: 0.78,
      min: 0,
      max: 1,
      step: 0.02,
    },
    {
      key: 'autoAcceptMinMargin',
      label: 'Auto-accept min margin top1-top2 (0.0 – 1.0)',
      type: 'number',
      defaultValue: 0.2,
      min: 0,
      max: 1,
      step: 0.02,
    },
    {
      key: 'humanReviewMaxConfidence',
      label: 'Human-review below confidence (0.0 – 1.0)',
      type: 'number',
      defaultValue: 0.42,
      min: 0,
      max: 1,
      step: 0.02,
    },
    {
      key: 'requireLlmForRedSecurity',
      label: 'Never auto-accept RÖD security class without LLM',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'policyRulesJson',
      label: 'Deterministic policy rules JSON',
      type: 'textarea',
      defaultValue: JSON.stringify(DEFAULT_POLICY_RULES, null, 2),
      rows: 6,
      advanced: true,
    },
    {
      key: 'defaultFieldMapJson',
      label: 'Default class -> landing fields JSON',
      type: 'textarea',
      defaultValue: JSON.stringify(DEFAULT_CLASS_FIELD_MAP, null, 2),
      rows: 5,
      advanced: true,
    },
  ],
  async execute(inputs, params) {
    const doc = isDocumentPayload(inputs.document) ? inputs.document : undefined
    const text = doc?.text ?? ''
    const pred = isPlainRecord(inputs.prediction) ? inputs.prediction : {}

    const minConf = Math.max(0, Math.min(1, readNum(params, 'autoAcceptMinConfidence', 0.78)))
    const minMargin = Math.max(0, Math.min(1, readNum(params, 'autoAcceptMinMargin', 0.2)))
    const humanThreshold = Math.max(0, Math.min(1, readNum(params, 'humanReviewMaxConfidence', 0.42)))
    const requireLlmForRed = readBool(params, 'requireLlmForRedSecurity', true)

    const rules = parsePolicyRules(readStr(params, 'policyRulesJson', JSON.stringify(DEFAULT_POLICY_RULES)))
    const fieldMap = parseFieldMap(readStr(params, 'defaultFieldMapJson', JSON.stringify(DEFAULT_CLASS_FIELD_MAP)))

    let predictedLabel = typeof pred.predictedLabel === 'string' && pred.predictedLabel.trim().length > 0
      ? pred.predictedLabel.trim()
      : null
    const secondBestLabel = typeof pred.secondBestLabel === 'string' && pred.secondBestLabel.trim().length > 0
      ? pred.secondBestLabel.trim()
      : null
    const confidence = typeof pred.confidence === 'number' && Number.isFinite(pred.confidence) ? pred.confidence : 0
    const margin = typeof pred.margin === 'number' && Number.isFinite(pred.margin) ? pred.margin : 0

    const appliedRules: string[] = []
    const reasons: string[] = []
    let forcedSecurityClass: string | undefined
    let forcedArchiveRequired: boolean | undefined
    let policyEscalation: 'escalate_llm' | 'human_review' | undefined

    for (const rule of rules) {
      let regex: RegExp
      try {
        regex = new RegExp(rule.pattern, 'iu')
      } catch {
        continue
      }
      if (!regex.test(text)) continue
      appliedRules.push(rule.id)
      if (rule.description !== undefined) reasons.push(`[Regel: ${rule.id}] ${rule.description}`)
      if (rule.forceDocumentType !== undefined) predictedLabel = rule.forceDocumentType
      if (rule.forceSecurityClass !== undefined) forcedSecurityClass = rule.forceSecurityClass
      if (rule.forceArchiveRequired !== undefined) forcedArchiveRequired = rule.forceArchiveRequired
      if (rule.action === 'human_review') {
        policyEscalation = 'human_review'
      } else if (rule.action === 'escalate_llm' && policyEscalation !== 'human_review') {
        policyEscalation = 'escalate_llm'
      }
    }

    const baseFields = (predictedLabel !== null ? fieldMap[predictedLabel] : undefined) ?? {
      securityClass: 'GUL',
      archiveRequired: true,
    }
    const resolvedSecurity = forcedSecurityClass ?? baseFields.securityClass
    const resolvedArchive = forcedArchiveRequired ?? baseFields.archiveRequired

    let decision: DecisionVerdict['decision']
    if (policyEscalation === 'human_review') {
      decision = 'human_review'
    } else if (predictedLabel === null || confidence < humanThreshold) {
      decision = 'human_review'
      reasons.push(`Konfidens (${(confidence * 100).toFixed(1)}%) under gränsen för automatisk hantering (${(humanThreshold * 100).toFixed(0)}%).`)
    } else if (policyEscalation === 'escalate_llm') {
      decision = 'escalate_llm'
    } else if (requireLlmForRed && resolvedSecurity.toUpperCase() === 'RÖD') {
      decision = 'escalate_llm'
      reasons.push('Säkerhetsklass RÖD kräver LLM-verifiering enligt policy (requireLlmForRedSecurity=true).')
    } else if (confidence >= minConf && margin >= minMargin) {
      decision = 'auto_accept'
      reasons.push(
        `Hög konfidens (${(confidence * 100).toFixed(1)}% >= ${(minConf * 100).toFixed(0)}%) och tydlig marginal (${(margin * 100).toFixed(1)} pp >= ${(minMargin * 100).toFixed(0)} pp) utan blockerande policyregler -> Auto-Accept (0 LLM-tokens).`,
      )
    } else {
      decision = 'escalate_llm'
      reasons.push(
        `Gränsfall (konfidens ${(confidence * 100).toFixed(1)}%, marginal ${(margin * 100).toFixed(1)} pp mot "${secondBestLabel ?? '—'}") -> eskalerar till Confirm/Challenge + LLM.`,
      )
    }

    const landedObject: Record<string, unknown> | undefined = decision === 'auto_accept' && predictedLabel !== null
      ? {
          documentType: predictedLabel,
          securityClass: resolvedSecurity,
          archiveRequired: resolvedArchive,
          rationale: `Auto-accepterad deterministiskt av Embedding kNN + Beslutsmodell (konfidens ${(confidence * 100).toFixed(1)}%, marginal ${(margin * 100).toFixed(1)} pp, 0 LLM-tokens).`,
        }
      : undefined

    const verdict: DecisionVerdict = {
      decision,
      predictedLabel,
      secondBestLabel,
      confidence,
      margin,
      llmBypassed: decision === 'auto_accept',
      appliedRules,
      reasons,
      ...(landedObject !== undefined ? { landedObject } : {}),
    }

    const metrics = {
      decisionOutcome: decision,
      decisionLlmBypassed: decision === 'auto_accept',
      decisionConfidence: confidence,
      decisionMargin: margin,
      decisionRuleCount: appliedRules.length,
    }

    const outputs: Record<string, unknown> = {
      verdict,
      metrics,
    }

    if (decision === 'auto_accept' && landedObject !== undefined) {
      outputs.auto_accept = landedObject
      outputs.autoAcceptText = JSON.stringify(landedObject, null, 2)
    } else if (decision === 'escalate_llm') {
      outputs.escalate_llm = {
        draftLabel: predictedLabel ?? '',
        secondBestLabel,
        confidence,
        margin,
        appliedRules,
        reasons,
        suggestedSecurityClass: resolvedSecurity,
      }
      outputs.draftLabel = predictedLabel ?? ''
      if (doc !== undefined) {
        outputs.escalateDoc = doc
      }
    } else {
      outputs.human_review = {
        passed: false,
        repaired: false,
        repairNotes: [],
        checkedHeadings: [],
        missingHeadings: [],
        checkedKeywords: [],
        missingKeywords: [],
        errors: reasons,
        warnings: appliedRules.map(r => `Triggered rule: ${r}`),
        content: JSON.stringify(verdict, null, 2),
      }
    }

    return {
      status: 'success',
      outputs,
      trace: {
        inputs,
        parsedOutput: verdict,
        notes: reasons,
        metrics,
      },
    }
  },
}
