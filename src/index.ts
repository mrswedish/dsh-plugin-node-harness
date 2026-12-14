/**
 * Host entrypoint for `@deepseek-ai/dsh-plugin-node-harness`.
 * Provides `ctx.nodeHarness` (registry + execution engine + storage) and
 * mounts authenticated `/node-harness` RPC endpoints over `ctx.connection.rpc`
 * to serve the browser ComfyUI-inspired workflow canvas.
 */

import { Service, type Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-agent-default-model'
import type {} from '@deepseek-ai/dsh-client-connection'
import type {} from '@deepseek-ai/dsh-host-webserver'
import { ReasoningEffortId, type GenerateOptions, type LlmRuntime } from '@deepseek-ai/dsh-llm'
import type {} from '@deepseek-ai/dsh-settings'
import type {} from '@deepseek-ai/dsh-workspace'
import { createRunId, slugify, WorkflowEngine } from './engine.ts'
import { exportStandaloneBundle } from './exporter.ts'
import {
  bootstrapRequestSchema,
  NODE_HARNESS_CHANNEL,
  NODE_HARNESS_ENDPOINTS,
  pickAvailableModel,
  runIdRequestSchema,
  runLoadRequestSchema,
  runStartRequestSchema,
  workflowDeleteRequestSchema,
  workflowExportStandaloneRequestSchema,
  workflowLoadRequestSchema,
  workflowSaveRequestSchema,
  workspaceBrowseRequestSchema,
} from './protocol.ts'
import { createDefaultNodeRegistry, NodeRegistry } from './registry.ts'
import { WorkflowStorage } from './storage.ts'
import type {
  LiveRunState,
  ModelCatalogOption,
  ModelRef,
  NodeEmbeddingRequest,
  NodeEmbeddingResponse,
  NodeHarnessBootstrap,
  NodeLlmRequest,
  NodeLlmResponse,
  WorkflowDocument,
} from './types.ts'

export { NodeRegistry, createDefaultNodeRegistry } from './registry.ts'
export { WorkflowEngine, slugify, topologicalOrder } from './engine.ts'
export { WorkflowStorage, WORKFLOWS_DIR, RUNS_DIR, resolveContainedPath } from './storage.ts'
export { exportStandaloneBundle } from './exporter.ts'
export { extractDocumentFromFile, SUPPORTED_DOCUMENT_EXTENSIONS } from './document-parser.ts'
export {
  BUILTIN_WORKFLOWS,
  DOC_CLASSIFY_BENCHMARK_SUITE,
  DOC_CLASSIFY_CONTRASTIVE_BASELINE,
  DOC_CLASSIFY_HYBRID_CASCADE,
  DOC_TRIAGE_CLASSIFIER,
  EMBEDDING_MODEL_AB_COMPARE,
  LLM_MODEL_AB_COMPARE,
  META_HARNESS_MEETING_PIPELINE,
  SIMPLE_ASSISTANT_ROUTER,
  TRANSPARENT_MEETING_SUMMARIZER,
} from './presets.ts'
export { DOC_CLASSIFICATION_SEED_EXAMPLES, DOC_CLASSIFICATION_DEV_DATASET, formatDevDatasetJsonl } from './seed-data.ts'
export * from './types.ts'
export * from './protocol.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Host visual node-workflow registry, execution engine, and run storage. */
    nodeHarness: NodeHarnessService
  }
}

interface ActiveRunEntry {
  state: LiveRunState
  readonly controller: AbortController
  promise: Promise<LiveRunState>
}

function readRecordProp(obj: unknown, key: string): unknown {
  if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) return undefined
  for (const [k, v] of Object.entries(obj)) {
    if (k === key) return v
  }
  return undefined
}

/** Resolve an Ollama provider's base URL from `ctx.settings` (if configured under `llm-pi-ai`). */
function resolveOllamaBaseUrl(ctx: Context, provider: string): string | undefined {
  const settings = ctx.get('settings')
  if (settings === undefined) return undefined
  const section = settings.describe({ redactSecrets: true }).find(item => item.ns === 'llm-pi-ai')?.value
  const providers = readRecordProp(section, 'providers')
  const profile = readRecordProp(providers, provider)
  const baseURL = readRecordProp(profile, 'baseURL')
  if (typeof baseURL !== 'string' || baseURL.trim().length === 0) return undefined
  const lower = baseURL.toLowerCase()
  if (provider.toLowerCase().includes('ollama') || lower.includes(':11434')) {
    return baseURL.trim().replace(/\/v1\/?$/u, '').replace(/\/+$/u, '')
  }
  return undefined
}

