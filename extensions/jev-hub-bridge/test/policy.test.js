// policy.test.js — GATE 2 mục 7: ranh giới ghi (workspace + platform-TEMP được
// phép; ngoài ra ⇒ ask/deny). Đo TRỰC TIẾP quyết policy trên đường THẬT của máy:
// TEMP thật (realpath, né 8.3), workspace tmp dir, và đường ngoài (E:\ khác).
// node --test — 0 dependency ngoài node core.

import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { resolvePolicyConfig, checkWritePath, checkTaskWrites, ROOT_KINDS, toLongPath } from '../src/policy.js'

function tmpDirs() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-policy-'))
  const dirs = {
    workRoot: path.join(home, 'work'),
    dshWork: path.join(home, 'work', 'dsh-work'),
    hubWork: path.join(home, 'work', 'hub-work'),
  }
  for (const d of Object.values(dirs)) fs.mkdirSync(d, { recursive: true })
  return { home, dirs }
}

/** Đường ngoài ranh giới: cùng ổ E:\ nhưng KHÔNG thuộc TEMP/workspace (thư mục có sẵn, không ghi). */
function outsidePath() {
  // Dùng chính thư mục test của plugin (đọc-thuần) làm đường "ngoài": tuyệt đối,
  // khác ổ/phân đoạn với TEMP — policy phải từ chối. Không tạo file nào tại đây.
  return 'E:\\Workspace\\Projects\\Axioren\\extensions\\jev-hub-bridge\\deny-probe-khong-ton-tai.txt'
}

test('resolvePolicyConfig: mặc định deny + đủ 3 workspace root + platform-TEMP (realpath)', () => {
  const { dirs } = tmpDirs()
  const policy = resolvePolicyConfig({ dirs })
  assert.equal(policy.mode, 'deny')
  const kinds = policy.roots.map((r) => r.kind)
  assert.ok(kinds.filter((k) => k === ROOT_KINDS.WORKSPACE).length >= 3, '3 workspace root')
  assert.ok(policy.roots.some((r) => r.kind === ROOT_KINDS.PLATFORM_TEMP), 'có platform-TEMP')
  const tmpRoot = policy.roots.find((r) => r.kind === ROOT_KINDS.PLATFORM_TEMP).root
  // Bẫy 8.3 (MYPC~1): root đã realpath ⇒ không chứa dấu ~.
  assert.ok(!tmpRoot.includes('~'), `platform-TEMP đã realpath (nhận ${tmpRoot})`)
})

test('mode=ask qua ENV: AXIO_POLICY_MODE=ask ⇒ quyết ngoài ranh giới là ask (không tự deny)', () => {
  const { dirs } = tmpDirs()
  const policy = resolvePolicyConfig({ dirs, env: { AXIO_POLICY_MODE: 'ask' } })
  assert.equal(policy.mode, 'ask')
  const r = checkWritePath(outsidePath(), { ...policy, workspaceDir: dirs.dshWork })
  assert.equal(r.decision, 'ask')
  assert.equal(r.rule, 'boundary-ask')
})

test('WRITE TEMP OK: đường trong platform-TEMP (ngoài workspace) → allow', () => {
  const { dirs } = tmpDirs()
  const policy = resolvePolicyConfig({ dirs })
  // Đường TEMP ngoài workspace task — đúng finding GATE 1.5 (TEMP được phép).
  const tempFile = path.join(os.tmpdir(), 'axio-policy-temp-allow-probe.txt')
  const r = checkWritePath(tempFile, { ...policy, workspaceDir: dirs.dshWork })
  assert.equal(r.decision, 'allow', `TEMP phải allow (nhận ${r.decision}: ${r.reason})`)
  assert.equal(r.rule, 'allow:platform-temp')
})

test('8.3 ↔ dạng dài: candidate ghi DẠNG DÀI trong TEMP vẫn allow khi TEMP env ở dạng 8.3 (bẫy MYPC~1)', () => {
  const { dirs } = tmpDirs()
  const policy = resolvePolicyConfig({ dirs })
  const tmpLong = toLongPath(os.tmpdir())
  assert.ok(!tmpLong.toLowerCase().includes('~'), `toLongPath mở 8.3 (nhận ${tmpLong})`)
  // Candidate DẠNG DÀI (như driver ghi đường dài tường minh) phải khớp root đã chuẩn.
  const r = checkWritePath(path.join(tmpLong, 'candidate-long-form.txt'), { ...policy, workspaceDir: dirs.dshWork })
  assert.equal(r.decision, 'allow', `candidate dài trong TEMP phải allow (nhận ${r.decision}: ${r.reason})`)
})

test('WRITE WORKSPACE OK: đường tương đối + tuyệt đối trong dshWork → allow', () => {
  const { dirs } = tmpDirs()
  const policy = resolvePolicyConfig({ dirs })
  const rel = checkWritePath('axio-note.md', { ...policy, workspaceDir: dirs.dshWork })
  assert.equal(rel.decision, 'allow')
  assert.equal(rel.rule, 'allow:workspace')
  const abs = checkWritePath(path.join(dirs.dshWork, 'sub', 'x.md'), { ...policy, workspaceDir: dirs.dshWork })
  assert.equal(abs.decision, 'allow')
})

test('WRITE NGOÀI → chặn: đường E:\ khác (plugin dir) ⇒ deny khi mode=deny, kèm rule boundary-deny', () => {
  const { dirs } = tmpDirs()
  const policy = resolvePolicyConfig({ dirs })
  const r = checkWritePath(outsidePath(), { ...policy, workspaceDir: dirs.dshWork })
  assert.equal(r.decision, 'deny')
  assert.equal(r.rule, 'boundary-deny')
  assert.match(r.reason, /ngoài ranh giới/)
})

test('path traversal `../` ra ngoài workspace ⇒ chặn (không chỉ so tiền tố chữ)', () => {
  const { home, dirs } = tmpDirs()
  const policy = resolvePolicyConfig({ dirs })
  // Traversal lên trên cùng ổ, ra ngoài mọi root được phép của instance này:
  // TEMP là root được phép — dùng traversal lên ổ khác không được phép (E:\).
  const r = checkWritePath('E:\\Workspace\\Projects\\Axioren\\..\\..\\deny-traversal.txt', { ...policy, workspaceDir: dirs.dshWork })
  assert.equal(r.decision, 'deny', `traversal ra ngoài phải deny (nhận ${r.decision}: ${r.reason})`)
  // Traversal còn LẠI TRONG workspace (home của instance) ⇒ allow (đúng ranh giới).
  const inner = checkWritePath(path.join('..', 'inside.txt'), { ...policy, workspaceDir: path.join(home, 'work', 'dsh-work') })
  // '..' từ dsh-work → work (root được phép) ⇒ allow.
  assert.equal(inner.decision, 'allow', `traversal trong phạm vi workspace gốc vẫn allow (nhận ${inner.decision}: ${inner.reason})`)
})

test('checkTaskWrites: 1 violation deny ⇒ decision deny + liệt kê violations; không violation ⇒ allow', () => {
  const { dirs } = tmpDirs()
  const policy = resolvePolicyConfig({ dirs })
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
  const { dirs } = tmpDirs()
  const policy = resolvePolicyConfig({ dirs, env: { AXIO_POLICY_MODE: 'ask' } })
  const r = checkTaskWrites({ spec: { writes: [{ path: outsidePath(), content: 'x' }] } }, policy, dirs.dshWork)
  assert.equal(r.decision, 'ask')
  assert.equal(r.violations[0].decision, 'ask')
})
