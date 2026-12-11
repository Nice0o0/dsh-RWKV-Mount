// Bundles the host half into lib/index.js.
//
// @deepseek-ai/* stay external: the DSH profile resolves them to the running
// DSH's own copies. esbuild is looked up in this package first, then in a
// sibling DSH checkout.

import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const candidates = [
  join(root, 'package.json'),
  join(process.env.DSH_ROOT ?? join(root, '../deepseek-harness'), 'package.json'),
  join(process.env.TOOLS_DIR ?? join(root, '../.tools'), 'package.json'),
]

function loadEsbuild() {
  for (const base of candidates) {
    try {
      return createRequire(base)('esbuild')
    } catch {
      // Try the next location.
    }
  }
  throw new Error('esbuild not found: run `npm install` here, or set TOOLS_DIR to a directory that has it')
}

const esbuild = loadEsbuild()
const only = process.argv[2]
if (only !== undefined && only !== 'host' && only !== 'client') {
  console.error(`usage: node scripts/build.mjs [host|client] (got ${JSON.stringify(only)})`)
  process.exit(2)
}

if (only !== 'client') {
  await esbuild.build({
    entryPoints: { index: join(root, 'src/index.ts') },
    outdir: join(root, 'lib'),
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node22',
    packages: 'external',
    sourcemap: 'linked',
    legalComments: 'none',
    logLevel: 'info',
  })
}

if (only !== 'host') {
  // Browser half in the lazy-CJS factory format the DSH client module system
  // loads: window.__ModuleLoader__.load({ id, factory: (require) => { ... } }).
  // React and @deepseek-ai/cordis stay external and resolve from the page's module table.
  const { name } = JSON.parse(await import('node:fs').then(fs => fs.readFileSync(join(root, 'package.json'), 'utf8')))
  await esbuild.build({
    entryPoints: [join(root, 'src/client/index.tsx')],
    outfile: join(root, 'lib/client.js'),
    bundle: true,
    format: 'cjs',
    platform: 'browser',
    target: 'es2022',
    jsx: 'automatic',
    external: ['react', 'react/jsx-runtime', 'react-dom', '@deepseek-ai/cordis'],
    sourcemap: 'linked',
    legalComments: 'none',
    banner: {
      js: `window.__ModuleLoader__.load({ id: ${JSON.stringify(name)}, factory: (require) => {\nvar module = { exports: {} }; var exports = module.exports;`,
    },
    footer: { js: 'return module.exports; } });' },
    logLevel: 'info',
  })
}