const FIRST_TOKEN_WARN_MS = 30_000
const HEARTBEAT_INTERVAL_MS = 1_000

class OllamaNativeHttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly elapsedMs: number,
  ) {
    super(message)
  }
}

interface FirstTokenWatchdog {
  readonly signal: AbortSignal
  markFirstToken(): void
  timedOut(): boolean
  dispose(): void
}

/**
 * Emits 1-second elapsed-time heartbeats while waiting for the first token,
 * attaches an actionable stall warning after 30s without output, and
 * optionally aborts if `firstTokenTimeoutMs` is configured (> 0).
 */
function createFirstTokenWatchdog(options: {
  readonly parentSignal: AbortSignal
  readonly provider: string
  readonly model: string
  readonly isOllama: boolean
  readonly startedMs: number
  readonly firstTokenTimeoutMs?: number
  readonly onHeartbeat: (elapsedMs: number, warning?: string) => void
}): FirstTokenWatchdog {
  const controller = new AbortController()
  let receivedFirstToken = false
  let didTimeout = false

  const onParentAbort = (): void => {
    controller.abort(options.parentSignal.reason)
  }
  if (options.parentSignal.aborted) {
    controller.abort(options.parentSignal.reason)
  } else {
    options.parentSignal.addEventListener('abort', onParentAbort, { once: true })
  }

  const timer = setInterval(() => {
    if (receivedFirstToken || controller.signal.aborted) return
    const elapsedMs = Date.now() - options.startedMs
    const elapsedSec = Math.floor(elapsedMs / 1000)

    if (
      options.firstTokenTimeoutMs !== undefined
      && options.firstTokenTimeoutMs > 0
      && elapsedMs >= options.firstTokenTimeoutMs
    ) {
      didTimeout = true
      controller.abort(new Error(`First-token timeout after ${String(elapsedSec)}s`))
      return
    }

    let warning: string | undefined
    if (elapsedMs >= FIRST_TOKEN_WARN_MS) {
      warning = options.isOllama
        ? `Ingen respons från ${options.provider}/${options.model} efter ${String(elapsedSec)}s — lokal Ollama-kö kan sitta fast (kolla "ollama ps" eller kör "ollama stop ${options.model}").`
        : `Väntar fortfarande på första token från ${options.provider}/${options.model} (${String(elapsedSec)}s) — stor prompt eller kö hos leverantören.`
    }
    options.onHeartbeat(elapsedMs, warning)
  }, HEARTBEAT_INTERVAL_MS)

  return {
    signal: controller.signal,
    markFirstToken() {
      receivedFirstToken = true
      clearInterval(timer)
    },
    timedOut() {
      return didTimeout
    },
    dispose() {
      clearInterval(timer)
      options.parentSignal.removeEventListener('abort', onParentAbort)
    },
  }
}

/**
 * Call Ollama's native `/api/chat` with `think: false` when the user explicitly
 * requested `reasoningEffort: "off"` on an Ollama route whose OpenAI-compat
 * profile omits `think: false`. Streams NDJSON chunks live through `onStream`.
 */
