/**
 * Auto-generates bilingual (English + Swedish) GitHub node reference pages
 * under `docs/nodes/en/` and `docs/nodes/sv/` directly from the live
 * `createDefaultNodeRegistry()` and `NODE_TYPE_I18N` metadata.
 */

import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import type { CATEGORY_LABELS as CATEGORY_LABELS_TYPE, NODE_TYPE_I18N as NODE_TYPE_I18N_TYPE, NodeHarnessUiLang } from '../src/client/locales.ts'
import type { createDefaultNodeRegistry as CreateRegistryFn } from '../src/registry.ts'
import type { NodeCategory, NodeDefinition, NodePortSpec, NodeWidgetSpec } from '../src/types.ts'

interface DocsI18nBundle {
  readonly CATEGORY_LABELS: typeof CATEGORY_LABELS_TYPE
  readonly NODE_TYPE_I18N: typeof NODE_TYPE_I18N_TYPE
}

const CATEGORY_FILES: Readonly<Record<NodeCategory, { readonly slug: string; readonly anchorEn: string; readonly anchorSv: string }>> = {
  Input: { slug: 'input', anchorEn: 'Input Nodes', anchorSv: 'Indata-noder' },
  'Prompt & Context': { slug: 'prompt-context', anchorEn: 'Prompt & Context Nodes', anchorSv: 'Prompt & Kontext-noder' },
  'Routing & Flow': { slug: 'routing-flow', anchorEn: 'Routing & Flow Nodes', anchorSv: 'Routing & Flödesnoder' },
  LLM: { slug: 'llm', anchorEn: 'LLM Nodes', anchorSv: 'LLM-noder' },
  'Gates & Code': { slug: 'gates-code', anchorEn: 'Gates & Code Nodes', anchorSv: 'Kontroller & Kod-noder' },
  'Eval & Meta-Harness': { slug: 'eval-meta', anchorEn: 'Eval & Meta-Harness Nodes', anchorSv: 'Utvärdering & Meta-Harness-noder' },
  Output: { slug: 'output', anchorEn: 'Output Nodes', anchorSv: 'Utdata-noder' },
}

const CATEGORY_ORDER: readonly NodeCategory[] = [
  'Input',
  'Prompt & Context',
  'Routing & Flow',
  'LLM',
  'Gates & Code',
  'Eval & Meta-Harness',
  'Output',
]

function escCell(value: unknown): string {
  if (value === undefined || value === null || value === '') return '—'
  const str = String(value)
    .replace(/\r?\n/gu, ' ')
    .replace(/\|/gu, '\\|')
    .trim()
  return str.length > 0 ? str : '—'
}

function formatDefault(value: unknown): string {
  if (typeof value === 'boolean') return `\`${String(value)}\``
  if (typeof value === 'number') return `\`${String(value)}\``
  if (typeof value === 'string') {
    if (value.length === 0) return '*(empty)*'
    const compact = value.replace(/\r?\n/gu, ' ').trim()
    return compact.length > 48 ? `\`${compact.slice(0, 45)}...\`` : `\`${compact}\``
  }
  return '—'
}

function formatWidgetConstraints(widget: NodeWidgetSpec): string {
  const parts: string[] = []
  if (widget.options !== undefined && widget.options.length > 0) {
    parts.push(`Options: ${widget.options.map(o => `\`${o.value}\` (${o.label})`).join(', ')}`)
  }
  if (widget.min !== undefined || widget.max !== undefined) {
    parts.push(`Range: ${widget.min ?? '−∞'}..${widget.max ?? '+∞'}`)
  }
  if (widget.step !== undefined) {
    parts.push(`Step: ${widget.step}`)
  }
  return parts.length > 0 ? escCell(parts.join('; ')) : '—'
}

function renderPortsTable(ports: readonly NodePortSpec[], lang: NodeHarnessUiLang, kind: 'in' | 'out'): string {
  if (ports.length === 0) {
    return lang === 'sv'
      ? (kind === 'in' ? '*Inga ingångsportar.*' : '*Inga utgångsportar.*')
      : (kind === 'in' ? '*No input ports.*' : '*No output ports.*')
  }
  const headers = lang === 'sv'
    ? (kind === 'in'
      ? ['Port-ID', 'Namn', 'Datatyp', 'Krävs', 'Beskrivning']
      : ['Port-ID', 'Namn', 'Datatyp', 'Beskrivning'])
    : (kind === 'in'
      ? ['Port ID', 'Label', 'Data Type', 'Required', 'Description']
      : ['Port ID', 'Label', 'Data Type', 'Description'])

  const sep = headers.map(() => '---')
  const rows = ports.map((p) => {
    const desc = p.description ?? '—'
    if (kind === 'in') {
      const req = p.required === true ? (lang === 'sv' ? 'Ja' : 'Yes') : (lang === 'sv' ? 'Nej' : 'No')
      return `| \`${p.id}\` | ${escCell(p.label)} | \`${p.type}\` | ${req} | ${escCell(desc)} |`
    }
    return `| \`${p.id}\` | ${escCell(p.label)} | \`${p.type}\` | ${escCell(desc)} |`
  })
  return [
    `| ${headers.join(' | ')} |`,
    `| ${sep.join(' | ')} |`,
    ...rows,
  ].join('\n')
}

