// bridge-auth.js — GATE 3.5 (JEV-R-007): AUTH/CSRF/ORIGIN cho command endpoint.
//
// MỘT NGUỒN cho thẩm quyền của bridge HTTP loopback (driver). Luật:
//   1. Loopback KHÔNG đồng nghĩa an toàn — mọi request (kể cả /health) phải mang
//      `Authorization: Bearer <token>`. Token sinh theo PROFILE (AXIO_HOME):
//      lần boot đầu tạo file `bridge-auth.json` trong AXIO_HOME (token 256-bit,
//      crypto.randomBytes), các boot sau DÙNG LẠI (restart không phá driver);
//      `AXIO_BRIDGE_TOKEN` (env, session-scoped) GHI ĐÈ file khi có.
//   2. Origin fence: request MANG header `Origin` (browser) ⇒ Origin phải TRÙNG
//      gốc web DSH của CÙNG profile (webServer.getOrigin()); không xác định được
//      gốc web ⇒ TỪ CHỐI mọi Origin (fail-closed). Driver không browser (không
//      Origin) vẫn vào được nếu token đúng. `sec-fetch-site: cross-site` ⇒ từ
//      chối BẤK KỂ Origin.
//   3. Host fence (DNS-rebinding): Host header phải là loopback (127.0.0.1 /
//      ::1 / localhost, mọi port) — trang rebinding mang Host kẻ tấn công ⇒ 403.
//   4. KHÔNG header CORS nào được phát (kể cả OPTIONS) — trình duyệt chéo-origin
//      không ĐỌC được phản hồi; wildcard `*` của GATE ≤3 đã BỎ (trap 23).
//   5. So token timing-safe (crypto.timingSafeEqual); token không bao giờ được
//      log (chỉ log nguồn + 8 ký tự đầu của SHA-256).
//
// UI panel KHÔNG đi đường này — panel dùng route same-origin `/axio-bridge/*`
// trên webServer của host (auth: 'required' — Peer cookie do host quản), không
// cần port/token nào. Xem README §3.5.

import fs from 'node:fs'
import path from 'node:path'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

const AUTH_FILE = 'bridge-auth.json'

/**
 * Token của bridge — sinh/đọc MỘT lần lúc boot.
 * @param {{ authHome: string, envToken?: string }} o
 * @returns {{ token: string, source: 'env'|'file'|'created', path: string, fingerprint: string }}
 *   fingerprint = 8 ký tự đầu SHA-256(token) — an toàn để log (không lộ token).
 */
export function resolveBridgeToken({ authHome, envToken } = {}) {
  const env = typeof envToken === 'string' ? envToken.trim() : ''
  if (env !== '') {
    return { token: env, source: 'env', path: null, fingerprint: fingerprint(env) }
  }
  if (!authHome) {
    // Không có AXIO_HOME ⇒ không có chỗ lưu token bền — fail-closed (không đoán).
    throw new BridgeAuthError('missing-auth-home', 'resolveBridgeToken: thiếu AXIO_HOME — không sinh token được (fail-closed)')
  }
  const file = path.join(authHome, AUTH_FILE)
  if (fs.existsSync(file)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (typeof parsed.token === 'string' && parsed.token.length >= 32) {
        return { token: parsed.token, source: 'file', path: file, fingerprint: fingerprint(parsed.token) }
      }
    } catch {
      // File hỏng (crash giữa ghi) ⇒ tạo lại — driver đọc file MỚI, không đoán token cũ.
    }
  }
  const token = randomBytes(32).toString('base64url')
  fs.mkdirSync(authHome, { recursive: true })
  const tmp = `${file}.tmp`
  fs.writeFileSync(tmp, JSON.stringify({ token, createdAt: new Date().toISOString(), note: 'jev-hub-bridge command token (per profile/AXIO_HOME)' }, null, 2), 'utf8')
  fs.renameSync(tmp, file)
  return { token, source: 'created', path: file, fingerprint: fingerprint(token) }
}

/** SHA-256(token) 8 ký tự đầu — dùng để log KHÔNG lộ token. */
export function fingerprint(token) {
  return createHash('sha256').update(String(token ?? ''), 'utf8').digest('hex').slice(0, 8)
}

/** So token timing-safe; khác độ dài ⇒ false ngay (không lộ thông tin thời gian). */
export function tokenMatches(presented, expected) {
  if (typeof presented !== 'string' || typeof expected !== 'string') return false
  const a = Buffer.from(presented, 'utf8')
  const b = Buffer.from(expected, 'utf8')
  if (a.length !== b.length || a.length === 0) return false
  return timingSafeEqual(a, b)
}

