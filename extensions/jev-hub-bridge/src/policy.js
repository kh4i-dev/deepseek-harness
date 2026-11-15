// policy.js — RANH GIỚI GHI của bridge (GATE 2, đề bài mục 7 — finding GATE 1.5).
//
// Finding GATE 1.5 (lượt NIM thật): workspace-write của DSH cho phép ghi NGOÀI
// workspace khi nằm trong platform-TEMP (TEMP areas được CLI duyệt). Chốt policy
// phía bridge cho side-effect CỦA RUN (spec.writes — dữ liệu control plane):
//
//   ĐƯỢC PHÉP ghi  : workspace của task (dshWork/hubWork/workRoot) + platform-TEMP
//                    (fs.realpath(os.tmpdir()) — né bẫy đường 8.3 `MYPC~1`)
//   NGOÀI ranh giới: mode `deny` ⇒ chặn TRƯỚC khi dispatch (side effect không xảy
//                    ra, task blocked + event permission); mode `ask` ⇒ KHÔNG tự
//                    duyệt — slice không có kênh duyệt permission nào của bridge
//                    (5 cấm §5.2: bridge chỉ chuyển kết quả) ⇒ fail-closed blocked
//                    kèm ghi rõ "cần phê duyệt".
//
// Module thuần (không I/O trừ realpath của tmpdir có sẵn) — test được deterministic.
// Đây là MỘT nguồn cho quyết định ghi của bridge; UI/projection không tự suy lại.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const POLICY_MODES = ['deny', 'ask']

/** Nhom gốc được phép — dùng cho event/evidence. */
export const ROOT_KINDS = { WORKSPACE: 'workspace', PLATFORM_TEMP: 'platform-temp' }

function stripWin32Prefix(p) {
  // fs.realpathSync.native có thể trả dạng extended-length `\\?\C:\...` — bỏ prefix
  // để so khớp tiền tố đường "thường"; `\\?\UNC\server\share` → `\\server\share`.
  if (p.startsWith('\\\\?\\UNC\\')) return `\\\\${p.slice(8)}`
  if (p.startsWith('\\\\?\\')) return p.slice(4)
  return p
}

/**
 * Chuẩn hoá đường về DẠNG DÀI (long path) — bẫy đã ghi (GATE 1.5): TEMP có thể
 * trả 8.3 (`MYPC~1`), còn candidate ghi có thể ở dạng dài (hoặc ngược lại) ⇒ so
 * tiền tố sẽ SAI CHIỀU. `fs.realpathSync` thường KHÔNG mở 8.3 (đo thật 15/11:
 * trả nguyên `mypc~1`) — phải dùng `realpathSync.native` (GetFinalPathNameByHandle).
 * Đường chưa tồn tại: realpath.native ANCESTOR gần nhất còn tồn tại rồi nối phần đuôi.
 */
export function toLongPath(absPath) {
  let p = path.resolve(absPath)
  const suffix = []
  let probe = p
  for (;;) {
    try {
      const long = stripWin32Prefix(fs.realpathSync.native(probe))
      return suffix.length === 0 ? long : path.join(long, ...suffix)
    } catch {
      const parent = path.dirname(probe)
      if (parent === probe) return p // đỉnh ổ — trả nguyên bản resolve
      suffix.unshift(path.basename(probe))
      probe = parent
    }
  }
}

function normDir(dir) {
  // realpath.native cho THƯ MỤC ĐANG TỒN TẠI (dshWork được mkdir trước khi gate) —
  // mở 8.3 + symlink, so khớp Windows case-insensitive.
  try {
    return stripWin32Prefix(fs.realpathSync.native(dir)).toLowerCase()
  } catch {
    return path.resolve(dir).toLowerCase()
  }
}

/**
 * Cấu hình policy từ ENV + dirs của instance.
 *   AXIO_POLICY_MODE       — 'deny' (mặc định) | 'ask'
 *   AXIO_POLICY_EXTRA_ROOTS— JSON array đường gốc thêm được phép (tuỳ chọn)
 * Trả { mode, roots: [{kind, root}] } — roots đã normalize (lowercase, long path).
 */
