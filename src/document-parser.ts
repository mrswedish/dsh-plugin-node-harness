/**
 * Zero-external-dependency multi-format document text extractor for Node Harness.
 * Supports:
 * - Plain text & Markdown: `.txt`, `.md`, `.markdown`, `.rst`, `.log`
 * - Structured data: `.json`, `.jsonl`, `.yaml`, `.yml`, `.csv`, `.tsv`
 * - Markup & subtitles/transcripts: `.html`, `.htm`, `.xml`, `.vtt`, `.srt`, `.rtf`
 * - Microsoft Office Open XML (pure Node `zlib` ZIP reader): `.docx`, `.pptx`, `.xlsx`
 * - PDF (`.pdf`): uses `pdftotext` when installed on host, automatically falls back to
 *   local OCR (`pdftoppm` + `tesseract`) for scanned image-only PDFs, and finally a pure-Node fallback.
 * - Images (`.png`, `.jpg`, `.jpeg`, `.webp`, `.tif`, `.tiff`): local OCR via `tesseract`.
 */

import { execFile } from 'node:child_process'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { promisify } from 'node:util'
import { inflateRawSync } from 'node:zlib'

const execFileAsync = promisify(execFile)

/** File extensions supported by the built-in multi-format document reader. */
export const SUPPORTED_DOCUMENT_EXTENSIONS = new Set([
  '.txt', '.md', '.markdown', '.rst', '.log',
  '.json', '.jsonl', '.yaml', '.yml', '.toml',
  '.csv', '.tsv',
  '.html', '.htm', '.xml',
  '.vtt', '.srt', '.rtf',
  '.docx', '.pptx', '.xlsx',
  '.pdf',
  '.png', '.jpg', '.jpeg', '.webp', '.tif', '.tiff',
])

/** Result of extracting readable text from a local workspace file. */
export interface ExtractedDocument {
  readonly text: string
  readonly format: string
  readonly notes: readonly string[]
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/gu, '&')
    .replace(/&lt;/gu, '<')
    .replace(/&gt;/gu, '>')
    .replace(/&quot;/gu, '"')
    .replace(/&apos;/gu, "'")
    .replace(/&#(\d+);/gu, (_m, dec: string) => {
      const code = Number(dec)
      return Number.isFinite(code) ? String.fromCodePoint(code) : ''
    })
    .replace(/&#x([0-9a-f]+);/giu, (_m, hex: string) => {
      const code = parseInt(hex, 16)
      return Number.isFinite(code) ? String.fromCodePoint(code) : ''
    })
}

/** Minimal standard-ZIP central-directory reader using only Node's `node:zlib`. */
function readZipEntries(buffer: Buffer): Map<string, Buffer> {
  const entries = new Map<string, Buffer>()
  // Locate End of Central Directory (EOCD) signature 0x06054b50 from the end of the file.
  const minPos = Math.max(0, buffer.length - 65_557)
  let eocdOffset = -1
  for (let i = buffer.length - 22; i >= minPos; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i
      break
    }
  }
  if (eocdOffset < 0) {
    throw new Error('File is not a valid ZIP/Office Open XML archive.')
  }

  const centralDirSize = buffer.readUInt32LE(eocdOffset + 12)
  const centralDirOffset = buffer.readUInt32LE(eocdOffset + 16)
  let cursor = centralDirOffset
  const end = Math.min(buffer.length, centralDirOffset + centralDirSize)

  while (cursor + 46 <= end) {
    if (buffer.readUInt32LE(cursor) !== 0x02014b50) break
    const compression = buffer.readUInt16LE(cursor + 10)
    const compressedSize = buffer.readUInt32LE(cursor + 20)
    const fileNameLen = buffer.readUInt16LE(cursor + 28)
    const extraLen = buffer.readUInt16LE(cursor + 30)
    const commentLen = buffer.readUInt16LE(cursor + 32)
    const localHeaderOffset = buffer.readUInt32LE(cursor + 42)
    const name = buffer.subarray(cursor + 46, cursor + 46 + fileNameLen).toString('utf8')
    cursor += 46 + fileNameLen + extraLen + commentLen

    if (name.endsWith('/')) continue
    if (localHeaderOffset + 30 > buffer.length) continue
    if (buffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) continue

    const localNameLen = buffer.readUInt16LE(localHeaderOffset + 26)
    const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28)
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen
    const dataEnd = dataStart + compressedSize
    if (dataEnd > buffer.length) continue

    const rawSlice = buffer.subarray(dataStart, dataEnd)
    if (compression === 0) {
      entries.set(name, rawSlice)
    } else if (compression === 8) {
      try {
        entries.set(name, inflateRawSync(rawSlice))
      } catch {
        // Skip unreadable compressed entry.
      }
    }
  }
  return entries
}

