/**
 * Standalone Production Bundle Exporter for `@deepseek-ai/dsh-plugin-node-harness`.
 * Packages any workflow graph + its referenced `.dsh-examples/` / `.dsh-evals/` /
 * sub-workflow assets + the zero-dependency bundled runtime (`runtime.mjs`) into
 * a self-contained runnable folder with:
 * - `index.mjs`   (Node.js ESM library: `import { run } from './index.mjs'`)
 * - `cli.mjs`     (Command-line runner for files, folders, and stdin)
 * - `server.mjs`  (Zero-dependency HTTP REST microservice + built-in browser test form)
 * - `workflow.json`, `assets/*`, `package.json`, `README.md`
 */

import { existsSync } from 'node:fs'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { slugify } from './engine.ts'
import { resolveContainedPath } from './storage.ts'
import type { ExportStandaloneResult, WorkflowDocument, WorkflowNodeInstance } from './types.ts'

const ASSET_PARAM_KEYS = new Set([
  'examplesFile',
  'datasetPath',
  'datasetFile',
  'icd10File',
  'targetWorkflowPath',
  'workflowAPath',
  'workflowBPath',
  'baselineMetricsPath',
])

/** Locate the prebuilt zero-dependency `lib/standalone-runtime.js` relative to this module. */
function resolvePrebuiltRuntimePath(): string {
  const candidates = [
    resolve(import.meta.dirname, 'standalone-runtime.js'),
    resolve(import.meta.dirname, '../lib/standalone-runtime.js'),
    resolve(import.meta.dirname, '../../lib/standalone-runtime.js'),
  ]
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate
  }
  throw new Error(
    `Could not locate bundled standalone runtime (checked: ${candidates.join(', ')}). Run "pnpm run build:artifacts" first.`,
  )
}

function buildIndexMjs(defaultProvider: string, defaultModel: string, defaultBaseUrl: string): string {
  return `/**
 * Standalone library entry for this exported Node Harness workflow.
 * Zero external npm dependencies — requires Node.js >= 22.
 */
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runStandaloneWorkflow } from './runtime.mjs'

const BUNDLE_DIR = dirname(fileURLToPath(import.meta.url))

export const DEFAULTS = {
  provider: process.env.LLM_PROVIDER || ${JSON.stringify(defaultProvider)},
  model: process.env.LLM_MODEL || ${JSON.stringify(defaultModel)},
  baseUrl: process.env.LLM_BASE_URL || ${JSON.stringify(defaultBaseUrl)},
  ollamaBaseUrl: process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434',
}

/**
 * Execute this workflow once with inline text, a file path (.docx/.pdf/.xlsx/.vtt/.md/.txt),
 * or a folder path.
 * @param {string | { text?: string, file?: string, folder?: string, includeSubfolders?: boolean, metadata?: Record<string, unknown> }} input
 * @param {{ provider?: string, model?: string, baseUrl?: string, ollamaBaseUrl?: string, apiKey?: string, signal?: AbortSignal }} [options]
 */
export async function run(input, options = {}) {
  const normalized = typeof input === 'string' ? { text: input } : (input ?? {})
  return runStandaloneWorkflow({
    workflowPath: resolve(BUNDLE_DIR, 'workflow.json'),
    workspaceRoot: BUNDLE_DIR,
    ...(normalized.text !== undefined ? { inputText: normalized.text } : {}),
    ...(normalized.file !== undefined ? { inputFile: normalized.file } : {}),
    ...(normalized.folder !== undefined ? { inputFolder: normalized.folder } : {}),
    ...(normalized.includeSubfolders !== undefined ? { includeSubfolders: normalized.includeSubfolders } : {}),
    ...(normalized.metadata !== undefined ? { inputMetadata: normalized.metadata } : {}),
    provider: options.provider ?? DEFAULTS.provider,
    model: options.model ?? DEFAULTS.model,
    baseUrl: options.baseUrl ?? DEFAULTS.baseUrl,
    ollamaBaseUrl: options.ollamaBaseUrl ?? DEFAULTS.ollamaBaseUrl,
    ...(options.apiKey !== undefined ? { apiKey: options.apiKey } : {}),
    ...(options.signal !== undefined ? { signal: options.signal } : {}),
  })
}
`
}

