/**
 * Self-contained Node.js runtime entrypoint bundled into `lib/standalone-runtime.js`
 * (zero external runtime dependencies — only Node.js built-ins + inlined Zod).
 *
 * Copied as `runtime.mjs` into every exported standalone workflow bundle so
 * exported CLI scripts, Node libraries, and HTTP microservices execute the
 * exact same DAG engine, all 28 deterministic & LLM nodes, and multi-format
 * document/OCR parser as the Node Harness studio.
 */

import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { extractDocumentFromFile } from './document-parser.ts'
import { WorkflowEngine } from './engine.ts'
import { workflowDocumentSchema } from './protocol.ts'
import { createDefaultNodeRegistry } from './registry.ts'
import { WorkflowStorage } from './storage.ts'
import type {
  LiveRunState,
  ModelRef,
  NodeEmbeddingRequest,
  NodeEmbeddingResponse,
  NodeLlmRequest,
  NodeLlmResponse,
  WorkflowDocument,
} from './types.ts'

export { extractDocumentFromFile } from './document-parser.ts'
export { createDefaultNodeRegistry, WorkflowEngine, WorkflowStorage }

/** Options accepted by {@link runStandaloneWorkflow}. */
export interface StandaloneRunOptions {
  readonly workflow?: WorkflowDocument
  readonly workflowPath?: string
  readonly workspaceRoot?: string
  readonly inputText?: string
  readonly inputFile?: string
  readonly inputFolder?: string
  readonly includeSubfolders?: boolean
  readonly inputMetadata?: Readonly<Record<string, unknown>>
  readonly provider?: string
  readonly model?: string
  readonly baseUrl?: string
  readonly ollamaBaseUrl?: string
  readonly apiKey?: string
  readonly signal?: AbortSignal
}

/** Result returned by {@link runStandaloneWorkflow}. */
export interface StandaloneRunResult {
  readonly status: LiveRunState['status']
  readonly output: unknown
  readonly runId: string
  readonly runDir: string
  readonly totalDurationMs: number
  readonly tokenUsage: {
    readonly inputTokens: number
    readonly outputTokens: number
    readonly totalTokens: number
  }
  readonly savedFiles: readonly string[]
  readonly failedNodes: readonly string[]
  readonly metrics?: Readonly<Record<string, number | boolean | string>>
  readonly error?: string
  readonly liveState: LiveRunState
}

function isOllamaRoute(provider: string, baseUrl: string): boolean {
  const p = provider.toLowerCase()
  const u = baseUrl.toLowerCase()
  return p.includes('ollama') || u.includes(':11434')
}

function normalizeRootUrl(url: string): string {
  return url.trim().replace(/\/v1\/?$/u, '').replace(/\/+$/u, '')
}

