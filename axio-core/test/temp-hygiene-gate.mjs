// temp-hygiene-gate.mjs — Cổng chống tái phát temp leak (v1.0.1, Bước 1).
// Đếm thư mục tạm trong os.tmpdir() mang tiền tố axio-/p3a-/dogfood- TRƯỚC và SAU khi chạy
// một suite; sau suite phải bằng trước suite (0 thư mục mới sót). Exit 0 = sạch, 1 = leak.
// Cách chạy: node axio-core/test/temp-hygiene-gate.mjs -- <lệnh suite> [args...]
import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'

const sepIdx = process.argv.indexOf('--')
if (sepIdx === -1) { console.error('usage: node temp-hygiene-gate.mjs -- <suite command> [args...]'); process.exit(2) }
const [cmd, ...args] = process.argv.slice(sepIdx + 1)
const PREFIXES = ['axio-', 'p3a-', 'dogfood-']

const countTempDirs = () => readdirSync(tmpdir(), { withFileTypes: true })
  .filter((d) => d.isDirectory() && PREFIXES.some((p) => d.name.startsWith(p))).length

const before = countTempDirs()
console.log(`[temp-hygiene] before: ${before} temp dirs (prefix ${PREFIXES.join('|')})`)
const run = spawnSync(cmd, args, { stdio: 'inherit', shell: process.platform === 'win32' })
const after = countTempDirs()
console.log(`[temp-hygiene] after: ${after} temp dirs | suite exit: ${run.status}`)
const leaked = after - before
if (leaked !== 0) {
  console.error(`[temp-hygiene] LEAK: ${leaked} thư mục tạm mới sót sau suite — FAIL`)
  process.exit(1)
}
console.log('[temp-hygiene] OK: 0 temp dir leak')
if (run.status !== 0) process.exit(run.status ?? 1)