function extractDocxText(buffer: Buffer): string {
  const zip = readZipEntries(buffer)
  const xml = zip.get('word/document.xml')?.toString('utf8')
  if (xml === undefined) {
    throw new Error('DOCX archive is missing word/document.xml.')
  }
  const paragraphs = xml.split(/<\/w:p>/gu)
  const lines: string[] = []
  for (const para of paragraphs) {
    const withBreaks = para.replace(/<w:tab\b[^>]*\/>/gu, '\t').replace(/<w:br\b[^>]*\/>/gu, '\n')
    const runs = [...withBreaks.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/gu)]
      .map(m => decodeXmlEntities(m[1] ?? ''))
      .join('')
    if (runs.trim().length > 0) lines.push(runs.trimEnd())
  }
  return lines.join('\n')
}

function extractPptxText(buffer: Buffer): string {
  const zip = readZipEntries(buffer)
  const slideNames = [...zip.keys()]
    .filter(name => /^ppt\/slides\/slide\d+\.xml$/u.test(name))
    .sort((a, b) => {
      const na = Number(/slide(\d+)\.xml$/u.exec(a)?.[1] ?? 0)
      const nb = Number(/slide(\d+)\.xml$/u.exec(b)?.[1] ?? 0)
      return na - nb
    })
  const sections: string[] = []
  for (let i = 0; i < slideNames.length; i += 1) {
    const slideName = slideNames[i]
    if (slideName === undefined) continue
    const xml = zip.get(slideName)?.toString('utf8') ?? ''
    const chunks = [...xml.matchAll(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/gu)]
      .map(m => decodeXmlEntities(m[1] ?? '').trim())
      .filter(Boolean)
    if (chunks.length > 0) {
      sections.push(`## Slide ${String(i + 1)}\n${chunks.join('\n')}`)
    }
  }
  return sections.join('\n\n')
}

function extractXlsxText(buffer: Buffer): string {
  const zip = readZipEntries(buffer)
  const sharedStrings: string[] = []
  const sstXml = zip.get('xl/sharedStrings.xml')?.toString('utf8')
  if (sstXml !== undefined) {
    for (const siMatch of sstXml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/gu)) {
      const body = siMatch[1] ?? ''
      const val = [...body.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/gu)]
        .map(m => decodeXmlEntities(m[1] ?? ''))
        .join('')
      sharedStrings.push(val)
    }
  }

  const sheetNames = [...zip.keys()]
    .filter(name => /^xl\/worksheets\/sheet\d+\.xml$/u.test(name))
    .sort((a, b) => {
      const na = Number(/sheet(\d+)\.xml$/u.exec(a)?.[1] ?? 0)
      const nb = Number(/sheet(\d+)\.xml$/u.exec(b)?.[1] ?? 0)
      return na - nb
    })

  const out: string[] = []
  for (let s = 0; s < sheetNames.length; s += 1) {
    const sheetName = sheetNames[s]
    if (sheetName === undefined) continue
    const xml = zip.get(sheetName)?.toString('utf8') ?? ''
    const rows: string[][] = []
    for (const rowMatch of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/gu)) {
      const cells: string[] = []
      for (const cellMatch of (rowMatch[1] ?? '').matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/gu)) {
        const attrs = cellMatch[1] ?? ''
        const body = cellMatch[2] ?? ''
        const typeAttr = /\bt="([^"]+)"/u.exec(attrs)?.[1]
        const rawVal = /<v\b[^>]*>([\s\S]*?)<\/v>/u.exec(body)?.[1]
        const inlineText = [...body.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/gu)]
          .map(m => decodeXmlEntities(m[1] ?? ''))
          .join('')
        let cellText = ''
        if (typeAttr === 's' && rawVal !== undefined) {
          cellText = sharedStrings[Number(rawVal)] ?? ''
        } else if (inlineText.length > 0) {
          cellText = inlineText
        } else if (rawVal !== undefined) {
          cellText = decodeXmlEntities(rawVal)
        }
        cells.push(cellText.replace(/\r?\n/gu, ' ').trim())
      }
      if (cells.some(c => c.length > 0)) rows.push(cells)
    }
    const header = rows[0]
    if (header !== undefined) {
      out.push(`## Sheet ${String(s + 1)}`)
      const colCount = Math.max(...rows.map(r => r.length))
      const padRow = (r: readonly string[]): string => (
        `| ${Array.from({ length: colCount }, (_, idx) => (r[idx] ?? '').replaceAll('|', '\\|')).join(' | ')} |`
      )
      out.push(padRow(header))
      out.push(`| ${Array.from({ length: colCount }, () => '---').join(' | ')} |`)
      for (const row of rows.slice(1, 200)) {
        out.push(padRow(row))
      }
      if (rows.length > 200) {
        out.push(`*(Truncated ${String(rows.length - 200)} additional rows)*`)
      }
      out.push('')
    }
  }
  return out.join('\n').trim()
}