async function callStandaloneLlm(
  request: NodeLlmRequest,
  defaults: {
    readonly provider: string
    readonly model: string
    readonly baseUrl: string
    readonly ollamaBaseUrl: string
    readonly apiKey: string
  },
  signal: AbortSignal,
): Promise<NodeLlmResponse> {
  const startedMs = Date.now()
  const provider = (request.provider?.trim() || defaults.provider).trim()
  const model = (request.model?.trim() || defaults.model).trim()
  const effectiveBaseUrl = isOllamaRoute(provider, defaults.baseUrl)
    ? normalizeRootUrl(defaults.ollamaBaseUrl || defaults.baseUrl || 'http://127.0.0.1:11434')
    : (defaults.baseUrl.trim() || (provider.toLowerCase().includes('deepseek') ? 'https://api.deepseek.com/v1' : 'https://api.openai.com/v1'))

  const messages: { role: 'system' | 'user'; content: string }[] = []
  if (request.system !== undefined && request.system.length > 0) {
    messages.push({ role: 'system', content: request.system })
  }
  messages.push({ role: 'user', content: request.prompt })

  if (isOllamaRoute(provider, effectiveBaseUrl)) {
    const endpoint = `${normalizeRootUrl(effectiveBaseUrl)}/api/chat`
    const options: Record<string, unknown> = {}
    if (request.temperature !== undefined) options.temperature = request.temperature
    if (request.maxTokens !== undefined) options.num_predict = request.maxTokens
    if (request.stop !== undefined && request.stop.length > 0) options.stop = [...request.stop]

    const effort = request.reasoningEffort?.trim().toLowerCase()
    const body: Record<string, unknown> = {
      model,
      messages,
      stream: false,
      ...(effort === 'off' || effort === 'none' ? { think: false } : {}),
      ...(Object.keys(options).length > 0 ? { options } : {}),
    }

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    })
    if (!response.ok) {
      const errText = await response.text().catch(() => '')
      throw new Error(`Ollama ${endpoint} failed (HTTP ${String(response.status)}): ${errText.slice(0, 240)}`)
    }
    const data = await response.json() as {
      message?: { content?: string; thinking?: string }
      done_reason?: string
      prompt_eval_count?: number
      eval_count?: number
    }
    const inputTokens = typeof data.prompt_eval_count === 'number' ? data.prompt_eval_count : 0
    const outputTokens = typeof data.eval_count === 'number' ? data.eval_count : 0
    const text = typeof data.message?.content === 'string' ? data.message.content : ''
    const reasoning = typeof data.message?.thinking === 'string' ? data.message.thinking : ''
    return {
      provider,
      model,
      text,
      ...(reasoning.length > 0 ? { reasoning } : {}),
      finishReason: data.done_reason ?? 'stop',
      usage: { inputTokens, outputTokens, totalTokens: inputTokens + outputTokens },
      durationMs: Date.now() - startedMs,
    }
  }

  // OpenAI-compatible / DeepSeek Cloud API
  const cleanBase = effectiveBaseUrl.replace(/\/+$/u, '')
  const endpoint = cleanBase.endsWith('/chat/completions') ? cleanBase : `${cleanBase}/chat/completions`
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (defaults.apiKey.length > 0) {
    headers.authorization = `Bearer ${defaults.apiKey}`
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      messages,
      ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
      ...(request.maxTokens !== undefined ? { max_tokens: request.maxTokens } : {}),
      ...(request.stop !== undefined && request.stop.length > 0 ? { stop: [...request.stop] } : {}),
    }),
    signal,
  })
  if (!response.ok) {
    const errText = await response.text().catch(() => '')
    throw new Error(`LLM API ${endpoint} failed (HTTP ${String(response.status)}): ${errText.slice(0, 240)}`)
  }
  const data = await response.json() as {
    choices?: { message?: { content?: string; reasoning_content?: string }; finish_reason?: string }[]
    usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number }
  }
  const choice = data.choices?.[0]
  const text = choice?.message?.content ?? ''
  const reasoning = choice?.message?.reasoning_content ?? ''
  const inputTokens = data.usage?.prompt_tokens ?? 0
  const outputTokens = data.usage?.completion_tokens ?? 0
  const totalTokens = data.usage?.total_tokens ?? (inputTokens + outputTokens)
  return {
    provider,
    model,
    text,
    ...(reasoning.length > 0 ? { reasoning } : {}),
    finishReason: choice?.finish_reason ?? 'stop',
    usage: { inputTokens, outputTokens, totalTokens },
    durationMs: Date.now() - startedMs,
  }
}

async function callStandaloneEmbedding(
  request: NodeEmbeddingRequest,
  ollamaBaseUrl: string,
  signal: AbortSignal,
): Promise<NodeEmbeddingResponse> {
  const startedMs = Date.now()
  const model = request.model.trim()
  if (request.texts.length === 0) {
    return { provider: request.provider ?? 'ollama', model, vectors: [], dimensions: 0, durationMs: 0 }
  }
  const root = normalizeRootUrl(request.baseUrl?.trim() || ollamaBaseUrl || 'http://127.0.0.1:11434')
  const endpoint = `${root}/api/embed`
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model, input: [...request.texts] }),
    signal,
  })
  if (!response.ok) {
    throw new Error(`Ollama ${endpoint} failed for "${model}" (HTTP ${String(response.status)})`)
  }
  const data = await response.json() as { embeddings?: number[][] }
  const vectors = data.embeddings ?? []
  return {
    provider: request.provider ?? 'ollama',
    model,
    vectors,
    dimensions: vectors[0]?.length ?? 0,
    durationMs: Date.now() - startedMs,
  }
}

function applyInputOverrides(workflow: WorkflowDocument, options: StandaloneRunOptions): WorkflowDocument {
  const hasOverride = options.inputText !== undefined
    || options.inputFile !== undefined
    || options.inputFolder !== undefined
    || options.inputMetadata !== undefined
  if (!hasOverride) return workflow

  const primaryInput = workflow.nodes.find(n => n.type === 'input.document')
  if (primaryInput === undefined) return workflow

  return {
    ...workflow,
    nodes: workflow.nodes.map((node) => {
      if (node.id !== primaryInput.id) return node
      const nextParams: Record<string, unknown> = { ...node.params }
      if (options.inputFolder !== undefined) {
        nextParams.sourceMode = 'folder'
        nextParams.folderPath = options.inputFolder
        if (options.includeSubfolders !== undefined) {
          nextParams.includeSubfolders = options.includeSubfolders
        }
      } else if (options.inputFile !== undefined) {
        nextParams.sourceMode = 'file'
        nextParams.filePath = options.inputFile
      } else if (options.inputText !== undefined) {
        nextParams.sourceMode = 'inline'
        nextParams.text = options.inputText
      }
      if (options.inputMetadata !== undefined) {
        nextParams.__injectedMetadata = options.inputMetadata
      }
      return { ...node, params: nextParams }
    }),
  }
}

