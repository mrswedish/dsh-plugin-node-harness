/**
 * Core domain types for the Node Harness visual workflow engine, typed node
 * registry, workflow manifest, and uncompressed Meta-Harness trace artifacts.
 */

/** Data types carried across typed node ports and color-coded graph edges. */
export type PortDataType = 'TEXT' | 'DOCUMENT' | 'PROMPT' | 'JSON' | 'VALIDATION' | 'METRICS' | 'ANY'

/** Top-level palette categories shown in the canvas node menu. */
export type NodeCategory =
  | 'Input'
  | 'Prompt & Context'
  | 'Routing & Flow'
  | 'LLM'
  | 'Gates & Code'
  | 'Eval & Meta-Harness'
  | 'Output'

/** Inline widget control kinds rendered directly inside a graph node. */
export type NodeWidgetType = 'text' | 'textarea' | 'number' | 'boolean' | 'select' | 'model' | 'workflow' | 'file' | 'folder' | 'save-file'

/** One file or directory entry returned by the workspace picker browser RPC. */
export interface WorkspaceBrowseEntry {
  readonly name: string
  readonly path: string
  readonly kind: 'dir' | 'file'
  readonly ext: string
  readonly sizeBytes: number
}

/** Directory listing returned by `workspace/browse` for the inline file/folder picker modal. */
export interface WorkspaceBrowseResult {
  readonly workspaceRoot: string
  readonly currentDir: string
  readonly parentDir: string | null
  readonly entries: readonly WorkspaceBrowseEntry[]
}

/** One extracted file entry emitted when `input.document` reads a workspace folder. */
export interface LoadedFolderFile {
  readonly filePath: string
  readonly fileName: string
  readonly ext: string
  readonly format: string
  readonly wordCount: number
  readonly charCount: number
  readonly text: string
  readonly notes: readonly string[]
}

/** One selectable option for a `select` node widget. */
export interface NodeWidgetOption {
  readonly value: string
  readonly label: string
}

/** Declarative specification for one inline parameter control on a node. */
export interface NodeWidgetSpec {
  readonly key: string
  readonly label: string
  readonly type: NodeWidgetType
  readonly defaultValue: string | number | boolean
  readonly placeholder?: string
  readonly description?: string
  readonly min?: number
  readonly max?: number
  readonly step?: number
  readonly rows?: number
  readonly options?: readonly NodeWidgetOption[]
  /** When true, grouped inside a collapsible "Advanced" section on the node card. */
  readonly advanced?: boolean
}

/** Declarative specification for one typed input or output port on a node. */
export interface NodePortSpec {
  readonly id: string
  readonly label: string
  readonly type: PortDataType
  readonly required?: boolean
  readonly description?: string
}

/** Provider/model route identity captured for active session or node overrides. */
export interface ModelRef {
  readonly provider: string
  readonly model: string
  readonly displayName?: string | undefined
}

/** Advertised model entry exposed to the canvas for per-node model overrides. */
export interface ModelCatalogOption {
  readonly provider: string
  readonly providerName: string
  readonly model: string
  readonly name: string
  readonly label: string
  readonly reasoningEfforts?: readonly { readonly id: string; readonly name: string }[]
}

/** Live streaming progress snapshot emitted while a node (e.g. LLM Runner) is running. */
export interface NodeLiveStream {
  readonly phase: 'preparing' | 'thinking' | 'generating' | 'done'
  readonly elapsedMs: number
  readonly reasoningChars: number
  readonly responseChars: number
  readonly reasoningText: string
  readonly responseText: string
  readonly model?: ModelRef
  readonly warning?: string
}

/** Token accounting captured from one LLM invocation or summed across a run. */
export interface TokenUsageSummary {
  readonly inputTokens: number
  readonly outputTokens: number
  readonly totalTokens: number
}

/** One LLM call request executed by a node through the Host `ctx.llm` runtime. */
export interface NodeLlmRequest {
  readonly provider?: string
  readonly model?: string
  readonly system?: string
  readonly prompt: string
  readonly temperature?: number
  readonly maxTokens?: number
  readonly reasoningEffort?: string
  readonly stop?: readonly string[]
  readonly firstTokenTimeoutMs?: number
  readonly onStream?: (update: NodeLiveStream) => void
}

