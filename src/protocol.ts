/**
 * Shared RPC channel name, endpoints, and Zod validation schemas for
 * communication between the Node Harness browser canvas and Host runtime.
 */

import { z } from 'zod'
import type { ModelCatalogOption, ModelRef } from './types.ts'

const EMBEDDING_MODEL_RE = /(?:^|\/|:|-)(?:bge-|nomic-embed|mxbai-embed|snowflake-arctic-embed)|embed(?:ding)?/iu

/** Match `ref` against a live provider/model catalog (`availableModels`). */
export function isModelAvailableInCatalog(
  ref: ModelRef,
  availableModels: readonly ModelCatalogOption[],
): boolean {
  if (availableModels.length === 0) return true
  const provider = ref.provider.trim().toLowerCase()
  const model = ref.model.trim().toLowerCase()
  return availableModels.some(
    option => option.provider.trim().toLowerCase() === provider
      && option.model.trim().toLowerCase() === model,
  )
}

/**
 * Pick the first candidate model that still exists in `availableModels`, falling
 * back to the first live non-embedding model so stale/deleted models from old
 * chat sessions or settings never hijack `Inherit active DSH model`.
 */
export function pickAvailableModel(
  candidates: readonly (ModelRef | null | undefined)[],
  availableModels: readonly ModelCatalogOption[],
  fallback: ModelRef,
): ModelRef {
  for (const candidate of candidates) {
    if (candidate === null || candidate === undefined) continue
    if (candidate.provider.trim().length === 0 || candidate.model.trim().length === 0) continue
    if (isModelAvailableInCatalog(candidate, availableModels)) {
      return candidate
    }
  }
  const firstGenerative = availableModels.find(option => !EMBEDDING_MODEL_RE.test(option.model))
  const chosen = firstGenerative ?? availableModels[0]
  if (chosen !== undefined) {
    return {
      provider: chosen.provider,
      model: chosen.model,
      displayName: chosen.name,
    }
  }
  return fallback
}

/** Logical RPC channel mounted on `ctx.connection.rpc`. */
export const NODE_HARNESS_CHANNEL = '/node-harness'

/** Channel-relative RPC endpoints owned by this plugin. */
export const NODE_HARNESS_ENDPOINTS = {
  bootstrap: 'bootstrap',
  workflowsList: 'workflows/list',
  workflowsLoad: 'workflows/load',
  workflowsSave: 'workflows/save',
  workflowsDelete: 'workflows/delete',
  workflowsExportStandalone: 'workflows/export-standalone',
  runsStart: 'runs/start',
  runsStatus: 'runs/status',
  runsCancel: 'runs/cancel',
  runsList: 'runs/list',
  runsLoad: 'runs/load',
  workspaceBrowse: 'workspace/browse',
} as const

export const modelRefSchema = z.object({
  provider: z.string().min(1),
  model: z.string().min(1),
  displayName: z.string().optional(),
})

export const workflowTargetModelSchema = z.object({
  optimizedForModel: z.string().min(1),
  compatibleFamilies: z.array(z.string()),
  optimizationNotes: z.string(),
})

export const workflowManifestSchema = z.object({
  name: z.string().min(1),
  version: z.string().min(1),
  description: z.string(),
  author: z.string(),
  updatedAt: z.string(),
  targetModel: workflowTargetModelSchema,
})

export const workflowNodeInstanceSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  label: z.string().optional(),
  position: z.object({
    x: z.number(),
    y: z.number(),
  }),
  width: z.number().positive().optional(),
  height: z.number().positive().optional(),
  params: z.record(z.string(), z.unknown()),
})

export const workflowEdgeInstanceSchema = z.object({
  id: z.string().min(1),
  source: z.string().min(1),
  sourceHandle: z.string().min(1),
  target: z.string().min(1),
  targetHandle: z.string().min(1),
})

export const workflowDocumentSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string().min(1),
  manifest: workflowManifestSchema,
  nodes: z.array(workflowNodeInstanceSchema),
  edges: z.array(workflowEdgeInstanceSchema),
})

export const bootstrapRequestSchema = z.object({
  workspaceRoot: z.string().optional(),
}).default({})

export const workflowLoadRequestSchema = z.object({
  id: z.string().min(1),
  workspaceRoot: z.string().optional(),
})

export const workflowSaveRequestSchema = z.object({
  workflow: workflowDocumentSchema,
  workspaceRoot: z.string().optional(),
})

export const workflowDeleteRequestSchema = z.object({
  id: z.string().min(1),
  workspaceRoot: z.string().optional(),
})

export const runStartRequestSchema = z.object({
  workflow: workflowDocumentSchema,
  activeModel: modelRefSchema.optional(),
  workspaceRoot: z.string().optional(),
})

export const runIdRequestSchema = z.object({
  runId: z.string().min(1),
})

export const runLoadRequestSchema = z.object({
  workflowSlug: z.string().min(1),
  runId: z.string().min(1),
  workspaceRoot: z.string().optional(),
})

export const workspaceBrowseRequestSchema = z.object({
  dir: z.string().optional(),
  workspaceRoot: z.string().optional(),
}).default({})

export const workflowExportStandaloneRequestSchema = z.object({
  workflow: workflowDocumentSchema,
  outputDir: z.string().optional(),
  defaultProvider: z.string().optional(),
  defaultModel: z.string().optional(),
  defaultBaseUrl: z.string().optional(),
  includeAssets: z.boolean().optional(),
  workspaceRoot: z.string().optional(),
})
