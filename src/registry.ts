/**
 * Typed Node Registry for `@deepseek-ai/dsh-plugin-node-harness`.
 * Registers all 31 Step-1, Meta-Harness, embedding, decision-cascade, clinical SV, batch, privacy, benchmark, and preview nodes.
 */

import type { NodeDefinition, NodeDefinitionSummary } from './types.ts'
import { inputDocumentNode } from './nodes/input-document.ts'
import { textPreprocessorNode } from './nodes/text-preprocessor.ts'
import { clinicalSvBridgeNode } from './nodes/clinical-sv-bridge.ts'
import { tfidfRetrieverNode } from './nodes/tfidf-retriever.ts'
import { embeddingRetrieverNode } from './nodes/embedding-retriever.ts'
import { promptBuilderNode } from './nodes/prompt-builder.ts'
import { lexicalRouterNode } from './nodes/lexical-router.ts'
import { embeddingClassifierNode } from './nodes/embedding-classifier.ts'
import { decisionModelNode } from './nodes/decision-model.ts'
import { branchMergeNode } from './nodes/branch-merge.ts'
import { forEachFileNode } from './nodes/for-each-file.ts'
import { mapReduceChunksNode } from './nodes/map-reduce-chunks.ts'
import { llmModelRunnerNode } from './nodes/llm-runner.ts'
import { selfRepairLlmNode } from './nodes/self-repair-llm.ts'
import { formatSourceGateNode } from './nodes/format-gate.ts'
import { schemaLandingGateNode } from './nodes/schema-landing-gate.ts'
import { icd10SeValidatorNode } from './nodes/icd10-se-validator.ts'
import { hallucinationGateNode } from './nodes/hallucination-gate.ts'
import { piiRedactorNode } from './nodes/pii-redactor.ts'
import { humanReviewGateNode } from './nodes/human-review-gate.ts'
import { deterministicScorerNode } from './nodes/deterministic-scorer.ts'
import { llmJudgeNode } from './nodes/llm-judge.ts'
import { datasetBatchRunnerNode } from './nodes/dataset-batch-runner.ts'
import { workflowBenchmarkNode } from './nodes/workflow-benchmark.ts'
import { paretoCompareNode } from './nodes/pareto-compare.ts'
import { abCompareNode } from './nodes/ab-compare.ts'
import { clinicalAbReportNode } from './nodes/clinical-ab-report.ts'
import { exampleHarvesterNode } from './nodes/example-harvester.ts'
import { metaTraceAnalyzerNode } from './nodes/meta-trace-analyzer.ts'
import { outputResultViewerNode } from './nodes/output-viewer.ts'
import { richPreviewViewerNode } from './nodes/rich-viewer.ts'

/** Dynamic registry of typed workflow node definitions. */
export class NodeRegistry {
  private readonly definitions = new Map<string, NodeDefinition>()

  /**
   * Register one node definition and return a disposer that removes it.
   * @param definition - complete typed node definition.
   * @returns disposer function removing this registration.
   */
  register(definition: NodeDefinition): () => void {
    if (this.definitions.has(definition.type)) {
      throw new Error(`Node type "${definition.type}" is already registered.`)
    }
    this.definitions.set(definition.type, definition)
    return () => {
      if (this.definitions.get(definition.type) === definition) {
        this.definitions.delete(definition.type)
      }
    }
  }

  /**
   * Look up a registered node definition by its stable type identifier.
   * @param type - registered node type id (e.g. `llm.model_runner`).
   * @returns matching node definition, or undefined when absent.
   */
  get(type: string): NodeDefinition | undefined {
    return this.definitions.get(type)
  }

  /**
   * List all currently registered node definitions in registration order.
   * @returns detached list of node definitions.
   */
  list(): NodeDefinition[] {
    return [...this.definitions.values()]
  }

  /**
   * Export serializable node metadata for the browser canvas and palette.
   * @returns JSON-safe node definitions without `execute` functions.
   */
  summaries(): NodeDefinitionSummary[] {
    return this.list().map(def => ({
      type: def.type,
      category: def.category,
      title: def.title,
      description: def.description,
      inputs: def.inputs,
      outputs: def.outputs,
      widgets: def.widgets,
    }))
  }
}

/**
 * Create a registry pre-populated with all 31 Step-1, Meta-Harness, embedding, decision-cascade, clinical SV, benchmark, and preview nodes.
 * @returns complete default node registry.
 */
export function createDefaultNodeRegistry(): NodeRegistry {
  const registry = new NodeRegistry()
  registry.register(inputDocumentNode)
  registry.register(textPreprocessorNode)
  registry.register(clinicalSvBridgeNode)
  registry.register(tfidfRetrieverNode)
  registry.register(embeddingRetrieverNode)
  registry.register(promptBuilderNode)
  registry.register(lexicalRouterNode)
  registry.register(embeddingClassifierNode)
  registry.register(decisionModelNode)
  registry.register(branchMergeNode)
  registry.register(forEachFileNode)
  registry.register(mapReduceChunksNode)
  registry.register(llmModelRunnerNode)
  registry.register(selfRepairLlmNode)
  registry.register(formatSourceGateNode)
  registry.register(schemaLandingGateNode)
  registry.register(icd10SeValidatorNode)
  registry.register(hallucinationGateNode)
  registry.register(piiRedactorNode)
  registry.register(humanReviewGateNode)
  registry.register(deterministicScorerNode)
  registry.register(llmJudgeNode)
  registry.register(datasetBatchRunnerNode)
  registry.register(workflowBenchmarkNode)
  registry.register(paretoCompareNode)
  registry.register(abCompareNode)
  registry.register(clinicalAbReportNode)
  registry.register(exampleHarvesterNode)
  registry.register(metaTraceAnalyzerNode)
  registry.register(outputResultViewerNode)
  registry.register(richPreviewViewerNode)
  return registry
}