/** Uncompressed LLM call result returned to the executing node. */
export interface NodeLlmResponse {
  readonly provider: string
  readonly model: string
  readonly text: string
  readonly reasoning?: string
  readonly finishReason: string
  readonly usage: TokenUsageSummary
  readonly durationMs: number
  readonly notes?: readonly string[]
}

/** Structured rich preview payload rendered inline inside Viewer nodes and Trace Inspector. */
export interface RichPreviewPayload {
  readonly kind: 'markdown' | 'json' | 'image' | 'text'
  readonly title?: string
  readonly content: string
  readonly imageUrl?: string
  readonly caption?: string
}

/** One embedding batch request executed through local Ollama `/api/embed` or OpenAI-compat `/v1/embeddings`. */
export interface NodeEmbeddingRequest {
  readonly model: string
  readonly texts: readonly string[]
  readonly provider?: string
  readonly baseUrl?: string
}

/** Dense embedding vectors returned for a batch of texts. */
export interface NodeEmbeddingResponse {
  readonly provider: string
  readonly model: string
  readonly vectors: readonly (readonly number[])[]
  readonly dimensions: number
  readonly durationMs: number
}

/** Deterministic policy & confidence escalation verdict emitted by `router.decision_model`. */
export interface DecisionVerdict {
  readonly decision: 'auto_accept' | 'escalate_llm' | 'human_review'
  readonly predictedLabel: string | null
  readonly secondBestLabel: string | null
  readonly confidence: number
  readonly margin: number
  readonly llmBypassed: boolean
  readonly appliedRules: readonly string[]
  readonly reasons: readonly string[]
  readonly landedObject?: Readonly<Record<string, unknown>>
}

/** Options for executing a saved or dynamic sub-workflow from an evaluation node. */
export interface SubWorkflowRunOptions {
  readonly runId?: string
  readonly inputText?: string
  readonly inputMetadata?: Readonly<Record<string, unknown>>
  readonly activeModelOverride?: ModelRef
  readonly embeddingModelOverride?: string
}

/** Runtime services injected into every node's `execute` handler. */
export interface NodeExecutionContext {
  readonly workspaceRoot: string
  readonly runId: string
  readonly workflowSlug: string
  readonly activeModel: ModelRef
  readonly signal: AbortSignal
  readonly activeWorkflowStack?: readonly string[]
  emitStream(update: NodeLiveStream): void
  callLlm(request: NodeLlmRequest): Promise<NodeLlmResponse>
  callEmbedding?: (request: NodeEmbeddingRequest) => Promise<NodeEmbeddingResponse>
  readWorkspaceFile(relativePath: string): Promise<{ readonly absolutePath: string; readonly content: string }>
  readWorkspaceDocument?: (relativePath: string) => Promise<{
    readonly absolutePath: string
    readonly text: string
    readonly format: string
    readonly notes: readonly string[]
  }>
  readWorkspaceFolder?: (
    relativeDir: string,
    options?: { readonly recursive?: boolean; readonly maxFiles?: number },
  ) => Promise<{
    readonly absoluteDir: string
    readonly files: readonly LoadedFolderFile[]
    readonly skippedCount: number
  }>
  writeWorkspaceFile(relativePath: string, content: string): Promise<{ readonly absolutePath: string; readonly bytes: number }>
  listRecentRuns?: (workflowSlug?: string, limit?: number) => Promise<readonly RunHistoryEntry[]>
  loadRunTrace?: (workflowSlug: string, runId: string) => Promise<LiveRunState>
  loadWorkflow?: (idOrPath: string) => Promise<WorkflowDocument>
  runSubWorkflow?: (workflow: WorkflowDocument, options?: SubWorkflowRunOptions) => Promise<LiveRunState>
}

/** Structured source document payload produced by the Document Source node. */
export interface DocumentPayload {
  readonly text: string
  readonly wordCount: number
  readonly charCount: number
  readonly lineCount: number
  readonly sourceMode: 'inline' | 'file' | 'folder'
  readonly sourceFile: string | null
  readonly timestamp: string
  readonly metadata?: Readonly<Record<string, unknown>>
}

/** Structured prompt payload produced by the Prompt & Structure Builder node. */
export interface PromptPayload {
  readonly system: string
  readonly user: string
  readonly requiredSections: readonly string[]
  readonly outputFormat: 'markdown' | 'json'
  readonly variables: Readonly<Record<string, string>>
}

