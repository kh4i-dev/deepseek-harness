// Boundary gate (chốt d): quét MỌI file .js trong axio-core/ — fail ngay nếu có import/require
// nào trỏ tới packages/, vendor/, dsh-agent-loop, extensions/, node_modules.
// Đồng thời gate LOC: đúng 4 file lõi src/{loop,primitives,context-fs,provider}.js ≤ 450 LOC.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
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
