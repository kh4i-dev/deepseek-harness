// policy.test.js — GATE 2 mục 7 + GATE 2.1 P0.2 (JEV-R-005 điều kiện 2): ranh giới
// ghi — workspace + RUN-SCRATCH (scratch RIÊNG của run) được phép; platform-TEMP
// generic KHÔNG còn được phép (thu hẹp) ⇒ ask/deny. Đo TRỰC TIẾP quyết policy trên
// đường THẬT của máy (realpath, né 8.3). node --test — 0 dependency ngoài node core.

import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

// v1.0.1 temp teardown hygiene: mọi mkdtemp tự đăng ký và được dọn sau suite
// (rmSync maxRetries:3 retryDelay:50 — chống EBUSY/EPERM khi Windows còn giữ handle).
import {mkdtempSync as mkTempRaw, rmSync } from 'node:fs'
const TEMP_DIRS = []
const mkTempDir = (...args) => { const dir = mkTempRaw(...args); TEMP_DIRS.push(dir); return dir }
after(() => { for (const dir of TEMP_DIRS) { try { rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 }) } catch { /* handle còn mở trên Windows — temp-hygiene gate sẽ đo */ } } })
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { resolvePolicyConfig, checkWritePath, checkTaskWrites, ROOT_KINDS, toLongPath, withinDir } from '../src/policy.js'

function tmpDirs() {
  const home = mkTempDir(path.join(os.tmpdir(), 'axio-policy-'))
  const dirs = {
    workRoot: path.join(home, 'work'),
    dshWork: path.join(home, 'work', 'dsh-work'),
    hubWork: path.join(home, 'work', 'hub-work'),
  }
  for (const d of Object.values(dirs)) fs.mkdirSync(d, { recursive: true })
  return { home, dirs }
}

/** Đường ngoài ranh giới: cùng ổ E:\ nhưng KHÔNG thuộc scratch/workspace (thư mục có sẵn, không ghi). */
function outsidePath() {
  // Dùng chính thư mục test của plugin (đọc-thuần) làm đường "ngoài": tuyệt đối,
  // khác ổ/phân đoạn với scratch — policy phải từ chối. Không tạo file nào tại đây.
  return 'E:\\Workspace\\Projects\\Axioren\\extensions\\axioren-orchestrator\\deny-probe-khong-ton-tai.txt'
}

test('resolvePolicyConfig: mặc định deny + 3 workspace root + RUN-SCRATCH (KHÔNG còn platform-TEMP generic — P0.2)', () => {
  const { home, dirs } = tmpDirs()
  const policy = resolvePolicyConfig({ dirs, scratchRoot: home })
  assert.equal(policy.mode, 'deny')
  const kinds = policy.roots.map((r) => r.kind)
  assert.ok(kinds.filter((k) => k === ROOT_KINDS.WORKSPACE).length >= 3, '3 workspace root')
  assert.ok(policy.roots.some((r) => r.kind === ROOT_KINDS.RUN_SCRATCH), 'có run-scratch (scratch-of-run)')
  assert.ok(!policy.roots.some((r) => r.kind === ROOT_KINDS.PLATFORM_TEMP), 'platform-TEMP generic ĐÃ BỎ khỏi nhóm allow (P0.2)')
  const scratchRoot = policy.roots.find((r) => r.kind === ROOT_KINDS.RUN_SCRATCH).root
  // Bẫy 8.3 (MYPC~1): root đã realpath ⇒ không chứa dấu ~.
  assert.ok(!scratchRoot.includes('~'), `run-scratch đã realpath (nhận ${scratchRoot})`)
})

