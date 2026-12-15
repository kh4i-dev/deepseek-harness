// Test hardening v1.2.0: (1) runShell force-settle khi child giữ handle không exit ⇒ settle
// timedOut < 3s + destroy stdio + 0 timer leak; (2) runShell exit bình thường trước timeout ⇒
// không đụng force path; (3) runLoop provider ném lỗi ⇒ blocked fail-closed (không crash
// CLI/daemon), journal ghi loop.provider.error.
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// v1.0.1 temp teardown hygiene: mkdtemp tự đăng ký + dọn sau suite.
const TEMP_DIRS = []
const mkTempDir = (...args) => { const dir = mkdtempSync(...args); TEMP_DIRS.push(dir); return dir }
after(() => { for (const dir of TEMP_DIRS) { try { rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 }) } catch { /* handle còn mở — temp-hygiene gate đo */ } } })

import { runShell } from '../src/primitives.js'
import { runLoop } from '../src/loop.js'
import { ContextFs } from '../src/context-fs.js'

const countTimeouts = () => process.getActiveResourcesInfo().filter((r) => r === 'Timeout').length

/** Child stub không bao giờ tự emit close/error (phát thủ công qua emit_); pid không tồn tại ⇒ taskkill fail (mô phỏng handle giữ mở). */
function stubChild() {
  const stats = { destroyed: 0, unrefed: 0 }
  const mk = () => { const e = new EventEmitter(); e.destroy = () => { stats.destroyed += 1 }; return e }
  const listeners = {}
  const child = {
    stdout: mk(), stderr: mk(), pid: 4_000_000, unref: () => { stats.unrefed += 1 }, kill: () => {},
    on: (ev, fn) => { (listeners[ev] ??= []).push(fn) },
    emit_: (ev, ...args) => { for (const fn of listeners[ev] ?? []) fn(...args) },
  }
  return { child, stats }
}

test('runShell: quá hạn + child giữ handle không exit ⇒ force-settle timedOut < 3s, destroy stdio, 0 timer leak', async () => {
  const { child, stats } = stubChild()
  const timersBefore = countTimeouts()
  const t0 = Date.now()
  const res = await runShell('lệnh-không-bao-giờ-chạy', 250, { spawnImpl: () => child })
  const elapsed = Date.now() - t0
  assert.equal(res.timedOut, true, `phải settle timedOut=true: ${JSON.stringify(res)}`)
  assert.equal(res.exitCode, null)
  assert.ok(elapsed < 3000, `force-settle phải < 3s, nhận ${elapsed}ms`)
  assert.ok(elapsed >= 250, `phải đợi trọn timeoutMs trước khi kill, nhận ${elapsed}ms`)
  assert.ok(stats.destroyed >= 2, `stdout+stderr phải destroy (thấy ${stats.destroyed})`)
  assert.ok(stats.unrefed >= 1, 'child phải được unref')
  await new Promise((r) => setTimeout(r, 120))
  const timersAfter = countTimeouts()
  assert.ok(timersAfter <= timersBefore, `timer leak: before=${timersBefore} after=${timersAfter}`)
})

test('runShell: child exit bình thường trước timeout ⇒ exitCode nguyên vẹn, không đụng force path', async () => {
  const { child, stats } = stubChild()
  const timersBefore = countTimeouts()
  const t0 = Date.now()
  const p = runShell('echo ok', 5000, { spawnImpl: () => child })
  setTimeout(() => { child.stdout.emit('data', 'ok'); child.emit_('close', 0) }, 30)
  const res = await p
  assert.ok(Date.now() - t0 < 2000, `phải settle ngay khi close (nhận ${Date.now() - t0}ms)`)
  assert.deepEqual(res, { exitCode: 0, stdout: 'ok', stderr: '', timedOut: false, pid: 4_000_000 })
  assert.equal(stats.destroyed, 0, 'force path KHÔNG được chạy khi close bình thường')
  await new Promise((r) => setTimeout(r, 120))
  assert.ok(countTimeouts() <= timersBefore, '0 timer leak sau settle')
})

test('runLoop: provider ném lỗi HTTP 429 (code null) ⇒ blocked "provider-error", không crash, journal ghi event', async () => {
  const tmp = mkTempDir(join(tmpdir(), 'axio-hardening-p429-'))
  const ctxFs = ContextFs.forRun(tmp, 'run-err-429')
  const res = await runLoop({
    provider: { complete: async () => { throw Object.assign(new Error('provider HTTP 429: too many requests'), { status: 429 }) } },
    prompt: 'probe 429', cwd: tmp, ctxFs, runId: 'run-err-429', runRoot: tmp, maxTurns: 3,
  })
  assert.equal(res.status, 'blocked')
  assert.equal(res.reason, 'provider-error')
  assert.match(res.error, /429/)
  assert.ok(res.stats && 'llmCalls' in res.stats, 'stats phải giữ nguyên telemetry')
  assert.ok(Array.isArray(res.messages), 'messages phải trả về cho caller')
  const events = readFileSync(join(tmp, '.axio', 'runs', 'run-err-429', 'events.jsonl'), 'utf8')
  assert.ok(events.includes('"type":"loop.provider.error"'), 'journal phải có loop.provider.error')
  assert.ok(existsSync(join(tmp, '.axio', 'runs', 'run-err-429', 'state.json')))
})

test('runLoop: provider-timeout (code có sẵn) ⇒ blocked "provider-timeout" — reason giữ nguyên code', async () => {
  const tmp = mkTempDir(join(tmpdir(), 'axio-hardening-ptmo-'))
  const ctxFs = ContextFs.forRun(tmp, 'run-err-tmo')
  const res = await runLoop({
    provider: { complete: async () => { throw Object.assign(new Error('provider request timeout sau 45000ms'), { code: 'provider-timeout', requestTimeoutMs: 45000 }) } },
    prompt: 'probe timeout', cwd: tmp, ctxFs, runId: 'run-err-tmo', runRoot: tmp, maxTurns: 3,
  })
  assert.equal(res.status, 'blocked')
  assert.equal(res.reason, 'provider-timeout', 'err.code có sẵn phải được giữ nguyên làm reason')
  const events = readFileSync(join(tmp, '.axio', 'runs', 'run-err-tmo', 'events.jsonl'), 'utf8')
  assert.ok(events.includes('"reason":"provider-timeout"'))
})
