/** Build the Node Harness Host, zero-dependency Standalone Runtime, and browser entry points. */
import { isBuiltin } from 'node:module'
import { clientBundle } from '../../client/tsdown.client.ts'

export default clientBundle(import.meta.dirname, ['lib/types/index.js'], {
  hostPhase: true,
  companions: [
    {
      name: '@deepseek-ai/dsh-plugin-node-harness/standalone-runtime',
      entry: { 'standalone-runtime': 'lib/types/standalone-runtime.js' },
      outDir: 'lib',
      format: ['esm'],
      platform: 'node',
      target: 'es2024',
      fixedExtension: false,
      dts: false,
      clean: false,
      deps: {
        // Inline every package (including zod) so exported bundles need ZERO npm install.
        neverBundle: (specifier: string) => isBuiltin(specifier),
        alwaysBundle: (specifier: string) => !isBuiltin(specifier),
      },
    },
  ],
})
