/**
 * Unit & integration tests for Local Embeddings, Hybrid RRF Retrieval,
 * Zero-LLM Embedding kNN Classification, Deterministic Policy/Confidence
 * Escalation (`router.decision_model`), and Model/Embedding Pareto Comparison
 * (`eval.pareto_compare`).
 */

import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { WorkflowEngine } from '../src/engine.ts'
import {
  DOC_CLASSIFY_HYBRID_CASCADE,
  EMBEDDING_MODEL_AB_COMPARE,
  LLM_MODEL_AB_COMPARE,
} from '../src/presets.ts'
import { createDefaultNodeRegistry } from '../src/registry.ts'
import { WorkflowStorage } from '../src/storage.ts'
import type {
  ModelRef,
  NodeEmbeddingRequest,
  NodeEmbeddingResponse,
  NodeLlmRequest,
  NodeLlmResponse,
} from '../src/types.ts'

const TEST_MODEL: ModelRef = { provider: 'ollama', model: 'gemma4:12b-mlx' }
const tempDirs: string[] = []

async function makeTempWorkspace(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-node-harness-cascade-'))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir !== undefined) await rm(dir, { recursive: true, force: true })
  }
})

/**
 * Deterministic synthetic semantic embedder mapping Swedish domain themes into
 * 4 orthogonal semantic axes so tests verify exact cosine, centroid, kNN, cache,
 * and model A vs model B accuracy behavior without requiring a live GPU.
 */
function makeMockEmbedder(options?: { readonly modelQuality?: Record<string, number> }) {
  let embedCalls = 0
  const callEmbedding = async (req: NodeEmbeddingRequest): Promise<NodeEmbeddingResponse> => {
    embedCalls += 1
    const quality = options?.modelQuality?.[req.model] ?? 1.0
    const vectors = req.texts.map((raw) => {
      const t = raw.toLowerCase()
      const avtal = (t.includes('avtal') || t.includes('pub') || t.includes('nda') || t.includes('ramavtal') || t.includes('juridik') ? 1 : 0)
        + (t.includes('sekretessförbindelse') || t.includes('clouddesk') ? 0.8 : 0)
      const hr = (t.includes('personnummer') || t.includes('anställning') || t.includes('rehab') || t.includes('kandidat') || t.includes('lön') || t.includes('hr') ? 1.4 : 0)
      const apt = (t.includes('apt') || t.includes('arbetsplatsträff') || t.includes('ledningsgrupp') || t.includes('sprint') || t.includes('protokoll') ? 1.2 : 0)
      const it = (t.includes('inc-') || t.includes('sec-') || t.includes('säkerhetsincident') || t.includes('avbrott') || t.includes('drift') || t.includes('bucket') || t.includes('vpn') ? 1.4 : 0)

      // Simulate a slightly weaker model confusing HR employment contracts with Avtal.
      if (quality < 0.8 && t.includes('anställningsavtal')) {
        return [1.2, 0.4, 0.1, 0.1]
      }
      return [avtal + 0.05, hr + 0.05, apt + 0.05, it + 0.05]
    })
    return {
      provider: 'ollama',
      model: req.model,
      vectors,
      dimensions: 4,
      durationMs: 6,
    }
  }
  return { callEmbedding, getCalls: () => embedCalls }
}