function buildCliMjs(workflowName: string): string {
  return `#!/usr/bin/env node
/**
 * Standalone CLI runner for "${workflowName}".
 *
 * Examples:
 *   node cli.mjs --text "Möte idag: Beslut att lansera 10 maj..."
 *   node cli.mjs --file ./avtal.docx
 *   node cli.mjs --file ./skannad.pdf --out ./rapport.md
 *   node cli.mjs --folder ./inkorg --json
 *   cat notes.txt | node cli.mjs
 */
import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { DEFAULTS, run } from './index.mjs'

function parseArgs(argv) {
  const args = { json: false, recursive: false }
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (a === '--text' || a === '-t') args.text = argv[++i]
    else if (a === '--file' || a === '-f') args.file = argv[++i]
    else if (a === '--folder' || a === '-d') args.folder = argv[++i]
    else if (a === '--recursive' || a === '-r') args.recursive = true
    else if (a === '--out' || a === '-o') args.out = argv[++i]
    else if (a === '--provider') args.provider = argv[++i]
    else if (a === '--model' || a === '-m') args.model = argv[++i]
    else if (a === '--base-url') args.baseUrl = argv[++i]
    else if (a === '--json') args.json = true
    else if (a === '--help' || a === '-h') args.help = true
  }
  return args
}

async function readStdinIfPiped() {
  if (process.stdin.isTTY) return undefined
  const chunks = []
  for await (const chunk of process.stdin) chunks.push(chunk)
  const text = Buffer.concat(chunks).toString('utf8')
  return text.length > 0 ? text : undefined
}

const args = parseArgs(process.argv.slice(2))
if (args.help) {
  console.log(\`Usage: node cli.mjs [options]

Workflow: ${workflowName}
Default model: \${DEFAULTS.provider}/\${DEFAULTS.model}

Options:
  -t, --text <str>       Inline input text
  -f, --file <path>      Input file (.docx, .pdf, .xlsx, .pptx, .csv, .vtt, .md, .txt, images)
  -d, --folder <path>    Input folder (batch read)
  -r, --recursive        Include subfolders in --folder mode
  -o, --out <path>       Write final output to a file
  -m, --model <model>    Override LLM model (or set LLM_MODEL env)
      --provider <name>  Override provider (ollama, deepseek-official, openai)
      --base-url <url>   Override endpoint URL
      --json             Print full structured JSON result (status, tokens, metrics, output)
\`)
  process.exit(0)
}

const stdinText = (args.text === undefined && args.file === undefined && args.folder === undefined)
  ? await readStdinIfPiped()
  : undefined

const input = {
  ...(args.text !== undefined ? { text: args.text } : {}),
  ...(stdinText !== undefined ? { text: stdinText } : {}),
  ...(args.file !== undefined ? { file: resolve(args.file) } : {}),
  ...(args.folder !== undefined ? { folder: resolve(args.folder), includeSubfolders: args.recursive } : {}),
}

const result = await run(input, {
  ...(args.provider !== undefined ? { provider: args.provider } : {}),
  ...(args.model !== undefined ? { model: args.model } : {}),
  ...(args.baseUrl !== undefined ? { baseUrl: args.baseUrl } : {}),
})

const renderedOutput = typeof result.output === 'string'
  ? result.output
  : JSON.stringify(result.output, null, 2)

if (args.out !== undefined) {
  await writeFile(resolve(args.out), \`\${renderedOutput.trimEnd()}\\n\`, 'utf8')
}

if (args.json) {
  console.log(JSON.stringify({
    status: result.status,
    output: result.output,
    totalDurationMs: result.totalDurationMs,
    tokenUsage: result.tokenUsage,
    savedFiles: result.savedFiles,
    failedNodes: result.failedNodes,
    metrics: result.metrics ?? null,
    runDir: result.runDir,
    error: result.error ?? null,
  }, null, 2))
} else {
  console.log(renderedOutput)
  if (result.status !== 'success') {
    console.error(\`\\n[WARN] Workflow finished with status=\${result.status}\${result.error ? ': ' + result.error : ''}\`)
  }
}

process.exit(result.status === 'success' ? 0 : 1)
`
}