export function resolvePolicyConfig({ env = process.env, dirs } = {}) {
  const mode = POLICY_MODES.includes(env.AXIO_POLICY_MODE) ? env.AXIO_POLICY_MODE : 'deny'
  const roots = []
  for (const [dir, kind] of [
    [dirs?.dshWork, ROOT_KINDS.WORKSPACE],
    [dirs?.hubWork, ROOT_KINDS.WORKSPACE],
    [dirs?.workRoot, ROOT_KINDS.WORKSPACE],
  ]) {
    if (dir) roots.push({ kind, root: normDir(dir) })
  }
  // Platform-TEMP: chuẩn hoá 8.3 bằng realpath.native (bẫy đã ghi: $env:TEMP trả
  // MYPC~1 — os.tmpdir() cũng có thể trả 8.3 tuỳ nơi khởi động).
  let tmp
  try { tmp = stripWin32Prefix(fs.realpathSync.native(os.tmpdir())) } catch { tmp = path.resolve(os.tmpdir()) }
  roots.push({ kind: ROOT_KINDS.PLATFORM_TEMP, root: tmp.toLowerCase() })
  const extra = env.AXIO_POLICY_EXTRA_ROOTS
  if (extra) {
    try {
      for (const r of JSON.parse(extra)) {
        if (typeof r === 'string' && r.trim()) roots.push({ kind: ROOT_KINDS.WORKSPACE, root: toLongPath(r).toLowerCase() })
      }
    } catch { /* cấu hình rác — bỏ qua, không làm chết policy */ }
  }
  return { mode, roots }
}

/**
 * Quyết một đường ghi MỘT file. Trả { decision: 'allow'|'deny'|'ask', rule, reason }.
 * Đường tuyệt đối; đường tương đối coi như nằm trong workspace (caller join trước).
 * Candidate chuẩn hoá LONG PATH trước khi so tiền tố (đúng chiều 8.3 ↔ dài).
 */
export function checkWritePath(writePath, { mode, roots, workspaceDir }) {
  const abs = path.isAbsolute(writePath) ? path.resolve(writePath) : path.resolve(workspaceDir ?? process.cwd(), writePath)
  const absNorm = toLongPath(abs).toLowerCase()
  // Đường KHÔNG tồn tại không realpath được — so khớp từng gốc bằng tiền tố theo
  // segment (tránh khớp tiền tố chữ: 'E:\\foo2' không được khớp gốc 'E:\\foo').
  const within = (root) => absNorm === root || absNorm.startsWith(root.endsWith('\\') ? root : root + '\\')
  const hit = roots.find((r) => within(r.root))
  if (hit) return { decision: 'allow', rule: `allow:${hit.kind}`, reason: `nằm trong gốc được phép (${hit.kind})`, abs }
  return {
    decision: mode === 'ask' ? 'ask' : 'deny',
    rule: mode === 'ask' ? 'boundary-ask' : 'boundary-deny',
    reason: mode === 'ask'
      ? 'ngoài ranh giới ghi (workspace + platform-TEMP) — cần phê duyệt, slice không có kênh duyệt ⇒ fail-closed'
      : 'ngoài ranh giới ghi (workspace + platform-TEMP) — chặn trước khi dispatch',
    abs,
  }
}

/**
 * Gate TOÀN BỘ writes của task TRƯỚC khi dispatch.
 * Trả { decision, violations: [{path, rule, reason, decision}], checked: n }.
 * decision = 'allow' khi mọi path allow; ngược lại decision xấu nhất trong
 * {ask, deny} (deny thắng ask — an toàn hơn).
 */
export function checkTaskWrites(task, policy, workspaceDir) {
  const writes = task?.spec?.writes ?? []
  const violations = []
  for (const w of writes) {
    const r = checkWritePath(w.path, { ...policy, workspaceDir })
    if (r.decision !== 'allow') violations.push({ path: w.path, rule: r.rule, reason: r.reason, decision: r.decision, abs: r.abs })
  }
  const decision = violations.some((v) => v.decision === 'deny') ? 'deny' : violations.length ? 'ask' : 'allow'
  return { decision, violations, checked: writes.length }
}