function parseDelimitedToMarkdown(raw: string, delimiter: ',' | '\t'): string {
  const rows: string[][] = []
  const lines = raw.replace(/\r\n/gu, '\n').split('\n').filter(l => l.trim().length > 0)
  for (const line of lines.slice(0, 250)) {
    if (delimiter === '\t') {
      rows.push(line.split('\t').map(c => c.trim()))
      continue
    }
    // Simple RFC-4180 CSV row parser handling quoted fields.
    const cells: string[] = []
    let current = ''
    let inQuotes = false
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i]
      if (ch === undefined) continue
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"'
          i += 1
        } else {
          inQuotes = !inQuotes
        }
      } else if (ch === ',' && !inQuotes) {
        cells.push(current.trim())
        current = ''
      } else {
        current += ch
      }
    }
    cells.push(current.trim())
    rows.push(cells)
  }
  const firstRow = rows[0]
  if (firstRow === undefined) return ''
  const colCount = Math.max(...rows.map(r => r.length))
  const padRow = (r: readonly string[]): string => (
    `| ${Array.from({ length: colCount }, (_, idx) => (r[idx] ?? '').replaceAll('|', '\\|')).join(' | ')} |`
  )
  const out = [
    padRow(firstRow),
    `| ${Array.from({ length: colCount }, () => '---').join(' | ')} |`,
    ...rows.slice(1).map(padRow),
  ]
  if (lines.length > 250) {
    out.push('', `*(Truncated ${String(lines.length - 250)} additional rows)*`)
  }
  return out.join('\n')
}

function stripHtmlOrXml(raw: string): string {
  return decodeXmlEntities(
    raw
      .replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1>/giu, ' ')
      .replace(/<\/(?:p|div|li|tr|h[1-6]|br|section|article)\b[^>]*>/giu, '\n')
      .replace(/<[^>]+>/gu, ' '),
  )
    .replace(/[ \t]+/gu, ' ')
    .replace(/\n[ \t]+/gu, '\n')
    .replace(/\n{3,}/gu, '\n\n')
    .trim()
}

function cleanSubtitleTranscript(raw: string): string {
  return raw
    .replace(/^\uFEFF?WEBVTT[^\n]*\n/iu, '')
    .replace(/^\d+\s*$/gmu, '')
    .replace(/^\d{1,2}:\d{2}(?::\d{2})?[.,]\d{3}\s*-->\s*\d{1,2}:\d{2}(?::\d{2})?[.,]\d{3}[^\n]*$/gmu, '')
    .replace(/<\/?(?:v|c|i|b|u)[^>]*>/giu, '')
    .replace(/\n{3,}/gu, '\n\n')
    .trim()
}