async function invokeOllamaNoThink(
  ollamaRootUrl: string,
  provider: string,
  model: string,
  request: NodeLlmRequest,
  signal: AbortSignal,
): Promise<NodeLlmResponse> {
  const startedMs = Date.now()
  const modelRef: ModelRef = { provider, model }
  const endpoint = `${ollamaRootUrl}/api/chat`

  const messages: { role: 'system' | 'user'; content: string }[] = []
  if (request.system !== undefined && request.system.length > 0) {
    messages.push({ role: 'system', content: request.system })
  }
  messages.push({ role: 'user', content: request.prompt })

  const options: Record<string, unknown> = {}
  if (request.temperature !== undefined) options.temperature = request.temperature
  if (request.maxTokens !== undefined) options.num_predict = request.maxTokens
  if (request.stop !== undefined && request.stop.length > 0) options.stop = [...request.stop]

  let lastEmitMs = 0
  let text = ''
  let reasoning = ''
  let inputTokens = 0
  let outputTokens = 0
  let finishReason = 'stop'

  const publishLive = (
    phase: 'preparing' | 'thinking' | 'generating' | 'done',
    force: boolean,
    warning?: string,
  ): void => {
    if (request.onStream === undefined) return
    const now = Date.now()
    if (!force && now - lastEmitMs < 120) return
    lastEmitMs = now
    request.onStream({
      phase,
      elapsedMs: now - startedMs,
      reasoningChars: reasoning.length,
      responseChars: text.length,
      reasoningText: reasoning,
      responseText: text,
      model: modelRef,
      ...(warning !== undefined ? { warning } : {}),
    })
  }

  publishLive('preparing', true)

  const watchdog = createFirstTokenWatchdog({
    parentSignal: signal,
    provider,
    model,
    isOllama: true,
    startedMs,
    ...(request.firstTokenTimeoutMs !== undefined ? { firstTokenTimeoutMs: request.firstTokenTimeoutMs } : {}),
    onHeartbeat: (_elapsedMs, warning) => {
      publishLive('preparing', true, warning)
    },
  })

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model,
        messages,
        think: false,
        stream: true,
        ...(Object.keys(options).length > 0 ? { options } : {}),
      }),
      signal: watchdog.signal,
    })

    if (!response.ok || response.body === null) {
      throw new OllamaNativeHttpError(
        `Ollama native /api/chat failed with HTTP ${String(response.status)}`,
        response.status,
        Date.now() - startedMs,
      )
    }

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''

    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      buffer += decoder.decode(chunk.value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''
      for (const rawLine of lines) {
        const line = rawLine.trim()
        if (line.length === 0) continue
        const data = JSON.parse(line) as {
          message?: { content?: string; thinking?: string }
          done?: boolean
          done_reason?: string
          prompt_eval_count?: number
          eval_count?: number
        }
        if (typeof data.message?.thinking === 'string' && data.message.thinking.length > 0) {
          watchdog.markFirstToken()
          reasoning += data.message.thinking
          publishLive('thinking', false)
        }
        if (typeof data.message?.content === 'string' && data.message.content.length > 0) {
          watchdog.markFirstToken()
          text += data.message.content
          publishLive('generating', text.length === data.message.content.length)
        }
        if (data.done === true) {
          watchdog.markFirstToken()
          if (typeof data.prompt_eval_count === 'number') inputTokens = data.prompt_eval_count
          if (typeof data.eval_count === 'number') outputTokens = data.eval_count
          if (typeof data.done_reason === 'string' && data.done_reason.length > 0) finishReason = data.done_reason
        }
      }
    }

    publishLive('done', true)

    return {
      provider,
      model,
      text,
      ...(reasoning.length > 0 ? { reasoning } : {}),
      finishReason,
      usage: { inputTokens, outputTokens, totalTokens: inputTokens + outputTokens },
      durationMs: Date.now() - startedMs,
      notes: [`Used Ollama native /api/chat with think: false (${endpoint}).`],
    }
  } catch (error: unknown) {
    if (watchdog.timedOut()) {
      const sec = Math.round((request.firstTokenTimeoutMs ?? 0) / 1000)
      throw new Error(
        `First-token timeout (${String(sec)}s) waiting for ${provider}/${model}. Local Ollama runner may be stuck — run "ollama stop ${model}" and retry.`,
      )
    }
    throw error
  } finally {
    watchdog.dispose()
  }
}

/**
 * Call local Ollama `/api/embed` (default) or an OpenAI-compatible `/v1/embeddings`
 * endpoint to obtain dense vectors for hybrid retrieval and zero-LLM classification.
 */
