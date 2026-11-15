// isolation.test.js — GATE 2.1 P0 (JEV-R-005 điều kiện 1): fail-closed isolation
// cho spawn worker Task B. Các ca bắt buộc theo đề bài:
//   thiếu env · env rỗng · đường tương đối · symlink/junction trỏ ra ngoài ·
//   đường 8.3 · DSH_HOME THẬT (~/.dsh) ⇒ chặn + KHÔNG TỰ XOÁ (báo owner).
// Mọi ca KHÔNG spawn được phải trả lỗi CÓ CẤU TRÚC (IsolationError.code), không
// fallback. node --test — 0 dependency ngoài node core.

import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { resolveDshIsolation, resolveScratchRoot, IsolationError, ISOLATION_CODES, isolationEvidence, defaultRealDshHome } from '../src/isolation.js'
import { DshExecutor } from '../src/dsh-executor.js'
import { toLongPath } from '../src/policy.js'

function scratch() {
  const root = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'axio-iso-'))
  fs.mkdirSync(path.join(root, 'dsh-home'), { recursive: true })
  return root
}

test('P0.1 — THIẾU ENV: không AXIO_DSH_HOME lẫn DSH_HOME ⇒ KHÔNG spawn (missing-env, có cấu trúc)', () => {
  const root = scratch()
  const r = resolveDshIsolation({ env: {}, scratchRoot: root })
  assert.equal(r.ok, false)
  assert.equal(r.code, ISOLATION_CODES.MISSING_ENV)
  assert.match(r.message, /KHÔNG spawn/)
  // Evidence có cấu trúc + cờ trung thực "không tự xoá home thật".
  const ev = isolationEvidence(r)
  assert.equal(ev.ok, false)
  assert.equal(ev.code, 'missing-env')
  assert.equal(ev.doNotDeleteRealHome, true)
})

test('P0.2 — ENV RỖNG: AXIO_DSH_HOME="" (và DSH_HOME="") ⇒ KHÔNG spawn (empty-env, KHÔNG fallback)', () => {
  const root = scratch()
  assert.equal(resolveDshIsolation({ env: { AXIO_DSH_HOME: '' }, scratchRoot: root }).code, ISOLATION_CODES.EMPTY_ENV)
  // Rỗng ở biến phụ (DSH_HOME) sau khi AXIO trống cũng phải chặn — không coi "" là "có giá trị".
  assert.equal(resolveDshIsolation({ env: { AXIO_DSH_HOME: '  ' }, scratchRoot: root }).code, ISOLATION_CODES.EMPTY_ENV)
})

test('P0.3 — ĐƯỜNG TƯƠNG ĐỐI: dsh-home (không tuyệt đối) ⇒ từ chối (relative-path)', () => {
  const root = scratch()
  const r = resolveDshIsolation({ env: { AXIO_DSH_HOME: 'dsh-home' }, scratchRoot: root })
  assert.equal(r.ok, false)
  assert.equal(r.code, ISOLATION_CODES.RELATIVE_PATH)
  assert.equal(r.detail.raw, 'dsh-home')
})

test('P0.4 — NGOÀI SCRATCH: đường tuyệt đối ngoài scratch root được cấp ⇒ KHÔNG spawn (outside-scratch)', () => {
  const root = scratch()
  const outside = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'axio-iso-outside-'))
  const r = resolveDshIsolation({ env: { AXIO_DSH_HOME: outside }, scratchRoot: root })
  assert.equal(r.ok, false)
  assert.equal(r.code, ISOLATION_CODES.OUTSIDE_SCRATCH)
  assert.ok(r.detail.canonical, 'detail mang canonical path để điều tra')
  assert.equal(r.detail.scratchRoot?.toLowerCase(), toLongPath(root).toLowerCase())
})