/**
 * Tên hostname của Host header nếu nó là loopback; ngược lại null.
 * Chấp nhận `127.0.0.1[:port]`, `localhost[:port]`, `[::1][:port]`, `::1`.
 * node:http luôn bracket IPv6, nhưng `::1` trần vẫn được nhận cho chắc.
 */
function bareLoopbackHost(host) {
  if (typeof host !== 'string' || host.trim() === '') return null
  const h = host.trim().toLowerCase()
  if (h.startsWith('[::1]') || h === '::1' || h.startsWith('::1:')) return '::1'
  const name = h.split(':')[0]
  return name === '127.0.0.1' || name === 'localhost' ? name : null
}

/** Lấy bearer token từ header Authorization ('Bearer <token>'); null nếu thiếu/sai dạng. */
export function bearerOf(headers) {
  const raw = headers?.authorization ?? headers?.Authorization
  if (typeof raw !== 'string') return null
  const m = /^Bearer\s+(.+)$/i.exec(raw.trim())
  return m ? m[1].trim() : null
}

const LOOPBACK_HOSTNAMES = new Set(['127.0.0.1', '::1', '[::1]', 'localhost'])

/**
 * So authority của Origin/Host với authority chuẩn của web DSH
 * (`http://127.0.0.1:31612`) — so hostname:port SAU chuẩn hoá (port default bỏ).
 */
function sameAuthority(headerValue, origin) {
  if (typeof headerValue !== 'string' || typeof origin !== 'string') return false
  try {
    const a = new URL(headerValue)
    const b = new URL(origin)
    if (a.protocol !== b.protocol) return false
    const aPort = a.port === '' ? (a.protocol === 'https:' ? '443' : '80') : a.port
    const bPort = b.port === '' ? (b.protocol === 'https:' ? '443' : '80') : b.port
    return a.hostname === b.hostname && aPort === bPort
  } catch {
    return false
  }
}

/**
 * Thẩm quyền MỘT request của command endpoint (loopback driver).
 * @param {{ headers: object, token: string, getWebOrigin: () => string|null }} o
 * @returns {{ ok: true }} | {{ ok: false, status: 401|403, reason: string, rule: string }}
 */
export function checkCommandAuth({ headers = {}, token, getWebOrigin } = {}) {
  // Host fence (DNS rebinding) — TRƯỚC mọi thứ: Host không phải loopback ⇒ 403.
  const host = headers.host ?? headers.Host
  const hostBare = bareLoopbackHost(host)
  if (hostBare === null) {
    return { ok: false, status: 403, reason: `Host "${host == null ? String(host) : String(host).slice(0, 60)}" không phải loopback (DNS rebinding fence)`, rule: 'host-loopback' }
  }
  // Cross-site marker — trình duyệt gắn khi request do trang KHÁC khởi phát.
  if ((headers['sec-fetch-site'] ?? headers['Sec-Fetch-Site']) === 'cross-site') {
    return { ok: false, status: 403, reason: 'sec-fetch-site: cross-site bị từ chối (CSRF fence)', rule: 'cross-site' }
  }
  // Origin fence: request browser MANG Origin ⇒ phải trùng gốc web DSH cùng profile.
  const origin = headers.origin ?? headers.Origin
  if (typeof origin === 'string' && origin !== '') {
    const webOrigin = typeof getWebOrigin === 'function' ? getWebOrigin() : null
    if (!webOrigin || !sameAuthority(origin, webOrigin)) {
      return { ok: false, status: 403, reason: `Origin "${origin.slice(0, 60)}" không phải gốc web của profile này (fail-closed)`, rule: 'origin' }
    }
  }
  // Token fence — CUỐI cùng để reason không tiết lộ thứ tự kiểm tra cho dò token.
  const presented = bearerOf(headers)
  if (presented === null) {
    return { ok: false, status: 401, reason: 'thiếu Authorization: Bearer <token> (loopback không đồng nghĩa an toàn)', rule: 'token' }
  }
  if (!tokenMatches(presented, token)) {
    return { ok: false, status: 401, reason: 'token không đúng', rule: 'token' }
  }
  return { ok: true }
}

/** Lỗi có cấu trúc cho bridge-auth (đồng bộ khuôn IsolationError của isolation.js). */
export class BridgeAuthError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'BridgeAuthError'
    this.code = code
  }
}