async function invokeEmbedding(
  ctx: Context,
  request: NodeEmbeddingRequest,
  signal: AbortSignal,
): Promise<NodeEmbeddingResponse> {
  const startedMs = Date.now()
  const model = request.model.trim()
  if (model.length === 0) {
    throw new Error('Embedding model name must be non-empty.')
  }
  if (request.texts.length === 0) {
    return { provider: request.provider ?? 'ollama', model, vectors: [], dimensions: 0, durationMs: 0 }
  }

  const provider = request.provider?.trim() || 'ollama'
  const explicitBase = request.baseUrl?.trim()
  const ollamaRoot = explicitBase !== undefined && explicitBase.length > 0
    ? explicitBase.replace(/\/v1\/?$/u, '').replace(/\/+$/u, '')
    : (resolveOllamaBaseUrl(ctx, provider) ?? resolveOllamaBaseUrl(ctx, 'ollama') ?? 'http://127.0.0.1:11434')

  const useOpenAiFormat = explicitBase !== undefined && /\/v1\/?$/u.test(explicitBase) && !provider.toLowerCase().includes('ollama')

  if (useOpenAiFormat) {
    const endpoint = `${ollamaRoot}/v1/embeddings`
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model, input: [...request.texts] }),
      signal,
    })
    if (!response.ok) {
      throw new Error(`Embeddings endpoint ${endpoint} failed with HTTP ${String(response.status)} for model "${model}".`)
    }
    const data = await response.json() as { data?: { embedding?: number[]; index?: number }[] }
    const rows = [...(data.data ?? [])].sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    const vectors = rows.map(row => row.embedding ?? [])
    if (vectors.length !== request.texts.length) {
      throw new Error(`Embeddings endpoint returned ${String(vectors.length)} vectors for ${String(request.texts.length)} inputs.`)
    }
    return {
      provider,
      model,
      vectors,
      dimensions: vectors[0]?.length ?? 0,
      durationMs: Date.now() - startedMs,
    }
  }

  const endpoint = `${ollamaRoot}/api/embed`
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model,
      input: [...request.texts],
    }),
    signal,
  })
  if (!response.ok) {
    let detail = ''
    try {
      const body = await response.text()
      if (body.trim().length > 0) detail = `: ${body.trim().slice(0, 180)}`
    } catch {
      // Ignore unreadable error response body.
    }
    const hint = response.status === 404
      ? ` — run "ollama pull ${model}" to download this embedding model`
      : ''
    throw new Error(`Ollama /api/embed failed for "${model}" (HTTP ${String(response.status)}${hint})${detail}`)
  }
  const data = await response.json() as { embeddings?: number[][] }
  const vectors = data.embeddings ?? []
  if (vectors.length !== request.texts.length) {
    throw new Error(`Ollama /api/embed returned ${String(vectors.length)} vectors for ${String(request.texts.length)} inputs.`)
  }
  return {
    provider,
    model,
    vectors,
    dimensions: vectors[0]?.length ?? 0,
    durationMs: Date.now() - startedMs,
  }
}

/**
 * Execute one streaming text call over DeepSeek Harness's `ctx.llm.stream()`.
 * Emits throttled live reasoning/response progress updates through `onStream`
 * so the browser canvas and Trace Inspector never stay a black box while the
 * model is thinking or generating. Also handles native Ollama `think: false`
 * when `reasoningEffort: "off"` is requested on an Ollama route.
 */
