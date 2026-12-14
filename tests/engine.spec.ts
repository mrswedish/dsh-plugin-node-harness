import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  createDefaultNodeRegistry,
  DOC_CLASSIFY_CONTRASTIVE_BASELINE,
  resolveContainedPath,
  TRANSPARENT_MEETING_SUMMARIZER,
  WorkflowEngine,
  WorkflowStorage,
} from '../src/index.ts'
import { pickAvailableModel } from '../src/protocol.ts'
import type { NodeLlmResponse } from '../src/types.ts'

const tempDirs: string[] = []

async function createTempWorkspace(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-node-harness-'))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir !== undefined) await rm(dir, { recursive: true, force: true })
  }
})

describe('Node Harness engine, gates, and Meta-Harness trace logging', () => {
  it('runs Transparent Meeting Summarizer through pass gate, writes output file, and persists full traces', async () => {
    const workspaceRoot = await createTempWorkspace()
    const storage = new WorkflowStorage()
    const registry = createDefaultNodeRegistry()
    const engine = new WorkflowEngine(registry)

    const mockResponse: NodeLlmResponse = {
      provider: 'deepseek-official',
      model: 'deepseek-chat',
      text: [
        '```markdown',
        '## Syfte & Kontent',
        'Planeringsmöte för Q1 kring transparent AI-stöd för intern dokumentgranskning.',
        '',
        '## Fattade beslut',
        '- Starta med nodbaserat referensflöde för mötessammanfattning i Steg 1.',
        '- Logga rå input, sammansatt prompt och rått modellsvar till disk.',
        '',
        '## Åtgärdspunkter med ansvarig',
        '- Erik: Bygger Steg 1-pluginet senast 18 december.',
        '- Sara: Tar fram checklista för modellmetadata till nästa fredag.',
        '',
        '## Öppna frågor',
        '- Vilken lokal modell ska vara standard i produktionsmiljön?',
        '```',
      ].join('\n'),
      finishReason: 'stop',
      usage: { inputTokens: 320, outputTokens: 180, totalTokens: 500 },
      durationMs: 42,
    }

    const result = await engine.execute(TRANSPARENT_MEETING_SUMMARIZER, {
      workspaceRoot,
      activeModel: { provider: 'deepseek-official', model: 'deepseek-chat' },
      signal: new AbortController().signal,
      callLlm: async () => mockResponse,
      readWorkspaceFile: relPath => storage.readWorkspaceFile(workspaceRoot, relPath),
      writeWorkspaceFile: (relPath, content) => storage.writeWorkspaceFile(workspaceRoot, relPath, content),
    })

    expect(result.status).toBe('success')
    expect(result.nodeStatuses.format_gate).toBe('success')
    expect(result.nodeStatuses.output_pass).toBe('success')
    expect(result.nodeStatuses.output_fail).toBe('skipped')

    // Gate repaired the outer ```markdown fence deterministically.
    const gateTrace = result.tracesByNodeId.format_gate
    expect(gateTrace?.activeOutputPorts).toContain('pass')
    expect(gateTrace?.activeOutputPorts).not.toContain('fail')

    // Output file written inside workspace.
    const savedMd = await readFile(join(workspaceRoot, 'output', 'motessammanfattning.md'), 'utf8')
    expect(savedMd).toContain('## Syfte & Kontent')
    expect(savedMd).not.toContain('```markdown')

    // Uncompressed Meta-Harness run directory artifacts verified on disk.
    const absRunDir = join(workspaceRoot, result.runDir)
    const snapshot = JSON.parse(await readFile(join(absRunDir, 'workflow.snapshot.json'), 'utf8')) as {
      activeModel: { model: string }
    }
    expect(snapshot.activeModel.model).toBe('deepseek-chat')

    const summary = JSON.parse(await readFile(join(absRunDir, 'run_summary.json'), 'utf8')) as {
      status: string
      tokenUsage: { totalTokens: number }
    }
    expect(summary.status).toBe('success')
    expect(summary.tokenUsage.totalTokens).toBe(500)

    const traceFiles = await readdir(join(absRunDir, 'traces'))
    expect(traceFiles.length).toBe(TRANSPARENT_MEETING_SUMMARIZER.nodes.length)
  })

  it('routes strictly to fail branch when required headings are missing', async () => {
    const workspaceRoot = await createTempWorkspace()
    const storage = new WorkflowStorage()
    const engine = new WorkflowEngine(createDefaultNodeRegistry())

    const result = await engine.execute(TRANSPARENT_MEETING_SUMMARIZER, {
      workspaceRoot,
      activeModel: { provider: 'deepseek-official', model: 'deepseek-flash' },
      signal: new AbortController().signal,
      callLlm: async () => ({
        provider: 'deepseek-official',
        model: 'deepseek-flash',
        text: '## Syfte & Kontent\nEn kort sammanfattning utan beslut, åtgärder eller öppna frågor, men tillräckligt lång för längdkontrollen.',
        finishReason: 'stop',
        usage: { inputTokens: 100, outputTokens: 40, totalTokens: 140 },
        durationMs: 18,
      }),
      readWorkspaceFile: relPath => storage.readWorkspaceFile(workspaceRoot, relPath),
      writeWorkspaceFile: (relPath, content) => storage.writeWorkspaceFile(workspaceRoot, relPath, content),
    })

    expect(result.status).toBe('fail')
    expect(result.nodeStatuses.format_gate).toBe('fail')
    expect(result.nodeStatuses.output_pass).toBe('skipped')
    expect(result.nodeStatuses.output_fail).toBe('success')
    expect(result.tracesByNodeId.format_gate?.validationErrors[0]).toContain('Fattade beslut')
  })

  it('seeds, saves, lists, and enforces workspace path containment in WorkflowStorage', async () => {
    const workspaceRoot = await createTempWorkspace()
    const storage = new WorkflowStorage()

    const list = await storage.listWorkflows(workspaceRoot)
    expect(list.map(item => item.id)).toEqual([
      'doc-classify-benchmark-suite',
      'doc-classify-contrastive-baseline',
      'doc-classify-hybrid-cascade',
      'doc-triage-classifier',
      'embedding-ab-compare',
      'llm-model-ab-compare',
      'medgemma2-sv-harness',
      'medgemma2-vs-gemma4-ab',
      'meta-harness-meeting-pipeline',
      'simple-assistant-router',
      'sv-clinical-benchmark-suite',
      'transparent-meeting-summarizer',
    ])

    expect(() => resolveContainedPath(workspaceRoot, '../outside.txt')).toThrow(/escapes workspace root/u)
  })

  it('emits live streaming updates during LLM execution and accepts heading aliases and warn-only gate mode', async () => {
    const workspaceRoot = await createTempWorkspace()
    const storage = new WorkflowStorage()
    const engine = new WorkflowEngine(createDefaultNodeRegistry())
    const seenPhases: string[] = []

    const result = await engine.execute(TRANSPARENT_MEETING_SUMMARIZER, {
      workspaceRoot,
      activeModel: { provider: 'ollama', model: 'gemma4:12b-mlx' },
      signal: new AbortController().signal,
      onUpdate: (state) => {
        const phase = state.liveStreamsByNodeId?.llm_runner?.phase
        if (phase !== undefined && seenPhases[seenPhases.length - 1] !== phase) {
          seenPhases.push(phase)
        }
      },
      callLlm: async (req) => {
        req.onStream?.({
          phase: 'thinking',
          elapsedMs: 120,
          reasoningChars: 42,
          responseChars: 0,
          reasoningText: 'Thinking about Swedish meeting notes…',
          responseText: '',
        })
        req.onStream?.({
          phase: 'generating',
          elapsedMs: 250,
          reasoningChars: 42,
          responseChars: 110,
          reasoningText: 'Thinking about Swedish meeting notes…',
          responseText: '## Syfte & Kontext\n...',
        })
        return {
          provider: 'ollama',
          model: 'gemma4:12b-mlx',
          text: [
            '## Syfte & Kontext',
            'Planeringsmöte kring AI-stöd och transparens.',
            '## Fattade beslut',
            '- Starta med Steg 1.',
            '## Åtgärdspunkter med ansvarig',
            '- Erik: Bygger plugin.',
            '## Öppna frågor',
            '- Lokal standardmodell?',
          ].join('\n'),
          reasoning: 'Thinking about Swedish meeting notes…',
          finishReason: 'stop',
          usage: { inputTokens: 200, outputTokens: 120, totalTokens: 320 },
          durationMs: 260,
        }
      },
      readWorkspaceFile: relPath => storage.readWorkspaceFile(workspaceRoot, relPath),
      writeWorkspaceFile: (relPath, content) => storage.writeWorkspaceFile(workspaceRoot, relPath, content),
    })

    expect(seenPhases).toEqual(['thinking', 'generating'])
    expect(result.status).toBe('success')
    expect(result.nodeStatuses.format_gate).toBe('success')
  })

  it('skips llm.self_repair cleanly when Gate: JSON Schema Landing passes even if optional context wires are active', async () => {
    const workspaceRoot = await createTempWorkspace()
    const storage = new WorkflowStorage()
    await storage.ensureSeeded(workspaceRoot)
    const engine = new WorkflowEngine(createDefaultNodeRegistry())

    const result = await engine.execute(DOC_CLASSIFY_CONTRASTIVE_BASELINE, {
      workspaceRoot,
      activeModel: { provider: 'ollama', model: 'gemma4:12b-mlx' },
      signal: new AbortController().signal,
      callLlm: async () => ({
        provider: 'ollama',
        model: 'gemma4:12b-mlx',
        text: JSON.stringify({
          documentType: 'HR & Personuppgifter',
          securityClass: 'RÖD',
          retentionYears: 2,
          archiveRequired: false,
          rationale: 'Innehåller personnummer och löneuppgifter för specifik anställd.',
        }),
        finishReason: 'stop',
        usage: { inputTokens: 120, outputTokens: 60, totalTokens: 180 },
        durationMs: 40,
      }),
      readWorkspaceFile: relPath => storage.readWorkspaceFile(workspaceRoot, relPath),
      writeWorkspaceFile: (relPath, content) => storage.writeWorkspaceFile(workspaceRoot, relPath, content),
    })

    expect(result.status).toBe('success')
    expect(result.nodeStatuses.schema_gate).toBe('success')
    expect(result.nodeStatuses.schema_repair).toBe('skipped')
    expect(result.nodeStatuses.merge_result).toBe('success')
    expect(result.summary?.failedNodes).toEqual([])
  })

  it('skips deleted/stale session or default models in pickAvailableModel and prefers generative models over embeddings', () => {
    const deletedSession = { provider: 'ollama', model: 'gemma4:12b-mlx' }
    const deletedDefault = { provider: 'ollama', model: 'old-deleted-model' }
    const catalog = [
      { provider: 'ollama', providerName: 'Ollama', model: 'bge-m3:latest', name: 'bge-m3', label: 'bge-m3 (Ollama)' },
      { provider: 'ollama', providerName: 'Ollama', model: 'embeddinggemma:latest', name: 'embeddinggemma', label: 'embeddinggemma (Ollama)' },
      { provider: 'ollama', providerName: 'Ollama', model: 'alibayram/medgemma:27b', name: 'medgemma:27b', label: 'medgemma:27b (Ollama)' },
    ]
    const resolved = pickAvailableModel([deletedSession, deletedDefault], catalog, deletedDefault)
    expect(resolved.provider).toBe('ollama')
    expect(resolved.model).toBe('alibayram/medgemma:27b')

    const validDefault = { provider: 'ollama', model: 'alibayram/medgemma:27b' }
    const resolvedWithLiveDefault = pickAvailableModel([deletedSession, validDefault], catalog, deletedDefault)
    expect(resolvedWithLiveDefault.model).toBe('alibayram/medgemma:27b')
  })
})
