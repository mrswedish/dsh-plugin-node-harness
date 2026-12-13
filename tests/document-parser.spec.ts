/**
 * Unit tests for the zero-external-dependency multi-format document parser,
 * workspace file/folder browser containment, and `input.document` file/folder modes.
 */

import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { deflateRawSync } from 'node:zlib'
import { afterEach, describe, expect, it } from 'vitest'
import { extractDocumentFromFile } from '../src/document-parser.ts'
import { WorkflowEngine } from '../src/engine.ts'
import { createDefaultNodeRegistry } from '../src/registry.ts'
import { WorkflowStorage } from '../src/storage.ts'
import type { WorkflowDocument } from '../src/types.ts'

/** Build a valid minimal ZIP archive buffer (for testing `.docx`, `.pptx`, `.xlsx`). */
function buildZip(entries: readonly { name: string; content: string; compress?: boolean }[]): Buffer {
  const localChunks: Buffer[] = []
  const centralChunks: Buffer[] = []
  let offset = 0

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8')
    const rawBuf = Buffer.from(entry.content, 'utf8')
    const useDeflate = entry.compress === true
    const dataBuf = useDeflate ? deflateRawSync(rawBuf) : rawBuf
    const method = useDeflate ? 8 : 0

    const localHeader = Buffer.alloc(30)
    localHeader.writeUInt32LE(0x04034b50, 0)
    localHeader.writeUInt16LE(20, 4)
    localHeader.writeUInt16LE(0, 6)
    localHeader.writeUInt16LE(method, 8)
    localHeader.writeUInt32LE(0, 14) // CRC ignored by reader
    localHeader.writeUInt32LE(dataBuf.length, 18)
    localHeader.writeUInt32LE(rawBuf.length, 22)
    localHeader.writeUInt16LE(nameBuf.length, 26)
    localHeader.writeUInt16LE(0, 28)

    localChunks.push(localHeader, nameBuf, dataBuf)

    const centralHeader = Buffer.alloc(46)
    centralHeader.writeUInt32LE(0x02014b50, 0)
    centralHeader.writeUInt16LE(20, 4)
    centralHeader.writeUInt16LE(20, 6)
    centralHeader.writeUInt16LE(0, 8)
    centralHeader.writeUInt16LE(method, 10)
    centralHeader.writeUInt32LE(0, 16)
    centralHeader.writeUInt32LE(dataBuf.length, 20)
    centralHeader.writeUInt32LE(rawBuf.length, 24)
    centralHeader.writeUInt16LE(nameBuf.length, 28)
    centralHeader.writeUInt16LE(0, 30)
    centralHeader.writeUInt16LE(0, 32)
    centralHeader.writeUInt32LE(offset, 42)

    centralChunks.push(centralHeader, nameBuf)
    offset += localHeader.length + nameBuf.length + dataBuf.length
  }

  const centralBuf = Buffer.concat(centralChunks)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(entries.length, 8)
  eocd.writeUInt16LE(entries.length, 10)
  eocd.writeUInt32LE(centralBuf.length, 12)
  eocd.writeUInt32LE(offset, 16)

  return Buffer.concat([...localChunks, centralBuf, eocd])
}