function renderWidgetsTable(widgets: readonly NodeWidgetSpec[], lang: NodeHarnessUiLang): string {
  if (widgets.length === 0) {
    return lang === 'sv' ? '*Inga inställningsfält.*' : '*No configurable settings.*'
  }
  const headers = lang === 'sv'
    ? ['Nyckel', 'Fält', 'Typ', 'Standard', 'Val / Gränser', 'Avancerat', 'Beskrivning']
    : ['Key', 'Label', 'Control', 'Default', 'Options / Range', 'Advanced', 'Description']
  const sep = headers.map(() => '---')
  const rows = widgets.map((w) => {
    const adv = w.advanced === true ? (lang === 'sv' ? 'Ja' : 'Yes') : (lang === 'sv' ? 'Nej' : 'No')
    const desc = w.description ?? w.placeholder ?? '—'
    return `| \`${w.key}\` | ${escCell(w.label)} | \`${w.type}\` | ${formatDefault(w.defaultValue)} | ${formatWidgetConstraints(w)} | ${adv} | ${escCell(desc)} |`
  })
  return [
    `| ${headers.join(' | ')} |`,
    `| ${sep.join(' | ')} |`,
    ...rows,
  ].join('\n')
}

function renderNodeSection(def: NodeDefinition, lang: NodeHarnessUiLang, i18n: DocsI18nBundle): string {
  const localized = i18n.NODE_TYPE_I18N[lang][def.type]
  const heading = localized?.title ?? def.title
  const summary = localized?.description ?? def.description
  const inputsTitle = lang === 'sv' ? '#### Ingångar (Inputs)' : '#### Inputs'
  const outputsTitle = lang === 'sv' ? '#### Utgångar (Outputs)' : '#### Outputs'
  const settingsTitle = lang === 'sv' ? '#### Inställningar (Widgets)' : '#### Settings (Widgets)'
  const technicalNote = def.description !== summary
    ? (lang === 'sv' ? `\n\n**Teknisk specifikation:** ${def.description}` : `\n\n**Technical behavior:** ${def.description}`)
    : ''

  return [
    `### ${heading} (\`${def.type}\`)`,
    '',
    summary + technicalNote,
    '',
    inputsTitle,
    '',
    renderPortsTable(def.inputs, lang, 'in'),
    '',
    outputsTitle,
    '',
    renderPortsTable(def.outputs, lang, 'out'),
    '',
    settingsTitle,
    '',
    renderWidgetsTable(def.widgets, lang),
    '',
  ].join('\n')
}

function renderCategoryPage(category: NodeCategory, nodes: readonly NodeDefinition[], lang: NodeHarnessUiLang, i18n: DocsI18nBundle): string {
  const catInfo = CATEGORY_FILES[category]
  const catLabel = i18n.CATEGORY_LABELS[lang][category]
  const title = lang === 'sv'
    ? `# ${catInfo.anchorSv} (${catLabel})`
    : `# ${catInfo.anchorEn}`

  const navLine = lang === 'sv'
    ? `[← Alla noder (SV)](./README.md) · [🇬🇧 English version](../en/${catInfo.slug}.md) · [Dokumentationsnav](../../README.md)`
    : `[← All Nodes (EN)](./README.md) · [🇸🇪 Svensk version](../sv/${catInfo.slug}.md) · [Documentation Hub](../../README.md)`

  const toc = nodes.map((def) => {
    const localizedTitle = i18n.NODE_TYPE_I18N[lang][def.type]?.title ?? def.title
    return `- **${localizedTitle}** (\`${def.type}\`) — ${def.inputs.length} in / ${def.outputs.length} out / ${def.widgets.length} ${lang === 'sv' ? 'inställningar' : 'settings'}`
  }).join('\n')

  const intro = lang === 'sv'
    ? `> Den här sidan är automatiskt synkad från pluginets live-register (\`${nodes.length}\` noder i kategorin **${catLabel}**). Klicka på **\`?\`** direkt på valfritt nodkort i canvasen för att se samma dokumentation inuti DeepSeek Harness.`
    : `> Auto-generated from the live plugin registry (\`${nodes.length}\` nodes in **${catLabel}**). Click **\`?\`** on any canvas node card to open this exact port & setting reference inside DeepSeek Harness.`

  const body = nodes.map(def => renderNodeSection(def, lang, i18n)).join('\n---\n\n')

  return [
    title,
    '',
    navLine,
    '',
    intro,
    '',
    toc,
    '',
    '---',
    '',
    body,
  ].join('\n')
}