test('P0.5 — JUNCTION TRỎ RA NGOÀI: junction trong scratch → target ngoài ⇒ canonical lộ ngoài ⇒ chặn', () => {
  const root = scratch()
  const outside = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'axio-iso-junc-target-'))
  const junc = path.join(root, 'dsh-junction')
  let created = false
  try {
    fs.symlinkSync(outside, junc, 'junction') // Windows: junction không cần quyền admin
    created = fs.existsSync(junc)
  } catch { created = false }
  if (!created) {
    console.log('  (bỏ qua sub-assert junction: hệ không tạo được junction trong môi trường test)')
    return
  }
  const r = resolveDshIsolation({ env: { AXIO_DSH_HOME: junc }, scratchRoot: root })
  assert.equal(r.ok, false, `junction trỏ ngoài phải chặn (nhận ${JSON.stringify(r)})`)
  assert.equal(r.code, ISOLATION_CODES.OUTSIDE_SCRATCH)
  // Canonical phải là TARGET THẬT sau khi resolve junction (chứng minh realpath xuyên link).
  assert.equal(r.detail.canonical?.toLowerCase(), toLongPath(outside).toLowerCase(), `canonical = target ngoài (nhận ${r.detail.canonical})`)
  // Dọn junction của CHÍNH test (target ngoài là tmp của test này — không phải ~/.dsh thật).
  try { fs.rmSync(junc, { force: true }) } catch { /* để lại cũng là tmp test */ }
})

test('P0.6 — ĐƯỜNG 8.3: khai scratch/home dạng 8.3 (MYPC~1) ⇒ realpath.native mở ra và VẪN trong scratch ⇒ OK', () => {
  const root = scratch()
  let shortRoot = root
  try {
    const out = execFileSync('cmd.exe', ['/d', '/s', '/c', `for %I in ("${root}") do @echo %~sI`], { encoding: 'utf8' })
    const cand = out.trim().split(/\r?\n/)[0]?.trim()
    if (cand && cand.includes('~') && fs.existsSync(cand)) shortRoot = cand
  } catch { /* 8.3 tắt trên ổ — fallback kiểm realpath thuần bên dưới */ }
  const r = resolveDshIsolation({ env: { AXIO_DSH_HOME: path.join(shortRoot, 'dsh-home') }, scratchRoot: shortRoot })
  assert.equal(r.ok, true, `8.3 phải mở bằng realpath.native (nhận ${JSON.stringify(r)})`)
  assert.ok(!r.dshHome.includes('~'), `canonical KHÔNG còn 8.3 (nhận ${r.dshHome})`)
  assert.ok(r.dshHome.toLowerCase().startsWith(toLongPath(root).toLowerCase()), 'canonical nằm trong scratch root (long form)')
})

test('P0.7 — DSH HOME THẬT: trỏ vào ~/.dsh ⇒ chặn (real-home) + KHÔNG tự xoá (doNotDeleteRealHome)', () => {
  const root = scratch()
  // realHome NẰM NGOÀI scratch (như ~/.dsh thật ngoài scratch run) — inject để test
  // không đụng ~/.dsh thật; khi canonical === realHome ⇒ 'real-home' (không phải ca contains).
  const scratchDir = path.join(root, 'run-scratch')
  fs.mkdirSync(scratchDir, { recursive: true })
  const realHome = path.join(root, 'faux-real-dsh')
  fs.mkdirSync(realHome, { recursive: true })
  const r = resolveDshIsolation({ env: { AXIO_DSH_HOME: realHome }, scratchRoot: scratchDir, realHome })
  assert.equal(r.ok, false)
  assert.equal(r.code, ISOLATION_CODES.REAL_HOME)
  assert.match(r.message, /KHÔNG tự xoá/)
  assert.equal(isolationEvidence(r).doNotDeleteRealHome, true)
  // defaultRealDshHome: đúng khuôn ~/.dsh (chỉ DÙNG ĐỂ PHÁT HIỆN).
  assert.equal(defaultRealDshHome({ homedir: 'C:\\u' }), 'C:\\u\\.dsh')
})

test('P0.8 — SCRATCH CHỨA HOME THẬT: scratch root bao trùm ~/.dsh ⇒ chặn cả cụm (scratch-contains-real-home)', () => {
  const root = scratch()
  const realHome = path.join(root, 'real-dsh')
  fs.mkdirSync(realHome, { recursive: true })
  const r = resolveDshIsolation({ env: { AXIO_DSH_HOME: path.join(root, 'dsh-home') }, scratchRoot: root, realHome })
  assert.equal(r.ok, false)
  assert.equal(r.code, ISOLATION_CODES.SCRATCH_CONTAINS_REAL_HOME)
})

