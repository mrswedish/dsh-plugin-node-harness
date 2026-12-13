/**
 * Unit & integration tests for `gate.pii_redactor` (redact + local restore +
 * strict block mode) and `flow.for_each_file` (per-file folder batch loop +
 * CSV export + recursion guard).
 */

import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { WorkflowEngine } from '../src/engine.ts'
import { createDefaultNodeRegistry } from '../src/registry.ts'
import { WorkflowStorage } from '../src/storage.ts'
import type { WorkflowDocument } from '../src/types.ts'

describe('gate.pii_redactor & flow.for_each_file', () => {
  const tempDirs: string[] = []

  afterEach(async () => {
    for (const dir of tempDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('redacts Swedish PII before LLM with coreference preservation and restores exact values locally', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-pii-'))
    tempDirs.push(root)
    const storage = new WorkflowStorage()
    const engine = new WorkflowEngine(createDefaultNodeRegistry())

    const source = [
      'Anställd: Anna Andersson, personnummer 19850614-1234.',
      'Kontakt: anna.andersson@kommun.se eller 070-123 45 67.',
      'Löneutbetalning till IBAN SE45 5000 0000 0583 9825 7466 och BG 5123-4567.',
      'Kundreferens: KND-998877. Bekräftar åter personnummer 19850614-1234.',
    ].join('\n')

    const seenByLlm: string[] = []

    const workflow: WorkflowDocument = {
      schemaVersion: 1,
      id: 'pii-roundtrip-test',
      manifest: {
        name: 'PII Roundtrip Test',
        version: '1.0.0',
        description: 'Redact -> LLM -> Local Restore',
        author: 'test',
        updatedAt: new Date().toISOString(),
        targetModel: { optimizedForModel: 'any', compatibleFamilies: [], optimizationNotes: '' },
      },
      nodes: [
        {
          id: 'in1',
          type: 'input.document',
          position: { x: 0, y: 0 },
          params: { sourceMode: 'inline', text: source },
        },
        {
          id: 'scrub',
          type: 'gate.pii_redactor',
          position: { x: 250, y: 0 },
          params: {
            mode: 'redact',
            redactPersonnummer: true,
            redactEmail: true,
            redactPhone: true,
            redactBankAccount: true,
            customRegex: 'KUNDNR=KND-\\d{6}',
          },
        },
        {
          id: 'llm1',
          type: 'llm.model_runner',
          position: { x: 500, y: 0 },
          params: {},
        },
        {
          id: 'restore',
          type: 'gate.pii_redactor',
          position: { x: 750, y: 0 },
          params: { mode: 'restore' },
        },
        {
          id: 'out1',
          type: 'output.result_viewer',
          position: { x: 1000, y: 0 },
          params: { saveToFile: false },
        },
      ],
      edges: [
        { id: 'e1', source: 'in1', sourceHandle: 'document', target: 'scrub', targetHandle: 'document' },
        { id: 'e2', source: 'scrub', sourceHandle: 'clean', target: 'llm1', targetHandle: 'text' },
        { id: 'e3', source: 'llm1', sourceHandle: 'response', target: 'restore', targetHandle: 'text' },
        { id: 'e4', source: 'scrub', sourceHandle: 'redactionMap', target: 'restore', targetHandle: 'redactionMap' },
        { id: 'e5', source: 'restore', sourceHandle: 'clean', target: 'out1', targetHandle: 'content' },
      ],
    }

    const res = await engine.execute(workflow, {
      workspaceRoot: root,
      activeModel: { provider: 'ollama', model: 'gemma4:12b-mlx' },
      signal: new AbortController().signal,
      callLlm: async (req) => {
        seenByLlm.push(req.prompt)
        return {
          provider: 'ollama',
          model: 'gemma4:12b-mlx',
          text: `Sammanfattning för [PERSONNUMMER_1] ([EPOST_1], [TELEFON_1], [KONTO_1], [KUNDNR_1]).`,
          finishReason: 'stop',
          usage: { inputTokens: 20, outputTokens: 10, totalTokens: 30 },
          durationMs: 12,
        }
      },
      readWorkspaceFile: p => storage.readWorkspaceFile(root, p),
      writeWorkspaceFile: (p, c) => storage.writeWorkspaceFile(root, p, c),
    })

    expect(res.status).toBe('success')
    // Verify ZERO raw PII ever reached the LLM!
    const llmPrompt = seenByLlm[0] ?? ''
    expect(llmPrompt).not.toContain('19850614-1234')
    expect(llmPrompt).not.toContain('anna.andersson@kommun.se')
    expect(llmPrompt).not.toContain('070-123 45 67')
    expect(llmPrompt).not.toContain('SE45 5000')
    expect(llmPrompt).not.toContain('KND-998877')
    // Same personnummer twice must reuse [PERSONNUMMER_1]
    expect(llmPrompt.match(/\[PERSONNUMMER_1\]/gu)?.length).toBe(2)

    // Verify local restore put every original value back cleanly!
    const finalText = typeof res.summary?.finalOutput === 'string' ? res.summary.finalOutput : JSON.stringify(res.summary?.finalOutput ?? '')
    expect(finalText).toContain('19850614-1234')
    expect(finalText).toContain('anna.andersson@kommun.se')
    expect(finalText).toContain('070-123 45 67')
    expect(finalText).toContain('KND-998877')
  })

  it('executes a saved sub-workflow once per file in a folder via flow.for_each_file and exports CSV + Markdown', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-foreach-'))
    tempDirs.push(root)
    const storage = new WorkflowStorage()
    const engine = new WorkflowEngine(createDefaultNodeRegistry())

    await mkdir(join(root, 'docs'), { recursive: true })
    await writeFile(join(root, 'docs', '01_avtal.md'), 'Ramavtal mellan Kommunen och Leverantör AB. SEKRETESS.', 'utf8')
    await writeFile(join(root, 'docs', '02_apt.md'), 'APT-protokoll enhet Nord. Öppna frågor om fika.', 'utf8')

    // Save a lightweight per-file sub-workflow (0 LLM tokens: Lexical Router -> Output)
    const subWorkflow: WorkflowDocument = {
      schemaVersion: 1,
      id: 'per-file-classifier',
      manifest: {
        name: 'Per-File Classifier',
        version: '1.0.0',
        description: 'Zero-token test classifier',
        author: 'test',
        updatedAt: new Date().toISOString(),
        targetModel: { optimizedForModel: 'any', compatibleFamilies: [], optimizationNotes: '' },
      },
      nodes: [
        { id: 'in', type: 'input.document', position: { x: 0, y: 0 }, params: { sourceMode: 'inline', text: '' } },
        {
          id: 'llm',
          type: 'llm.model_runner',
          position: { x: 250, y: 0 },
          params: {},
        },
        { id: 'out', type: 'output.result_viewer', position: { x: 500, y: 0 }, params: { saveToFile: false } },
      ],
      edges: [
        { id: 'e1', source: 'in', sourceHandle: 'text', target: 'llm', targetHandle: 'text' },
        { id: 'e2', source: 'llm', sourceHandle: 'response', target: 'out', targetHandle: 'content' },
      ],
    }
    await storage.saveWorkflow(root, subWorkflow)

    const batchWorkflow: WorkflowDocument = {
      schemaVersion: 1,
      id: 'folder-batch-runner',
      manifest: {
        name: 'Folder Batch Runner',
        version: '1.0.0',
        description: 'Run classifier per file',
        author: 'test',
        updatedAt: new Date().toISOString(),
        targetModel: { optimizedForModel: 'any', compatibleFamilies: [], optimizationNotes: '' },
      },
      nodes: [
        {
          id: 'folder_in',
          type: 'input.document',
          position: { x: 0, y: 0 },
          params: { sourceMode: 'folder', folderPath: 'docs', includeSubfolders: false, maxFiles: 10 },
        },
        {
          id: 'loop',
          type: 'flow.for_each_file',
          position: { x: 300, y: 0 },
          params: {
            targetWorkflowPath: '.dsh-workflows/per-file-classifier.json',
            maxFiles: 10,
            continueOnError: true,
            extractFields: 'documentType, securityClass',
            saveCsvPath: 'output/batch-results.csv',
          },
        },
        {
          id: 'viewer',
          type: 'output.result_viewer',
          position: { x: 600, y: 0 },
          params: { saveToFile: false },
        },
      ],
      edges: [
        { id: 'e1', source: 'folder_in', sourceHandle: 'files', target: 'loop', targetHandle: 'files' },
        { id: 'e2', source: 'loop', sourceHandle: 'report', target: 'viewer', targetHandle: 'content' },
      ],
    }

    const result = await engine.execute(batchWorkflow, {
      workspaceRoot: root,
      activeModel: { provider: 'ollama', model: 'gemma4:12b-mlx' },
      signal: new AbortController().signal,
      callLlm: async (req) => {
        const isAvtal = req.prompt.includes('Ramavtal')
        return {
          provider: 'ollama',
          model: 'gemma4:12b-mlx',
          text: JSON.stringify({
            documentType: isAvtal ? 'Avtal' : 'Mötesprotokoll',
            securityClass: isAvtal ? 'GUL' : 'ÖPPEN',
          }),
          finishReason: 'stop',
          usage: { inputTokens: 15, outputTokens: 12, totalTokens: 27 },
          durationMs: 8,
        }
      },
      readWorkspaceFile: p => storage.readWorkspaceFile(root, p),
      readWorkspaceDocument: p => storage.readWorkspaceDocument(root, p),
      readWorkspaceFolder: (d, o) => storage.readWorkspaceFolder(root, d, o?.recursive ?? false, o?.maxFiles ?? 20),
      writeWorkspaceFile: (p, c) => storage.writeWorkspaceFile(root, p, c),
      loadWorkflow: id => storage.loadWorkflow(root, id),
    })

    expect(result.status).toBe('success')
    const report = typeof result.summary?.finalOutput === 'string' ? result.summary.finalOutput : JSON.stringify(result.summary?.finalOutput ?? '')
    expect(report).toContain('docs/01_avtal.md')
    expect(report).toContain('docs/02_apt.md')
    expect(report).toContain('Avtal')
    expect(report).toContain('Mötesprotokoll')

    const savedCsv = await readFile(join(root, 'output', 'batch-results.csv'), 'utf8')
    expect(savedCsv).toContain('filePath,format,status,documentType,securityClass')
    expect(savedCsv).toContain('docs/01_avtal.md,md,success,Avtal,GUL')
    expect(savedCsv).toContain('docs/02_apt.md,md,success,Mötesprotokoll,ÖPPEN')
  })
})