describe('document-parser & workspace browser', () => {
  const tempDirs: string[] = []

  afterEach(async () => {
    for (const dir of tempDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('extracts text from .docx, .pptx, .xlsx, .csv, .vtt, and .html without external packages', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'dsh-doc-parser-'))
    tempDirs.push(dir)

    // 1. Deflated .docx
    const docxPath = join(dir, 'avtal.docx')
    const docxBuf = buildZip([{
      name: 'word/document.xml',
      compress: true,
      content: '<w:document><w:body><w:p><w:r><w:t>Ramavtal &amp; GDPR</w:t></w:r></w:p><w:p><w:r><w:t>Sekretess GUL.</w:t></w:r></w:p></w:body></w:document>',
    }])
    await writeFile(docxPath, docxBuf)
    const docx = await extractDocumentFromFile(docxPath)
    expect(docx.format).toBe('docx')
    expect(docx.text).toBe('Ramavtal & GDPR\nSekretess GUL.')

    // 2. Stored .pptx
    const pptxPath = join(dir, 'deck.pptx')
    await writeFile(pptxPath, buildZip([{
      name: 'ppt/slides/slide1.xml',
      content: '<p:sld><a:t>Q4 Status</a:t><a:t>All systems green</a:t></p:sld>',
    }]))
    const pptx = await extractDocumentFromFile(pptxPath)
    expect(pptx.format).toBe('pptx')
    expect(pptx.text).toContain('## Slide 1')
    expect(pptx.text).toContain('Q4 Status')

    // 3. Deflated .xlsx with sharedStrings
    const xlsxPath = join(dir, 'budget.xlsx')
    await writeFile(xlsxPath, buildZip([
      {
        name: 'xl/sharedStrings.xml',
        compress: true,
        content: '<sst><si><t>Post</t></si><si><t>Belopp</t></si><si><t>Drift</t></si></sst>',
      },
      {
        name: 'xl/worksheets/sheet1.xml',
        compress: true,
        content: '<worksheet><sheetData><row><c t="s"><v>0</v></c><c t="s"><v>1</v></c></row><row><c t="s"><v>2</v></c><c><v>45000</v></c></row></sheetData></worksheet>',
      },
    ]))
    const xlsx = await extractDocumentFromFile(xlsxPath)
    expect(xlsx.format).toBe('xlsx')
    expect(xlsx.text).toContain('| Post | Belopp |')
    expect(xlsx.text).toContain('| Drift | 45000 |')

    // 4. CSV with quoted commas -> Markdown table
    const csvPath = join(dir, 'table.csv')
    await writeFile(csvPath, 'Namn,Roll\n"Anna, K.",Produktägare\nErik,Arkitekt\n', 'utf8')
    const csv = await extractDocumentFromFile(csvPath)
    expect(csv.format).toBe('csv')
    expect(csv.text).toContain('| Anna, K. | Produktägare |')

    // 5. WebVTT meeting transcript -> clean text without timestamps
    const vttPath = join(dir, 'meeting.vtt')
    await writeFile(vttPath, 'WEBVTT\n\n1\n00:00:01.000 --> 00:00:04.500\n<v Karin>Vi startar piloten den 12 april.</v>\n', 'utf8')
    const vtt = await extractDocumentFromFile(vttPath)
    expect(vtt.format).toBe('vtt')
    expect(vtt.text).toBe('Vi startar piloten den 12 april.')

    // 6. HTML -> stripped clean text
    const htmlPath = join(dir, 'page.html')
    await writeFile(htmlPath, '<html><head><script>alert(1)</script></head><body><h1>Protokoll</h1><p>Beslut fattat.</p></body></html>', 'utf8')
    const html = await extractDocumentFromFile(htmlPath)
    expect(html.format).toBe('html')
    expect(html.text).toContain('Protokoll')
    expect(html.text).toContain('Beslut fattat.')
    expect(html.text).not.toContain('alert')
  })

  it('browses workspace folders safely, rejects parent traversal, and executes input.document in file & folder modes', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-browse-'))
    tempDirs.push(root)

    await mkdir(join(root, 'inbox', 'sub'), { recursive: true })
    await mkdir(join(root, '.git'), { recursive: true })
    await writeFile(join(root, 'inbox', 'note.md'), '# Möte\nBeslut: Kör igång.', 'utf8')
    await writeFile(join(root, 'inbox', '._hidden.md'), 'appledouble', 'utf8')
    await writeFile(join(root, 'inbox', 'sub', 'extra.csv'), 'A,B\n1,2\n', 'utf8')

    const storage = new WorkflowStorage()
    const rootListing = await storage.browseWorkspace(root, '')
    expect(rootListing.parentDir).toBeNull()
    expect(rootListing.entries.some(e => e.name === 'inbox' && e.kind === 'dir')).toBe(true)
    expect(rootListing.entries.some(e => e.name === '.git')).toBe(false)

    const inboxListing = await storage.browseWorkspace(root, 'inbox')
    expect(inboxListing.parentDir).toBe('')
    expect(inboxListing.entries.map(e => e.name)).toEqual(['sub', 'note.md'])

    await expect(storage.browseWorkspace(root, '../outside')).rejects.toThrow(/escapes workspace root/u)

    // Execute input.document in folder mode (recursive = true) through WorkflowEngine.
    const engine = new WorkflowEngine(createDefaultNodeRegistry())
    const workflow: WorkflowDocument = {
      schemaVersion: 1,
      id: 'folder-read-test',
      manifest: {
        name: 'Folder Read Test',
        version: '1.0.0',
        description: 'Verify folder batch reading',
        author: 'test',
        updatedAt: new Date().toISOString(),
        targetModel: { optimizedForModel: 'any', compatibleFamilies: [], optimizationNotes: '' },
      },
      nodes: [
        {
          id: 'in1',
          type: 'input.document',
          position: { x: 0, y: 0 },
          params: {
            sourceMode: 'folder',
            folderPath: 'inbox',
            includeSubfolders: true,
            maxFiles: 10,
          },
        },
        {
          id: 'out1',
          type: 'output.result_viewer',
          position: { x: 300, y: 0 },
          params: { saveToFile: false, outputPath: 'output/test.md' },
        },
      ],
      edges: [
        { id: 'e1', source: 'in1', sourceHandle: 'text', target: 'out1', targetHandle: 'content' },
      ],
    }

    const result = await engine.execute(workflow, {
      workspaceRoot: root,
      activeModel: { provider: 'ollama', model: 'gemma4:12b-mlx' },
      signal: new AbortController().signal,
      callLlm: async () => { throw new Error('LLM should not be called') },
      readWorkspaceFile: p => storage.readWorkspaceFile(root, p),
      readWorkspaceDocument: p => storage.readWorkspaceDocument(root, p),
      readWorkspaceFolder: (d, opts) => storage.readWorkspaceFolder(root, d, opts?.recursive ?? false, opts?.maxFiles ?? 20),
      writeWorkspaceFile: (p, c) => storage.writeWorkspaceFile(root, p, c),
    })

    expect(result.status).toBe('success')
    const finalText = typeof result.summary?.finalOutput === 'string' ? result.summary.finalOutput : JSON.stringify(result.summary?.finalOutput ?? '')
    expect(finalText).toContain('=== FILE: inbox/note.md')
    expect(finalText).toContain('=== FILE: inbox/sub/extra.csv')
    expect(finalText).toContain('| A | B |')
    expect(result.tracesByNodeId.in1?.activeOutputPorts).toContain('files')
  })
})