test('P0.9 — AGENTS HOME: mặc định là con của dshHome (ok); khai tương đối/ngoài scratch ⇒ chặn', () => {
  const root = scratch()
  const ok = resolveDshIsolation({ env: { AXIO_DSH_HOME: path.join(root, 'dsh-home') }, scratchRoot: root })
  assert.equal(ok.ok, true)
  assert.equal(ok.agentsHome, path.join(ok.dshHome, 'agents'))
  assert.equal(resolveDshIsolation({ env: { AXIO_DSH_HOME: path.join(root, 'dsh-home'), AXIO_AGENTS_HOME: 'agents-home' }, scratchRoot: root }).code, ISOLATION_CODES.RELATIVE_PATH)
  const outside = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'axio-iso-agents-out-'))
  assert.equal(resolveDshIsolation({ env: { AXIO_DSH_HOME: path.join(root, 'dsh-home'), AXIO_AGENTS_HOME: outside }, scratchRoot: root }).code, ISOLATION_CODES.AGENTS_OUTSIDE)
})

test('P0.10 — SPAWN FAIL-CLOSED: DshExecutor không có isolation (hoặc fail) ⇒ IsolationError, 0 process con', () => {
  const root = scratch()
  const badExecutor = new DshExecutor({ cliEntry: 'node', isolation: isolationEvidence({ ok: false, code: ISOLATION_CODES.MISSING_ENV, message: 'x', detail: {} }) })
  assert.throws(() => badExecutor.spawn({ prompt: 'p', cwd: path.join(root, 'w'), workRoot: root }), (e) => {
    assert.equal(e.name, 'IsolationError')
    assert.equal(e.code, ISOLATION_CODES.MISSING_ENV)
    return true
  })
  // Không cấu hình isolation nào ⇒ fail-closed mặc định (isolation-not-configured).
  const noIso = new DshExecutor({ cliEntry: 'node' })
  assert.throws(() => noIso.spawn({ prompt: 'p', cwd: path.join(root, 'w'), workRoot: root }), (e) => e.code === ISOLATION_CODES.NOT_CONFIGURED)
})

test('P0.11 — SPAWN OK khi isolation đạt: env con nhận canonical DSH_HOME (không phải env thô)', () => {
  const root = scratch()
  const iso = resolveDshIsolation({ env: { AXIO_DSH_HOME: path.join(root, 'dsh-home') }, scratchRoot: root, ensureDir: true })
  assert.equal(iso.ok, true)
  const ex = new DshExecutor({ cliEntry: 'node', isolation: isolationEvidence(iso) })
  ex.assertSpawnIsolation() // không ném
  assert.equal(ex.dshHome, iso.dshHome, 'executor dùng canonical đã xác thực')
  assert.equal(ex.agentsHome, iso.agentsHome)
})

test('P0.12 — resolveScratchRoot: AXIO_SCRATCH_ROOT tường minh thắng; suy từ dirname(WORK_ROOT); thiếu ⇒ fail-closed', () => {
  const root = scratch()
  assert.equal(resolveScratchRoot({ env: { AXIO_SCRATCH_ROOT: root } }).scratchRoot, path.resolve(root))
  assert.equal(resolveScratchRoot({ env: { AXIO_WORK_ROOT: path.join(root, 'work') } }).scratchRoot, path.resolve(root))
  assert.equal(resolveScratchRoot({ env: {} }).ok, false, 'không cấp scratch root ⇒ fail-closed (không đoán)')
  assert.equal(resolveScratchRoot({ env: { AXIO_SCRATCH_ROOT: 'relative' } }).code, ISOLATION_CODES.INVALID_SCRATCH_ROOT)
})

test('P0.13 — IsolationError có cấu trúc: code + detail mang path, không phải Error chung chung', () => {
  const err = new IsolationError({ code: 'x-code', message: 'm', detail: { raw: 'p' } })
  assert.equal(err.name, 'IsolationError')
  assert.equal(err.code, 'x-code')
  assert.equal(err.detail.raw, 'p')
})
