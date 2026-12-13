/**
 * Workspace-contained filesystem persistence for `.dsh-workflows/*.json`,
 * `.dsh-harness-runs/` history reads, and node workspace file I/O.
 */

import { mkdir, readdir, readFile, unlink, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { workflowDocumentSchema } from './protocol.ts'
import { BUILTIN_WORKFLOWS, TRANSPARENT_MEETING_SUMMARIZER } from './presets.ts'
import { DOC_CLASSIFICATION_SEED_EXAMPLES, formatDevDatasetJsonl } from './seed-data.ts'
import { slugify } from './engine.ts'
import type {
  LiveRunState,
  NodeTraceRecord,
  RunHistoryEntry,
  RunSummary,
  WorkflowDocument,
  WorkflowListEntry,
} from './types.ts'

export const WORKFLOWS_DIR = '.dsh-workflows'
export const RUNS_DIR = '.dsh-harness-runs'
export const EXAMPLES_DIR = '.dsh-examples'
export const EVALS_DIR = '.dsh-evals'

/**
 * Resolve a workspace-relative path and guarantee containment inside `workspaceRoot`.
 * @param workspaceRoot - canonical root directory of the active workspace.
 * @param relativePath - caller-supplied relative path.
 * @returns absolute path verified to stay strictly within `workspaceRoot`.
 */
export function resolveContainedPath(workspaceRoot: string, relativePath: string): string {
  const trimmed = relativePath.trim()
  if (trimmed.length === 0) {
    throw new Error('Path must be non-empty.')
  }
  const root = resolve(workspaceRoot)
  const target = resolve(root, trimmed)
  const rel = relative(root, target)
  if (rel.startsWith('..') || isAbsolute(rel)) {
    throw new Error(`Path "${relativePath}" escapes workspace root "${root}".`)
  }
  return target
}

/** Manages workflow JSON files and run trace history inside a workspace root. */
export class WorkflowStorage {
  /** Ensure `.dsh-workflows/`, `.dsh-examples/`, and `.dsh-evals/` exist and seed missing built-in files without overwriting user edits. */
  async ensureSeeded(workspaceRoot: string): Promise<void> {
    const dir = join(workspaceRoot, WORKFLOWS_DIR)
    await mkdir(dir, { recursive: true })
    const existing = new Set(await readdir(dir))
    for (const preset of BUILTIN_WORKFLOWS) {
      const fileName = `${slugify(preset.id)}.json`
      if (existing.has(fileName)) continue
      const target = join(dir, fileName)
      await writeFile(target, `${JSON.stringify(preset, null, 2)}\n`, 'utf8')
    }

    const examplesDir = join(workspaceRoot, EXAMPLES_DIR)
    await mkdir(examplesDir, { recursive: true })
    const existingExamples = new Set(await readdir(examplesDir))
    if (!existingExamples.has('doc_classification_seed.json')) {
      await writeFile(
        join(examplesDir, 'doc_classification_seed.json'),
        `${JSON.stringify(DOC_CLASSIFICATION_SEED_EXAMPLES, null, 2)}\n`,
        'utf8',
      )
    }

    const evalsDir = join(workspaceRoot, EVALS_DIR)
    await mkdir(evalsDir, { recursive: true })
    const existingEvals = new Set(await readdir(evalsDir))
    if (!existingEvals.has('doc_classification_dev.jsonl')) {
      await writeFile(
        join(evalsDir, 'doc_classification_dev.jsonl'),
        formatDevDatasetJsonl(),
        'utf8',
      )
    }
  }

  /** List all valid workflow JSON documents stored in `.dsh-workflows/`. */
  async listWorkflows(workspaceRoot: string): Promise<WorkflowListEntry[]> {
    await this.ensureSeeded(workspaceRoot)
    const dir = join(workspaceRoot, WORKFLOWS_DIR)
    const files = (await readdir(dir)).filter(name => name.endsWith('.json') && !name.startsWith('.')).sort()
    const results: WorkflowListEntry[] = []
    for (const fileName of files) {
      try {
        const raw = await readFile(join(dir, fileName), 'utf8')
        const parsed = workflowDocumentSchema.parse(JSON.parse(raw))
        results.push({
          id: parsed.id,
          fileName,
          manifest: parsed.manifest,
          nodeCount: parsed.nodes.length,
          edgeCount: parsed.edges.length,
        })
      } catch {
        // Ignore malformed non-workflow JSON files in `.dsh-workflows/` without breaking listing.
      }
    }
    return results
  }

  /** Load one workflow document by id, filename stem, or workspace-relative JSON path. */
  async loadWorkflow(workspaceRoot: string, id: string): Promise<WorkflowDocument> {
    await this.ensureSeeded(workspaceRoot)
    const trimmed = id.trim()
    if (trimmed.endsWith('.json') || trimmed.includes('/') || trimmed.includes('\\')) {
      const targetPath = resolveContainedPath(workspaceRoot, trimmed)
      const raw = await readFile(targetPath, 'utf8')
      return workflowDocumentSchema.parse(JSON.parse(raw))
    }
    const dir = join(workspaceRoot, WORKFLOWS_DIR)
    const safeSlug = slugify(trimmed)
    const directPath = resolveContainedPath(dir, `${safeSlug}.json`)
    try {
      const raw = await readFile(directPath, 'utf8')
      return workflowDocumentSchema.parse(JSON.parse(raw))
    } catch {
      // Fallback: scan directory by matching `doc.id`.
      const files = (await readdir(dir)).filter(name => name.endsWith('.json') && !name.startsWith('.'))
      for (const fileName of files) {
        try {
          const raw = await readFile(join(dir, fileName), 'utf8')
          const doc = workflowDocumentSchema.parse(JSON.parse(raw))
          if (doc.id === trimmed) return doc
        } catch {
          // Skip invalid JSON files while scanning.
        }
      }
    }
    throw new Error(`Workflow "${id}" was not found in ${WORKFLOWS_DIR}/.`)
  }

  /** Load the default startup workflow (`transparent-meeting-summarizer`, or first available). */
  async loadDefaultWorkflow(workspaceRoot: string): Promise<WorkflowDocument> {
    await this.ensureSeeded(workspaceRoot)
    try {
      return await this.loadWorkflow(workspaceRoot, TRANSPARENT_MEETING_SUMMARIZER.id)
    } catch {
      const all = await this.listWorkflows(workspaceRoot)
      const first = all[0]
      if (first !== undefined) {
        return this.loadWorkflow(workspaceRoot, first.id)
      }
      return TRANSPARENT_MEETING_SUMMARIZER
    }
  }

  /** Save a workflow document as pretty JSON in `.dsh-workflows/<slug>.json`. */
  async saveWorkflow(workspaceRoot: string, workflow: WorkflowDocument): Promise<WorkflowDocument> {
    const dir = join(workspaceRoot, WORKFLOWS_DIR)
    await mkdir(dir, { recursive: true })
    const normalizedId = slugify(workflow.id || workflow.manifest.name)
    const updated: WorkflowDocument = {
      ...workflow,
      id: normalizedId,
      manifest: {
        ...workflow.manifest,
        updatedAt: new Date().toISOString(),
      },
    }
    const target = resolveContainedPath(dir, `${normalizedId}.json`)
    await writeFile(target, `${JSON.stringify(updated, null, 2)}\n`, 'utf8')
    return updated
  }

  /** Delete one workflow file by id. */
  async deleteWorkflow(workspaceRoot: string, id: string): Promise<void> {
    const dir = join(workspaceRoot, WORKFLOWS_DIR)
    const target = resolveContainedPath(dir, `${slugify(id)}.json`)
    await unlink(target)
  }

  /** Read a UTF-8 file strictly inside the active workspace. */
  async readWorkspaceFile(
    workspaceRoot: string,
    relativePath: string,
  ): Promise<{ readonly absolutePath: string; readonly content: string }> {
    const absolutePath = resolveContainedPath(workspaceRoot, relativePath)
    const content = await readFile(absolutePath, 'utf8')
    return { absolutePath, content }
  }

  /** Write a UTF-8 file strictly inside the active workspace, creating parent folders. */
  async writeWorkspaceFile(
    workspaceRoot: string,
    relativePath: string,
    content: string,
  ): Promise<{ readonly absolutePath: string; readonly bytes: number }> {
    const absolutePath = resolveContainedPath(workspaceRoot, relativePath)
    await mkdir(dirname(absolutePath), { recursive: true })
    await writeFile(absolutePath, content, 'utf8')
    return { absolutePath, bytes: Buffer.byteLength(content, 'utf8') }
  }

  /** List recent completed/logged runs from `.dsh-harness-runs/`. */
  async listRuns(workspaceRoot: string, limit: number = 25): Promise<RunHistoryEntry[]> {
    const root = join(workspaceRoot, RUNS_DIR)
    let workflowSlugs: string[]
    try {
      workflowSlugs = await readdir(root)
    } catch {
      // `.dsh-harness-runs/` does not exist yet before the first run.
      return []
    }

    const entries: RunHistoryEntry[] = []
    for (const slug of workflowSlugs) {
      const slugDir = join(root, slug)
      let runDirs: string[]
      try {
        runDirs = await readdir(slugDir)
      } catch {
        // Ignore non-directory entries under `.dsh-harness-runs/`.
        continue
      }
      for (const runId of runDirs) {
        try {
          const raw = await readFile(join(slugDir, runId, 'run_summary.json'), 'utf8')
          const summary = JSON.parse(raw) as RunSummary
          entries.push({
            runId: summary.runId,
            workflowId: summary.workflowId,
            workflowName: summary.workflowName,
            workflowSlug: summary.workflowSlug,
            status: summary.status,
            startedAt: summary.startedAt,
            totalDurationMs: summary.totalDurationMs,
            activeModel: summary.activeModel,
            runDir: summary.runDir,
          })
        } catch {
          // Ignore incomplete or corrupted run folders.
        }
      }
    }

    return entries
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
      .slice(0, limit)
  }

  /** Load a persisted run's summary and per-node trace files for inspection. */
  async loadRun(workspaceRoot: string, workflowSlug: string, runId: string): Promise<LiveRunState> {
    const runDir = resolveContainedPath(join(workspaceRoot, RUNS_DIR), join(slugify(workflowSlug), runId))
    const summaryRaw = await readFile(join(runDir, 'run_summary.json'), 'utf8')
    const summary = JSON.parse(summaryRaw) as RunSummary

    const tracesDir = join(runDir, 'traces')
    const nodeStatuses: Record<string, LiveRunState['nodeStatuses'][string]> = {}
    const nodeDurationsMs: Record<string, number> = {}
    const tracesByNodeId: Record<string, NodeTraceRecord> = {}

    try {
      const traceFiles = (await readdir(tracesDir)).filter(name => name.endsWith('.json')).sort()
      for (const fileName of traceFiles) {
        const raw = await readFile(join(tracesDir, fileName), 'utf8')
        const record = JSON.parse(raw) as NodeTraceRecord
        tracesByNodeId[record.nodeId] = record
        nodeStatuses[record.nodeId] = record.status
        nodeDurationsMs[record.nodeId] = record.durationMs
      }
    } catch {
      // Traces directory may be absent if a run failed before any node ran.
    }

    return {
      runId: summary.runId,
      workflowId: summary.workflowId,
      workflowSlug: summary.workflowSlug,
      status: summary.status,
      startedAt: summary.startedAt,
      ...(summary.completedAt !== undefined ? { completedAt: summary.completedAt } : {}),
      totalDurationMs: summary.totalDurationMs,
      activeModel: summary.activeModel,
      runDir: summary.runDir,
      nodeStatuses,
      nodeDurationsMs,
      tracesByNodeId,
      summary,
      ...(summary.error !== undefined ? { error: summary.error } : {}),
    }
  }
}