function stripRtf(raw: string): string {
  return raw
    .replace(/\\par\b/gu, '\n')
    .replace(/\\'[0-9a-f]{2}/giu, (m) => {
      const code = parseInt(m.slice(2), 16)
      return Number.isFinite(code) ? String.fromCharCode(code) : ''
    })
    .replace(/\\[a-z]+-?\d*\s?/giu, '')
    .replace(/[{}]/gu, '')
    .replace(/\n{3,}/gu, '\n\n')
    .trim()
}

let cachedTesseractLang: string | null | undefined

async function resolveTesseractLang(): Promise<string | null> {
  if (cachedTesseractLang !== undefined) return cachedTesseractLang
  try {
    const { stdout } = await execFileAsync('tesseract', ['--list-langs'], { timeout: 10_000 })
    const langs = new Set(
      stdout
        .split(/\r?\n/u)
        .map(l => l.trim().toLowerCase())
        .filter(l => l.length > 0 && !l.startsWith('list of')),
    )
    if (langs.has('swe') && langs.has('eng')) {
      cachedTesseractLang = 'swe+eng'
    } else if (langs.has('swe')) {
      cachedTesseractLang = 'swe'
    } else if (langs.has('eng')) {
      cachedTesseractLang = 'eng'
    } else {
      const first = [...langs].find(l => l !== 'osd')
      cachedTesseractLang = first ?? 'eng'
    }
    return cachedTesseractLang
  } catch {
    cachedTesseractLang = null
    return null
  }
}

async function runTesseractOnImage(imagePath: string): Promise<{ text: string; lang: string }> {
  const lang = await resolveTesseractLang()
  if (lang === null) {
    throw new Error('Local OCR requires tesseract (install via "brew install tesseract tesseract-lang").')
  }
  const { stdout } = await execFileAsync('tesseract', [imagePath, 'stdout', '-l', lang, '--psm', '6'], {
    maxBuffer: 25 * 1024 * 1024,
    timeout: 60_000,
  })
  return { text: stdout.trim(), lang }
}

const MAX_PDF_OCR_PAGES = 12

async function ocrScannedPdf(absolutePath: string): Promise<{ text: string; notes: string[] } | null> {
  const lang = await resolveTesseractLang()
  if (lang === null) return null

  const workDir = await mkdtemp(join(tmpdir(), 'dsh-pdf-ocr-'))
  try {
    const prefix = join(workDir, 'page')
    await execFileAsync('pdftoppm', ['-png', '-r', '200', '-f', '1', '-l', String(MAX_PDF_OCR_PAGES), absolutePath, prefix], {
      timeout: 60_000,
    })
    const pageFiles = (await readdir(workDir))
      .filter(name => name.endsWith('.png'))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    if (pageFiles.length === 0) return null

    const pageTexts: string[] = []
    for (let i = 0; i < pageFiles.length; i += 1) {
      const pageFile = pageFiles[i]
      if (pageFile === undefined) continue
      const imgPath = join(workDir, pageFile)
      const { stdout } = await execFileAsync('tesseract', [imgPath, 'stdout', '-l', lang], {
        maxBuffer: 25 * 1024 * 1024,
        timeout: 60_000,
      })
      const cleaned = stdout.trim()
      if (cleaned.length > 0) {
        pageTexts.push(pageFiles.length > 1 ? `--- Page ${String(i + 1)} ---\n${cleaned}` : cleaned)
      }
    }
    if (pageTexts.length === 0) return null
    const langHint = lang.includes('swe')
      ? `OCR via local pdftoppm + tesseract (${lang}, ${String(pageFiles.length)} page(s)).`
      : `OCR via local pdftoppm + tesseract (${lang}, ${String(pageFiles.length)} page(s) — install "brew install tesseract-lang" for Swedish å/ä/ö OCR).`
    return {
      text: pageTexts.join('\n\n'),
      notes: [langHint],
    }
  } catch {
    return null
  } finally {
    await rm(workDir, { recursive: true, force: true })
  }
}

