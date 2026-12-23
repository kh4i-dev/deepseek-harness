// isolation.js — P0 GATE 2.1 (JEV-R-005, điều kiện 1): FAIL-CLOSED isolation cho
// process con Task B (DSH headless).
//
// Sự cố đã ghi (GATE 2, R3 lượt đầu): driver thiếu AXIO_DSH_HOME/AGENTS_HOME ⇒
// process con kế thừa DSH_HOME thật (~/.dsh) ⇒ isolation failure (session rác
// dưới home thật — đã dọn CÓ BÁO CÁO, không tự động). Luật mới:
//
//   1. Thiếu AXIO_DSH_HOME/DSH_HOME hợp lệ ⇒ KHÔNG spawn (lỗi CÓ CẤU TRÚC —
//      IsolationError với code rõ — KHÔNG fallback về home thật).
//   2. Resolve canonical path bằng realpathSync.native (mở 8.3 `MYPC~1` — bẫy đã
//      đo 15/11: realpathSync thường KHÔNG mở 8.3) rồi xác nhận nằm trong
//      scratch root ĐƯỢC CẤP cho run.
//   3. Junction/symlink trỏ ra ngoài ⇒ canonical lộ ra ngoài ⇒ chặn.
//   4. Gặp DSH_HOME THẬT (~/.dsh) ⇒ chặn + KHÔNG TỰ XOÁ — báo owner, giữ evidence
//      (code 'real-home'); scratch root chứa home thật cũng chặn
//      ('scratch-contains-real-home').
//
// Module thuần (không I/O ngoài realpath/mkdir khi ensureDir=true) — test được.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { toLongPath, withinDir } from './policy.js'

export const ISOLATION_CODES = {
  MISSING_ENV: 'missing-env',
  EMPTY_ENV: 'empty-env',
  RELATIVE_PATH: 'relative-path',
  INVALID_SCRATCH_ROOT: 'invalid-scratch-root',
  OUTSIDE_SCRATCH: 'outside-scratch',
  REAL_HOME: 'real-home',
  SCRATCH_CONTAINS_REAL_HOME: 'scratch-contains-real-home',
  AGENTS_OUTSIDE: 'agents-outside',
  NOT_CONFIGURED: 'isolation-not-configured',
}

export class IsolationError extends Error {
  constructor({ code, message, detail }) {
    super(message)
    this.name = 'IsolationError'
    this.code = code
    this.detail = detail ?? {}
  }
}

/** Home DSH thật của máy — chỉ DÙNG ĐỂ PHÁT HIỆN, KHÔNG bao giờ ghi/xoá tại đây. */
export function defaultRealDshHome({ env = process.env, homedir = os.homedir() } = {}) {
  return path.join(homedir, '.dsh')
}

/**
 * Scratch root được cấp cho run — MỘT NGUỒN cho cả isolation (P0) lẫn policy
 * (P0.2 "scratch-of-run"). Thứ tự: AXIO_SCRATCH_ROOT (tuyên bố tường minh —
 * phải tuyệt đối) → dirname(AXIO_WORK_ROOT) → dirname(AXIO_HOME) → null.
 * null ⇒ run KHÔNG có scratch root ⇒ mọi cột mốc isolation/policy fail-closed.
 */
export function resolveScratchRoot({ env = process.env } = {}) {
  const explicit = env.AXIO_SCRATCH_ROOT
  if (explicit != null && String(explicit).trim() !== '') {
    const raw = String(explicit).trim()
    // Bẫy: path.resolve('relative') biến đường tương đối thành tuyệt đối theo cwd —
    // kiểm isAbsolute TRƯỚC khi resolve (đường tương đối phải bị từ chối).
    if (!path.isAbsolute(raw)) return { ok: false, code: ISOLATION_CODES.INVALID_SCRATCH_ROOT, scratchRoot: null, raw: explicit }
    return { ok: true, scratchRoot: path.resolve(raw), source: 'AXIO_SCRATCH_ROOT' }
  }
  for (const key of ['AXIO_WORK_ROOT', 'AXIO_HOME']) {
    const v = env[key]
    if (v != null && String(v).trim() !== '') {
      return { ok: true, scratchRoot: path.dirname(path.resolve(String(v).trim())), source: `dirname(${key})` }
    }
  }
  return { ok: false, code: ISOLATION_CODES.INVALID_SCRATCH_ROOT, scratchRoot: null, source: null }
}

