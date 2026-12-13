/**
 * Unit tests for Prio 1 (class-aware & contrastive TF-IDF retrieval + labeled
 * example harvesting) and Prio 2 (end-to-end multi-trial Workflow Benchmark).
 */

import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { WorkflowEngine } from '../src/engine.ts'
import { DOC_CLASSIFY_BENCHMARK_SUITE, DOC_CLASSIFY_CONTRASTIVE_BASELINE } from '../src/presets.ts'
import { createDefaultNodeRegistry } from '../src/registry.ts'
import { DOC_CLASSIFICATION_DEV_DATASET, DOC_CLASSIFICATION_SEED_EXAMPLES } from '../src/seed-data.ts'
import { WorkflowStorage } from '../src/storage.ts'
import type { ModelRef, NodeLlmRequest, NodeLlmResponse, WorkflowDocument } from '../src/types.ts'

const TEST_MODEL: ModelRef = { provider: 'ollama', model: 'gemma4:12b-mlx' }
const tempDirs: string[] = []

async function makeTempWorkspace(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-node-harness-p12-'))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir !== undefined) {
      await rm(dir, { recursive: true, force: true })
    }
  }
})

describe('Prio 1: Class-Aware Example Harvester & Contrastive / Confirm-Challenge TF-IDF', () => {
  it('harvests labeled examples via label port and labelJsonPath with sha256 dedupe while staying backward compatible', async () => {
    const workspaceRoot = await makeTempWorkspace()
    const storage = new WorkflowStorage()
    const engine = new WorkflowEngine(createDefaultNodeRegistry())

    // Seed a legacy example without `label` or `sha256` to confirm backward compatibility.
    await storage.writeWorkspaceFile(
      workspaceRoot,
      '.dsh-examples/class-bank.json',
      JSON.stringify([
        {
          id: 'legacy_1',
          title: 'Legacy Meeting Note',
          input: 'Äldre mötesanteckning utan klass.',
          output: '## Syfte & Kontext\n- Legacy.',
          tags: ['legacy'],
        },
      ], null, 2),
    )

    const workflow: WorkflowDocument = {
      schemaVersion: 1,
      id: 'test-harvest-label',
      manifest: {
        name: 'Harvest Labeled Example',
        version: '1.0.0',
        description: 'Tests label extraction via labelJsonPath and sha256 dedupe.',
        author: 'Test',
        updatedAt: '2026-12-11T13:00:00.000Z',
        targetModel: { optimizedForModel: 'gemma4:12b-mlx', compatibleFamilies: ['gemma4'], optimizationNotes: 'Test' },
      },
      nodes: [
        {
          id: 'doc',
          type: 'input.document',
          position: { x: 0, y: 0 },
          params: {
            sourceMode: 'inline',
            text: 'Personuppgiftsbiträdesavtal (PUB-avtal) för ny molntjänst som ska signeras av juridik.',
          },
        },
        {
          id: 'prompt',
          type: 'context.prompt_builder',
          position: { x: 200, y: 0 },
          params: { systemPrompt: 'Klassificera', userTemplate: '{{source}}', outputFormat: 'json' },
        },
        {
          id: 'llm',
          type: 'llm.model_runner',
          position: { x: 400, y: 0 },
          params: { temperature: 0.1 },
        },
        {
          id: 'harvester',
          type: 'memory.example_harvester',
          position: { x: 600, y: 0 },
          params: {
            examplesFile: '.dsh-examples/class-bank.json',
            labelJsonPath: 'documentType',
            minScoreToHarvest: 0.5,
            tags: 'classified, pub',
          },
        },
      ],
      edges: [
        { id: 'e1', source: 'doc', sourceHandle: 'document', target: 'prompt', targetHandle: 'document' },
        { id: 'e2', source: 'prompt', sourceHandle: 'prompt', target: 'llm', targetHandle: 'prompt' },
        { id: 'e3', source: 'doc', sourceHandle: 'document', target: 'harvester', targetHandle: 'source' },
        { id: 'e4', source: 'llm', sourceHandle: 'response', target: 'harvester', targetHandle: 'output' },
      ],
    }

    const mockLlm = async (_req: NodeLlmRequest): Promise<NodeLlmResponse> => ({
      provider: TEST_MODEL.provider,
      model: TEST_MODEL.model,
      text: '{"documentType":"Avtal","securityClass":"GUL","retentionYears":10,"archiveRequired":true}',
      finishReason: 'stop',
      usage: { inputTokens: 20, outputTokens: 15, totalTokens: 35 },
      durationMs: 12,
    })

    const run1 = await engine.execute(workflow, {
      workspaceRoot,
      activeModel: TEST_MODEL,
      signal: new AbortController().signal,
      callLlm: mockLlm,
      readWorkspaceFile: rel => storage.readWorkspaceFile(workspaceRoot, rel),
      writeWorkspaceFile: (rel, content) => storage.writeWorkspaceFile(workspaceRoot, rel, content),
    })

    expect(run1.status).toBe('success')
    expect(run1.tracesByNodeId.harvester?.metrics?.harvested).toBe(true)
    expect(run1.tracesByNodeId.harvester?.metrics?.harvestLabel).toBe('Avtal')

    const bankRaw = await readFile(join(workspaceRoot, '.dsh-examples/class-bank.json'), 'utf8')
    const bank = JSON.parse(bankRaw) as Array<Record<string, unknown>>
    expect(bank).toHaveLength(2)
    expect(bank[0]?.id).toBe('legacy_1')
    expect(bank[1]?.label).toBe('Avtal')
    expect(typeof bank[1]?.sha256).toBe('string')
    expect((bank[1]?.sha256 as string).length).toBe(64)
    expect(typeof bank[1]?.createdAt).toBe('string')

    // Re-running with identical content must deduplicate via sha256.
    const run2 = await engine.execute(workflow, {
      workspaceRoot,
      activeModel: TEST_MODEL,
      signal: new AbortController().signal,
      callLlm: mockLlm,
      readWorkspaceFile: rel => storage.readWorkspaceFile(workspaceRoot, rel),
      writeWorkspaceFile: (rel, content) => storage.writeWorkspaceFile(workspaceRoot, rel, content),
    })
    expect(run2.tracesByNodeId.harvester?.metrics?.harvestDuplicate).toBe(true)
    const bankAfter = JSON.parse(await readFile(join(workspaceRoot, '.dsh-examples/class-bank.json'), 'utf8')) as unknown[]
    expect(bankAfter).toHaveLength(2)
  })

  it('supports label_primed_contrastive and confirm_challenge retrieval modes with safe fallback', async () => {
    const workspaceRoot = await makeTempWorkspace()
    const storage = new WorkflowStorage()
    const registry = createDefaultNodeRegistry()
    const retriever = registry.get('context.tfidf_retriever')
    expect(retriever).toBeDefined()

    const labeledBank = [
      {
        id: 'ex_avtal_1',
        title: 'PUB-avtal molntjänst',
        label: 'Avtal',
        input: 'Personuppgiftsbiträdesavtal (PUB-avtal) mellan kommunen och molnleverantör avseende GDPR och sekretess vid signering.',
        output: '{"documentType":"Avtal","securityClass":"GUL"}',
      },
      {
        id: 'ex_policy_1',
        title: 'Moln- och GDPR-policy',
        label: 'Policy',
        input: 'Intern riktlinje och policy för hur kommunen ska bedöma molntjänster och teckna personuppgiftsbiträdesavtal (PUB-avtal) enligt GDPR.',
        output: '{"documentType":"Policy","securityClass":"GRÖN"}',
      },
      {
        id: 'ex_faktura_1',
        title: 'Konsultfaktura GDPR',
        label: 'Faktura',
        input: 'Faktura 4418 på 48 000 SEK exkl moms för juridisk GDPR-granskning av molntjänst. Förfallodatum 30 dagar.',
        output: '{"documentType":"Faktura","securityClass":"GUL"}',
      },
      {
        id: 'ex_avtal_2',
        title: 'Ramavtal IT-drift',
        label: 'Avtal',
        input: 'Ramavtal för IT-drift och supporttjänster under tre år. Parterna undertecknar sekretessbilaga.',
        output: '{"documentType":"Avtal","securityClass":"GUL"}',
      },
    ]

    await storage.writeWorkspaceFile(
      workspaceRoot,
      '.dsh-examples/labeled.json',
      JSON.stringify(labeledBank, null, 2),
    )

    const baseCtx = {
      workspaceRoot,
      runId: 'test_run',
      workflowSlug: 'test',
      activeModel: TEST_MODEL,
      signal: new AbortController().signal,
      emitStream: () => {},
      callLlm: async (): Promise<NodeLlmResponse> => {
        throw new Error('Zero-token retriever must never call LLM')
      },
      readWorkspaceFile: (rel: string) => storage.readWorkspaceFile(workspaceRoot, rel),
      writeWorkspaceFile: (rel: string, content: string) => storage.writeWorkspaceFile(workspaceRoot, rel, content),
    }

    const queryText = 'Granskning av nytt personuppgiftsbiträdesavtal (PUB-avtal) för molntjänst enligt GDPR och sekretess.'

    // 1. label_primed_contrastive mode
    const contrastiveOutcome = await retriever!.execute(
      { text: queryText },
      {
        mode: 'label_primed_contrastive',
        examplesFile: '.dsh-examples/labeled.json',
        pairCount: 2,
      },
      baseCtx,
    )

    const formattedContrastive = String(contrastiveOutcome.outputs.examples)
    expect(formattedContrastive).toContain('[GILTIGA KLASSER]')
    expect(formattedContrastive).toContain('[REPRESENTATIVA EXEMPEL PER KLASS]')
    expect(formattedContrastive).toContain('[KONTRASTIVA GRÄNSFALL (LIKNANDE TEXT, OLIKA BESLUT)]')
    expect(String(contrastiveOutcome.outputs.labelPrimer)).toContain('Avtal')
    expect(String(contrastiveOutcome.outputs.labelPrimer)).toContain('Policy')
    expect(String(contrastiveOutcome.outputs.labelPrimer)).toContain('Faktura')

    const pairs = contrastiveOutcome.outputs.contrastivePairs as Array<{ labelA: string; labelB: string; pairSimAB: number }>
    expect(pairs.length).toBe(2)
    for (const pair of pairs) {
      expect(pair.labelA).not.toBe(pair.labelB)
    }
    // Closest boundary pair should pit Avtal against Policy (both discuss PUB-avtal + molntjänst + GDPR).
    expect([pairs[0]?.labelA, pairs[0]?.labelB].sort()).toEqual(['Avtal', 'Policy'])

    // 2. confirm_challenge mode with JSON draftLabel
    const ccOutcome = await retriever!.execute(
      { text: queryText, draftLabel: '{"documentType":"Avtal"}' },
      {
        mode: 'confirm_challenge',
        examplesFile: '.dsh-examples/labeled.json',
        confirmCount: 2,
        challengeCount: 2,
      },
      baseCtx,
    )

    const formattedCC = String(ccOutcome.outputs.examples)
    expect(formattedCC).toContain('[PRELIMINÄRT UTKAST: Avtal]')
    expect(formattedCC).toContain('[TALAR FÖR Avtal (CONFIRMERS)]')
    expect(formattedCC).toContain('[UTMANANDE MOTEXEMPEL (CHALLENGERS)]')

    const ccMatches = ccOutcome.outputs.matches as Array<{ label: string; role: string }>
    const confirmers = ccMatches.filter(m => m.role === 'confirmer')
    const challengers = ccMatches.filter(m => m.role === 'challenger')
    expect(confirmers.length).toBe(2)
    expect(confirmers.every(m => m.label === 'Avtal')).toBe(true)
    expect(challengers.length).toBe(2)
    expect(challengers.every(m => m.label !== 'Avtal')).toBe(true)

    // 3. confirm_challenge without draftLabel safely falls back to top_k
    const fallbackOutcome = await retriever!.execute(
      { text: queryText },
      {
        mode: 'confirm_challenge',
        examplesFile: '.dsh-examples/labeled.json',
        topK: 2,
      },
      baseCtx,
    )
    expect(fallbackOutcome.trace.metrics?.tfidfMode).toBe('top_k')
    expect(fallbackOutcome.trace.notes?.some(n => n.includes('fell back to "top_k"'))).toBe(true)
  })
})