/** Deterministic validation report emitted by gate nodes. */
export interface ValidationReport {
  readonly passed: boolean
  readonly repaired: boolean
  readonly repairNotes: readonly string[]
  readonly checkedHeadings: readonly string[]
  readonly missingHeadings: readonly string[]
  readonly checkedKeywords: readonly string[]
  readonly missingKeywords: readonly string[]
  readonly errors: readonly string[]
  readonly warnings: readonly string[]
  readonly suggestions?: readonly string[]
  readonly content: string
  readonly groundingScore?: number
  readonly unsupportedItems?: readonly string[]
  readonly schemaData?: unknown
}

/** Structured scalar metrics emitted by gates and eval nodes for Meta-Harness ranking. */
export type MetricRecord = Readonly<Record<string, number | boolean | string>>

/** Uncompressed execution trace payload emitted by one node run. */
export interface NodeExecutionTrace {
  readonly inputs: Readonly<Record<string, unknown>>
  readonly composedPrompt?: {
    readonly system?: string
    readonly user: string
  }
  readonly rawModelResponse?: string
  readonly reasoning?: string
  readonly parsedOutput: unknown
  readonly validationErrors?: readonly string[]
  readonly tokenUsage?: TokenUsageSummary
  readonly modelUsed?: ModelRef
  readonly savedFilePath?: string
  readonly notes?: readonly string[]
  readonly metrics?: MetricRecord
  readonly preview?: RichPreviewPayload
}

/**
 * Outcome returned by a node's `execute` function.
 * Only keys present in `outputs` activate outgoing edges from those ports,
 * enabling deterministic `pass`/`fail` gates and conditional routing.
 */
export interface NodeExecutionOutcome {
  readonly outputs: Readonly<Record<string, unknown>>
  readonly status?: 'success' | 'fail'
  readonly trace: NodeExecutionTrace
}

/** Unified TypeScript registration interface for every workflow node type. */
export interface NodeDefinition {
  readonly type: string
  readonly category: NodeCategory
  readonly title: string
  readonly description: string
  readonly inputs: readonly NodePortSpec[]
  readonly outputs: readonly NodePortSpec[]
  readonly widgets: readonly NodeWidgetSpec[]
  execute(
    inputs: Readonly<Record<string, unknown>>,
    params: Readonly<Record<string, unknown>>,
    context: NodeExecutionContext,
  ): Promise<NodeExecutionOutcome>
}

/** Serializable node metadata sent from Host to Browser for canvas rendering. */
export interface NodeDefinitionSummary {
  readonly type: string
  readonly category: NodeCategory
  readonly title: string
  readonly description: string
  readonly inputs: readonly NodePortSpec[]
  readonly outputs: readonly NodePortSpec[]
  readonly widgets: readonly NodeWidgetSpec[]
}

/** Model-optimization metadata stored inside a workflow manifest. */
export interface WorkflowTargetModel {
  readonly optimizedForModel: string
  readonly compatibleFamilies: readonly string[]
  readonly optimizationNotes: string
}

/** Top-level metadata describing a saved workflow and its target model tuning. */
export interface WorkflowManifest {
  readonly name: string
  readonly version: string
  readonly description: string
  readonly author: string
  readonly updatedAt: string
  readonly targetModel: WorkflowTargetModel
}

/** Serialized node placement, optional dimensions, and parameter state inside a workflow graph. */
export interface WorkflowNodeInstance {
  readonly id: string
  readonly type: string
  readonly label?: string | undefined
  readonly position: { readonly x: number; readonly y: number }
  readonly width?: number | undefined
  readonly height?: number | undefined
  readonly params: Readonly<Record<string, unknown>>
}

/** Serialized directed edge connecting one output port to one input port. */
export interface WorkflowEdgeInstance {
  readonly id: string
  readonly source: string
  readonly sourceHandle: string
  readonly target: string
  readonly targetHandle: string
}

/** Complete JSON-persisted workflow document stored under `.dsh-workflows/`. */
export interface WorkflowDocument {
  readonly schemaVersion: 1
  readonly id: string
  readonly manifest: WorkflowManifest
  readonly nodes: readonly WorkflowNodeInstance[]
  readonly edges: readonly WorkflowEdgeInstance[]
}