function detailOf({ raw, canonical, scratchRoot, realHome, which }) {
  return { which, raw: raw ?? null, canonical: canonical ?? null, scratchRoot: scratchRoot ?? null, realHome: realHome ?? null }
}

/**
 * Resolve + xác thực DSH home (và agents home) cho process con.
 * @returns {ok:true, dshHome, agentsHome, scratchRoot, sources} | {ok:false, code, message, detail}
 * `ensureDir` chỉ mkdir khi ĐÃ qua xác thực (không bao giờ tạo thư mục ở path bị chặn).
 */
export function resolveDshIsolation({ env = process.env, scratchRoot, realHome = defaultRealDshHome(), ensureDir = false } = {}) {
  const realCanonical = toLongPath(realHome).toLowerCase()
  // Scratch root: do caller resolve qua resolveScratchRoot (một nguồn) hoặc truyền thẳng.
  let scratchCanonical = null
  if (scratchRoot != null && String(scratchRoot).trim() !== '') {
    scratchCanonical = toLongPath(String(scratchRoot).trim())
  } else {
    return {
      ok: false, code: ISOLATION_CODES.INVALID_SCRATCH_ROOT,
      message: 'no scratch root assigned to run — not spawning worker (fail-closed, no fallback)',
      detail: detailOf({ scratchRoot: null, realHome: realCanonical }),
    }
  }
  if (!fs.existsSync(scratchCanonical)) {
    return {
      ok: false, code: ISOLATION_CODES.INVALID_SCRATCH_ROOT,
      message: `scratch root does not exist on disk: ${scratchCanonical}`,
      detail: detailOf({ scratchRoot: scratchCanonical, realHome: realCanonical }),
    }
  }
  // scratch chứa home thật ⇒ mọi path trong scratch đều sát home thật — chặn cả cụm.
  if (withinDir(realCanonical, scratchCanonical)) {
    return {
      ok: false, code: ISOLATION_CODES.SCRATCH_CONTAINS_REAL_HOME,
      message: 'assigned scratch root CONTAINS the real DSH home (~/.dsh) — not spawning worker; notify owner + keep evidence, do NOT delete',
      detail: detailOf({ scratchRoot: scratchCanonical, realHome: realCanonical }),
    }
  }

  const raw = env.AXIO_DSH_HOME ?? env.DSH_HOME
  const which = env.AXIO_DSH_HOME != null ? 'AXIO_DSH_HOME' : 'DSH_HOME'
  if (raw === undefined || raw === null) {
    return {
      ok: false, code: ISOLATION_CODES.MISSING_ENV,
      message: 'missing AXIO_DSH_HOME/DSH_HOME — NOT spawning worker (fail-closed; no fallback to real home)',
      detail: detailOf({ scratchRoot: scratchCanonical, realHome: realCanonical }),
    }
  }
  if (String(raw).trim() === '') {
    return {
      ok: false, code: ISOLATION_CODES.EMPTY_ENV,
      message: `${which} is EMPTY — NOT spawning worker (fail-closed; no fallback to real home)`,
      detail: detailOf({ raw, scratchRoot: scratchCanonical, realHome: realCanonical }),
    }
  }
  const rawPath = String(raw).trim()
  if (!path.isAbsolute(rawPath)) {
    return {
      ok: false, code: ISOLATION_CODES.RELATIVE_PATH,
      message: `${which} is a RELATIVE path (${rawPath}) — rejected (fail-closed)`,
      detail: detailOf({ raw: rawPath, scratchRoot: scratchCanonical, realHome: realCanonical }),
    }
  }
  // Canonical: realpathSync.native mở 8.3 + resolve junction/symlink (bẫy đã đo).
  const canonical = toLongPath(rawPath)
  if (canonical.toLowerCase() === realCanonical) {
    return {
      ok: false, code: ISOLATION_CODES.REAL_HOME,
      message: `${which} points to the REAL DSH HOME (${canonical}) — NOT spawning, do NOT delete data here; notify owner + keep evidence`,
      detail: detailOf({ raw: rawPath, canonical, scratchRoot: scratchCanonical, realHome: realCanonical }),
    }
  }
  if (!withinDir(canonical.toLowerCase(), scratchCanonical.toLowerCase())) {
    return {
      ok: false, code: ISOLATION_CODES.OUTSIDE_SCRATCH,
      message: `${which} canonical (${canonical}) is OUTSIDE the assigned scratch root (${scratchCanonical}) — NOT spawning worker (junction/symlink pointing outside also lands here)`,
      detail: detailOf({ raw: rawPath, canonical, scratchRoot: scratchCanonical, realHome: realCanonical }),
    }
  }

  // Agents home: tùy chọn — mặc định là con của dshHome (đã trong scratch); nếu
  // khai tường minh thì phải qua cùng chuẩn xác thực.
  const rawAgents = env.AXIO_AGENTS_HOME ?? null
  let agentsCanonical
  if (rawAgents != null && String(rawAgents).trim() !== '') {
    const rawA = String(rawAgents).trim()
    if (!path.isAbsolute(rawA)) {
      return {
        ok: false, code: ISOLATION_CODES.RELATIVE_PATH,
        message: `AXIO_AGENTS_HOME is a RELATIVE path (${rawA}) — rejected (fail-closed)`,
        detail: detailOf({ raw: rawA, which: 'AXIO_AGENTS_HOME', scratchRoot: scratchCanonical, realHome: realCanonical }),
      }
    }
    agentsCanonical = toLongPath(rawA)
    if (agentsCanonical.toLowerCase() === realCanonical) {
      return {
        ok: false, code: ISOLATION_CODES.REAL_HOME,
        message: `AXIO_AGENTS_HOME points to the REAL DSH HOME (${agentsCanonical}) — NOT spawning; notify owner + keep evidence, do NOT delete`,
        detail: detailOf({ raw: rawA, which: 'AXIO_AGENTS_HOME', canonical: agentsCanonical, scratchRoot: scratchCanonical, realHome: realCanonical }),
      }
    }
    if (!withinDir(agentsCanonical.toLowerCase(), scratchCanonical.toLowerCase())) {
      return {
        ok: false, code: ISOLATION_CODES.AGENTS_OUTSIDE,
        message: `AXIO_AGENTS_HOME canonical (${agentsCanonical}) is outside the assigned scratch root (${scratchCanonical}) — NOT spawning worker`,
        detail: detailOf({ raw: rawA, which: 'AXIO_AGENTS_HOME', canonical: agentsCanonical, scratchRoot: scratchCanonical, realHome: realCanonical }),
      }
    }
  } else {
    agentsCanonical = path.join(canonical, 'agents')
  }

  if (ensureDir) {
    // CHỈ tạo thư mục khi đã chắc chắn trong scratch — path bị chặn không bao giờ được mkdir.
    for (const d of [canonical, agentsCanonical]) { try { fs.mkdirSync(d, { recursive: true }) } catch { /* đã có */ } }
  }
  return {
    ok: true,
    dshHome: canonical,
    agentsHome: agentsCanonical,
    scratchRoot: scratchCanonical,
    sources: { dshHome: which, agentsHome: rawAgents != null ? 'AXIO_AGENTS_HOME' : 'default(dshHome/agents)' },
  }
}

/** Chuẩn hoá kết quả fail thành object có cấu trúc (event/evidence — không bịa thêm). */
export function isolationEvidence(result) {
  if (result?.ok) {
    return { ok: true, dshHome: result.dshHome, agentsHome: result.agentsHome, scratchRoot: result.scratchRoot, sources: result.sources }
  }
  return {
    ok: false,
    code: result?.code ?? ISOLATION_CODES.NOT_CONFIGURED,
    message: result?.message ?? 'isolation not configured — fail-closed (no spawn)',
    detail: result?.detail ?? {},
    doNotDeleteRealHome: true,
  }
}
