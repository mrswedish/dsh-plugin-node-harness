#!/usr/bin/env bash
set -euo pipefail

# Installs @deepseek-ai/dsh-plugin-node-harness into a local deepseek-harness clone
# without modifying any DeepSeek Harness core packages.

if [[ $# -lt 1 ]]; then
  echo "Usage: $0 /path/to/deepseek-harness"
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PLUGIN_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
DSH_ROOT="$(cd "$1" && pwd)"

if [[ ! -f "$DSH_ROOT/packages/bundle/web-app/package.json" ]]; then
  echo "Error: '$DSH_ROOT' does not look like a deepseek-harness monorepo root."
  exit 1
fi

DEST_PKG="$DSH_ROOT/packages/workflow/plugin-node-harness"
mkdir -p "$DEST_PKG"

echo "1/4 Copying plugin package to $DEST_PKG..."
rsync -a \
  --exclude='.git/' \
  --exclude='node_modules/' \
  --exclude='lib/' \
  --exclude='docs/' \
  --exclude='examples/' \
  --exclude='skills/' \
  --exclude='scripts/' \
  --exclude='._*' \
  --exclude='.DS_Store' \
  "$PLUGIN_ROOT/" "$DEST_PKG/"

echo "2/4 Copying sample workflows, example banks, eval suite, and Meta-Harness skill (non-destructive)..."
mkdir -p "$DSH_ROOT/.dsh-workflows" "$DSH_ROOT/.dsh-examples" "$DSH_ROOT/.dsh-evals" "$DSH_ROOT/.agents/skills/meta-harness-optimizer"
rsync -a --ignore-existing --exclude='._*' "$PLUGIN_ROOT/examples/workflows/" "$DSH_ROOT/.dsh-workflows/"
rsync -a --ignore-existing --exclude='._*' "$PLUGIN_ROOT/examples/example-banks/" "$DSH_ROOT/.dsh-examples/"
rsync -a --ignore-existing --exclude='._*' "$PLUGIN_ROOT/examples/evals/" "$DSH_ROOT/.dsh-evals/"
cp "$PLUGIN_ROOT/skills/meta-harness-optimizer/SKILL.md" "$DSH_ROOT/.agents/skills/meta-harness-optimizer/SKILL.md"

echo "3/4 Wiring package into web-app and TypeScript project references..."
node - "$DSH_ROOT" <<'NODE'
const fs = require('node:fs')
const path = require('node:path')
const root = process.argv[2]

// 1. packages/bundle/web-app/package.json
const webPkgPath = path.join(root, 'packages/bundle/web-app/package.json')
const webPkg = JSON.parse(fs.readFileSync(webPkgPath, 'utf8'))
webPkg.dependencies = webPkg.dependencies || {}
if (!webPkg.dependencies['@deepseek-ai/dsh-plugin-node-harness']) {
  webPkg.dependencies['@deepseek-ai/dsh-plugin-node-harness'] = 'workspace:*'
  fs.writeFileSync(webPkgPath, `${JSON.stringify(webPkg, null, 2)}\n`)
}

// 2. packages/bundle/web-app/cordis.patch.yml
const patchPath = path.join(root, 'packages/bundle/web-app/cordis.patch.yml')
let patchYml = fs.readFileSync(patchPath, 'utf8')
if (!patchYml.includes('@deepseek-ai/dsh-plugin-node-harness')) {
  patchYml = `${patchYml.trimEnd()}\n  '@deepseek-ai/dsh-plugin-node-harness': {}\n`
  fs.writeFileSync(patchPath, patchYml)
}

// 3. tsconfig.base.json
const baseTsPath = path.join(root, 'tsconfig.base.json')
const baseTs = JSON.parse(fs.readFileSync(baseTsPath, 'utf8'))
baseTs.compilerOptions.paths = baseTs.compilerOptions.paths || {}
baseTs.compilerOptions.paths['@deepseek-ai/dsh-plugin-node-harness'] = ['./packages/workflow/plugin-node-harness/src/index.ts']
baseTs.compilerOptions.paths['@deepseek-ai/dsh-plugin-node-harness/client'] = ['./packages/workflow/plugin-node-harness/src/client/index.ts']
fs.writeFileSync(baseTsPath, `${JSON.stringify(baseTs, null, 2)}\n`)

// 4. tsconfig.host.json & tsconfig.client.json
for (const [file, refPath] of [
  ['tsconfig.host.json', './packages/workflow/plugin-node-harness/tsconfig.host.json'],
  ['tsconfig.client.json', './packages/workflow/plugin-node-harness/tsconfig.client.json'],
]) {
  const full = path.join(root, file)
  const cfg = JSON.parse(fs.readFileSync(full, 'utf8'))
  cfg.references = cfg.references || []
  if (!cfg.references.some(r => r.path === refPath)) {
    cfg.references.push({ path: refPath })
    fs.writeFileSync(full, `${JSON.stringify(cfg, null, 2)}\n`)
  }
}
NODE

echo "4/4 Done! Next steps:"
echo "  cd \"$DSH_ROOT\""
echo "  pnpm install"
echo "  pnpm run build:artifacts"
echo "  pnpm run dev:web"