describe('Prio 2: End-to-End Multi-Trial Workflow Benchmark (`eval.workflow_benchmark`)', () => {
  it('runs a full target workflow across N trials per case, computes exact allPassRate & pooledCriterionPassRate, logs traces, and checks baseline promotion', async () => {
    const workspaceRoot = await makeTempWorkspace()
    const storage = new WorkflowStorage()
    const engine = new WorkflowEngine(createDefaultNodeRegistry())

    // Save a realistic multi-node target classification workflow (Input -> Prompt -> LLM -> Schema Gate -> Output).
    const targetWorkflow: WorkflowDocument = {
      schemaVersion: 1,
      id: 'target-doc-classifier',
      manifest: {
        name: 'Target Document Classifier',
        version: '1.0.0',
        description: 'End-to-end target workflow for benchmark verification.',
        author: 'Test',
        updatedAt: '2026-12-11T13:00:00.000Z',
        targetModel: { optimizedForModel: 'gemma4:12b-mlx', compatibleFamilies: ['gemma4'], optimizationNotes: 'Test' },
      },
      nodes: [
        {
          id: 'in_doc',
          type: 'input.document',
          position: { x: 0, y: 0 },
          params: { sourceMode: 'inline', text: 'Placeholder' },
        },
        {
          id: 'prompt',
          type: 'context.prompt_builder',
          position: { x: 250, y: 0 },
          params: {
            systemPrompt: 'Klassificera dokument till JSON.',
            userTemplate: 'Metadata: {{metadata}}\n\nText:\n{{source}}',
            outputFormat: 'json',
          },
        },
        {
          id: 'llm',
          type: 'llm.model_runner',
          position: { x: 500, y: 0 },
          params: { temperature: 0.1 },
        },
        {
          id: 'schema_gate',
          type: 'gate.schema_landing',
          position: { x: 750, y: 0 },
          params: {
            requiredFields: 'documentType:string\nsecurityClass:string\nretentionYears:number\narchiveRequired:boolean',
            failureMode: 'fail',
          },
        },
        {
          id: 'out',
          type: 'output.result_viewer',
          position: { x: 1000, y: 0 },
          params: { saveToFile: false, includeMetadataHeader: false },
        },
      ],
      edges: [
        { id: 'e1', source: 'in_doc', sourceHandle: 'document', target: 'prompt', targetHandle: 'document' },
        { id: 'e2', source: 'prompt', sourceHandle: 'prompt', target: 'llm', targetHandle: 'prompt' },
        { id: 'e3', source: 'llm', sourceHandle: 'response', target: 'schema_gate', targetHandle: 'content' },
        { id: 'e4', source: 'schema_gate', sourceHandle: 'pass', target: 'out', targetHandle: 'content' },
      ],
    }

    await storage.saveWorkflow(workspaceRoot, targetWorkflow)

    // Save ground-truth JSONL dataset (2 cases × 3 trials = 6 total trials).
    await storage.writeWorkspaceFile(
      workspaceRoot,
      '.dsh-evals/doc_classification_dev.jsonl',
      [
        JSON.stringify({
          id: 'doc_001',
          input: 'PUB-avtal för ny molntjänst med GDPR-krav.',
          metadata: { currentPath: 'inkorg/avtal_2026.md' },
          expected: {
            documentType: 'Avtal',
            securityClass: 'GUL',
            retentionYears: 10,
            archiveRequired: true,
          },
        }),
        JSON.stringify({
          id: 'doc_002',
          input: 'Faktura 9901 på 25 000 SEK inkl moms.',
          metadata: { currentPath: 'ekonomi/faktura_9901.md' },
          expected: {
            documentType: 'Faktura',
            securityClass: 'GUL',
            retentionYears: 7,
            archiveRequired: true,
          },
        }),
      ].join('\n'),
    )

    // Seed a baseline at 50% allPassRate to verify minPromotionDelta calculation.
    await storage.writeWorkspaceFile(
      workspaceRoot,
      '.dsh-evals/baseline.json',
      JSON.stringify({ allPassRate: 0.5, pooledCriterionPassRate: 0.8 }),
    )

    const benchmarkWorkflow: WorkflowDocument = {
      schemaVersion: 1,
      id: 'benchmark-runner',
      manifest: {
        name: 'Benchmark Runner',
        version: '1.0.0',
        description: 'Runs eval.workflow_benchmark against target-doc-classifier.',
        author: 'Test',
        updatedAt: '2026-12-11T13:00:00.000Z',
        targetModel: { optimizedForModel: 'gemma4:12b-mlx', compatibleFamilies: ['gemma4'], optimizationNotes: 'Test' },
      },
      nodes: [
        {
          id: 'bench',
          type: 'eval.workflow_benchmark',
          position: { x: 0, y: 0 },
          params: {
            targetWorkflowPath: '.dsh-workflows/target-doc-classifier.json',
            datasetPath: '.dsh-evals/doc_classification_dev.jsonl',
            trialsPerCase: 3,
            minPromotionDelta: 1.0,
            baselineMetricsPath: '.dsh-evals/baseline.json',
          },
        },
        {
          id: 'viewer',
          type: 'output.rich_viewer',
          position: { x: 400, y: 0 },
          params: { displayMode: 'markdown', title: 'Benchmark Results' },
        },
      ],
      edges: [
        { id: 'b1', source: 'bench', sourceHandle: 'report', target: 'viewer', targetHandle: 'content' },
      ],
    }

    // Deterministic mock LLM:
    // - doc_001 passes all 3 trials (12/12 criteria)
    // - doc_002 passes 2 trials and misses `retentionYears` (returns 5 instead of 7) on 1 trial (11/12 criteria)
    // Total: 5/6 trials all-pass (83.33%), 23/24 pooled criteria (95.83%).
    let doc2Calls = 0
    const mockLlm = async (req: NodeLlmRequest): Promise<NodeLlmResponse> => {
      if (req.prompt.includes('PUB-avtal')) {
        expect(req.prompt).toContain('inkorg/avtal_2026.md')
        return {
          provider: TEST_MODEL.provider,
          model: TEST_MODEL.model,
          text: '{"documentType":"Avtal","securityClass":"GUL","retentionYears":10,"archiveRequired":true}',
          finishReason: 'stop',
          usage: { inputTokens: 100, outputTokens: 30, totalTokens: 130 },
          durationMs: 25,
        }
      }
      doc2Calls += 1
      const retentionYears = doc2Calls === 2 ? 5 : 7
      return {
        provider: TEST_MODEL.provider,
        model: TEST_MODEL.model,
        text: JSON.stringify({
          documentType: 'Faktura',
          securityClass: 'GUL',
          retentionYears,
          archiveRequired: true,
        }),
        finishReason: 'stop',
        usage: { inputTokens: 90, outputTokens: 30, totalTokens: 120 },
        durationMs: 20,
      }
    }

    const result = await engine.execute(benchmarkWorkflow, {
      workspaceRoot,
      activeModel: TEST_MODEL,
      signal: new AbortController().signal,
      callLlm: mockLlm,
      readWorkspaceFile: rel => storage.readWorkspaceFile(workspaceRoot, rel),
      writeWorkspaceFile: (rel, content) => storage.writeWorkspaceFile(workspaceRoot, rel, content),
      loadWorkflow: idOrPath => storage.loadWorkflow(workspaceRoot, idOrPath),
      loadRunTrace: (slug, id) => storage.loadRun(workspaceRoot, slug, id),
    })

    expect(result.status).toBe('success')
    const benchTrace = result.tracesByNodeId.bench
    expect(benchTrace?.status).toBe('success')

    const parsed = benchTrace?.parsedOutput as {
      allPassCount: number
      totalTrials: number
      allPassRate: number
      matchedCriteria: number
      totalCriteria: number
      pooledCriterionPassRate: number
      pareto: { meanTokensPerTrial: number; totalTokens: number }
      baselineComparison: { promoted: boolean; deltaAllPassPct: number }
    }
    expect(parsed.totalTrials).toBe(6)
    expect(parsed.allPassCount).toBe(5)
    expect(parsed.allPassRate).toBeCloseTo(5 / 6, 3)
    expect(parsed.matchedCriteria).toBe(23)
    expect(parsed.totalCriteria).toBe(24)
    expect(parsed.pooledCriterionPassRate).toBeCloseTo(23 / 24, 3)
    expect(parsed.pareto.totalTokens).toBe(3 * 130 + 3 * 120)
    expect(parsed.baselineComparison.promoted).toBe(true)
    expect(parsed.baselineComparison.deltaAllPassPct).toBeGreaterThan(30)

    // Verify failed trial trace was persisted to disk and reported cleanly.
    const runs = await storage.listRuns(workspaceRoot, 20)
    const targetRuns = runs.filter(r => r.workflowSlug === 'target-doc-classifier')
    expect(targetRuns).toHaveLength(6)
    const firstTargetRunDir = join(workspaceRoot, targetRuns[0]!.runDir, 'run_summary.json')
    expect((await stat(firstTargetRunDir)).isFile()).toBe(true)

    // Verify Rich Viewer received Markdown report.
    expect(result.tracesByNodeId.viewer?.preview?.kind).toBe('markdown')
    expect(result.tracesByNodeId.viewer?.preview?.content).toContain('Workflow Multi-Trial Benchmark')
    expect(result.tracesByNodeId.viewer?.preview?.content).toContain('retentionYears')
  })

  it('blocks infinite recursion when targetWorkflowPath points to itself', async () => {
    const workspaceRoot = await makeTempWorkspace()
    const storage = new WorkflowStorage()
    const engine = new WorkflowEngine(createDefaultNodeRegistry())

    const selfReferential: WorkflowDocument = {
      schemaVersion: 1,
      id: 'self-loop-benchmark',
      manifest: {
        name: 'Self Loop Benchmark',
        version: '1.0.0',
        description: 'Points to itself to verify recursion guard.',
        author: 'Test',
        updatedAt: '2026-12-11T13:00:00.000Z',
        targetModel: { optimizedForModel: 'gemma4:12b-mlx', compatibleFamilies: ['gemma4'], optimizationNotes: 'Test' },
      },
      nodes: [
        {
          id: 'bench',
          type: 'eval.workflow_benchmark',
          position: { x: 0, y: 0 },
          params: {
            targetWorkflowPath: '.dsh-workflows/self-loop-benchmark.json',
            inlineDatasetJsonl: '{"id":"c1","input":"hello","expected":{"ok":true}}',
            trialsPerCase: 1,
          },
        },
      ],
      edges: [],
    }

    await storage.saveWorkflow(workspaceRoot, selfReferential)

    const result = await engine.execute(selfReferential, {
      workspaceRoot,
      activeModel: TEST_MODEL,
      signal: new AbortController().signal,
      callLlm: async (): Promise<NodeLlmResponse> => {
        throw new Error('Should never invoke LLM on blocked recursive workflow')
      },
      readWorkspaceFile: rel => storage.readWorkspaceFile(workspaceRoot, rel),
      writeWorkspaceFile: (rel, content) => storage.writeWorkspaceFile(workspaceRoot, rel, content),
      loadWorkflow: idOrPath => storage.loadWorkflow(workspaceRoot, idOrPath),
    })

    expect(result.status).toBe('fail')
    expect(result.tracesByNodeId.bench?.error).toContain('Recursion guard')
  })

  it('seeds doc_classification_seed.json (12 examples), doc_classification_dev.jsonl (7 cases), and executes doc-classify-contrastive-baseline via benchmark suite', async () => {
    const workspaceRoot = await makeTempWorkspace()
    const storage = new WorkflowStorage()
    await storage.ensureSeeded(workspaceRoot)

    const seedRaw = await readFile(join(workspaceRoot, '.dsh-examples/doc_classification_seed.json'), 'utf8')
    const seedExamples = JSON.parse(seedRaw) as Array<{ label: string; output: string }>
    expect(seedExamples).toHaveLength(12)
    expect(new Set(seedExamples.map(e => e.label))).toEqual(
      new Set(['Avtal & Juridik', 'HR & Personuppgifter', 'Mötesprotokoll / APT', 'IT- & Driftavvikelse']),
    )
    expect(DOC_CLASSIFICATION_SEED_EXAMPLES).toHaveLength(12)

    const devRaw = await readFile(join(workspaceRoot, '.dsh-evals/doc_classification_dev.jsonl'), 'utf8')
    const devRows = devRaw.trim().split('\n').map(line => JSON.parse(line) as { id: string; expected: Record<string, unknown> })
    expect(devRows).toHaveLength(7)
    expect(DOC_CLASSIFICATION_DEV_DATASET).toHaveLength(7)

    // Verify seeded contrastive baseline workflow loads cleanly.
    const loadedBaseline = await storage.loadWorkflow(workspaceRoot, '.dsh-workflows/doc-classify-contrastive-baseline.json')
    expect(loadedBaseline.id).toBe(DOC_CLASSIFY_CONTRASTIVE_BASELINE.id)

    const engine = new WorkflowEngine(createDefaultNodeRegistry())
    // Run a 1-trial benchmark of the real seeded contrastive baseline workflow on 2 cases to verify end-to-end wiring.
    const smokeSuite: WorkflowDocument = {
      ...DOC_CLASSIFY_BENCHMARK_SUITE,
      nodes: DOC_CLASSIFY_BENCHMARK_SUITE.nodes
        .filter(n => n.id !== 'trace_analyzer')
        .map(n => (
          n.id === 'workflow_bench'
            ? { ...n, params: { ...n.params, trialsPerCase: 1, maxCases: 2 } }
            : n
        )),
      edges: DOC_CLASSIFY_BENCHMARK_SUITE.edges.filter(e => e.target !== 'trace_analyzer'),
    }

    const mockLlm = async (req: NodeLlmRequest): Promise<NodeLlmResponse> => {
      // Confirm contrastive retrieval sections were injected into the prompt.
      expect(req.prompt).toContain('[GILTIGA KLASSER]')
      expect(req.prompt).toContain('[REPRESENTATIVA EXEMPEL PER KLASS]')
      expect(req.prompt).toContain('[KONTRASTIVA GRÄNSFALL (LIKNANDE TEXT, OLIKA BESLUT)]')

      if (req.prompt.includes('CloudDesk AB')) {
        return {
          provider: TEST_MODEL.provider,
          model: TEST_MODEL.model,
          text: JSON.stringify({
            documentType: 'Avtal & Juridik',
            securityClass: 'GUL',
            archiveRequired: true,
            rationale: 'PUB-avtal med extern molnleverantör.',
          }),
          finishReason: 'stop',
          usage: { inputTokens: 140, outputTokens: 45, totalTokens: 185 },
          durationMs: 18,
        }
      }
      return {
        provider: TEST_MODEL.provider,
        model: TEST_MODEL.model,
        text: JSON.stringify({
          documentType: 'HR & Personuppgifter',
          securityClass: 'RÖD',
          archiveRequired: true,
          rationale: 'Individuellt anställningsavtal med personnummer och lön.',
        }),
        finishReason: 'stop',
        usage: { inputTokens: 150, outputTokens: 48, totalTokens: 198 },
        durationMs: 21,
      }
    }

    const run = await engine.execute(smokeSuite, {
      workspaceRoot,
      activeModel: TEST_MODEL,
      signal: new AbortController().signal,
      callLlm: mockLlm,
      readWorkspaceFile: rel => storage.readWorkspaceFile(workspaceRoot, rel),
      writeWorkspaceFile: (rel, content) => storage.writeWorkspaceFile(workspaceRoot, rel, content),
      loadWorkflow: idOrPath => storage.loadWorkflow(workspaceRoot, idOrPath),
      loadRunTrace: (slug, id) => storage.loadRun(workspaceRoot, slug, id),
    })

    expect(run.status).toBe('success')
    expect(run.tracesByNodeId.workflow_bench?.metrics?.benchmarkAllPassRate).toBe(1)
    expect(run.tracesByNodeId.workflow_bench?.metrics?.benchmarkPooledCriterionPassRate).toBe(1)
    expect(run.tracesByNodeId.bench_viewer?.preview?.kind).toBe('markdown')
  })
})