function renderLanguageIndex(grouped: ReadonlyMap<NodeCategory, readonly NodeDefinition[]>, totalCount: number, lang: NodeHarnessUiLang, i18n: DocsI18nBundle): string {
  const header = lang === 'sv'
    ? `# Nodreferens — Alla ${totalCount} Noder (Svenska)`
    : `# Node Reference — All ${totalCount} Nodes (English)`
  const nav = lang === 'sv'
    ? `[🇬🇧 Switch to English](./../en/README.md) · [← Dokumentationsnav](../../README.md) · [Filformat & JSON-guide](../../file-formats.sv.md) · [Exempelflöden](../../workflows/sv/README.md)`
    : `[🇸🇪 Byt till svenska](./../sv/README.md) · [← Documentation Hub](../../README.md) · [File Formats & JSON Guide](../../file-formats.md) · [Workflow Guides](../../workflows/en/README.md)`

  const sections = CATEGORY_ORDER.map((category) => {
    const catInfo = CATEGORY_FILES[category]
    const nodes = grouped.get(category) ?? []
    const catTitle = i18n.CATEGORY_LABELS[lang][category]
    const heading = lang === 'sv'
      ? `## [${catInfo.anchorSv} (${catTitle}) — ${nodes.length} noder](./${catInfo.slug}.md)`
      : `## [${catInfo.anchorEn} — ${nodes.length} nodes](./${catInfo.slug}.md)`
    const tableHeader = lang === 'sv'
      ? '| Nod-ID | Titel | In | Ut | Inställningar | Sammanfattning |\n|---|---|---:|---:|---:|---|'
      : '| Node Type | Title | In | Out | Settings | Summary |\n|---|---|---:|---:|---:|---|'
    const rows = nodes.map((def) => {
      const entry = i18n.NODE_TYPE_I18N[lang][def.type]
      return `| \`${def.type}\` | **${escCell(entry?.title ?? def.title)}** | ${def.inputs.length} | ${def.outputs.length} | ${def.widgets.length} | ${escCell(entry?.description ?? def.description)} |`
    }).join('\n')
    return `${heading}\n\n${tableHeader}\n${rows}`
  }).join('\n\n')

  return `${header}\n\n${nav}\n\n---\n\n${sections}\n`
}

function parseSrcDirArg(repoRoot: string): string {
  const args = process.argv.slice(2)
  const flagIdx = args.indexOf('--src-dir')
  if (flagIdx >= 0 && args[flagIdx + 1]) {
    return resolve(args[flagIdx + 1]!)
  }
  return join(repoRoot, 'src')
}

async function main(): Promise<void> {
  const scriptDir = dirname(fileURLToPath(import.meta.url))
  const repoRoot = dirname(scriptDir)
  const srcDir = parseSrcDirArg(repoRoot)

  const localesMod = await import(pathToFileURL(join(srcDir, 'client', 'locales.ts')).href) as DocsI18nBundle
  const registryMod = await import(pathToFileURL(join(srcDir, 'registry.ts')).href) as {
    createDefaultNodeRegistry: typeof CreateRegistryFn
  }

  const registry = registryMod.createDefaultNodeRegistry()
  const allNodes = registry.list()

  const grouped = new Map<NodeCategory, NodeDefinition[]>()
  for (const cat of CATEGORY_ORDER) {
    grouped.set(cat, [])
  }
  for (const def of allNodes) {
    const bucket = grouped.get(def.category)
    if (bucket !== undefined) bucket.push(def)
  }

  for (const lang of ['en', 'sv'] as const) {
    const outDir = join(repoRoot, 'docs', 'nodes', lang)
    await mkdir(outDir, { recursive: true })
    await writeFile(join(outDir, 'README.md'), renderLanguageIndex(grouped, allNodes.length, lang, localesMod), 'utf8')
    for (const category of CATEGORY_ORDER) {
      const nodes = grouped.get(category) ?? []
      const catInfo = CATEGORY_FILES[category]
      await writeFile(join(outDir, `${catInfo.slug}.md`), renderCategoryPage(category, nodes, lang, localesMod), 'utf8')
    }
  }

  console.log(`Generated EN + SV node reference pages for ${allNodes.length} nodes under ${join(repoRoot, 'docs', 'nodes')}`)
}

void main()
