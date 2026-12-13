/**
 * Browser client entrypoint for `@deepseek-ai/dsh-plugin-node-harness`.
 * Registers the Node Harness entry in the left sidebar (`sidebar.panellist`)
 * and mounts the full-size ComfyUI-inspired workflow workspace in the `main`
 * keyed slot.
 */

import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { ModelSelectionProjection } from '@deepseek-ai/dsh-agent/types'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { ConnectionHandle } from '@deepseek-ai/dsh-client-connection/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-theme/client'
import { NodeHarnessController } from './controller.ts'
import { de, en, es, fr, ja, pt, ru, zh, type NodeHarnessLocaleKey } from './locales.ts'
import { NodeHarnessIcon } from './NodeHarnessIcon.tsx'
import { NodeHarnessPage, type NodeHarnessInjected } from './NodeHarnessPage.tsx'

export type { NodeHarnessState } from './controller.ts'
export type { NodeHarnessLocaleKey } from './locales.ts'
export type { NodeHarnessInjected, NodeHarnessPageProps } from './NodeHarnessPage.tsx'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Node Harness visual workflow canvas and Trace Inspector copy. */
    nodeHarness: NodeHarnessLocaleKey
  }
}

const NS = 'nodeHarness'
const PANEL_ID = 'node-harness' as MainPanelId

/** Required browser services. */
export const inject = ['slots', 'locale', 'connection', 'layout', 'sessions', 'workspaces']

function readSelectedSessionModel(ctx: ClientContext): { provider: string; model: string } | null {
  const sessions = ctx.sessions
  const list = sessions.list.getSnapshot()
  for (const id of list.ids) {
    const projected = list.projectionsBySession[id]?.values.modelSelection as ModelSelectionProjection | undefined
    const selection = projected?.next ?? projected?.lastUsed ?? null
    if (selection !== null && selection.provider.length > 0 && selection.model.length > 0) {
      return { provider: selection.provider, model: selection.model }
    }
  }
  return null
}

/**
 * Mount the Node Harness sidebar entry, full-size main workspace, and live
 * session-model/workspace synchronization.
 * @param ctx - Client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'node-harness: locales')
  const t = ctx.locale.bind(NS)

  const readWorkspaceRoot = (): string | undefined => {
    const snap = ctx.workspaces.list.getSnapshot()
    return snap.items[0]?.path
  }

  const connection = ctx.get('connection') as ConnectionHandle
  const controller = new NodeHarnessController(connection, readWorkspaceRoot)
  ctx.effect(() => () => { controller.dispose() }, 'node-harness: controller')

  const syncSessionModel = (): void => {
    controller.setSessionActiveModel(readSelectedSessionModel(ctx))
  }
  syncSessionModel()
  ctx.effect(() => ctx.sessions.list.subscribe(syncSessionModel), 'node-harness: session model watch')
  ctx.effect(() => ctx.on('connection/reset', () => { void controller.bootstrap() }), 'node-harness: reconnect bootstrap')

  // Bootstrap immediately when the panel becomes active (and once on mount).
  void controller.bootstrap()
  ctx.effect(() => ctx.layout.panelInfo.subscribe(() => {
    if (ctx.layout.panelInfo.getSnapshot().activePanelId === PANEL_ID) {
      syncSessionModel()
      if (controller.store.getSnapshot().workflow === null) {
        void controller.bootstrap()
      }
    }
  }), 'node-harness: panel focus sync')

  const injectFace = (): NodeHarnessInjected => ({
    hooks: { harness: controller.store },
    retry: () => { void controller.bootstrap() },
    loadWorkflow: (id) => { void controller.loadWorkflow(id) },
    saveWorkflow: () => { void controller.saveWorkflow() },
    saveWorkflowAs: (newName) => { void controller.saveWorkflowAs(newName) },
    importWorkflowJson: (rawJson) => { controller.importWorkflowJson(rawJson) },
    updateNodeParam: (nodeId, key, value) => { controller.updateNodeParam(nodeId, key, value) },
    renameNode: (nodeId, nextLabel) => { controller.renameNode(nodeId, nextLabel) },
    undo: () => { controller.undo() },
    redo: () => { controller.redo() },
    setGraphNodesAndEdges: (nodes, edges) => { controller.setGraphNodesAndEdges(nodes, edges) },
    updateManifest: (manifest) => { controller.updateManifest(manifest) },
    addNode: (type, position) => { controller.addNode(type, position) },
    deleteNode: (nodeId) => { controller.deleteNode(nodeId) },
    selectNode: (nodeId) => { controller.selectNode(nodeId) },
    startRun: () => { void controller.startRun() },
    cancelRun: () => { void controller.cancelRun() },
    loadRun: (workflowSlug, runId) => { void controller.loadRun(workflowSlug, runId) },
    loadCompareRun: (workflowSlug, runId) => { void controller.loadCompareRun(workflowSlug, runId) },
    clearCompareRun: () => { controller.clearCompareRun() },
    exportStandalone: options => controller.exportStandalone(options),
    browseWorkspace: dir => controller.browseWorkspace(dir),
  })

  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: PANEL_ID,
    locale: NS,
    inject: injectFace,
  }, NodeHarnessPage))

  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: PANEL_ID,
    order: 25,
    label: () => t('panel'),
    locale: NS,
  }, NodeHarnessIcon))
}
