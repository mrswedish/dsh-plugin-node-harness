/**
 * Meta-Harness Node C1 — `Flow: Branch Merge / Coalesce`.
 * Joins conditional or routed branches (e.g. from Lexical Router or Gate pass +
 * Guided Self-Repair) back into one clean downstream stream.
 */

import type { NodeDefinition } from '../types.ts'

function readStr(params: Readonly<Record<string, unknown>>, key: string, fallback: string): string {
  const value = params[key]
  return typeof value === 'string' ? value : fallback
}

function asText(value: unknown): string {
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

const BRANCH_KEYS = ['branch_a', 'branch_b', 'branch_c', 'fallback'] as const

/** Coalesces or combines multiple incoming workflow branches into a single output. */
export const branchMergeNode: NodeDefinition = {
  type: 'flow.branch_merge',
  category: 'Routing & Flow',
  title: 'Flow: Branch Merge',
  description: 'Rejoins routed or pass/repair branches into one output (first active branch, concatenated text, or merged JSON object).',
  inputs: [
    { id: 'branch_a', label: 'Branch A', type: 'ANY', description: 'Highest-priority branch (e.g. Gate Pass or Route A).' },
    { id: 'branch_b', label: 'Branch B', type: 'ANY', description: 'Secondary branch (e.g. Guided Repair or Route B).' },
    { id: 'branch_c', label: 'Branch C', type: 'ANY', description: 'Third branch (e.g. Route C).' },
    { id: 'fallback', label: 'Fallback', type: 'ANY', description: 'Fallback branch.' },
  ],
  outputs: [
    { id: 'merged', label: 'Merged Value', type: 'ANY', description: 'Selected or combined value.' },
    { id: 'text', label: 'Merged Text', type: 'TEXT', description: 'String projection of the merged output.' },
  ],
  widgets: [
    {
      key: 'mergeMode',
      label: 'Merge mode',
      type: 'select',
      defaultValue: 'first_active',
      options: [
        { value: 'first_active', label: 'First active branch (A → B → C → Fallback)' },
        { value: 'combine_text', label: 'Concatenate all active branches as text' },
        { value: 'combine_json', label: 'Combine all active branches as JSON object' },
      ],
    },
    {
      key: 'separator',
      label: 'Text separator (combine_text mode)',
      type: 'text',
      defaultValue: '\n\n---\n\n',
      advanced: true,
    },
  ],
  async execute(inputs, params) {
    const mode = readStr(params, 'mergeMode', 'first_active')
    const separator = readStr(params, 'separator', '\n\n---\n\n').replace(/\\n/gu, '\n')
    const activeEntries = BRANCH_KEYS
      .filter(key => Object.prototype.hasOwnProperty.call(inputs, key) && inputs[key] !== undefined)
      .map(key => ({ key, value: inputs[key] }))

    if (activeEntries.length === 0) {
      throw new Error('Flow: Branch Merge received no active branch values.')
    }

    let merged: unknown
    let mergedText: string
    const selectedBranches = activeEntries.map(entry => entry.key)

    if (mode === 'combine_text') {
      mergedText = activeEntries.map(entry => asText(entry.value)).join(separator)
      merged = mergedText
    } else if (mode === 'combine_json') {
      const obj: Record<string, unknown> = {}
      for (const entry of activeEntries) obj[entry.key] = entry.value
      merged = obj
      mergedText = JSON.stringify(obj, null, 2)
    } else {
      const winner = activeEntries[0]
      merged = winner?.value
      mergedText = asText(winner?.value)
    }

    return {
      status: 'success',
      outputs: {
        merged,
        text: mergedText,
      },
      trace: {
        inputs,
        parsedOutput: {
          mode,
          activeBranches: selectedBranches,
          selectedBranch: selectedBranches[0] ?? null,
          merged,
        },
        notes: [`Merged ${String(activeEntries.length)} active branch(es): ${selectedBranches.join(', ')} (mode=${mode}).`],
      },
    }
  },
}