describe('Hybrid Embeddings, Decision Cascade, and Model/Embedding Comparison', () => {
  it('auto-accepts clear APT document with 0 LLM tokens and skips downstream LLM nodes in DOC_CLASSIFY_HYBRID_CASCADE', async () => {
    const workspaceRoot = await makeTempWorkspace()
    const storage = new WorkflowStorage()
    await storage.ensureSeeded(workspaceRoot)

    const engine = new WorkflowEngine(createDefaultNodeRegistry())
    const embedder = makeMockEmbedder()
    let llmCalls = 0

    const run = await engine.execute(DOC_CLASSIFY_HYBRID_CASCADE, {
      workspaceRoot,
      activeModel: TEST_MODEL,
      signal: new AbortController().signal,
      callEmbedding: embedder.callEmbedding,
      callLlm: async (): Promise<NodeLlmResponse> => {
        llmCalls += 1
        throw new Error('LLM should NOT be called on high-confidence auto_accept!')
      },
      readWorkspaceFile: rel => storage.readWorkspaceFile(workspaceRoot, rel),
      writeWorkspaceFile: (rel, content) => storage.writeWorkspaceFile(workspaceRoot, rel, content),
    })

    expect(run.status).toBe('success')
    expect(llmCalls).toBe(0)
    expect(run.tracesByNodeId.decision_gate?.metrics?.decisionOutcome).toBe('auto_accept')
    expect(run.tracesByNodeId.decision_gate?.metrics?.decisionLlmBypassed).toBe(true)
    expect(run.nodeStatuses.llm_verify).toBe('skipped')
    expect(run.nodeStatuses.confirm_challenge_retriever).toBe('skipped')
    expect(run.nodeStatuses.human_checkpoint).toBe('skipped')
    expect(run.nodeStatuses.output_json).toBe('success')
    expect(run.tracesByNodeId.rich_preview?.preview?.kind).toBe('json')

    // Confirm disk embedding cache was written.
    const cacheRaw = await readFile(join(workspaceRoot, '.dsh-examples/doc_classification_seed.embeddings.json'), 'utf8')
    const cacheJson = JSON.parse(cacheRaw) as { schemaVersion: number; entries: Record<string, number[]> }
    expect(cacheJson.schemaVersion).toBe(1)
    expect(Object.keys(cacheJson.entries).length).toBeGreaterThanOrEqual(12)
  })

  it('escalates Swedish personnummer (RÖD policy) to Confirm/Challenge + LLM + Schema Gate', async () => {
    const workspaceRoot = await makeTempWorkspace()
    const storage = new WorkflowStorage()
    await storage.ensureSeeded(workspaceRoot)

    const engine = new WorkflowEngine(createDefaultNodeRegistry())
    const embedder = makeMockEmbedder()
    let llmCalls = 0

    const hrDocWorkflow = {
      ...DOC_CLASSIFY_HYBRID_CASCADE,
      nodes: DOC_CLASSIFY_HYBRID_CASCADE.nodes.map(n => (
        n.id === 'input_doc'
          ? {
              ...n,
              params: {
                ...n.params,
                text: 'Anställningsavtal för Maria Lind (personnummer 880519-4120), månadslön 54 000 kr, provanställning.',
              },
            }
          : n
      )),
    }

    const run = await engine.execute(hrDocWorkflow, {
      workspaceRoot,
      activeModel: TEST_MODEL,
      signal: new AbortController().signal,
      callEmbedding: embedder.callEmbedding,
      callLlm: async (req: NodeLlmRequest): Promise<NodeLlmResponse> => {
        llmCalls += 1
        // Confirm confirm_challenge block was injected into verification prompt.
        expect(req.prompt).toContain('[PRELIMINÄRT UTKAST:')
        expect(req.prompt).toContain('CONFIRMERS')
        expect(req.prompt).toContain('CHALLENGERS')
        return {
          provider: TEST_MODEL.provider,
          model: TEST_MODEL.model,
          text: JSON.stringify({
            documentType: 'HR & Personuppgifter',
            securityClass: 'RÖD',
            archiveRequired: true,
            rationale: 'Individuellt anställningsavtal med personnummer.',
          }),
          finishReason: 'stop',
          usage: { inputTokens: 160, outputTokens: 45, totalTokens: 205 },
          durationMs: 25,
        }
      },
      readWorkspaceFile: rel => storage.readWorkspaceFile(workspaceRoot, rel),
      writeWorkspaceFile: (rel, content) => storage.writeWorkspaceFile(workspaceRoot, rel, content),
    })

    expect(run.status).toBe('success')
    expect(llmCalls).toBe(1)
    expect(run.tracesByNodeId.decision_gate?.metrics?.decisionOutcome).toBe('escalate_llm')
    expect(run.tracesByNodeId.decision_gate?.metrics?.decisionLlmBypassed).toBe(false)
    expect(run.nodeStatuses.confirm_challenge_retriever).toBe('success')
    expect(run.nodeStatuses.llm_verify).toBe('success')
    expect(run.nodeStatuses.schema_gate).toBe('success')
  })

  it('compares embeddinggemma-2:latest vs bge-m3 head-to-head with 0 LLM tokens via EMBEDDING_MODEL_AB_COMPARE', async () => {
    const workspaceRoot = await makeTempWorkspace()
    const storage = new WorkflowStorage()
    await storage.ensureSeeded(workspaceRoot)

    const engine = new WorkflowEngine(createDefaultNodeRegistry())
    const embedder = makeMockEmbedder({
      modelQuality: {
        'embeddinggemma-2:latest': 0.7,
        'bge-m3': 1.0,
      },
    })

    const run = await engine.execute(EMBEDDING_MODEL_AB_COMPARE, {
      workspaceRoot,
      activeModel: TEST_MODEL,
      signal: new AbortController().signal,
      callEmbedding: embedder.callEmbedding,
      callLlm: async (): Promise<NodeLlmResponse> => {
        throw new Error('Embedding comparison must use 0 generative LLM tokens')
      },
      readWorkspaceFile: rel => storage.readWorkspaceFile(workspaceRoot, rel),
      writeWorkspaceFile: (rel, content) => storage.writeWorkspaceFile(workspaceRoot, rel, content),
    })

    expect(run.status).toBe('success')
    const metrics = run.tracesByNodeId.embed_pareto?.metrics
    expect(metrics?.paretoMode).toBe('embedding_models')
    expect(metrics?.paretoWinner).toBe('BGE-M3')
    expect(Number(metrics?.candidateBAccuracy)).toBeGreaterThan(Number(metrics?.candidateAAccuracy))
    expect(run.tracesByNodeId.embed_report_viewer?.preview?.kind).toBe('markdown')
    expect(run.tracesByNodeId.embed_report_viewer?.preview?.content).toContain('EmbeddingGemma 2')
    expect(run.tracesByNodeId.embed_report_viewer?.preview?.content).toContain('BGE-M3')

    // Second run should hit the sha256 disk cache (0 additional embedding API calls!).
    const callsBefore = embedder.getCalls()
    const runCached = await engine.execute(EMBEDDING_MODEL_AB_COMPARE, {
      workspaceRoot,
      activeModel: TEST_MODEL,
      signal: new AbortController().signal,
      callEmbedding: embedder.callEmbedding,
      callLlm: async (): Promise<NodeLlmResponse> => {
        throw new Error('Zero LLM tokens')
      },
      readWorkspaceFile: rel => storage.readWorkspaceFile(workspaceRoot, rel),
      writeWorkspaceFile: (rel, content) => storage.writeWorkspaceFile(workspaceRoot, rel, content),
    })
    expect(runCached.status).toBe('success')
    expect(embedder.getCalls()).toBe(callsBefore)
  })

  it('compares two LLM variants on the exact same prompt via LLM_MODEL_AB_COMPARE', async () => {
    const workspaceRoot = await makeTempWorkspace()
    const storage = new WorkflowStorage()
    const engine = new WorkflowEngine(createDefaultNodeRegistry())

    const run = await engine.execute(LLM_MODEL_AB_COMPARE, {
      workspaceRoot,
      activeModel: TEST_MODEL,
      signal: new AbortController().signal,
      callLlm: async (req: NodeLlmRequest): Promise<NodeLlmResponse> => {
        if (req.reasoningEffort === 'off') {
          return {
            provider: TEST_MODEL.provider,
            model: TEST_MODEL.model,
            text: '{"documentType":"IT- & Driftavvikelse","securityClass":"RÖD","archiveRequired":true,"rationale":"Dataläcka med IMY-anmälan."}',
            finishReason: 'stop',
            usage: { inputTokens: 110, outputTokens: 40, totalTokens: 150 },
            durationMs: 14,
          }
        }
        return {
          provider: TEST_MODEL.provider,
          model: TEST_MODEL.model,
          text: '{"documentType":"HR & Personuppgifter","securityClass":"GUL","archiveRequired":false,"rationale":"Lönefiler exponerade."}',
          finishReason: 'stop',
          usage: { inputTokens: 110, outputTokens: 90, totalTokens: 200 },
          durationMs: 42,
        }
      },
      readWorkspaceFile: rel => storage.readWorkspaceFile(workspaceRoot, rel),
      writeWorkspaceFile: (rel, content) => storage.writeWorkspaceFile(workspaceRoot, rel, content),
    })

    expect(run.status).toBe('success')
    expect(run.tracesByNodeId.ab_comparator?.metrics?.abWinner).toBe('A')
    expect(run.tracesByNodeId.ab_viewer?.preview?.kind).toBe('markdown')
    expect(run.tracesByNodeId.ab_viewer?.preview?.content).toContain('Modell A')
    expect(run.tracesByNodeId.ab_viewer?.preview?.content).toContain('Modell B')
  })
})