/**
 * Execute an exported Node Harness workflow completely outside DeepSeek Harness.
 * @param options - workflow path/object, input overrides, and LLM/Ollama endpoint settings.
 * @returns settled run outcome including final output, token usage, metrics, and trace dir.
 */
export async function runStandaloneWorkflow(options: StandaloneRunOptions = {}): Promise<StandaloneRunResult> {
  const resolvedWorkflowPath = options.workflowPath !== undefined ? resolve(options.workflowPath) : undefined
  const workspaceRoot = resolve(
    options.workspaceRoot
    ?? (resolvedWorkflowPath !== undefined ? dirname(resolvedWorkflowPath) : process.cwd()),
  )

  const rawWorkflow = options.workflow !== undefined
    ? options.workflow
    : workflowDocumentSchema.parse(JSON.parse(await readFile(resolvedWorkflowPath ?? resolve(workspaceRoot, 'workflow.json'), 'utf8')))

  const prepared = applyInputOverrides(rawWorkflow, options)
  const provider = options.provider ?? process.env.LLM_PROVIDER ?? 'ollama'
  const model = options.model ?? process.env.LLM_MODEL ?? prepared.manifest.targetModel.optimizedForModel
  const ollamaBaseUrl = options.ollamaBaseUrl ?? process.env.OLLAMA_BASE_URL ?? 'http://127.0.0.1:11434'
  const baseUrl = options.baseUrl ?? process.env.LLM_BASE_URL ?? (isOllamaRoute(provider, ollamaBaseUrl) ? ollamaBaseUrl : 'https://api.deepseek.com/v1')
  const apiKey = options.apiKey ?? process.env.LLM_API_KEY ?? process.env.DEEPSEEK_API_KEY ?? process.env.OPENAI_API_KEY ?? ''

  const activeModel: ModelRef = { provider, model }
  const signal = options.signal ?? new AbortController().signal
  const storage = new WorkflowStorage()
  const engine = new WorkflowEngine(createDefaultNodeRegistry())

  // Support reading absolute external files passed on the CLI (`--file /anywhere/doc.docx`)
  // as well as workspace-relative assets (`assets/...`).
  const readDoc = async (relOrAbs: string) => {
    if (relOrAbs.startsWith('/') || /^[a-zA-Z]:\\/u.test(relOrAbs)) {
      const extracted = await extractDocumentFromFile(relOrAbs)
      return { absolutePath: relOrAbs, text: extracted.text, format: extracted.format, notes: extracted.notes }
    }
    return storage.readWorkspaceDocument(workspaceRoot, relOrAbs)
  }

  const readFileFn = async (relOrAbs: string) => {
    if (relOrAbs.startsWith('/') || /^[a-zA-Z]:\\/u.test(relOrAbs)) {
      const content = await readFile(relOrAbs, 'utf8')
      return { absolutePath: relOrAbs, content }
    }
    return storage.readWorkspaceFile(workspaceRoot, relOrAbs)
  }

  const loadWorkflowFn = async (idOrPath: string): Promise<WorkflowDocument> => {
    try {
      const direct = await readFileFn(idOrPath)
      return workflowDocumentSchema.parse(JSON.parse(direct.content))
    } catch {
      return storage.loadWorkflow(workspaceRoot, idOrPath)
    }
  }

  const liveState = await engine.execute(prepared, {
    workspaceRoot,
    activeModel,
    signal,
    callLlm: req => callStandaloneLlm(req, { provider, model, baseUrl, ollamaBaseUrl, apiKey }, signal),
    callEmbedding: req => callStandaloneEmbedding(req, ollamaBaseUrl, signal),
    readWorkspaceFile: readFileFn,
    readWorkspaceDocument: readDoc,
    readWorkspaceFolder: (dir, opts) => storage.readWorkspaceFolder(
      workspaceRoot,
      dir,
      opts?.recursive ?? false,
      opts?.maxFiles ?? 50,
    ),
    writeWorkspaceFile: (relPath, content) => storage.writeWorkspaceFile(workspaceRoot, relPath, content),
    loadWorkflow: loadWorkflowFn,
    listRecentRuns: (slug, limit) => storage.listRuns(workspaceRoot, limit ?? 25).then(
      all => (slug !== undefined && slug.length > 0 ? all.filter(r => r.workflowSlug === slug) : all),
    ),
    loadRunTrace: (slug, id) => storage.loadRun(workspaceRoot, slug, id),
  })

  return {
    status: liveState.status,
    output: liveState.summary?.finalOutput ?? null,
    runId: liveState.runId,
    runDir: liveState.runDir,
    totalDurationMs: liveState.totalDurationMs,
    tokenUsage: liveState.summary?.tokenUsage ?? { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
    savedFiles: liveState.summary?.savedFiles ?? [],
    failedNodes: liveState.summary?.failedNodes ?? [],
    ...(liveState.summary?.metrics !== undefined ? { metrics: liveState.summary.metrics } : {}),
    ...(liveState.error !== undefined ? { error: liveState.error } : {}),
    liveState,
  }
}
