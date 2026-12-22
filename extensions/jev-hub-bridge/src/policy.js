// policy.js — RANH GIỚI GHI của bridge (GATE 2 mục 7; GATE 2.1 P0.2 thu hẹp TEMP).
//
// Finding GATE 1.5 (lượt NIM thật): workspace-write của DSH cho phép ghi NGOÀI
// workspace khi nằm trong platform-TEMP (TEMP areas được CLI duyệt). GATE 2 chốt
// policy phía bridge cho side-effect CỦA RUN (spec.writes — dữ liệu control plane):
// workspace + platform-TEMP allow. **GATE 2.1 (JEV-R-005, điều kiện 2) thu hẹp:**
// platform-TEMP GENERIC KHÔNG còn được phép — chỉ scratch directory RIÊNG của run
// (granted scratch root, có ownership/lease + path validation) được allow; mọi
// đường platform-TEMP khác ⇒ ask/deny như đường ngoài ranh giới:
//
//   ĐƯỢC PHÉP ghi  : workspace của task (dshWork/hubWork/workRoot) + RUN-SCRATCH
//                    (scratch root được cấp cho run — xem isolation.js
//                    resolveScratchRoot, MỘT nguồn với P0 isolation)
//   NGOÀI ranh giới: mode `deny` ⇒ chặn TRƯỚC khi dispatch (side effect không xảy
//                    ra, task blocked + event permission); mode `ask` ⇒ KHÔNG tự
//                    duyệt — slice không có kênh duyệt permission nào của bridge
//                    (5 cấm §5.2: bridge chỉ chuyển kết quả) ⇒ fail-closed blocked
//                    kèm ghi rõ "cần phê duyệt".
//
// Module thuần (không I/O trừ realpath của tmpdir có sẵn) — test được deterministic.
// Đây là MỘT nguồn cho quyết định ghi của bridge; UI/projection không tự suy lại.

import fs from 'node:fs'
import path from 'node:path'

export const POLICY_MODES = ['deny', 'ask']

/** Nhom gốc được phép — dùng cho event/evidence. GATE 2.1: PLATFORM_TEMP bị BỎ
 * khỏi nhóm allow (giữ hằng để evidence cũ đọc được, không dùng cho quyết mới). */
export const ROOT_KINDS = { WORKSPACE: 'workspace', PLATFORM_TEMP: 'platform-temp', RUN_SCRATCH: 'run-scratch' }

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

/**
 * `child` có nằm trong `root` hay không — so khớp TIỀN TỐ THEO SEGMENT (tránh
 * khớp tiền tố chữ: 'E:\foo2' không được khớp gốc 'E:\foo'), case-insensitive.
 * MỘT nguồn cho cả policy (G2) lẫn isolation (G2.1 P0).
 */
export function withinDir(child, root) {
  const c = String(child).toLowerCase()
  const r = String(root).toLowerCase()
  return c === r || c.startsWith(r.endsWith(path.sep) ? r : r + path.sep)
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
 *   scratchRoot            — scratch root RIÊNG của run (GATE 2.1 P0.2): các ghi
 *                            nằm trong run-scratch được phép; platform-TEMP
 *                            generic KHÔNG còn được phép (thu hẹp theo JEV-R-005).
 * Trả { mode, roots: [{kind, root}] } — roots đã normalize (lowercase, long path).
 */
export function resolvePolicyConfig({ env = process.env, dirs, scratchRoot } = {}) {
  const mode = POLICY_MODES.includes(env.AXIO_POLICY_MODE) ? env.AXIO_POLICY_MODE : 'deny'
  const roots = []
  for (const [dir, kind] of [
    [dirs?.dshWork, ROOT_KINDS.WORKSPACE],
    [dirs?.hubWork, ROOT_KINDS.WORKSPACE],
    [dirs?.workRoot, ROOT_KINDS.WORKSPACE],
  ]) {
    if (dir) roots.push({ kind, root: normDir(dir) })
  }
  // GATE 2.1 P0.2 — chỉ scratch-of-run được phép: root chuẩn hoá 8.3 bằng
  // realpath.native (bẫy đã ghi: $env:TEMP trả MYPC~1). Không có scratchRoot
  // ⇒ KHÔNG có root nào thay thế platform-TEMP (fail-closed, TEMP generic deny).
  if (scratchRoot) {
    let sr
    try { sr = stripWin32Prefix(fs.realpathSync.native(scratchRoot)) } catch { sr = path.resolve(scratchRoot) }
    roots.push({ kind: ROOT_KINDS.RUN_SCRATCH, root: sr.toLowerCase() })
  }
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
  // segment (withinDir — một nguồn, dùng chung với isolation P0).
  const hit = roots.find((r) => withinDir(absNorm, r.root))
  if (hit) return { decision: 'allow', rule: `allow:${hit.kind}`, reason: `within an allowed root (${hit.kind})`, abs }
  return {
    decision: mode === 'ask' ? 'ask' : 'deny',
    rule: mode === 'ask' ? 'boundary-ask' : 'boundary-deny',
    reason: mode === 'ask'
      ? 'outside the write boundary (workspace + run-scratch) — needs approval and no approval channel exists ⇒ fail-closed'
      : 'outside the write boundary (workspace + run-scratch; generic platform-TEMP is not allowed) — blocked before dispatch',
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
