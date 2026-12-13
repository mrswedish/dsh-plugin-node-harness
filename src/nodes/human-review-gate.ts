/**
 * Meta-Harness Node — `Gate: Human-in-the-Loop Checkpoint`.
 * Zero-token governance gate placed before side effects (such as saving to
 * production output or harvesting into `.dsh-examples/`). Routes to `approved`,
 * `rejected`, or `pending` based on explicit reviewer decision or an optional
 * auto-approve eval-score threshold.
 */

import type { MetricRecord, NodeDefinition, ValidationReport } from '../types.ts'

function isMetricRecord(value: unknown): value is MetricRecord {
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

function extractScore(metrics: MetricRecord | undefined): number | undefined {
  if (metrics === undefined) return undefined
  if (typeof metrics.overallScore === 'number') return metrics.overallScore
  if (typeof metrics.groundingScore === 'number') return metrics.groundingScore
  if (typeof metrics.judgeAverage === 'number') return Number((metrics.judgeAverage / 5).toFixed(4))
  return undefined
}

/** Human-in-the-loop approval and override checkpoint gate (0 LLM tokens). */
export const humanReviewGateNode: NodeDefinition = {
  type: 'gate.human_review',
  category: 'Gates & Code',
  title: 'Gate: Human Review Checkpoint',
  description: 'Zero-token governance gate before file delivery or example harvesting. Supports manual Approve/Reject, human text edits, or optional auto-approval above an eval threshold.',
  inputs: [
    { id: 'content', label: 'Candidate', type: 'TEXT', required: true, description: 'Content awaiting human review.' },
    { id: 'metrics', label: 'Eval Metrics', type: 'METRICS', description: 'Optional metrics used for auto-approve threshold.' },
  ],
  outputs: [
    { id: 'approved', label: 'Approved', type: 'TEXT', description: 'Emitted ONLY when approved (human-edited override if supplied).' },
    { id: 'rejected', label: 'Rejected / Pending', type: 'VALIDATION', description: 'Emitted when pending human review or rejected.' },
  ],
  widgets: [
    {
      key: 'decision',
      label: 'Reviewer decision',
      type: 'select',
      defaultValue: 'pending',
      options: [
        { value: 'pending', label: 'Pending review (block downstream)' },
        { value: 'approved', label: 'Approved (release downstream)' },
        { value: 'rejected', label: 'Rejected (route to rejected)' },
      ],
    },
    {
      key: 'reviewerNote',
      label: 'Reviewer note',
      type: 'text',
      defaultValue: '',
      placeholder: 'Optional audit note explaining approval or rejection',
    },
    {
      key: 'autoApproveAboveScore',
      label: 'Auto-approve when eval score >= threshold',
      type: 'boolean',
      defaultValue: false,
      advanced: true,
    },
    {
      key: 'autoApproveThreshold',
      label: 'Auto-approve threshold (0.0 – 1.0)',
      type: 'number',
      defaultValue: 0.92,
      min: 0,
      max: 1,
      step: 0.02,
      advanced: true,
    },
    {
      key: 'editedOverride',
      label: 'Human-edited replacement text (optional)',
      type: 'textarea',
      defaultValue: '',
      rows: 4,
      placeholder: 'Leave blank to forward upstream candidate unchanged',
      advanced: true,
    },
  ],
  async execute(inputs, params) {
    const candidate = typeof inputs.content === 'string'
      ? inputs.content
      : inputs.content === undefined
        ? ''
        : JSON.stringify(inputs.content, null, 2)
    const metrics = isMetricRecord(inputs.metrics) ? inputs.metrics : undefined
    const score = extractScore(metrics)

    let decision = readStr(params, 'decision', 'pending')
    const reviewerNote = readStr(params, 'reviewerNote', '').trim()
    const autoApprove = readBool(params, 'autoApproveAboveScore', false)
    const threshold = Math.max(0, Math.min(1, readNum(params, 'autoApproveThreshold', 0.92)))
    const editedOverride = readStr(params, 'editedOverride', '').trim()

    const notes: string[] = []
    if (decision === 'pending' && autoApprove && score !== undefined && score >= threshold) {
      decision = 'approved'
      notes.push(`Auto-approved because eval score ${String(score)} >= ${String(threshold)}.`)
    }

    const finalContent = editedOverride.length > 0 ? editedOverride : candidate
    if (editedOverride.length > 0) {
      notes.push('Human-edited override text applied.')
    }

    if (decision === 'approved') {
      return {
        status: 'success',
        outputs: { approved: finalContent },
        trace: {
          inputs,
          parsedOutput: { decision: 'approved', reviewerNote, score: score ?? null, content: finalContent },
          notes: [...notes, reviewerNote.length > 0 ? `Reviewer note: ${reviewerNote}` : 'Approved for downstream release.'],
          metrics: { humanReviewApproved: true },
        },
      }
    }

    const reason = decision === 'rejected'
      ? `Rejected by reviewer${reviewerNote.length > 0 ? `: ${reviewerNote}` : '.'}`
      : 'Awaiting human review — switch Reviewer decision to "Approved" and re-run to release.'

    const report: ValidationReport = {
      passed: false,
      repaired: false,
      repairNotes: [],
      checkedHeadings: [],
      missingHeadings: [],
      checkedKeywords: [],
      missingKeywords: [],
      errors: [reason],
      warnings: [],
      content: finalContent,
    }

    return {
      status: 'fail',
      outputs: { rejected: report },
      trace: {
        inputs,
        parsedOutput: { decision, reviewerNote, score: score ?? null, report },
        validationErrors: [reason],
        notes: [...notes, reason],
        metrics: { humanReviewApproved: false },
      },
    }
  },
}