async function invokeLlm(
  ctx: Context,
  llm: LlmRuntime,
  fallbackModel: ModelRef,
  request: NodeLlmRequest,
  signal: AbortSignal,
): Promise<NodeLlmResponse> {
  const provider = request.provider ?? fallbackModel.provider
  const model = request.model ?? fallbackModel.model
  const startedMs = Date.now()
  const notes: string[] = []
  const modelRef: ModelRef = { provider, model }

  const ollamaRoot = resolveOllamaBaseUrl(ctx, provider)
  const isOllama = ollamaRoot !== undefined || provider.toLowerCase().includes('ollama')

  let resolvedReasoningEffort: ReturnType<typeof ReasoningEffortId> | undefined
  const requestedEffort = request.reasoningEffort?.trim()
  if (requestedEffort !== undefined && requestedEffort.length > 0 && requestedEffort !== 'inherit') {
    if (requestedEffort === 'off' || requestedEffort === 'none') {
      if (ollamaRoot !== undefined) {
        try {
          return await invokeOllamaNoThink(ollamaRoot, provider, model, request, signal)
        } catch (error: unknown) {
          // Do not double-wait on /v1/chat/completions when the user aborted, timed out, or Ollama returned a 5xx/slow server error.
          if (signal.aborted) {
            throw new Error(`LLM call aborted (${provider}/${model}).`)
          }
          if (error instanceof OllamaNativeHttpError && (error.status >= 500 || error.status === 408 || error.elapsedMs >= 15_000)) {
            throw new Error(
              `Ollama /api/chat svarade med HTTP ${String(error.status)} efter ${String(Math.round(error.elapsedMs / 1000))}s — lokal Ollama-runner kan ha låst sig. Kör "ollama stop ${model}" och försök igen.`,
            )
          }
          if (error instanceof Error && error.message.startsWith('First-token timeout')) {
            throw error
          }
          notes.push(`Ollama native think:false attempt fell back to standard adapter (${error instanceof Error ? error.message : String(error)}).`)
        }
      }
    }
    try {
      const info = await llm.resolveModelInfo(provider, model, signal)
      const supported = info.reasoning?.efforts.map(item => item.id) ?? []
      if (supported.some(id => id === requestedEffort)) {
        resolvedReasoningEffort = ReasoningEffortId(requestedEffort)
      } else if (requestedEffort === 'none' && supported.some(id => id === 'off')) {
        resolvedReasoningEffort = ReasoningEffortId('off')
      } else {
        notes.push(
          supported.length > 0
            ? `Requested reasoningEffort "${requestedEffort}" is not in [${supported.join(', ')}] for ${provider}/${model}; using model default.`
            : `Requested reasoningEffort "${requestedEffort}" is not declared on ${provider}/${model}. Configure reasoning levels in Settings -> Models to pass thinking effort to this provider.`,
        )
      }
    } catch {
      notes.push(`Could not inspect reasoning capabilities for ${provider}/${model}; using model default.`)
    }
  }

  let text = ''
  let reasoning = ''
  let inputTokens = 0
  let outputTokens = 0
  let totalTokens = 0
  let finishReason = 'stop'
  let phase: 'preparing' | 'thinking' | 'generating' | 'done' = 'preparing'
  let lastEmitMs = 0

  const publishLive = (force: boolean, warning?: string): void => {
    if (request.onStream === undefined) return
    const now = Date.now()
    if (!force && now - lastEmitMs < 120) return
    lastEmitMs = now
    request.onStream({
      phase,
      elapsedMs: now - startedMs,
      reasoningChars: reasoning.length,
      responseChars: text.length,
      reasoningText: reasoning,
      responseText: text,
      model: modelRef,
      ...(warning !== undefined ? { warning } : {}),
    })
  }

  publishLive(true)

  const watchdog = createFirstTokenWatchdog({
    parentSignal: signal,
    provider,
    model,
    isOllama,
    startedMs,
    ...(request.firstTokenTimeoutMs !== undefined ? { firstTokenTimeoutMs: request.firstTokenTimeoutMs } : {}),
    onHeartbeat: (_elapsedMs, warning) => {
      publishLive(true, warning)
    },
  })

  const options: GenerateOptions = {
    provider,
    model,
    ...(resolvedReasoningEffort !== undefined ? { reasoningEffort: resolvedReasoningEffort } : {}),
    ...(request.system !== undefined && request.system.length > 0 ? { system: request.system } : {}),
    messages: [{ role: 'user', content: [{ type: 'text', text: request.prompt }] }],
    ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
    ...(request.maxTokens !== undefined ? { maxTokens: request.maxTokens } : {}),
    ...(request.stop !== undefined && request.stop.length > 0 ? { stop: [...request.stop] } : {}),
    signal: watchdog.signal,
  }

  try {
    for await (const chunk of llm.stream(options)) {
      if (chunk.type === 'reasoning-delta') {
        watchdog.markFirstToken()
        const changedPhase = phase !== 'thinking'
        phase = 'thinking'
        reasoning += chunk.text
        publishLive(changedPhase)
      } else if (chunk.type === 'text-delta') {
        watchdog.markFirstToken()
        const changedPhase = phase !== 'generating'
        phase = 'generating'
        text += chunk.text
        publishLive(changedPhase)
      } else if (chunk.type === 'usage') {
        inputTokens = chunk.usage.inputTokens
        outputTokens = chunk.usage.outputTokens
        totalTokens = chunk.usage.totalTokens ?? (chunk.usage.inputTokens + chunk.usage.outputTokens)
      } else if (chunk.type === 'finish') {
        watchdog.markFirstToken()
        finishReason = chunk.reason.kind
        if (chunk.reason.kind === 'error') {
          throw new Error(`LLM error (${provider}/${model}): ${chunk.reason.failure.message}`)
        }
        if (chunk.reason.kind === 'aborted') {
          if (watchdog.timedOut()) {
            const sec = Math.round((request.firstTokenTimeoutMs ?? 0) / 1000)
            throw new Error(
              isOllama
                ? `First-token timeout (${String(sec)}s) waiting for ${provider}/${model}. Local Ollama runner may be stuck — run "ollama stop ${model}" and retry.`
                : `First-token timeout (${String(sec)}s) waiting for ${provider}/${model}.`,
            )
          }
          throw new Error(`LLM call aborted (${provider}/${model}).`)
        }
      }
    }
  } finally {
    watchdog.dispose()
  }

  phase = 'done'
  publishLive(true)

  return {
    provider,
    model,
    text,
    ...(reasoning.length > 0 ? { reasoning } : {}),
    finishReason,
    usage: { inputTokens, outputTokens, totalTokens },
    durationMs: Date.now() - startedMs,
    ...(notes.length > 0 ? { notes } : {}),
  }
}