async function extractPdfText(absolutePath: string, buffer: Buffer): Promise<{ text: string; notes: string[] }> {
  try {
    const { stdout } = await execFileAsync('pdftotext', ['-layout', '-enc', 'UTF-8', absolutePath, '-'], {
      maxBuffer: 25 * 1024 * 1024,
      timeout: 30_000,
    })
    const cleaned = stdout.replace(/\f/gu, '\n\n---\n\n').trim()
    // Require >= 25 non-whitespace characters before accepting as a text-layer PDF;
    // otherwise treat as a scanned image-only PDF and run local OCR automatically.
    if (cleaned.replace(/\s+/gu, '').length >= 25) {
      return { text: cleaned, notes: ['Extracted PDF text via host pdftotext (UTF-8).'] }
    }
  } catch {
    // Fall through to local OCR / lightweight stream fallback.
  }

  // Scanned image-only PDF: render pages with pdftoppm and OCR locally with tesseract.
  const ocrResult = await ocrScannedPdf(absolutePath)
  if (ocrResult !== null && ocrResult.text.length > 0) {
    return ocrResult
  }

  // Fallback: extract printable ASCII/UTF-8 text strings from PDF content streams `(text) Tj`.
  const latin = buffer.toString('latin1')
  const matches = [...latin.matchAll(/\(([^()\\]{2,200})\)\s*Tj/gu)]
    .map(m => (m[1] ?? '').trim())
    .filter(s => /[a-zA-ZåäöÅÄÖ0-9]/u.test(s))
  if (matches.length > 0) {
    return {
      text: matches.join(' '),
      notes: ['Extracted basic PDF text via built-in fallback (install poppler/pdftotext for full layout fidelity).'],
    }
  }
  throw new Error('Could not extract text from PDF (scanned image-only PDF — install "brew install poppler tesseract tesseract-lang" for local OCR).')
}

/**
 * Read and extract readable text from any supported workspace file format.
 * @param absolutePath - verified workspace-contained absolute file path.
 * @returns extracted plain/Markdown text, detected format name, and parser notes.
 */
export async function extractDocumentFromFile(absolutePath: string): Promise<ExtractedDocument> {
  const ext = extname(absolutePath).toLowerCase()
  const buffer = await readFile(absolutePath)

  switch (ext) {
    case '.docx':
      return { text: extractDocxText(buffer), format: 'docx', notes: ['Extracted text from Word .docx archive (0 external deps).'] }
    case '.pptx':
      return { text: extractPptxText(buffer), format: 'pptx', notes: ['Extracted slide text from PowerPoint .pptx archive.'] }
    case '.xlsx':
      return { text: extractXlsxText(buffer), format: 'xlsx', notes: ['Extracted spreadsheets from Excel .xlsx as Markdown tables.'] }
    case '.pdf': {
      const res = await extractPdfText(absolutePath, buffer)
      return { text: res.text, format: 'pdf', notes: res.notes }
    }
    case '.png':
    case '.jpg':
    case '.jpeg':
    case '.webp':
    case '.tif':
    case '.tiff': {
      const ocr = await runTesseractOnImage(absolutePath)
      return {
        text: ocr.text,
        format: `${ext.slice(1)}-ocr`,
        notes: [`Extracted image text via local tesseract OCR (${ocr.lang}).`],
      }
    }
    case '.csv':
      return { text: parseDelimitedToMarkdown(buffer.toString('utf8'), ','), format: 'csv', notes: ['Parsed CSV into Markdown table.'] }
    case '.tsv':
      return { text: parseDelimitedToMarkdown(buffer.toString('utf8'), '\t'), format: 'tsv', notes: ['Parsed TSV into Markdown table.'] }
    case '.html':
    case '.htm':
    case '.xml':
      return { text: stripHtmlOrXml(buffer.toString('utf8')), format: ext.slice(1), notes: [`Stripped ${ext} markup to readable text.`] }
    case '.vtt':
    case '.srt':
      return { text: cleanSubtitleTranscript(buffer.toString('utf8')), format: ext.slice(1), notes: [`Cleaned ${ext.toUpperCase()} transcript cues and timestamps.`] }
    case '.rtf':
      return { text: stripRtf(buffer.toString('utf8')), format: 'rtf', notes: ['Converted RTF control codes to plain text.'] }
    default: {
      const text = buffer.toString('utf8')
      const format = ext.length > 1 ? ext.slice(1) : 'text'
      return {
        text,
        format,
        notes: SUPPORTED_DOCUMENT_EXTENSIONS.has(ext)
          ? []
          : [`Loaded "${ext || 'no-ext'}" as UTF-8 plain text.`],
      }
    }
  }
}
