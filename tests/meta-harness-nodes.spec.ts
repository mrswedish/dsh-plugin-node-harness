import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  createDefaultNodeRegistry,
  DOC_TRIAGE_CLASSIFIER,
  META_HARNESS_MEETING_PIPELINE,
  WorkflowEngine,
  WorkflowStorage,
} from '../src/index.ts'
import type { WorkflowDocument } from '../src/types.ts'

const tempDirs: string[] = []

async function createTempWorkspace(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-meta-harness-'))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir !== undefined) await rm(dir, { recursive: true, force: true })
  }
})

describe('Meta-Harness Step-2 nodes (Groups A, B, and C)', () => {
  it('registers all 31 Step-1, Meta-Harness, embedding, decision-cascade, clinical SV, batch, privacy, benchmark, and preview nodes in the default registry', () => {
    const registry = createDefaultNodeRegistry()
    expect(registry.list().length).toBe(31)
    expect(registry.get('transform.text_preprocessor')).toBeDefined()
    expect(registry.get('transform.clinical_sv_bridge')).toBeDefined()
    expect(registry.get('gate.icd10_se_validator')).toBeDefined()
    expect(registry.get('eval.clinical_ab_report')).toBeDefined()
    expect(registry.get('router.lexical')).toBeDefined()
    expect(registry.get('flow.for_each_file')).toBeDefined()
    expect(registry.get('gate.pii_redactor')).toBeDefined()
    expect(registry.get('eval.workflow_benchmark')).toBeDefined()
    expect(registry.get('context.embedding_retriever')).toBeDefined()
    expect(registry.get('model.embedding_classifier')).toBeDefined()
    expect(registry.get('router.decision_model')).toBeDefined()
    expect(registry.get('eval.pareto_compare')).toBeDefined()
    expect(registry.get('context.tfidf_retriever')).toBeDefined()
    expect(registry.get('gate.schema_landing')).toBeDefined()
    expect(registry.get('gate.hallucination_check')).toBeDefined()
    expect(registry.get('gate.human_review')).toBeDefined()
    expect(registry.get('llm.self_repair')).toBeDefined()
    expect(registry.get('flow.branch_merge')).toBeDefined()
    expect(registry.get('flow.map_reduce_chunks')).toBeDefined()
    expect(registry.get('flow.ab_compare')).toBeDefined()
    expect(registry.get('eval.deterministic_scorer')).toBeDefined()
    expect(registry.get('eval.llm_judge')).toBeDefined()
    expect(registry.get('eval.dataset_batch_runner')).toBeDefined()
    expect(registry.get('memory.example_harvester')).toBeDefined()
    expect(registry.get('meta.trace_analyzer')).toBeDefined()
    expect(registry.get('output.rich_viewer')).toBeDefined()
  })

  it('catches hallucinated entities in Grounding Gate, repairs via Guided Self-Repair, merges, and persists eval_metrics.json', async () => {
    const workspaceRoot = await createTempWorkspace()
    const storage = new WorkflowStorage()
    const engine = new WorkflowEngine(createDefaultNodeRegistry())
    let callCount = 0

    const result = await engine.execute(META_HARNESS_MEETING_PIPELINE, {
      workspaceRoot,
      activeModel: { provider: 'ollama', model: 'gemma4:12b-mlx' },
      signal: new AbortController().signal,
      callLlm: async () => {
        callCount += 1
        if (callCount === 1) {
          // First pass: valid format, but introduces hallucinated person, amount, and date!
          return {
            provider: 'ollama',
            model: 'gemma4:12b-mlx',
            text: [
              '## Syfte & Kontext',
              'Q1-avstämning ledd av Anders Svensson om en budget på 999000 kr den 2029-11-30.',
              '## Fattade beslut',
              '- Inför Grounding Gate och utöka pilotgruppen med 5 handläggare.',
              '## Åtgärdspunkter med ansvarig',
              '- Erik Holm bygger Grounding Gate senast 18 december. Martina tittar på testmiljöer.',
              '## Öppna frågor',
              '- Hur hanterar vi drift efter piloten?',
            ].join('\n'),
            finishReason: 'stop',
            usage: { inputTokens: 400, outputTokens: 150, totalTokens: 550 },
            durationMs: 25,
          }
        }
        // Second pass (llm.self_repair): strictly grounded!
        return {
          provider: 'ollama',
          model: 'gemma4:12b-mlx',
          text: [
            '## Syfte & Kontext',
            'Q1-avstämning om innovationsplattformen och AI-piloten med Karin Lind, Erik Holm och Sara Nyström.',
            '## Fattade beslut',
            '- Inför deterministisk Grounding Gate före utskick.',
            '- Utöka pilotgruppen med 5 handläggare i januari.',
            '## Åtgärdspunkter med ansvarig',
            '- Erik Holm: Bygger Grounding Gate senast 18 december.',
            '- Martina: Tittar på testmiljöer för startups.',
            '## Öppna frågor',
            '- Hur hanterar vi förvaltning och drift efter piloten?',
            '- Vilken lokal Ollama-modell blir standard?',
          ].join('\n'),
          finishReason: 'stop',
          usage: { inputTokens: 420, outputTokens: 140, totalTokens: 560 },
          durationMs: 20,
        }
      },
      readWorkspaceFile: relPath => storage.readWorkspaceFile(workspaceRoot, relPath),
      writeWorkspaceFile: (relPath, content) => storage.writeWorkspaceFile(workspaceRoot, relPath, content),
    })

    expect(callCount).toBe(2)
    expect(result.nodeStatuses.clean_transcript).toBe('success')
    expect(result.nodeStatuses.tfidf_examples).toBe('success')
    expect(result.nodeStatuses.format_gate).toBe('success')
    expect(result.nodeStatuses.grounding_gate).toBe('fail')
    expect(result.nodeStatuses.guided_repair).toBe('success')
    expect(result.nodeStatuses.branch_merge).toBe('success')
    expect(result.nodeStatuses.eval_scorer).toBe('success')
    expect(result.nodeStatuses.output_final).toBe('success')

    // Timestamps were stripped by clean_transcript.
    const cleanOut = result.tracesByNodeId.clean_transcript?.parsedOutput as { cleanedChars: number; originalChars: number }
    expect(cleanOut.cleanedChars).toBeLessThan(cleanOut.originalChars)

    // eval_metrics.json was written inside the run directory.
    const evalMetrics = JSON.parse(
      await readFile(join(workspaceRoot, result.runDir, 'eval_metrics.json'), 'utf8'),
    ) as { metrics: Record<string, unknown> }
    expect(evalMetrics.metrics.selfRepairTriggered).toBe(true)
    expect(typeof evalMetrics.metrics.overallScore).toBe('number')
  })

  it('routes policy documents via Lexical Router to Route B and validates JSON through Schema Landing Gate', async () => {
    const workspaceRoot = await createTempWorkspace()
    const storage = new WorkflowStorage()
    const engine = new WorkflowEngine(createDefaultNodeRegistry())

    const result = await engine.execute(DOC_TRIAGE_CLASSIFIER, {
      workspaceRoot,
      activeModel: { provider: 'ollama', model: 'gemma4:12b-mlx' },
      signal: new AbortController().signal,
      callLlm: async () => ({
        provider: 'ollama',
        model: 'gemma4:12b-mlx',
        // Wrapped in markdown fence with trailing comma to test Schema Gate repair!
        text: '```json\n{\n  "category": "policy",\n  "summary": "Granskning av PUB-avtal och GDPR-krav inför molntjänst.",\n  "priority": "high",\n  "action_items": ["Juridisk kontroll före 15 januari"],\n}\n```',
        finishReason: 'stop',
        usage: { inputTokens: 180, outputTokens: 60, totalTokens: 240 },
        durationMs: 12,
      }),
      readWorkspaceFile: relPath => storage.readWorkspaceFile(workspaceRoot, relPath),
      writeWorkspaceFile: (relPath, content) => storage.writeWorkspaceFile(workspaceRoot, relPath, content),
    })

    expect(result.status).toBe('success')
    expect(result.nodeStatuses.lexical_router).toBe('success')
    expect(result.nodeStatuses.prompt_meeting).toBe('skipped')
    expect(result.nodeStatuses.prompt_policy).toBe('success')
    expect(result.nodeStatuses.merge_prompt).toBe('success')
    expect(result.nodeStatuses.schema_gate).toBe('success')
    expect(result.nodeStatuses.output_json).toBe('success')
    expect(result.nodeStatuses.output_schema_fail).toBe('skipped')
    expect(result.summary?.metrics?.routedBranch).toBe('route_b')
    expect(result.summary?.metrics?.schemaPassed).toBe(true)
    expect(result.summary?.metrics?.schemaRepaired).toBe(true)
  })

  it('executes Eval: LLM Judge and records 1-5 scores in run_summary metrics', async () => {
    const workspaceRoot = await createTempWorkspace()
    const storage = new WorkflowStorage()
    const engine = new WorkflowEngine(createDefaultNodeRegistry())

    const judgeWorkflow: WorkflowDocument = {
      schemaVersion: 1,
      id: 'judge-smoke',
      manifest: {
        name: 'Judge Smoke',
        version: '1.0.0',
        description: 'Tests LLM Judge node.',
        author: 'Test',
        updatedAt: '2026-12-11T12:00:00.000Z',
        targetModel: {
          optimizedForModel: 'gemma4:12b-mlx',
          compatibleFamilies: ['gemma4'],
          optimizationNotes: 'Test',
        },
      },
      nodes: [
        {
          id: 'src',
          type: 'input.document',
          position: { x: 0, y: 0 },
          params: { sourceMode: 'inline', text: 'Beslut: Starta pilot i januari. Erik ansvarar.' },
        },
        {
          id: 'judge',
          type: 'eval.llm_judge',
          position: { x: 300, y: 0 },
          params: { rubric: 'Bedöm källtrohet.', modelOverride: '', temperature: 0, passThreshold: 3.5 },
        },
      ],
      edges: [
        { id: 'e1', source: 'src', sourceHandle: 'document', target: 'judge', targetHandle: 'source' },
        { id: 'e2', source: 'src', sourceHandle: 'text', target: 'judge', targetHandle: 'content' },
      ],
    }

    const result = await engine.execute(judgeWorkflow, {
      workspaceRoot,
      activeModel: { provider: 'ollama', model: 'gemma4:12b-mlx' },
      signal: new AbortController().signal,
      callLlm: async () => ({
        provider: 'ollama',
        model: 'gemma4:12b-mlx',
        text: '{"faithfulness": 5, "completeness": 4, "clarity": 5, "rationale": "Helt källtrogen och tydlig."}',
        finishReason: 'stop',
        usage: { inputTokens: 90, outputTokens: 30, totalTokens: 120 },
        durationMs: 10,
      }),
      readWorkspaceFile: relPath => storage.readWorkspaceFile(workspaceRoot, relPath),
      writeWorkspaceFile: (relPath, content) => storage.writeWorkspaceFile(workspaceRoot, relPath, content),
    })

    expect(result.status).toBe('success')
    expect(result.summary?.metrics?.judgeAverage).toBe(4.67)
    expect(result.summary?.metrics?.judgePassed).toBe(true)
  })

  it('runs learning-loop nodes (Human Review -> Few-Shot Harvester -> Rich Preview Viewer, A/B Compare, Map-Reduce, Batch Runner, Meta Trace Analyzer)', async () => {
    const workspaceRoot = await createTempWorkspace()
    const storage = new WorkflowStorage()
    const engine = new WorkflowEngine(createDefaultNodeRegistry())

    const learningWorkflow: WorkflowDocument = {
      schemaVersion: 1,
      id: 'learning-loop-smoke',
      manifest: {
        name: 'Learning Loop Smoke',
        version: '1.0.0',
        description: 'Exercises learning-loop nodes and Rich Preview Viewer.',
        author: 'Test',
        updatedAt: '2026-12-11T14:00:00.000Z',
        targetModel: {
          optimizedForModel: 'gemma4:12b-mlx',
          compatibleFamilies: ['gemma4'],
          optimizationNotes: 'Test',
        },
      },
      nodes: [
        {
          id: 'src',
          type: 'input.document',
          position: { x: 0, y: 0 },
          params: { sourceMode: 'inline', text: 'Del 1: Beslut om AI-pilot med Erik. Del 2: Budget 50000 kr och Sara granskar GDPR.' },
        },
        {
          id: 'clean',
          type: 'transform.text_preprocessor',
          position: { x: 200, y: 0 },
          params: { stripTimestamps: true, collapseWhitespace: true, maxChars: 0, chunkSizeChars: 45, chunkOverlapChars: 10 },
        },
        {
          id: 'mr',
          type: 'flow.map_reduce_chunks',
          position: { x: 400, y: 0 },
          params: { mapPrompt: 'Extrahera: {{chunk}}', reducePrompt: 'Slå ihop: {{extracts}}', modelOverride: '', maxChunks: 4 },
        },
        {
          id: 'ab',
          type: 'flow.ab_compare',
          position: { x: 600, y: 0 },
          params: { labelA: 'MapReduce', labelB: 'Source', expectedTerms: 'Erik, Sara' },
        },
        {
          id: 'human',
          type: 'gate.human_review',
          position: { x: 800, y: 0 },
          params: { decision: 'approved', reviewerNote: 'Looks grounded!' },
        },
        {
          id: 'harvest',
          type: 'memory.example_harvester',
          position: { x: 1000, y: 0 },
          params: { examplesFile: '.dsh-examples/harvested-test.json', minScoreToHarvest: 0.5, tags: 'verified' },
        },
        {
          id: 'viewer',
          type: 'output.rich_viewer',
          position: { x: 1200, y: 0 },
          width: 480,
          height: 360,
          params: { renderMode: 'markdown', caption: 'Godkänd sammanfattning' },
        },
        {
          id: 'batch',
          type: 'eval.dataset_batch_runner',
          position: { x: 0, y: 300 },
          params: {
            datasetFile: '',
            inlineDatasetJson: JSON.stringify([{ id: 'c1', input: 'Anna ansvarar.', expectedTerms: ['Anna'] }]),
            promptInstruction: '{{source}}',
            modelOverride: '',
            maxCases: 2,
          },
        },
        {
          id: 'meta',
          type: 'meta.trace_analyzer',
          position: { x: 300, y: 300 },
          params: { targetWorkflowSlug: 'learning-loop-smoke', maxRuns: 3, saveProposalPath: 'output/proposal.md' },
        },
      ],
      edges: [
        { id: 'e1', source: 'src', sourceHandle: 'document', target: 'clean', targetHandle: 'document' },
        { id: 'e2', source: 'clean', sourceHandle: 'chunks', target: 'mr', targetHandle: 'chunks' },
        { id: 'e3', source: 'mr', sourceHandle: 'reduced', target: 'ab', targetHandle: 'variant_a' },
        { id: 'e4', source: 'src', sourceHandle: 'text', target: 'ab', targetHandle: 'variant_b' },
        { id: 'e5', source: 'ab', sourceHandle: 'winnerText', target: 'human', targetHandle: 'content' },
        { id: 'e6', source: 'src', sourceHandle: 'document', target: 'harvest', targetHandle: 'source' },
        { id: 'e7', source: 'human', sourceHandle: 'approved', target: 'harvest', targetHandle: 'output' },
        { id: 'e8', source: 'human', sourceHandle: 'approved', target: 'viewer', targetHandle: 'content' },
      ],
    }

    const result = await engine.execute(learningWorkflow, {
      workspaceRoot,
      activeModel: { provider: 'ollama', model: 'gemma4:12b-mlx' },
      signal: new AbortController().signal,
      callLlm: async (req) => ({
        provider: 'ollama',
        model: 'gemma4:12b-mlx',
        text: req.prompt.includes('Anna')
          ? 'Anna ansvarar för leveransen.'
          : '## Syfte & Kontext\nAI-pilot med Erik och Sara (50000 kr, GDPR).',
        finishReason: 'stop',
        usage: { inputTokens: 60, outputTokens: 25, totalTokens: 85 },
        durationMs: 8,
      }),
      readWorkspaceFile: relPath => storage.readWorkspaceFile(workspaceRoot, relPath),
      writeWorkspaceFile: (relPath, content) => storage.writeWorkspaceFile(workspaceRoot, relPath, content),
      listRecentRuns: (slug, limit) => storage.listRuns(workspaceRoot, limit).then(items => (slug ? items.filter(i => i.workflowSlug === slug) : items)),
      loadRunTrace: (slug, id) => storage.loadRun(workspaceRoot, slug, id),
    })

    expect(result.status).toBe('success')
    expect(result.nodeStatuses.mr).toBe('success')
    expect(result.nodeStatuses.ab).toBe('success')
    expect(result.nodeStatuses.human).toBe('success')
    expect(result.nodeStatuses.harvest).toBe('success')
    expect(result.nodeStatuses.viewer).toBe('success')
    expect(result.nodeStatuses.batch).toBe('success')
    expect(result.nodeStatuses.meta).toBe('success')
    expect(result.tracesByNodeId.viewer?.preview?.kind).toBe('markdown')
    expect(result.summary?.metrics?.harvested).toBe(true)
    expect(result.summary?.metrics?.batchPassRate).toBe(1)

    const harvestedBank = JSON.parse(await readFile(join(workspaceRoot, '.dsh-examples', 'harvested-test.json'), 'utf8')) as unknown[]
    expect(harvestedBank.length).toBe(1)
    const proposalMd = await readFile(join(workspaceRoot, 'output', 'proposal.md'), 'utf8')
    expect(proposalMd.length).toBeGreaterThan(10)
  })
})