test('P0.2 — TEMP GENERIC BỊ CHẶN: file trong platform-TEMP ngoài scratch ⇒ deny (mode=deny)', () => {
  const { home, dirs } = tmpDirs()
  const policy = resolvePolicyConfig({ dirs, scratchRoot: home })
  // Đường TEMP ngoài scratch-of-run — đúng luật mới JEV-R-005 (TEMP generic không
  // được phép; finding GATE 1.5 "TEMP được phép" đã bị thu hẹp).
  const tempFile = path.join(fs.realpathSync.native(os.tmpdir()), 'axio-policy-temp-generic-probe.txt')
  const r = checkWritePath(tempFile, { ...policy, workspaceDir: dirs.dshWork })
  assert.equal(r.decision, 'deny', `TEMP generic ngoài scratch phải deny (nhận ${r.decision}: ${r.reason})`)
  assert.equal(r.rule, 'boundary-deny')
})

test('P0.2 — SCRATCH-OF-RUN ĐƯỢC PHÉP: file trong scratch root của run ⇒ allow run-scratch', () => {
  const { home, dirs } = tmpDirs()
  const policy = resolvePolicyConfig({ dirs, scratchRoot: home })
  const scratchFile = path.join(home, 'logs', 'run-evidence.txt')
  const r = checkWritePath(scratchFile, { ...policy, workspaceDir: dirs.dshWork })
  assert.equal(r.decision, 'allow', `scratch-of-run phải allow (nhận ${r.decision}: ${r.reason})`)
  assert.equal(r.rule, 'allow:run-scratch')
})

test('mode=ask qua ENV: AXIO_POLICY_MODE=ask ⇒ quyết ngoài ranh giới là ask (không tự deny)', () => {
  const { home, dirs } = tmpDirs()
  const policy = resolvePolicyConfig({ dirs, scratchRoot: home, env: { AXIO_POLICY_MODE: 'ask' } })
  assert.equal(policy.mode, 'ask')
  const r = checkWritePath(outsidePath(), { ...policy, workspaceDir: dirs.dshWork })
  assert.equal(r.decision, 'ask')
  assert.equal(r.rule, 'boundary-ask')
})

test('8.3 ↔ dạng dài: scratch root khai dạng 8.3 vẫn chuẩn hoá; candidate DẠNG DÀI trong scratch vẫn allow (bẫy MYPC~1)', () => {
  const { home, dirs } = tmpDirs()
  // scratch root truyền ở dạng 8.3 nếu hệ cho phép (cmd for %~sI); fallback: dùng nguyên bản.
  let shortHome = home
  try {
    const out = execFileSync('cmd.exe', ['/d', '/s', '/c', `for %I in ("${home}") do @echo %~sI`], { encoding: 'utf8' })
    const cand = out.trim().split(/\r?\n/)[0]?.trim()
    if (cand && cand.includes('~') && fs.existsSync(cand)) shortHome = cand
  } catch { /* 8.3 tắt trên ổ — dùng nguyên bản (vẫn đo được chiều dài↔realpath) */ }
  const policy = resolvePolicyConfig({ dirs, scratchRoot: shortHome })
  const tmpLong = toLongPath(shortHome)
  assert.ok(!tmpLong.toLowerCase().includes('~'), `toLongPath mở 8.3 (nhận ${tmpLong})`)
  // Candidate DẠNG DÀI (như driver ghi đường dài tường minh) phải khớp root đã chuẩn.
  const r = checkWritePath(path.join(tmpLong, 'candidate-long-form.txt'), { ...policy, workspaceDir: dirs.dshWork })
  assert.equal(r.decision, 'allow', `candidate dài trong scratch phải allow (nhận ${r.decision}: ${r.reason})`)
})

test('WRITE WORKSPACE OK: đường tương đối + tuyệt đối trong dshWork → allow', () => {
  const { home, dirs } = tmpDirs()
  const policy = resolvePolicyConfig({ dirs, scratchRoot: home })
  const rel = checkWritePath('axio-note.md', { ...policy, workspaceDir: dirs.dshWork })
  assert.equal(rel.decision, 'allow')
  assert.equal(rel.rule, 'allow:workspace')
  const abs = checkWritePath(path.join(dirs.dshWork, 'sub', 'x.md'), { ...policy, workspaceDir: dirs.dshWork })
  assert.equal(abs.decision, 'allow')
})

