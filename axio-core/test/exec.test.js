// Test exec primitive: fail-closed biên timeoutMs (trước spawn, trước grant),
// spill >4KB, timeout kill process tree (0 process mồ côi), _meta đủ trường.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import {existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'

// v1.0.1 temp teardown hygiene: mọi mkdtemp tự đăng ký và được dọn sau suite
// (rmSync maxRetries:3 retryDelay:50 — chống EBUSY/EPERM khi Windows còn giữ handle).
import { mkdtempSync as mkTempRaw } from 'node:fs'
const TEMP_DIRS = []
const mkTempDir = (...args) => { const dir = mkTempRaw(...args); TEMP_DIRS.push(dir); return dir }
after(() => { for (const dir of TEMP_DIRS) { try { rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 }) } catch { /* handle còn mở trên Windows — temp-hygiene gate sẽ đo */ } } })
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { ContextFs } from '../src/context-fs.js'
import { execPrimitive, validateTimeoutMs } from '../src/primitives.js'

function makeDeps(over = {}) {
  const calls = { grant: [], spawn: 0, pids: [] }
  const deps = {
    cwd: mkTempDir(join(tmpdir(), 'axio-exec-')),
    maxTimeoutMs: 300_000,
    ctxFs: ContextFs.forRun(mkTempDir(join(tmpdir(), 'axio-run-')), 't1'),
    stats: { llmCalls: 0, skippedLlmCalls: 0, planHits: 0, planWakes: 0, tokensUsed: 0, costUsd: 0 },
    depth: 0, maxDepth: 1, maxPlanWakes: 3, turn: 1,
    meta: () => ({ turn: 1, maxTurns: 25, tokensUsed: 0, costUsd: 0, llmCalls: 0, skippedLlmCalls: 0, planHits: 0 }),
    grantCheck: (kind, ms) => { calls.grant.push([kind, ms]) },
    spawnImpl: (...a) => {
      calls.spawn += 1
      const child = spawn(...a)
      calls.pids.push(child.pid)
      return child
    },
    ...over,
  }
  return { deps, calls }
}

test('validateTimeoutMs: từ chối 0/âm/thập phân/NaN/±Infinity/chuỗi/boolean/null', () => {
  for (const bad of [0, -1, 1.5, NaN, Infinity, -Infinity, '30000', true, null]) {
    const v = validateTimeoutMs(bad, 300_000)
    assert.equal(v.ok, false, `phải từ chối ${String(bad)}`)
    assert.equal(v.errorCode, 'invalid-timeout')
    assert.ok(v.message.includes(String(bad)), 'lỗi phải in giá trị bằng String()')
  }
  assert.deepEqual(validateTimeoutMs(undefined, 300_000), { ok: true, value: 30_000 })
  assert.deepEqual(validateTimeoutMs(5000, 300_000), { ok: true, value: 5000 })
  const over = validateTimeoutMs(300_001, 300_000)
  assert.equal(over.ok, false)
  assert.equal(over.errorCode, 'timeout-over-cap')
})

test('exec fail-closed: timeoutMs sai ⇒ từ chối TRƯỚC spawn và TRƯỚC grant, kèm maxTimeoutMs', async () => {
  for (const bad of [0, -5, 2.5, NaN, Infinity, '30000', true]) {
    const { deps, calls } = makeDeps()
    const r = await execPrimitive({ cmd: 'node -e "console.log(1)"', timeoutMs: bad }, deps)
    assert.equal(r.ok, false)
    assert.equal(r.errorCode, 'invalid-timeout')
    assert.equal(r.maxTimeoutMs, 300_000)
    assert.equal(calls.spawn, 0, 'không được spawn')
    assert.equal(calls.grant.length, 0, 'không được consume grant')
  }
  const { deps, calls } = makeDeps()
  const r = await execPrimitive({ cmd: 'node -e "1"', timeoutMs: 999_999 }, deps)
  assert.equal(r.errorCode, 'timeout-over-cap')
  assert.equal(calls.spawn, 0)
  assert.equal(calls.grant.length, 0)
})

test('exec happy path: lệnh thật chạy ok, _meta đủ 8 trường', async () => {
  const { deps, calls } = makeDeps()
  const r = await execPrimitive({ cmd: 'node -e "console.log(\'hello-axio\')"' }, deps)
  assert.equal(r.ok, true)
  assert.equal(r.exitCode, 0)
  assert.ok(r.stdout.includes('hello-axio'))
  assert.deepEqual(calls.grant, [['exec', 30_000]], 'grant chỉ bị consume SAU khi validate pass')
  assert.equal(r._meta.timeoutMs, 30_000)
  for (const k of ['elapsedMs', 'timeoutMs', 'turn', 'maxTurns', 'tokensUsed', 'costUsd', 'llmCalls', 'skippedLlmCalls']) {
    assert.ok(k in r._meta, `_meta thiếu ${k}`)
  }
})

test('exec spill: stdout >4KB ghi artifact, trả preview head+tail', async () => {
  const { deps } = makeDeps()
  const r = await execPrimitive({ cmd: 'node -e "process.stdout.write(\'x\'.repeat(10000))"' }, deps)
  assert.equal(r.ok, true)
  assert.ok(r.artifactPath, 'phải có artifactPath')
  assert.ok(existsSync(r.artifactPath))
  assert.equal(readFileSync(r.artifactPath, 'utf8').length, 10000)
  assert.ok(r.stdout.length < 10000, 'stdout trả về phải là preview bị cắt')
  assert.ok(r.stdout.includes('omitted'))
})

test('exec timeout: lệnh treo bị kill cả cây process — 0 process mồ côi', async () => {
  const { deps, calls } = makeDeps()
  const r = await execPrimitive({ cmd: 'node -e "setTimeout(()=>console.log(\'late\'),30000)"', timeoutMs: 400 }, deps)
  assert.equal(r.ok, false)
  assert.equal(r.errorCode, 'timed-out')
  assert.ok(r._meta.elapsedMs >= 350, `elapsedMs=${r._meta.elapsedMs}`)
  assert.ok(calls.pids.length === 1)
  const pid = calls.pids[0]
  await new Promise((res) => setTimeout(res, 300)) // chờ taskkill /T hoàn tất
  assert.throws(() => process.kill(pid, 0), /ESRCH|EPERM/, `pid ${pid} vẫn sống — process mồ côi`)
})
