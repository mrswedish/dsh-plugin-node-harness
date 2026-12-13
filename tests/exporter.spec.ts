/**
 * End-to-end subprocess verification of `exportStandaloneBundle`:
 * exports a workflow into a clean `/tmp` directory with ZERO `node_modules`,
 * then launches both `node cli.mjs` and `node server.mjs` as plain Node.js
 * processes completely outside DeepSeek Harness and verifies CLI + HTTP `/health`,
 * `/` (HTML test UI), and `POST /run`.
 */

import { execFile, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'
import { exportStandaloneBundle } from '../src/exporter.ts'
import type { WorkflowDocument } from '../src/types.ts'

const execFileAsync = promisify(execFile)

describe('Standalone Bundle Exporter (CLI + HTTP microservice)', () => {
  const tempDirs: string[] = []

  afterEach(async () => {
    for (const dir of tempDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('exports a zero-dependency bundle with bundled assets and executes cli.mjs + server.mjs outside DSH', async () => {
    const workspaceRoot = await mkdtemp(join(tmpdir(), 'dsh-export-e2e-'))
    tempDirs.push(workspaceRoot)

    // Create a referenced example bank file to verify asset bundling + path rewriting.
    await mkdir(join(workspaceRoot, '.dsh-examples'), { recursive: true })
    await writeFile(
      join(workspaceRoot, '.dsh-examples', 'demo-bank.json'),
      JSON.stringify([{ id: 'ex1', title: 'Demo', label: 'Avtal', input: 'Avtalstext', output: '{}' }], null, 2),
      'utf8',
    )

    const workflow: WorkflowDocument = {
      schemaVersion: 1,
      id: 'pii-scrubber-api',
      manifest: {
        name: 'PII Scrubber Standalone',
        version: '1.0.0',
        description: 'Zero-token Swedish PII scrubber exported as CLI + REST API.',
        author: 'test',
        updatedAt: new Date().toISOString(),
        targetModel: {
          optimizedForModel: 'none (0-token)',
          compatibleFamilies: ['deterministic'],
          optimizationNotes: 'Runs 100% deterministically without any LLM call.',
        },
      },
      nodes: [
        {
          id: 'in1',
          type: 'input.document',
          position: { x: 0, y: 0 },
          params: { sourceMode: 'inline', text: 'Default text' },
        },
        {
          id: 'ref_bank',
          type: 'context.tfidf_retriever',
          position: { x: 150, y: 150 },
          params: { mode: 'top_k', examplesFile: '.dsh-examples/demo-bank.json', topK: 1 },
        },
        {
          id: 'scrub',
          type: 'gate.pii_redactor',
          position: { x: 300, y: 0 },
          params: {
            mode: 'redact',
            redactPersonnummer: true,
            redactEmail: true,
            redactPhone: true,
            redactBankAccount: true,
          },
        },
        {
          id: 'out1',
          type: 'output.result_viewer',
          position: { x: 600, y: 0 },
          params: { saveToFile: false },
        },
      ],
      edges: [
        { id: 'e1', source: 'in1', sourceHandle: 'document', target: 'scrub', targetHandle: 'document' },
        { id: 'e2', source: 'scrub', sourceHandle: 'clean', target: 'out1', targetHandle: 'content' },
      ],
    }

    const exported = await exportStandaloneBundle({
      workflow,
      workspaceRoot,
      outputDir: 'exports/pii-scrubber-api',
      defaultProvider: 'ollama',
      defaultModel: 'gemma4:12b-mlx',
      defaultBaseUrl: 'http://127.0.0.1:11434',
      includeAssets: true,
    })

    // Verify all expected bundle files & rewritten asset path exist in the isolated folder.
    expect(exported.outputDir).toBe('exports/pii-scrubber-api')
    expect(existsSync(join(exported.absoluteDir, 'runtime.mjs'))).toBe(true)
    expect(existsSync(join(exported.absoluteDir, 'index.mjs'))).toBe(true)
    expect(existsSync(join(exported.absoluteDir, 'cli.mjs'))).toBe(true)
    expect(existsSync(join(exported.absoluteDir, 'server.mjs'))).toBe(true)
    expect(existsSync(join(exported.absoluteDir, 'assets', 'dsh-examples', 'demo-bank.json'))).toBe(true)

    const exportedWf = JSON.parse(await readFile(join(exported.absoluteDir, 'workflow.json'), 'utf8')) as WorkflowDocument
    const bankNode = exportedWf.nodes.find(n => n.id === 'ref_bank')
    expect(bankNode?.params.examplesFile).toBe('assets/dsh-examples/demo-bank.json')

    // 1. Run exported `node cli.mjs` completely standalone (zero node_modules!)
    const { stdout: cliOut } = await execFileAsync(
      process.execPath,
      ['cli.mjs', '--text', 'Kontakta anna@kommun.se (19850614-1234)', '--json'],
      { cwd: exported.absoluteDir, timeout: 15_000 },
    )
    const cliParsed = JSON.parse(cliOut) as { status: string; output: string }
    expect(cliParsed.status).toBe('success')
    expect(cliParsed.output).toContain('[EPOST_1]')
    expect(cliParsed.output).toContain('[PERSONNUMMER_1]')
    expect(cliParsed.output).not.toContain('19850614-1234')

    // 2. Start exported `node server.mjs` on a free port and hit /, /health, and POST /run!
    const testPort = 18787 + Math.floor(Math.random() * 1000)
    const serverProc = spawn(process.execPath, ['server.mjs', '--port', String(testPort)], {
      cwd: exported.absoluteDir,
      stdio: ['ignore', 'pipe', 'pipe'],
    })

    try {
      await new Promise<void>((resolveReady, rejectReady) => {
        const timer = setTimeout(() => { rejectReady(new Error('server.mjs failed to start in time')) }, 8000)
        serverProc.stdout.on('data', (chunk: Buffer) => {
          if (chunk.toString('utf8').includes('Standalone Node Harness API ready')) {
            clearTimeout(timer)
            resolveReady()
          }
        })
        serverProc.on('exit', (code) => {
          clearTimeout(timer)
          rejectReady(new Error(`server.mjs exited early with code ${String(code)}`))
        })
      })

      const base = `http://127.0.0.1:${String(testPort)}`

      const healthRes = await fetch(`${base}/health`)
      expect(healthRes.status).toBe(200)
      const health = await healthRes.json() as { ok: boolean; workflowId: string }
      expect(health.ok).toBe(true)
      expect(health.workflowId).toBe('pii-scrubber-api')

      const htmlRes = await fetch(`${base}/`)
      expect(htmlRes.status).toBe(200)
      const html = await htmlRes.text()
      expect(html).toContain('PII Scrubber Standalone')

      const runRes = await fetch(`${base}/run`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: 'Ring 070-123 45 67 eller maila bob@exempel.se' }),
      })
      expect(runRes.status).toBe(200)
      const runBody = await runRes.json() as { status: string; output: string }
      expect(runBody.status).toBe('success')
      expect(runBody.output).toContain('[TELEFON_1]')
      expect(runBody.output).toContain('[EPOST_1]')
      expect(runBody.output).not.toContain('bob@exempel.se')
    } finally {
      serverProc.kill('SIGTERM')
    }
  })
})
