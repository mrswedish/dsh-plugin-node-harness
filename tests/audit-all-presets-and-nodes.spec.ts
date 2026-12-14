/**
 * Comprehensive verification suite covering:
 * 1. Structural integrity across all 12 built-in workflows, all 31 registered nodes,
 *    every port connection, every widget parameter key/select option, and EN/SV i18n parity.
 * 2. End-to-end execution of ALL 12 `BUILTIN_WORKFLOWS` (including both Auto-Accept
 *    and Human-Review paths on `doc-classify-hybrid-cascade`).
 * 3. Direct runtime verification of ALL 31 registered node types in `NodeRegistry`.
 */

import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { topologicalOrder, WorkflowEngine, type WorkflowRunHooks } from '../src/engine.ts'
import { BUILTIN_WORKFLOWS } from '../src/presets.ts'
import { createDefaultNodeRegistry } from '../src/registry.ts'
import { WorkflowStorage } from '../src/storage.ts'
import type {
  NodeEmbeddingRequest,
  NodeEmbeddingResponse,
  NodeLlmRequest,
  NodeLlmResponse,
  WorkflowDocument,
} from '../src/types.ts'

function createRealisticMockLlm(): (req: NodeLlmRequest) => Promise<NodeLlmResponse> {
  return async (req) => {
    const combined = `${req.system ?? ''}\n${req.prompt}`
    let text = ''
    if (combined.includes('Syfte & Kontext') || combined.includes('Syfte & Kontent')) {
      text = [
        '## Syfte & Kontext',
        'Kvartalsplanering och mötesgenomgång i Mötesrum Eken den 12 mars 2026.',
        '## Fattade beslut',
        '- Starta pilot med transparent mötessammanfattare.',
        '## Åtgärdspunkter med ansvarig',
        '- Erik: Bygger nodbaserad prototyp.',
        '- Sara: Granskar GDPR och loggning.',
        '## Öppna frågor',
        '- Vilken lokal modell ska väljas som standard?',
      ].join('\n')
    } else if (combined.includes('primaryIcd10Se')) {
      const target = combined.toLowerCase()
      if (target.includes('krepitationer') || target.includes('pox 91%')) {
        text = JSON.stringify({
          primaryIcd10Se: 'J18.9',
          diagnosisSv: 'Samhällsförvärvad pneumoni',
          differentialDiagnoses: ['Akut bronkit (J20.9)', 'Lungemboli (I26.9)', 'Sepsis (A41.9)'],
          redFlags: ['Takypné med förhöjd andningsfrekvens (AF 28/min)', 'Hypoxi POX 91%'],
          reasoningSv: 'Hög feber, takypné (AF 28/min), hypoxi (POX 91%) och fokala krepitationer med högt CRP talar för akut pneumoni.',
          triageLevel: 'AKUT',
        })
      } else {
        text = JSON.stringify({
          primaryIcd10Se: 'G43.9',
          diagnosisSv: 'Migrän utan aura',
          differentialDiagnoses: ['Huvudvärk av spänningstyp (G44.2)', 'Subaraknoidalblödning (I60.9)'],
          redFlags: ['Plötslig åskknallshuvudvärk', 'Nackstyvhet eller feber'],
          reasoningSv: 'Recidiverande halvsidig pulserande huvudvärk med foto-/fonofobi och normalt neurologstatus talar för migrän.',
          triageLevel: 'PRIMÄRVÅRD',
        })
      }
    } else if (combined.includes('documentType') && combined.includes('securityClass')) {
      const targetDoc = combined.split('Dokument:').pop() ?? combined
      if (targetDoc.includes('CloudDesk') || targetDoc.includes('PUB-avtal')) {
        text = JSON.stringify({
          documentType: 'Avtal & Juridik',
          securityClass: 'GUL',
          retentionYears: 10,
          archiveRequired: true,
          rationale: 'Personuppgiftsbiträdesavtal mellan myndighet och CloudDesk AB.',
        })
      } else if (targetDoc.includes('Maria Lind') || targetDoc.includes('Anställningsavtal')) {
        text = JSON.stringify({
          documentType: 'HR & Personuppgifter',
          securityClass: 'RÖD',
          retentionYears: 50,
          archiveRequired: true,
          rationale: 'Anställningsavtal med personnummer och löneuppgifter för specifik medarbetare.',
        })
      } else {
        text = JSON.stringify({
          documentType: 'HR & Personuppgifter',
          securityClass: 'RÖD',
          retentionYears: 2,
          archiveRequired: false,
          rationale: 'Dokumentet gäller personal- och lönedata med hög skyddsnivå.',
        })
      }
    } else if (combined.includes('category') && combined.includes('priority')) {
      text = JSON.stringify({
        category: 'policy',
        summary: 'Granskning av personuppgiftsbiträdesavtal (PUB-avtal) för molntjänst.',
        priority: 'high',
        action_items: ['Kontrollera GDPR-villkor', 'Dokumentera behandling'],
      })
    } else if (combined.includes('faithfulness')) {
      text = JSON.stringify({ faithfulness: 5, completeness: 4, clarity: 5, rationale: 'Alla påståenden finns i källtexten.' })
    } else {
      text = 'Tydlig sammanfattning baserad direkt på källtexten.'
    }
    return {
      provider: req.provider ?? 'ollama',
      model: req.model ?? 'gemma4:12b-mlx',
      text,
      finishReason: 'stop',
      usage: { inputTokens: 80, outputTokens: 40, totalTokens: 120 },
      durationMs: 4,
    }
  }
}

