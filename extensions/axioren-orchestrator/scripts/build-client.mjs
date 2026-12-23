import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Rolldown } from 'tsdown'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const pkgRoot = path.resolve(__dirname, '..')
const entryPath = path.join(pkgRoot, 'src', 'client', 'index.tsx')
const outPath = path.join(pkgRoot, 'lib', 'client.js')
const xyflowCssPath = path.join(pkgRoot, 'node_modules', '@xyflow', 'react', 'dist', 'style.css')

const xyflowCss = fs.existsSync(xyflowCssPath) ? fs.readFileSync(xyflowCssPath, 'utf8') : ''

const bundle = await Rolldown.rolldown({
  input: entryPath,
  external: ['react', 'react-dom', '@deepseek-ai/dsh-client-store'],
  transform: {
    jsx: {
      runtime: 'classic',
      pragma: 'React.createElement',
      pragmaFrag: 'React.Fragment',
    },
    define: {
      'process.env.NODE_ENV': JSON.stringify('production'),
      __XYFLOW_CSS__: JSON.stringify(xyflowCss),
    },
  },
})

const { output } = await bundle.generate({
  format: 'cjs',
  exports: 'named',
  sourcemap: false,
})
await bundle.close()

const chunk = output.find((o) => o.type === 'chunk')
if (!chunk) throw new Error('Rolldown produced no client output chunk')

const wrapped = `/**
 * axioren-orchestrator client bundle — AXIOREN UI v4 (DSH Web).
 * Built deterministically from extensions/axioren-orchestrator/src/client/index.ts via
 * \`node scripts/build-client.mjs\`. Do not edit this bundle by hand.
 */
;(function (global) {
  'use strict'
  var target = global.__ModuleLoader__
  if (!target || typeof target.load !== 'function') {
    throw new Error('axioren-orchestrator client: window.__ModuleLoader__.load unavailable')
  }
  target.load({
    id: 'axioren-orchestrator',
    factory: function (require) {
      var module = { exports: {} }
      var exports = module.exports
${chunk.code}
      return module.exports
    },
  })
})(typeof window !== 'undefined' ? window : globalThis)
`

fs.mkdirSync(path.dirname(outPath), { recursive: true })
fs.writeFileSync(outPath, wrapped, 'utf8')
console.log(`Built ${path.relative(pkgRoot, outPath)} (${(Buffer.byteLength(wrapped, 'utf8') / 1024).toFixed(1)} KiB)`)
