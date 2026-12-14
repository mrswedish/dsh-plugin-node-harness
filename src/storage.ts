/**
 * Workspace-contained filesystem persistence for `.dsh-workflows/*.json`,
 * `.dsh-harness-runs/` history reads, and node workspace file I/O.
 */

import { mkdir, readdir, readFile, stat, unlink, writeFile } from 'node:fs/promises'
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from 'node:path'
import { extractDocumentFromFile, SUPPORTED_DOCUMENT_EXTENSIONS } from './document-parser.ts'
import { workflowDocumentSchema } from './protocol.ts'
import { BUILTIN_WORKFLOWS, TRANSPARENT_MEETING_SUMMARIZER } from './presets.ts'
import {
  DOC_CLASSIFICATION_SEED_EXAMPLES,
  formatDevDatasetJsonl,
  formatSvClinicalDevDatasetJsonl,
  SV_CLINICAL_SEED_EXAMPLES,
} from './seed-data.ts'
import {
  formatClinicalScenariosCsv,
  formatClinicalScenariosReadme,
  SV_CLINICAL_SCENARIOS,
} from './clinical-scenarios.ts'
import { formatIcd10SeSubsetJson } from './icd10-se.ts'
import { slugify } from './engine.ts'
import type {
  LiveRunState,
  LoadedFolderFile,
  NodeTraceRecord,
  RunHistoryEntry,
  RunSummary,
  WorkflowDocument,
  WorkflowListEntry,
  WorkspaceBrowseEntry,
  WorkspaceBrowseResult,
} from './types.ts'

const BROWSE_IGNORED_NAMES = new Set(['.git', 'node_modules', '.DS_Store', '.pnpm-store'])