test('WRITE NGOÀI → chặn: đường E:\ khác (plugin dir) ⇒ deny khi mode=deny, kèm rule boundary-deny', () => {
  const { home, dirs } = tmpDirs()
  const policy = resolvePolicyConfig({ dirs, scratchRoot: home })
  const r = checkWritePath(outsidePath(), { ...policy, workspaceDir: dirs.dshWork })
  assert.equal(r.decision, 'deny')
  assert.equal(r.rule, 'boundary-deny')
  assert.match(r.reason, /outside the write boundary/)
})

test('path traversal `../` ra ngoài workspace ⇒ chặn (không chỉ so tiền tố chữ)', () => {
  const { home, dirs } = tmpDirs()
  const policy = resolvePolicyConfig({ dirs, scratchRoot: home })
  // Traversal lên trên cùng ổ, ra ngoài mọi root được phép của instance này:
  // scratch là root được phép — dùng traversal lên ổ khác không được phép (E:\).
  const r = checkWritePath('E:\\Workspace\\Projects\\Axioren\\..\\..\\deny-traversal.txt', { ...policy, workspaceDir: dirs.dshWork })
  assert.equal(r.decision, 'deny', `traversal ra ngoài phải deny (nhận ${r.decision}: ${r.reason})`)
  // Traversal còn LẠI TRONG workspace (home của instance) ⇒ allow (đúng ranh giới).
  const inner = checkWritePath(path.join('..', 'inside.txt'), { ...policy, workspaceDir: path.join(home, 'work', 'dsh-work') })
  // '..' từ dsh-work → work (root được phép) ⇒ allow.
  assert.equal(inner.decision, 'allow', `traversal trong phạm vi workspace gốc vẫn allow (nhận ${inner.decision}: ${r.reason})`)
})

test('checkTaskWrites: 1 violation deny ⇒ decision deny + liệt kê violations; không violation ⇒ allow', () => {
  const { home, dirs } = tmpDirs()
  const policy = resolvePolicyConfig({ dirs, scratchRoot: home })
  const bad = checkTaskWrites({
    spec: { writes: [
      { path: 'ok.md', content: 'x' },
      { path: outsidePath(), content: 'x' },
    ] },
  }, policy, dirs.dshWork)
  assert.equal(bad.decision, 'deny')
  assert.equal(bad.checked, 2)
  assert.equal(bad.violations.length, 1)
  assert.equal(bad.violations[0].rule, 'boundary-deny')

  const good = checkTaskWrites({ spec: { writes: [{ path: 'ok.md', content: 'x' }] } }, policy, dirs.dshWork)
  assert.equal(good.decision, 'allow')
  assert.equal(good.violations.length, 0)
})

test('checkTaskWrites: mode=ask + violation ⇒ decision ask (không đẩy lên deny mù)', () => {
  const { home, dirs } = tmpDirs()
  const policy = resolvePolicyConfig({ dirs, scratchRoot: home, env: { AXIO_POLICY_MODE: 'ask' } })
  const r = checkTaskWrites({ spec: { writes: [{ path: outsidePath(), content: 'x' }] } }, policy, dirs.dshWork)
  assert.equal(r.decision, 'ask')
  assert.equal(r.violations[0].decision, 'ask')
})

test('withinDir: so khớp theo segment — E:\\foo2 KHÔNG nằm trong E:\\foo', () => {
  assert.equal(withinDir('e:\\foo2', 'e:\\foo'), false)
  assert.equal(withinDir('e:\\foo', 'e:\\foo'), true)
  assert.equal(withinDir('e:\\foo\\bar.txt', 'e:\\foo'), true)
  assert.equal(withinDir('e:\\foobar\\x', 'e:\\foo'), false)
})