function buildServerMjs(workflow: WorkflowDocument): string {
  const safeName = workflow.manifest.name.replaceAll('`', "'").replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  const safeDesc = workflow.manifest.description.replaceAll('`', "'").replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  return `#!/usr/bin/env node
/**
 * Zero-dependency HTTP/REST microservice + built-in browser test UI for "${workflow.manifest.name}".
 *
 * Start:
 *   node server.mjs --port 8787
 *
 * Endpoints:
 *   GET  /        -> Built-in interactive browser test form (no DeepSeek Harness needed!)
 *   GET  /health  -> Workflow metadata, version, and active default model
 *   POST /run     -> Execute workflow: { "text": "...", "metadata": {}, "model": "..." }
 */
import { createServer } from 'node:http'
import { DEFAULTS, run } from './index.mjs'

const portFlagIdx = process.argv.indexOf('--port')
const PORT = Number(
  (portFlagIdx >= 0 ? process.argv[portFlagIdx + 1] : undefined)
  ?? process.env.PORT
  ?? 8787,
)
const HOST = process.env.HOST || '127.0.0.1'

const TEST_PAGE_HTML = \`<!doctype html>
<html lang="sv">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${safeName} — Standalone API</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; max-width: 820px; margin: 36px auto; padding: 0 20px; background: #0f1115; color: #e8ecf1; }
    h1 { font-size: 22px; margin-bottom: 6px; }
    p.sub { color: #9aa4b2; margin-top: 0; font-size: 14px; }
    .meta { display: inline-block; padding: 4px 10px; border-radius: 999px; background: #1c2230; color: #8ab4f8; font-size: 12px; margin-bottom: 16px; }
    textarea { width: 100%; min-height: 170px; box-sizing: border-box; border-radius: 10px; border: 1px solid #2b3240; background: #161a22; color: #e8ecf1; padding: 12px; font-family: ui-monospace, Menlo, monospace; font-size: 13px; }
    .row { display: flex; gap: 10px; margin: 12px 0 18px; align-items: center; }
    button { background: #3b82f6; color: #fff; border: 0; border-radius: 8px; padding: 10px 18px; font-weight: 600; cursor: pointer; }
    button:disabled { opacity: 0.5; cursor: default; }
    pre { white-space: pre-wrap; word-break: break-word; background: #161a22; border: 1px solid #2b3240; border-radius: 10px; padding: 14px; font-size: 13px; line-height: 1.5; }
    .stats { font-size: 12px; color: #9aa4b2; }
  </style>
</head>
<body>
  <h1>${safeName}</h1>
  <p class="sub">${safeDesc}</p>
  <div class="meta">Standalone REST API · Model: \${DEFAULTS.provider}/\${DEFAULTS.model}</div>
  <textarea id="input" placeholder="Klistra in text att bearbeta (lämna tomt för att köra flödets inbyggda exempeltext)..."></textarea>
  <div class="row">
    <button id="runBtn">Kör flöde (POST /run)</button>
    <span id="stats" class="stats"></span>
  </div>
  <pre id="out">Redo. Tryck på "Kör flöde" ovan eller anropa POST /run från n8n, curl eller en egen app.</pre>
  <script>
    const btn = document.getElementById('runBtn');
    const out = document.getElementById('out');
    const stats = document.getElementById('stats');
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      out.textContent = 'Kör flödet...';
      stats.textContent = '';
      try {
        const text = document.getElementById('input').value;
        const body = text.trim().length > 0 ? { text } : {};
        const res = await fetch('/run', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
        const data = await res.json();
        stats.textContent = 'Status: ' + data.status + ' · ' + data.totalDurationMs + ' ms · ' + (data.tokenUsage?.totalTokens ?? 0) + ' tokens';
        out.textContent = typeof data.output === 'string' ? data.output : JSON.stringify(data.output, null, 2);
      } catch (err) {
        out.textContent = 'Fel: ' + String(err);
      } finally {
        btn.disabled = false;
      }
    });
  </script>
</body>
</html>\`

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': '*',
  })
  res.end(JSON.stringify(payload, null, 2))
}

async function readJsonBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 10 * 1024 * 1024) throw new Error('Request body exceeds 10 MB limit.')
    chunks.push(chunk)
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim()
  return raw.length > 0 ? JSON.parse(raw) : {}
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url || '/', \`http://\${HOST}:\${PORT}\`)

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
      'access-control-allow-headers': 'content-type, authorization',
    })
    res.end()
    return
  }

  if (req.method === 'GET' && url.pathname === '/') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    res.end(TEST_PAGE_HTML)
    return
  }

  if (req.method === 'GET' && url.pathname === '/health') {
    sendJson(res, 200, {
      ok: true,
      workflowId: ${JSON.stringify(workflow.id)},
      workflowName: ${JSON.stringify(workflow.manifest.name)},
      version: ${JSON.stringify(workflow.manifest.version)},
      optimizedForModel: ${JSON.stringify(workflow.manifest.targetModel.optimizedForModel)},
      activeDefault: DEFAULTS,
    })
    return
  }

  if (req.method === 'POST' && url.pathname === '/run') {
    try {
      const body = await readJsonBody(req)
      const result = await run(
        {
          ...(typeof body.text === 'string' ? { text: body.text } : {}),
          ...(typeof body.file === 'string' ? { file: body.file } : {}),
          ...(typeof body.folder === 'string' ? { folder: body.folder } : {}),
          ...(typeof body.metadata === 'object' && body.metadata !== null ? { metadata: body.metadata } : {}),
        },
        {
          ...(typeof body.provider === 'string' ? { provider: body.provider } : {}),
          ...(typeof body.model === 'string' ? { model: body.model } : {}),
          ...(typeof body.baseUrl === 'string' ? { baseUrl: body.baseUrl } : {}),
        },
      )
      sendJson(res, result.status === 'success' ? 200 : 422, {
        status: result.status,
        output: result.output,
        totalDurationMs: result.totalDurationMs,
        tokenUsage: result.tokenUsage,
        savedFiles: result.savedFiles,
        failedNodes: result.failedNodes,
        metrics: result.metrics ?? null,
        runDir: result.runDir,
        error: result.error ?? null,
      })
    } catch (error) {
      sendJson(res, 400, {
        status: 'fail',
        error: error instanceof Error ? error.message : String(error),
      })
    }
    return
  }

  sendJson(res, 404, { error: 'Not found. Try GET /, GET /health, or POST /run.' })
})

server.listen(PORT, HOST, () => {
  console.log(\`Standalone Node Harness API ready at http://\${HOST}:\${PORT}\`)
  console.log(\`  - Browser test UI: http://\${HOST}:\${PORT}/\`)
  console.log(\`  - Health check:    http://\${HOST}:\${PORT}/health\`)
  console.log(\`  - Run endpoint:    POST http://\${HOST}:\${PORT}/run\`)
})
`
}