export const WORKFLOWS_DIR = '.dsh-workflows'
export const RUNS_DIR = '.dsh-harness-runs'
export const EXAMPLES_DIR = '.dsh-examples'
export const EVALS_DIR = '.dsh-evals'
export const DATA_DIR = '.dsh-data'
export const CLINICAL_SCENARIOS_DIR = 'clinical-scenarios'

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
      const target = join(dir, fileName)
      if (!existing.has(fileName)) {
        await writeFile(target, `${JSON.stringify(preset, null, 2)}\n`, 'utf8')
        continue
      }
      // Safely upgrade older official built-in presets when version bumps while preserving user model choices.
      try {
        const rawExisting = await readFile(target, 'utf8')
        const existingDoc = workflowDocumentSchema.parse(JSON.parse(rawExisting))
        if (
          existingDoc.id === preset.id
          && existingDoc.manifest.author === preset.manifest.author
          && existingDoc.manifest.version !== preset.manifest.version
        ) {
          const prevNodeParams = new Map(existingDoc.nodes.map(n => [n.id, n.params]))
          const upgraded: WorkflowDocument = {
            ...preset,
            nodes: preset.nodes.map((node) => {
              const prevParams = prevNodeParams.get(node.id)
              if (prevParams === undefined) return node
              const nextParams: Record<string, unknown> = { ...node.params }
              if (typeof prevParams.modelOverride === 'string' && prevParams.modelOverride.trim().length > 0) {
                nextParams.modelOverride = prevParams.modelOverride
              }
              if (typeof prevParams.reasoningEffort === 'string' && prevParams.reasoningEffort.trim().length > 0) {
                nextParams.reasoningEffort = prevParams.reasoningEffort
              }
              return { ...node, params: nextParams }
            }),
          }
          await writeFile(target, `${JSON.stringify(upgraded, null, 2)}\n`, 'utf8')
        }
      } catch {
        // Never overwrite unparseable or custom user files.
      }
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
    if (!existingExamples.has('sv_clinical_guidelines_seed.json')) {
      await writeFile(
        join(examplesDir, 'sv_clinical_guidelines_seed.json'),
        `${JSON.stringify(SV_CLINICAL_SEED_EXAMPLES, null, 2)}\n`,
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
    if (!existingEvals.has('sv_clinical_diagnos_dev.jsonl')) {
      await writeFile(
        join(evalsDir, 'sv_clinical_diagnos_dev.jsonl'),
        formatSvClinicalDevDatasetJsonl(),
        'utf8',
      )
    }

    const dataDir = join(workspaceRoot, DATA_DIR)
    await mkdir(dataDir, { recursive: true })
    const existingData = new Set(await readdir(dataDir))
    if (!existingData.has('icd10_se_subset.json')) {
      await writeFile(
        join(dataDir, 'icd10_se_subset.json'),
        formatIcd10SeSubsetJson(),
        'utf8',
      )
    }

    // Visible, human-editable clinical scenarios folder (`clinical-scenarios/`).
    const scenariosDir = join(workspaceRoot, CLINICAL_SCENARIOS_DIR)
    const scenarioCasesDir = join(scenariosDir, 'cases')
    await mkdir(scenarioCasesDir, { recursive: true })
    const existingScenarios = new Set(await readdir(scenariosDir))
    if (!existingScenarios.has('README.md')) {
      await writeFile(join(scenariosDir, 'README.md'), formatClinicalScenariosReadme(), 'utf8')
    }
    if (!existingScenarios.has('scenarios.csv')) {
      await writeFile(join(scenariosDir, 'scenarios.csv'), formatClinicalScenariosCsv(), 'utf8')
    }
    const existingCases = new Set(await readdir(scenarioCasesDir))
    for (const scenario of SV_CLINICAL_SCENARIOS) {
      if (existingCases.has(scenario.fileName)) continue
      await writeFile(join(scenarioCasesDir, scenario.fileName), scenario.vignetteMd, 'utf8')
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

  /** Read and extract text from any supported document format (.docx, .pdf, .xlsx, .pptx, .csv, .vtt, .md, .txt, ...). */
  async readWorkspaceDocument(
    workspaceRoot: string,
    relativePath: string,
  ): Promise<{ readonly absolutePath: string; readonly text: string; readonly format: string; readonly notes: readonly string[] }> {
    const absolutePath = resolveContainedPath(workspaceRoot, relativePath)
    const extracted = await extractDocumentFromFile(absolutePath)
    return {
      absolutePath,
      text: extracted.text,
      format: extracted.format,
      notes: extracted.notes,
    }
  }

  /** Read and extract all supported document files inside a workspace folder. */
  async readWorkspaceFolder(
    workspaceRoot: string,
    relativeDir: string,
    recursive: boolean = false,
    maxFiles: number = 20,
  ): Promise<{ readonly absoluteDir: string; readonly files: readonly LoadedFolderFile[]; readonly skippedCount: number }> {
    const root = resolve(workspaceRoot)
    const trimmed = relativeDir.trim()
    const absoluteDir = trimmed.length === 0 || trimmed === '.'
      ? root
      : resolveContainedPath(root, trimmed)
    const limit = Math.max(1, Math.min(100, Math.round(maxFiles)))

    const collectedPaths: string[] = []
    let skippedCount = 0

    const walk = async (dir: string, depth: number): Promise<void> => {
      if (depth > 8) return
      const dirEntries = await readdir(dir, { withFileTypes: true })
      const sorted = [...dirEntries].sort((a, b) => a.name.localeCompare(b.name))
      for (const entry of sorted) {
        if (entry.name.startsWith('._') || BROWSE_IGNORED_NAMES.has(entry.name)) continue
        const full = join(dir, entry.name)
        if (entry.isDirectory()) {
          if (recursive && !entry.name.startsWith('.')) {
            await walk(full, depth + 1)
          }
          continue
        }
        if (!entry.isFile()) continue
        const ext = extname(entry.name).toLowerCase()
        if (!SUPPORTED_DOCUMENT_EXTENSIONS.has(ext)) {
          skippedCount += 1
          continue
        }
        collectedPaths.push(full)
      }
    }

    await walk(absoluteDir, 0)

    const files: LoadedFolderFile[] = []
    for (const fullPath of collectedPaths.slice(0, limit)) {
      try {
        const extracted = await extractDocumentFromFile(fullPath)
        const relPath = relative(root, fullPath).split('\\').join('/')
        const wordCount = extracted.text.trim().length > 0 ? extracted.text.trim().split(/\s+/u).length : 0
        files.push({
          filePath: relPath,
          fileName: basename(fullPath),
          ext: extname(fullPath).toLowerCase(),
          format: extracted.format,
          wordCount,
          charCount: extracted.text.length,
          text: extracted.text,
          notes: extracted.notes,
        })
      } catch {
        skippedCount += 1
      }
    }
    if (collectedPaths.length > limit) {
      skippedCount += collectedPaths.length - limit
    }
    return { absoluteDir, files, skippedCount }
  }

  /** List directories and files inside a contained workspace folder for the UI file/folder picker. */
  async browseWorkspace(workspaceRoot: string, relativeDir: string = ''): Promise<WorkspaceBrowseResult> {
    const root = resolve(workspaceRoot)
    const trimmed = relativeDir.trim().replace(/^\/+/u, '')
    const targetDir = trimmed.length === 0 || trimmed === '.'
      ? root
      : resolveContainedPath(root, trimmed)
    const currentDir = relative(root, targetDir).split('\\').join('/')
    const parentDir = currentDir.length === 0
      ? null
      : (dirname(currentDir) === '.' ? '' : dirname(currentDir).split('\\').join('/'))

    const rawEntries = await readdir(targetDir, { withFileTypes: true })
    const entries: WorkspaceBrowseEntry[] = []

    for (const item of rawEntries) {
      if (item.name.startsWith('._') || BROWSE_IGNORED_NAMES.has(item.name)) continue
      const full = join(targetDir, item.name)
      const rel = relative(root, full).split('\\').join('/')
      if (item.isDirectory()) {
        entries.push({
          name: item.name,
          path: rel,
          kind: 'dir',
          ext: '',
          sizeBytes: 0,
        })
      } else if (item.isFile()) {
        let sizeBytes = 0
        try {
          const info = await stat(full)
          sizeBytes = info.size
        } catch {
          // Ignore unreadable stat metadata.
        }
        entries.push({
          name: item.name,
          path: rel,
          kind: 'file',
          ext: extname(item.name).toLowerCase(),
          sizeBytes,
        })
      }
    }

    entries.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'dir' ? -1 : 1
      // Keep non-hidden directories ahead of dot-directories while keeping `.dsh-*` visible.
      const aDot = a.name.startsWith('.')
      const bDot = b.name.startsWith('.')
      if (aDot !== bDot) return aDot ? 1 : -1
      return a.name.localeCompare(b.name)
    })

    return {
      workspaceRoot: root,
      currentDir,
      parentDir,
      entries,
    }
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