/** Host service owning the typed node registry, DAG execution engine, and RPC surface. */
export class NodeHarnessService extends Service {
  static inject = ['llm', 'agentDefaultModel']

  readonly registry: NodeRegistry = createDefaultNodeRegistry()
  readonly storage: WorkflowStorage = new WorkflowStorage()
  readonly engine: WorkflowEngine = new WorkflowEngine(this.registry)

  private readonly activeRuns = new Map<string, ActiveRunEntry>()
  private readonly completedRuns = new Map<string, LiveRunState>()
  private cachedAvailableModels: ModelCatalogOption[] = []

  constructor(ctx: Context) {
    super(ctx, 'nodeHarness')

    ctx.effect(() => async () => {
      for (const entry of this.activeRuns.values()) {
        entry.controller.abort()
      }
      await Promise.allSettled([...this.activeRuns.values()].map(entry => entry.promise))
      this.activeRuns.clear()
    }, 'node-harness: cancel active runs on dispose')

    ctx.inject(['connection', 'webServer'], (scope) => {
      scope.connection.rpc.handle(NODE_HARNESS_CHANNEL, async (method, payload, signal, peer) => {
        // oxlint-disable-next-line typescript/no-unnecessary-condition -- other plugins may introduce non-owner principals.
        if (peer.principal.kind !== 'owner') {
          return {
            ok: false,
            error: {
              code: 'node-harness/forbidden',
              message: 'Node Harness requires owner access.',
              details: {},
            },
          }
        }
        try {
          signal.throwIfAborted()
          const value = await this.dispatchRpc(method, payload)
          return { ok: true, value }
        } catch (error: unknown) {
          if (signal.aborted) throw error
          return {
            ok: false,
            error: {
              code: 'node-harness/request-failed',
              message: error instanceof Error ? error.message : String(error),
              details: {},
            },
          }
        }
      })
    })
  }

  /** Resolve the active workspace root directory, falling back to process cwd. */
  resolveWorkspaceRoot(requested?: string): string {
    if (requested !== undefined && requested.trim().length > 0) {
      return requested.trim()
    }
    const workspaces = this.ctx.get('workspaces') as { list?: () => readonly { readonly path: string }[] } | undefined
    if (workspaces !== undefined && typeof workspaces.list === 'function') {
      const list = workspaces.list()
      const first = list[0]
      if (first !== undefined && first.path.length > 0) {
        return first.path
      }
    }
    return process.cwd()
  }

  /** Resolve the currently active DSH default model selection. */
  getDefaultModel(): ModelRef {
    const selection = this.ctx.agentDefaultModel.currentSelection()
    return {
      provider: selection.provider,
      model: selection.model,
    }
  }

  /** List all models advertised by mounted `ctx.llm` providers. */
  async listAvailableModels(): Promise<ModelCatalogOption[]> {
    const providers = this.ctx.llm.listProviders()
    const options: ModelCatalogOption[] = []
    for (const provider of providers) {
      try {
        const models = await this.ctx.llm.listModels(provider.id)
        for (const model of models) {
          let reasoningEfforts: { readonly id: string; readonly name: string }[] | undefined
          try {
            const resolved = await this.ctx.llm.resolveModelInfo(provider.id, model.id)
            if (resolved.reasoning !== undefined && resolved.reasoning.efforts.length > 0) {
              reasoningEfforts = resolved.reasoning.efforts.map(effort => ({
                id: effort.id,
                name: effort.name,
              }))
            }
          } catch {
            // Optional metadata lookup failure must not hide the model.
          }
          options.push({
            provider: provider.id,
            providerName: provider.name,
            model: model.id,
            name: model.name,
            label: `${model.name} (${provider.name})`,
            ...(reasoningEfforts !== undefined ? { reasoningEfforts } : {}),
          })
        }
      } catch {
        // One failing provider catalog must not hide healthy providers.
      }
    }
    this.cachedAvailableModels = options
    return options
  }