/** Compact list row returned by the workflow library index. */
export interface WorkflowListEntry {
  readonly id: string
  readonly fileName: string
  readonly manifest: WorkflowManifest
  readonly nodeCount: number
  readonly edgeCount: number
}

/** Live execution state for one node on the canvas. */
export type NodeRunStatus = 'idle' | 'running' | 'success' | 'fail' | 'skipped'

/** Full uncompressed trace file written to `traces/<step>_<node_id>_<node_type>.json`. */
export interface NodeTraceRecord {
  readonly step: number
  readonly nodeId: string
  readonly nodeType: string
  readonly nodeTitle: string
  readonly status: 'success' | 'fail' | 'skipped'
  readonly startedAt: string
  readonly completedAt: string
  readonly durationMs: number
  readonly params: Readonly<Record<string, unknown>>
  readonly inputs: Readonly<Record<string, unknown>>
  readonly composedPrompt?: {
    readonly system?: string
    readonly user: string
  }
  readonly rawModelResponse?: string
  readonly reasoning?: string
  readonly parsedOutput: unknown
  readonly activeOutputPorts: readonly string[]
  readonly validationErrors: readonly string[]
  readonly tokenUsage?: TokenUsageSummary
  readonly modelUsed?: ModelRef
  readonly savedFilePath?: string
  readonly error?: string
  readonly notes?: readonly string[]
  readonly metrics?: MetricRecord
  readonly preview?: RichPreviewPayload
}

/** Run-level summary persisted to `run_summary.json`. */
export interface RunSummary {
  readonly runId: string
  readonly workflowId: string
  readonly workflowName: string
  readonly workflowSlug: string
  readonly status: 'running' | 'success' | 'fail' | 'cancelled'
  readonly startedAt: string
  readonly completedAt?: string
  readonly totalDurationMs: number
  readonly activeModel: ModelRef
  readonly tokenUsage: TokenUsageSummary
  readonly runDir: string
  readonly finalOutput?: unknown
  readonly savedFiles: readonly string[]
  readonly failedNodes: readonly string[]
  readonly metrics?: MetricRecord
  readonly error?: string
}

/** Live run snapshot pushed/polled to the canvas for per-node indicators and inspection. */
export interface LiveRunState {
  readonly runId: string
  readonly workflowId: string
  readonly workflowSlug: string
  readonly status: 'running' | 'success' | 'fail' | 'cancelled'
  readonly startedAt: string
  readonly completedAt?: string
  readonly totalDurationMs: number
  readonly activeModel: ModelRef
  readonly runDir: string
  readonly nodeStatuses: Readonly<Record<string, NodeRunStatus>>
  readonly nodeDurationsMs: Readonly<Record<string, number>>
  readonly liveStreamsByNodeId?: Readonly<Record<string, NodeLiveStream>>
  readonly tracesByNodeId: Readonly<Record<string, NodeTraceRecord>>
  readonly summary?: RunSummary
  readonly error?: string
}

/** Historical run entry returned when listing `.dsh-harness-runs/`. */
export interface RunHistoryEntry {
  readonly runId: string
  readonly workflowId: string
  readonly workflowName: string
  readonly workflowSlug: string
  readonly status: 'running' | 'success' | 'fail' | 'cancelled'
  readonly startedAt: string
  readonly totalDurationMs: number
  readonly activeModel: ModelRef
  readonly runDir: string
}

/** Result returned when exporting a workflow as a standalone zero-dependency Node.js bundle. */
export interface ExportStandaloneResult {
  readonly outputDir: string
  readonly absoluteDir: string
  readonly files: readonly string[]
  readonly bundledAssets: readonly string[]
  readonly cliCommand: string
  readonly serverCommand: string
  readonly curlCommand: string
}

/** Initial payload returned when the Node Harness view bootstraps. */
export interface NodeHarnessBootstrap {
  readonly workspaceRoot: string
  readonly activeModel: ModelRef
  readonly availableModels: readonly ModelCatalogOption[]
  readonly nodeDefinitions: readonly NodeDefinitionSummary[]
  readonly workflows: readonly WorkflowListEntry[]
  readonly defaultWorkflow: WorkflowDocument
  readonly recentRuns: readonly RunHistoryEntry[]
}