function createKeywordMockEmbedder(): (req: NodeEmbeddingRequest) => Promise<NodeEmbeddingResponse> {
  return async (req) => {
    const vectors = req.texts.map((text) => {
      const lower = text.toLowerCase()
      return [
        lower.includes('avtal') || lower.includes('pub') || lower.includes('leverantör') || lower.includes('gdpr') ? 1 : 0.05,
        lower.includes('hr') || lower.includes('lön') || lower.includes('anställ') || lower.includes('personnummer') || lower.includes('rekryter') ? 1 : 0.05,
        lower.includes('apt') || lower.includes('möte') || lower.includes('fika') || lower.includes('protokoll') || lower.includes('arbetsplatsträff') ? 1 : 0.05,
        lower.includes('drift') || lower.includes('incident') || lower.includes('server') || lower.includes('imy') || lower.includes('vpn') ? 1 : 0.05,
        lower.includes('sekretess') ? 0.4 : 0.05,
      ]
    })
    return { provider: 'ollama', model: req.model, vectors, dimensions: 5, durationMs: 2 }
  }
}

function createHooks(
  storage: WorkflowStorage,
  workspaceRoot: string,
  executedTypes?: Set<string>,
): WorkflowRunHooks {
  return {
    workspaceRoot,
    activeModel: { provider: 'ollama', model: 'gemma4:12b-mlx' },
    signal: new AbortController().signal,
    callLlm: createRealisticMockLlm(),
    callEmbedding: createKeywordMockEmbedder(),
    readWorkspaceFile: p => storage.readWorkspaceFile(workspaceRoot, p),
    readWorkspaceDocument: p => storage.readWorkspaceDocument(workspaceRoot, p),
    readWorkspaceFolder: (d, opts) => storage.readWorkspaceFolder(
      workspaceRoot,
      d,
      opts?.recursive ?? false,
      opts?.maxFiles ?? 20,
    ),
    writeWorkspaceFile: (p, c) => storage.writeWorkspaceFile(workspaceRoot, p, c),
    listRecentRuns: async (slug, limit) => {
      const all = await storage.listRuns(workspaceRoot, limit ?? 20)
      return slug !== undefined && slug.length > 0 ? all.filter(r => r.workflowSlug === slug) : all
    },
    loadRunTrace: (slug, id) => storage.loadRun(workspaceRoot, slug, id),
    loadWorkflow: id => storage.loadWorkflow(workspaceRoot, id),
    onUpdate: (state) => {
      if (executedTypes === undefined) return
      for (const tr of Object.values(state.tracesByNodeId)) {
        if (tr.status !== 'skipped') executedTypes.add(tr.nodeType)
      }
    },
  }
}