  /** Build the initial bootstrap payload for the browser Node Harness workspace. */
  async bootstrap(requestedWorkspace?: string): Promise<NodeHarnessBootstrap> {
    const workspaceRoot = this.resolveWorkspaceRoot(requestedWorkspace)
    const [availableModels, workflows, defaultWorkflow, recentRuns] = await Promise.all([
      this.listAvailableModels(),
      this.storage.listWorkflows(workspaceRoot),
      this.storage.loadDefaultWorkflow(workspaceRoot),
      this.storage.listRuns(workspaceRoot),
    ])
    const rawDefault = this.getDefaultModel()
    return {
      workspaceRoot,
      activeModel: pickAvailableModel([rawDefault], availableModels, rawDefault),
      availableModels,
      nodeDefinitions: this.registry.summaries(),
      workflows,
      defaultWorkflow,
      recentRuns,
    }
  }

  /** Launch a workflow execution asynchronously and track its live state for UI inspection. */
  startRun(
    workflow: WorkflowDocument,
    requestedModel?: ModelRef,
    requestedWorkspace?: string,
  ): LiveRunState {
    const workspaceRoot = this.resolveWorkspaceRoot(requestedWorkspace)
    const rawDefault = this.getDefaultModel()
    const activeModel = pickAvailableModel([requestedModel, rawDefault], this.cachedAvailableModels, requestedModel ?? rawDefault)
    const controller = new AbortController()
    const runId = createRunId()
    const workflowSlug = slugify(workflow.id || workflow.manifest.name)

    const initialState: LiveRunState = {
      runId,
      workflowId: workflow.id,
      workflowSlug,
      status: 'running',
      startedAt: new Date().toISOString(),
      totalDurationMs: 0,
      activeModel,
      runDir: `.dsh-harness-runs/${workflowSlug}/${runId}`,
      nodeStatuses: Object.fromEntries(workflow.nodes.map(node => [node.id, 'idle' as const])),
      nodeDurationsMs: {},
      tracesByNodeId: {},
    }

    const entry: ActiveRunEntry = {
      state: initialState,
      controller,
      promise: Promise.resolve(initialState),
    }
    this.activeRuns.set(runId, entry)

    const promise = this.engine.execute(workflow, {
      runId,
      workspaceRoot,
      activeModel,
      signal: controller.signal,
      callLlm: request => invokeLlm(this.ctx, this.ctx.llm, activeModel, request, controller.signal),
      callEmbedding: request => invokeEmbedding(this.ctx, request, controller.signal),
      readWorkspaceFile: relPath => this.storage.readWorkspaceFile(workspaceRoot, relPath),
      readWorkspaceDocument: relPath => this.storage.readWorkspaceDocument(workspaceRoot, relPath),
      readWorkspaceFolder: (relDir, options) => this.storage.readWorkspaceFolder(
        workspaceRoot,
        relDir,
        options?.recursive ?? false,
        options?.maxFiles ?? 20,
      ),
      writeWorkspaceFile: (relPath, content) => this.storage.writeWorkspaceFile(workspaceRoot, relPath, content),
      listRecentRuns: async (slug, limit) => {
        const all = await this.storage.listRuns(workspaceRoot, limit ?? 25)
        return slug !== undefined && slug.length > 0 ? all.filter(item => item.workflowSlug === slug) : all
      },
      loadRunTrace: (slug, id) => this.storage.loadRun(workspaceRoot, slug, id),
      loadWorkflow: idOrPath => this.storage.loadWorkflow(workspaceRoot, idOrPath),
      onUpdate: (state) => {
        entry.state = state
      },
    })

    entry.promise = promise

    void promise.then((settled) => {
      this.activeRuns.delete(runId)
      this.completedRuns.set(runId, settled)
      // Bound in-memory cache of completed runs while full logs stay on disk.
      if (this.completedRuns.size > 40) {
        const oldest = this.completedRuns.keys().next().value
        if (oldest !== undefined) this.completedRuns.delete(oldest)
      }
    }).catch((error: unknown) => {
      this.ctx.logger.warn('node-harness: workflow run rejected unexpectedly', error)
      this.activeRuns.delete(runId)
    })

    return initialState
  }

  /** Read the current snapshot of a live or recently completed run. */
  getRunStatus(runId: string): LiveRunState {
    const active = this.activeRuns.get(runId)
    if (active !== undefined) return active.state
    const completed = this.completedRuns.get(runId)
    if (completed !== undefined) return completed
    throw new Error(`Run "${runId}" is not active in memory.`)
  }

  /** Abort an in-flight workflow run. */
  cancelRun(runId: string): { cancelled: boolean } {
    const active = this.activeRuns.get(runId)
    if (active === undefined) return { cancelled: false }
    active.controller.abort()
    return { cancelled: true }
  }