function buildBundlePackageJson(workflow: WorkflowDocument): string {
  const slug = slugify(workflow.id || workflow.manifest.name)
  return `${JSON.stringify({
    name: `node-harness-export-${slug}`,
    version: workflow.manifest.version || '1.0.0',
    private: true,
    type: 'module',
    description: workflow.manifest.description,
    main: './index.mjs',
    bin: { [slug]: './cli.mjs' },
    scripts: {
      start: 'node server.mjs',
      cli: 'node cli.mjs',
    },
    engines: { node: '>=22.0.0' },
  }, null, 2)}\n`
}

function buildBundleReadme(
  workflow: WorkflowDocument,
  defaultProvider: string,
  defaultModel: string,
  bundledAssets: readonly string[],
): string {
  const slug = slugify(workflow.id || workflow.manifest.name)
  return `# ${workflow.manifest.name} (Standalone Export)

> Exported from **Node Harness** (\`@deepseek-ai/dsh-plugin-node-harness\`).
> **Zero external npm dependencies** — requires only Node.js ≥ 22. No DeepSeek Harness UI or \`npm install\` needed.

- **Workflow ID:** \`${workflow.id}\` (v${workflow.manifest.version})
- **Optimized for model:** \`${workflow.manifest.targetModel.optimizedForModel}\`
- **Default runtime model:** \`${defaultProvider}/${defaultModel}\`
- **Optimization notes:** ${workflow.manifest.targetModel.optimizationNotes || '—'}
${bundledAssets.length > 0 ? `- **Bundled assets:** ${bundledAssets.map(a => `\`${a}\``).join(', ')}\n` : ''}
---

## 3 sätt att använda denna mapp fristående

### 1. Starta som egen lokal webbapp & REST-API (enklast att testa!)
\`\`\`bash
node server.mjs --port 8787
\`\`\`
Öppna sedan **http://127.0.0.1:8787** i din webbläsare för att testa flödet direkt i ett eget mini-formulär, eller anropa det från **n8n**, **Power Automate**, **Apple Shortcuts** eller en egen app:
\`\`\`bash
curl -X POST http://127.0.0.1:8787/run \\
  -H "Content-Type: application/json" \\
  -d '{"text": "Klistra in din text här..."}'
\`\`\`

### 2. Kör direkt på filer eller hela mappar i terminalen (CLI)
\`\`\`bash
# Bearbeta en Word-, PDF-, Excel-, VTT- eller Markdown-fil och spara svaret:
node cli.mjs --file ./avtal.docx --out ./sammanfattning.md

# Bearbeta en hel mapp (stöder även .pdf med lokal OCR om tesseract är installerat):
node cli.mjs --folder ./inkorg --json

# Skicka text via pipe:
cat anteckningar.txt | node cli.mjs
\`\`\`

### 3. Importera direkt i din egen Node.js / TypeScript-app
\`\`\`js
import { run } from './index.mjs'

const result = await run({ file: './dokument.docx' })
console.log(result.status, result.output)
\`\`\`

---

## Byta modell eller API-nyckel (utan att ändra kod)

\`\`\`bash
# Lokal Ollama (standard — ingen API-nyckel behövs):
LLM_PROVIDER=ollama LLM_MODEL=${defaultModel} OLLAMA_BASE_URL=http://127.0.0.1:11434 node server.mjs

# Eller mot DeepSeek / OpenAI-kompatibelt moln-API:
LLM_PROVIDER=deepseek-official LLM_MODEL=deepseek-chat DEEPSEEK_API_KEY=sk-... node server.mjs
\`\`\`

*(Körningsloggar och råa spår skrivs automatiskt till \`.dsh-harness-runs/${slug}/\` i denna mapp.)*
`
}