describe('Comprehensive Audit: All 12 Presets & All 31 Nodes', () => {
  const tempDirs: string[] = []

  afterEach(async () => {
    for (const dir of tempDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('validates zero dead i18n keys, zero unknown params, valid port wiring, and valid DAGs across all 12 built-in presets', async () => {
    const registry = createDefaultNodeRegistry()
    const defs = registry.list()
    expect(defs.length).toBe(31)

    // 1. i18n completeness and zero orphan keys (read client locales without mixing TS compiler faces)
    const testDir = dirname(fileURLToPath(import.meta.url))
    const localesSrc = await readFile(join(testDir, '../src/client/locales.ts'), 'utf8')
    const i18nMarker = localesSrc.indexOf('export const NODE_TYPE_I18N')
    const enStart = localesSrc.indexOf('en: {', i18nMarker)
    const svStart = localesSrc.indexOf('sv: {', enStart)
    const enBlock = localesSrc.slice(enStart, svStart)
    const svBlock = localesSrc.slice(svStart, localesSrc.indexOf('\n}\n', svStart))
    const enKeys = [...enBlock.matchAll(/^\s+'([^']+)':\s*\{/gmu)].flatMap(m => (m[1] ? [m[1]] : []))
    const svKeys = [...svBlock.matchAll(/^\s+'([^']+)':\s*\{/gmu)].flatMap(m => (m[1] ? [m[1]] : []))

    for (const def of defs) {
      expect(enKeys).toContain(def.type)
      expect(svKeys).toContain(def.type)
    }
    for (const key of enKeys) expect(registry.get(key)).toBeDefined()
    for (const key of svKeys) expect(registry.get(key)).toBeDefined()

    // 2. Every preset node, param key, select option, edge port, and DAG topology is 100% valid
    expect(BUILTIN_WORKFLOWS.length).toBe(12)
    for (const wf of BUILTIN_WORKFLOWS) {
      expect(() => topologicalOrder(wf.nodes, wf.edges)).not.toThrow()
      const nodeMap = new Map(wf.nodes.map(n => [n.id, n]))

      for (const node of wf.nodes) {
        const def = registry.get(node.type)
        expect(def, `Unregistered node type "${node.type}" in "${wf.id}"`).toBeDefined()
        if (def === undefined) continue

        const validKeys = new Set(def.widgets.map(w => w.key))
        for (const paramKey of Object.keys(node.params)) {
          expect(validKeys.has(paramKey), `Unknown param "${paramKey}" on node "${node.id}" (${node.type}) in "${wf.id}"`).toBe(true)
        }
        for (const w of def.widgets) {
          if (w.type === 'select' && node.params[w.key] !== undefined && w.options !== undefined) {
            const val = node.params[w.key]
            expect(w.options.some(o => o.value === val), `Invalid select value "${String(val)}" on "${node.id}.${w.key}"`).toBe(true)
          }
        }
      }

      for (const edge of wf.edges) {
        const src = nodeMap.get(edge.source)
        const dst = nodeMap.get(edge.target)
        expect(src, `Missing source node "${edge.source}" for edge "${edge.id}"`).toBeDefined()
        expect(dst, `Missing target node "${edge.target}" for edge "${edge.id}"`).toBeDefined()
        if (src === undefined || dst === undefined) continue
        const srcDef = registry.get(src.type)
        const dstDef = registry.get(dst.type)
        expect(srcDef?.outputs.some(p => p.id === edge.sourceHandle), `Missing output port "${edge.sourceHandle}" on ${src.type}`).toBe(true)
        expect(dstDef?.inputs.some(p => p.id === edge.targetHandle), `Missing input port "${edge.targetHandle}" on ${dst.type}`).toBe(true)
      }
    }
  })

  it('executes every single one of the 12 built-in workflows AND all 31 registered node types cleanly', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-audit-all-'))
    tempDirs.push(root)

    const storage = new WorkflowStorage()
    await storage.ensureSeeded(root)
    const registry = createDefaultNodeRegistry()
    const engine = new WorkflowEngine(registry)
    const executedTypes = new Set<string>()
    const hooks = createHooks(storage, root, executedTypes)

    // 1. Run ALL 12 built-in presets end-to-end!
    for (const preset of BUILTIN_WORKFLOWS) {
      let wf: WorkflowDocument = preset
      if (preset.id === 'doc-classify-benchmark-suite' || preset.id === 'sv-clinical-benchmark-suite') {
        // Cap benchmark iterations in unit test while exercising full target workflow execution.
        wf = {
          ...preset,
          nodes: preset.nodes.map(n => (
            n.type === 'eval.workflow_benchmark'
              ? { ...n, params: { ...n.params, maxCases: 2, trialsPerCase: 1 } }
              : n
          )),
        }
      } else if (preset.id === 'meta-harness-meeting-pipeline') {
        // Supply coherent grounded source matching mock summarizer output for full green run.
        wf = {
          ...preset,
          nodes: preset.nodes.map(n => (
            n.type === 'input.document'
              ? {
                  ...n,
                  params: {
                    ...n.params,
                    sourceMode: 'inline',
                    text: 'Kvartalsplanering i Mötesrum Eken den 12 mars 2026. Beslut: Starta pilot med transparent mötessammanfattare. Erik bygger nodbaserad prototyp och Sara granskar GDPR och loggning. Öppen fråga: Vilken lokal modell ska väljas som standard?',
                  },
                }
              : n
          )),
        }
      }

      const res = await engine.execute(wf, hooks)
      expect(res.status, `Preset "${wf.id}" failed: ${res.error ?? JSON.stringify(res.summary?.failedNodes)}`).toBe('success')
      expect(res.summary?.finalOutput, `Preset "${wf.id}" produced empty finalOutput`).toBeDefined()
    }

    // 2. Explicitly exercise Hybrid Cascade's Escalate + Human Review branches (verifying hc_13 wiring!)
    const cascadePreset = BUILTIN_WORKFLOWS.find(w => w.id === 'doc-classify-hybrid-cascade')!
    const lowConfidenceCascade: WorkflowDocument = {
      ...cascadePreset,
      nodes: cascadePreset.nodes.map((n) => {
        if (n.id === 'input_doc') {
          return {
            ...n,
            params: { ...n.params, sourceMode: 'inline', text: 'Oklar blandad text utan tydliga signaler' },
          }
        }
        if (n.id === 'decision_gate') {
          return {
            ...n,
            params: { ...n.params, autoAcceptMinConfidence: 0.99, humanReviewMaxConfidence: 0.85 },
          }
        }
        if (n.id === 'human_checkpoint') {
          return { ...n, params: { ...n.params, decision: 'approved', reviewerNote: 'Godkänd i test' } }
        }
        return n
      }),
    }
    const cascadeHumanRes = await engine.execute(lowConfidenceCascade, hooks)
    expect(cascadeHumanRes.nodeStatuses.decision_gate).toBe('success')
    expect(cascadeHumanRes.nodeStatuses.human_checkpoint).toBe('success')

    // 3. Exercise the remaining standalone nodes not reached in the default 9 preset happy paths:
    //    - flow.map_reduce_chunks
    //    - flow.for_each_file + gate.pii_redactor (redact & restore) + memory.example_harvester + eval.llm_judge + eval.dataset_batch_runner + meta.trace_analyzer
    await mkdir(join(root, 'batch_docs'), { recursive: true })
    await writeFile(join(root, 'batch_docs', 'one.txt'), 'Personnummer 19900101-1234, mail a@b.se.', 'utf8')

    const standaloneSweep: WorkflowDocument = {
      schemaVersion: 1,
      id: 'audit-remaining-nodes',
      manifest: {
        name: 'Audit Remaining Nodes',
        version: '1.0.0',
        description: 'Exercises remaining nodes so all 31 node types are tested live.',
        author: 'audit',
        updatedAt: new Date().toISOString(),
        targetModel: { optimizedForModel: 'any', compatibleFamilies: [], optimizationNotes: '' },
      },
      nodes: [
        {
          id: 'in_batch',
          type: 'input.document',
          position: { x: 0, y: 0 },
          params: { sourceMode: 'folder', folderPath: 'batch_docs', includeSubfolders: false, maxFiles: 5 },
        },
        {
          id: 'pii_scrub',
          type: 'gate.pii_redactor',
          position: { x: 200, y: 0 },
          params: { mode: 'redact', redactPersonnummer: true, redactEmail: true, redactPhone: true, redactBankAccount: true },
        },
        {
          id: 'map_reduce',
          type: 'flow.map_reduce_chunks',
          position: { x: 400, y: 0 },
          params: { mapInstruction: 'Sammanfatta: {{chunk}}', reduceInstruction: 'Slå ihop: {{mapped}}', temperature: 0.1, maxChunks: 4 },
        },
        {
          id: 'llm_judge',
          type: 'eval.llm_judge',
          position: { x: 600, y: 0 },
          params: { rubric: 'Tydlighet 1-5', temperature: 0.1 },
        },
        {
          id: 'harvester',
          type: 'memory.example_harvester',
          position: { x: 800, y: 0 },
          params: { examplesFile: '.dsh-examples/audit-harvested.json', minScoreToHarvest: 0.5, dryRun: true },
        },
        {
          id: 'batch_runner',
          type: 'eval.dataset_batch_runner',
          position: { x: 200, y: 240 },
          params: {
            inlineDatasetJson: JSON.stringify([{ id: 'c1', input: 'Kort test', expectedTerms: ['Tydlig'] }]),
            promptInstruction: 'Svara: {{source}}',
            trialsPerCase: 1,
          },
        },
        {
          id: 'for_each',
          type: 'flow.for_each_file',
          position: { x: 400, y: 240 },
          params: { targetWorkflowPath: '.dsh-workflows/simple-assistant-router.json', maxFiles: 2, continueOnError: true },
        },
        {
          id: 'trace_analyzer',
          type: 'meta.trace_analyzer',
          position: { x: 600, y: 240 },
          params: { targetWorkflowSlug: 'transparent-meeting-summarizer', maxRuns: 2 },
        },
        {
          id: 'final_out',
          type: 'output.result_viewer',
          position: { x: 850, y: 240 },
          params: { saveToFile: false },
        },
      ],
      edges: [
        { id: 's1', source: 'in_batch', sourceHandle: 'document', target: 'pii_scrub', targetHandle: 'document' },
        { id: 's2', source: 'pii_scrub', sourceHandle: 'clean', target: 'map_reduce', targetHandle: 'text' },
        { id: 's3', source: 'map_reduce', sourceHandle: 'reduced', target: 'llm_judge', targetHandle: 'content' },
        { id: 's4', source: 'pii_scrub', sourceHandle: 'document', target: 'harvester', targetHandle: 'source' },
        { id: 's5', source: 'map_reduce', sourceHandle: 'reduced', target: 'harvester', targetHandle: 'output' },
        { id: 's6', source: 'llm_judge', sourceHandle: 'metrics', target: 'harvester', targetHandle: 'metrics' },
        { id: 's7', source: 'in_batch', sourceHandle: 'files', target: 'for_each', targetHandle: 'files' },
        { id: 's8', source: 'for_each', sourceHandle: 'report', target: 'final_out', targetHandle: 'content' },
      ],
    }

    const sweepRes = await engine.execute(standaloneSweep, hooks)
    expect(sweepRes.status).toBe('success')

    // 4. Exercise `llm.self_repair` directly when an upstream gate emits `fail`
    const repairWf: WorkflowDocument = {
      schemaVersion: 1,
      id: 'audit-self-repair',
      manifest: {
        name: 'Audit Self Repair',
        version: '1.0.0',
        description: 'Verify llm.self_repair trigger branch',
        author: 'audit',
        updatedAt: new Date().toISOString(),
        targetModel: { optimizedForModel: 'any', compatibleFamilies: [], optimizationNotes: '' },
      },
      nodes: [
        { id: 'in_r', type: 'input.document', position: { x: 0, y: 0 }, params: { sourceMode: 'inline', text: 'Fakta: Lansering 10 mars.' } },
        { id: 'gate_r', type: 'gate.format_source_check', position: { x: 200, y: 0 }, params: { requiredHeadings: 'Fattade beslut', failureMode: 'fail' } },
        { id: 'repair_r', type: 'llm.self_repair', position: { x: 400, y: 0 }, params: { repairInstruction: 'Fix missing heading.', temperature: 0.1 } },
      ],
      edges: [
        { id: 'r1', source: 'in_r', sourceHandle: 'text', target: 'gate_r', targetHandle: 'content' },
        { id: 'r2', source: 'gate_r', sourceHandle: 'fail', target: 'repair_r', targetHandle: 'validation' },
        { id: 'r3', source: 'in_r', sourceHandle: 'document', target: 'repair_r', targetHandle: 'source' },
      ],
    }
    const repairRes = await engine.execute(repairWf, hooks)
    expect(repairRes.nodeStatuses.repair_r).toBe('success')

    // Assert EVERY SINGLE ONE of the 31 registered nodes actually ran cleanly!
    const allRegisteredTypes = registry.list().map(d => d.type).sort()
    const missingTypes = allRegisteredTypes.filter(t => !executedTypes.has(t))
    expect(missingTypes).toEqual([])
    expect(executedTypes.size).toBe(31)
  })
})