  private async dispatchRpc(method: string, payload: unknown): Promise<unknown> {
    switch (method) {
      case NODE_HARNESS_ENDPOINTS.bootstrap: {
        const req = bootstrapRequestSchema.parse(payload ?? {})
        return this.bootstrap(req.workspaceRoot)
      }
      case NODE_HARNESS_ENDPOINTS.workflowsList: {
        const req = bootstrapRequestSchema.parse(payload ?? {})
        const root = this.resolveWorkspaceRoot(req.workspaceRoot)
        return this.storage.listWorkflows(root)
      }
      case NODE_HARNESS_ENDPOINTS.workflowsLoad: {
        const req = workflowLoadRequestSchema.parse(payload)
        const root = this.resolveWorkspaceRoot(req.workspaceRoot)
        return this.storage.loadWorkflow(root, req.id)
      }
      case NODE_HARNESS_ENDPOINTS.workflowsSave: {
        const req = workflowSaveRequestSchema.parse(payload)
        const root = this.resolveWorkspaceRoot(req.workspaceRoot)
        const saved = await this.storage.saveWorkflow(root, req.workflow)
        const workflows = await this.storage.listWorkflows(root)
        return { workflow: saved, workflows }
      }
      case NODE_HARNESS_ENDPOINTS.workflowsDelete: {
        const req = workflowDeleteRequestSchema.parse(payload)
        const root = this.resolveWorkspaceRoot(req.workspaceRoot)
        await this.storage.deleteWorkflow(root, req.id)
        const workflows = await this.storage.listWorkflows(root)
        return { workflows }
      }
      case NODE_HARNESS_ENDPOINTS.workflowsExportStandalone: {
        const req = workflowExportStandaloneRequestSchema.parse(payload)
        const root = this.resolveWorkspaceRoot(req.workspaceRoot)
        const active = this.getDefaultModel()
        const provider = req.defaultProvider?.trim() || active.provider
        const model = req.defaultModel?.trim() || active.model
        const resolvedOllama = resolveOllamaBaseUrl(this.ctx, provider)
        const baseUrl = req.defaultBaseUrl?.trim()
          || resolvedOllama
          || (provider.toLowerCase().includes('ollama') ? 'http://127.0.0.1:11434' : 'https://api.deepseek.com/v1')
        return exportStandaloneBundle({
          workflow: req.workflow,
          workspaceRoot: root,
          ...(req.outputDir !== undefined ? { outputDir: req.outputDir } : {}),
          defaultProvider: provider,
          defaultModel: model,
          defaultBaseUrl: baseUrl,
          ...(req.includeAssets !== undefined ? { includeAssets: req.includeAssets } : {}),
        })
      }
      case NODE_HARNESS_ENDPOINTS.runsStart: {
        const req = runStartRequestSchema.parse(payload)
        return this.startRun(req.workflow, req.activeModel, req.workspaceRoot)
      }
      case NODE_HARNESS_ENDPOINTS.runsStatus: {
        const req = runIdRequestSchema.parse(payload)
        return this.getRunStatus(req.runId)
      }
      case NODE_HARNESS_ENDPOINTS.runsCancel: {
        const req = runIdRequestSchema.parse(payload)
        return this.cancelRun(req.runId)
      }
      case NODE_HARNESS_ENDPOINTS.runsList: {
        const req = bootstrapRequestSchema.parse(payload ?? {})
        const root = this.resolveWorkspaceRoot(req.workspaceRoot)
        return this.storage.listRuns(root)
      }
      case NODE_HARNESS_ENDPOINTS.runsLoad: {
        const req = runLoadRequestSchema.parse(payload)
        const root = this.resolveWorkspaceRoot(req.workspaceRoot)
        return this.storage.loadRun(root, req.workflowSlug, req.runId)
      }
      case NODE_HARNESS_ENDPOINTS.workspaceBrowse: {
        const req = workspaceBrowseRequestSchema.parse(payload ?? {})
        const root = this.resolveWorkspaceRoot(req.workspaceRoot)
        return this.storage.browseWorkspace(root, req.dir ?? '')
      }
      default:
        throw new Error(`Unknown Node Harness RPC endpoint "${method}".`)
    }
  }
}

/** Stable Cordis plugin name. */
export const name = 'node-harness'

/** Required Host services. */
export const inject = ['llm', 'agentDefaultModel']

/**
 * Mount the Node Harness service and its authenticated RPC channel.
 * @param ctx - Host plugin context.
 */
export function apply(ctx: Context): void {
  ctx.plugin(NodeHarnessService)
}
