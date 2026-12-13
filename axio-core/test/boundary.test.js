// Boundary gate (chốt d): quét MỌI file .js trong axio-core/ (gỒM runtime/ của Pha 3b) — fail ngay
// nếu có import/require trỏ tới packages/, vendor/, dsh-agent-loop, extensions/, node_modules.
// Đồng thời gate LOC: đúng 4 file lõi src/{loop,primitives,context-fs,provider}.js ≤ 450 LOC;
// runtime/ (vỏ daemon/CLI) phải tồn tại đúng 2 file server.js + cli.js.
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const CORE_FILES = ['src/loop.js', 'src/primitives.js', 'src/context-fs.js', 'src/provider.js']
const FORBIDDEN = [/packages\//, /vendor\//, /dsh-agent-loop/, /extensions\//, /node_modules\//]
const IMPORT_RE = /(?:import\s[^'"]*?from\s*|export\s[^'"]*?from\s*|require\(|import\()\s*['"]([^'"]+)['"]/g

function walkJs(dir) {
  const out = []
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry.startsWith('.axio')) continue
    const p = join(dir, entry)
    const st = statSync(p)
    if (st.isDirectory()) out.push(...walkJs(p))
    else if (entry.endsWith('.js')) out.push(p)
  }
  return out
}

test('boundary: không file nào trong axio-core import packages/vendor/dsh-agent-loop/extensions/node_modules', () => {
  const files = walkJs(root)
  assert.ok(files.length >= 5, 'phải quét được cả src lẫn test')
  for (const f of files) {
    const src = readFileSync(f, 'utf8')
    for (const m of src.matchAll(IMPORT_RE)) {
      const spec = m[1]
      if (spec.startsWith('node:') || spec.startsWith('.')) continue
      for (const re of FORBIDDEN) {
        assert.ok(!re.test(spec), `${f}: import bị cấm '${spec}'`)
      }
    }
  }
})

test('LOC gate: 4 file lõi ≤ 450 LOC tổng', () => {
  let total = 0
  for (const c of CORE_FILES) {
    const n = readFileSync(join(root, c), 'utf8').split('\n').length - 1
    total += n
    console.log(`  LOC ${c} = ${n}`)
  }
  console.log(`  LOC total = ${total} / 450`)
  assert.ok(total <= 450, `tổng ${total} LOC vượt 450`)
})

test('runtime gate: đúng 2 file runtime/{server,cli}.js — không file thứ 3 trong runtime/', () => {
  const runtimeDir = join(root, 'runtime')
  assert.ok(existsSync(join(runtimeDir, 'server.js')), 'thiếu runtime/server.js (daemon HTTP/SSE)')
  assert.ok(existsSync(join(runtimeDir, 'cli.js')), 'thiếu runtime/cli.js (CLI shell)')
  const jsFiles = readdirSync(runtimeDir).filter((f) => f.endsWith('.js'))
  assert.deepEqual(jsFiles.sort(), ['cli.js', 'server.js'], `runtime/ chỉ được có server.js + cli.js, thấy: ${jsFiles.join(', ')}`)
  let runtimeLoc = 0
  for (const f of jsFiles) {
    const n = readFileSync(join(runtimeDir, f), 'utf8').split('\n').length - 1
    runtimeLoc += n
    console.log(`  LOC runtime/${f} = ${n}`)
  }
  console.log(`  LOC runtime total = ${runtimeLoc}`)
})

test('ui gate: axio-core/ui/index.html zero-dependency — 0 URL internet/CDN, 0 token nhúng', () => {
  const uiDir = join(root, 'ui')
  assert.ok(existsSync(join(uiDir, 'index.html')), 'thiếu ui/index.html (Web Console)')
  const uiFiles = readdirSync(uiDir).filter((f) => f.endsWith('.html') || f.endsWith('.js') || f.endsWith('.css'))
  for (const f of uiFiles) {
    const src = readFileSync(join(uiDir, f), 'utf8')
    const urls = [...src.matchAll(/https?:\/\/(?!127\.0\.0\.1)/g)]
    assert.equal(urls.length, 0, `${f} chứa URL internet/CDN (${urls.length} match) — zero-dependency bị phá`)
    assert.ok(!/localStorage\./.test(src), `${f} không được dùng localStorage (token chỉ sessionStorage)`)
    assert.ok(!src.includes('axioToken='), `${f} không được nhúng token thật`)
  }
  console.log(`  ui files: ${uiFiles.join(', ')} — 0 URL internet, 0 localStorage`)
})