/**
 * Export a workflow and all referenced workspace assets as a zero-dependency standalone Node.js bundle.
 */
export async function exportStandaloneBundle(options: {
  readonly workflow: WorkflowDocument
  readonly workspaceRoot: string
  readonly outputDir?: string
  readonly defaultProvider: string
  readonly defaultModel: string
  readonly defaultBaseUrl: string
  readonly includeAssets?: boolean
}): Promise<ExportStandaloneResult> {
  const slug = slugify(options.workflow.id || options.workflow.manifest.name)
  const relOutDir = (options.outputDir?.trim() || `exports/${slug}`).replace(/^\/+|\/+$/gu, '')
  const absOutDir = resolveContainedPath(options.workspaceRoot, relOutDir)
  const includeAssets = options.includeAssets ?? true

  await mkdir(absOutDir, { recursive: true })

  const bundledAssets: string[] = []
  const rewrittenNodes: WorkflowNodeInstance[] = []

  // Collect and copy any referenced workspace assets (.dsh-examples, .dsh-evals, sub-workflows)
  // into `<exportDir>/assets/` and rewrite paths in the exported `workflow.json`.
  const copyAssetIfPresent = async (relSource: string): Promise<string | null> => {
    const trimmed = relSource.trim()
    if (trimmed.length === 0) return null
    try {
      const absSource = resolveContainedPath(options.workspaceRoot, trimmed)
      if (!existsSync(absSource)) return null
      const cleanRel = trimmed.replace(/^\.+/u, '').replace(/^\/+/u, '')
      const assetRel = join('assets', cleanRel.length > 0 ? cleanRel : basename(absSource)).split('\\').join('/')
      const absDest = join(absOutDir, assetRel)
      await mkdir(dirname(absDest), { recursive: true })
      await copyFile(absSource, absDest)
      if (!bundledAssets.includes(assetRel)) bundledAssets.push(assetRel)
      return assetRel
    } catch {
      return null
    }
  }

  for (const node of options.workflow.nodes) {
    if (!includeAssets) {
      rewrittenNodes.push(node)
      continue
    }
    let changed = false
    const nextParams: Record<string, unknown> = { ...node.params }
    for (const [key, val] of Object.entries(node.params)) {
      if (!ASSET_PARAM_KEYS.has(key) || typeof val !== 'string' || val.trim().length === 0) continue
      const rewritten = await copyAssetIfPresent(val)
      if (rewritten !== null) {
        nextParams[key] = rewritten
        changed = true
      }
      // If a sub-workflow was bundled, also copy any example banks it references!
      if ((key === 'targetWorkflowPath' || key === 'workflowAPath' || key === 'workflowBPath') && rewritten !== null) {
        try {
          const subRaw = await readFile(join(absOutDir, rewritten), 'utf8')
          const subDoc = JSON.parse(subRaw) as WorkflowDocument
          let subChanged = false
          const subNodes: WorkflowNodeInstance[] = []
          for (const subNode of subDoc.nodes) {
            const subParams: Record<string, unknown> = { ...subNode.params }
            for (const [sk, sv] of Object.entries(subNode.params)) {
              if (!ASSET_PARAM_KEYS.has(sk) || typeof sv !== 'string' || sv.trim().length === 0) continue
              const subRewritten = await copyAssetIfPresent(sv)
              if (subRewritten !== null) {
                subParams[sk] = subRewritten
                subChanged = true
              }
            }
            subNodes.push({ ...subNode, params: subParams })
          }
          if (subChanged) {
            await writeFile(join(absOutDir, rewritten), `${JSON.stringify({ ...subDoc, nodes: subNodes }, null, 2)}\n`, 'utf8')
          }
        } catch {
          // Leave sub-workflow untouched if it is not parseable JSON.
        }
      }
    }
    rewrittenNodes.push(changed ? { ...node, params: nextParams } : node)
  }

  const exportedWorkflow: WorkflowDocument = {
    ...options.workflow,
    nodes: rewrittenNodes,
  }

  const runtimeSource = resolvePrebuiltRuntimePath()
  await copyFile(runtimeSource, join(absOutDir, 'runtime.mjs'))

  await Promise.all([
    writeFile(join(absOutDir, 'workflow.json'), `${JSON.stringify(exportedWorkflow, null, 2)}\n`, 'utf8'),
    writeFile(
      join(absOutDir, 'index.mjs'),
      buildIndexMjs(options.defaultProvider, options.defaultModel, options.defaultBaseUrl),
      'utf8',
    ),
    writeFile(join(absOutDir, 'cli.mjs'), buildCliMjs(exportedWorkflow.manifest.name), { encoding: 'utf8', mode: 0o755 }),
    writeFile(join(absOutDir, 'server.mjs'), buildServerMjs(exportedWorkflow), { encoding: 'utf8', mode: 0o755 }),
    writeFile(join(absOutDir, 'package.json'), buildBundlePackageJson(exportedWorkflow), 'utf8'),
    writeFile(
      join(absOutDir, 'README.md'),
      buildBundleReadme(exportedWorkflow, options.defaultProvider, options.defaultModel, bundledAssets),
      'utf8',
    ),
  ])

  const normalizedRelDir = relative(options.workspaceRoot, absOutDir).split('\\').join('/')
  const files = [
    'workflow.json',
    'runtime.mjs',
    'index.mjs',
    'cli.mjs',
    'server.mjs',
    'package.json',
    'README.md',
    ...bundledAssets,
  ]

  return {
    outputDir: normalizedRelDir,
    absoluteDir: absOutDir,
    files,
    bundledAssets,
    cliCommand: `cd "${absOutDir}" && node cli.mjs --file /path/to/document.docx`,
    serverCommand: `cd "${absOutDir}" && node server.mjs --port 8787`,
    curlCommand: `curl -X POST http://127.0.0.1:8787/run -H "Content-Type: application/json" -d '{"text":"Testtext här..."}'`,
  }
}
