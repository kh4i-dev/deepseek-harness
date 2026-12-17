#!/usr/bin/env node
/**
 * axioren-gateway.mjs — the P6 UI single-origin gateway for start-axioren.mjs.
 *
 * Serves the built Axioren P6 SPA (`apps/axioren-ui/dist`) on the fixed
 * user-facing port and proxies every `/api/*` request to the jev-hub-bridge
 * command listener, attaching the per-home Bearer token SERVER-SIDE. The
 * browser never sees the token, never guesses a port, and the bridge origin
 * fence sees a loopback driver (Origin/sec-fetch-site are stripped on proxy).
 *
 * The gateway is transport only: it computes no lifecycle state — every byte
 * the UI shows comes from the bridge response (UI-P6-SPEC §1).
 */

import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
}

const MAX_PROXY_BODY = 4 * 1024 * 1024

/**
 * Create the gateway server.
 * @param {object} o
 * @param {string} o.distDir Absolute path to the built P6 SPA dist directory.
 * @param {number} o.port Fixed user-facing port (spec: no ephemeral drift).
 * @param {number} o.bridgePort Loopback port of the jev-hub-bridge command listener.
 * @param {string} o.bridgeToken Per-home Bearer token, injected server-side.
 * @param {(line: string) => void} [o.log] Diagnostic logger.
 * @returns {{ server: import('node:http').Server, listen: () => Promise<number>, close: () => Promise<void> }}
 */
export function createAxiorenGateway({ distDir, port, bridgePort, bridgeToken, log = () => {} }) {
  if (!fs.existsSync(path.join(distDir, 'index.html'))) {
    throw new Error(`axioren-gateway: missing built P6 UI at ${distDir} — run "pnpm --filter @axioren/web-ui build" first.`)
  }
  const distRoot = path.resolve(distDir)

  const sendJson = (res, status, payload) => {
    const body = Buffer.from(JSON.stringify(payload), 'utf8')
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': body.length, 'cache-control': 'no-store' })
    res.end(body)
  }

  /** Resolve a URL path inside dist without escaping it (no traversal). */
  const resolveStatic = (urlPath) => {
    const cleaned = decodeURIComponent(urlPath.split('?')[0]).replace(/^\/+/, '')
    const candidate = path.resolve(distRoot, cleaned === '' ? 'index.html' : cleaned)
    if (candidate !== distRoot && !candidate.startsWith(distRoot + path.sep)) return null
    if (!fs.existsSync(candidate) || !fs.statSync(candidate).isFile()) return null
    return candidate
  }

  const serveStatic = (req, res, urlPath) => {
    let file = resolveStatic(urlPath)
    if (file === null) {
      // SPA fallback: unknown non-asset paths render the app shell.
      file = path.join(distRoot, 'index.html')
      if (!fs.existsSync(file)) { sendJson(res, 500, { ok: false, error: 'P6 UI dist incomplete' }); return }
    }
    const ext = path.extname(file).toLowerCase()
    const isHashedAsset = file.includes(`${path.sep}assets${path.sep}`)
    const body = fs.readFileSync(file)
    res.writeHead(200, {
      'content-type': MIME[ext] ?? 'application/octet-stream',
      'content-length': body.length,
      'cache-control': isHashedAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
    })
    res.end(req.method === 'HEAD' ? undefined : body)
  }

  const readBody = (req) => new Promise((resolve, reject) => {
    const chunks = []
    let bytes = 0
    req.on('data', (chunk) => {
      bytes += chunk.length
      if (bytes > MAX_PROXY_BODY) { reject(new Error('body quá lớn')); req.destroy(); return }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })

  const proxyToBridge = async (req, res, subPath, search) => {
    let body
    try {
      body = await readBody(req)
    } catch (error) {
      sendJson(res, 413, { ok: false, error: String(error?.message ?? error) })
      return
    }
    const headers = {
      authorization: `Bearer ${bridgeToken}`,
      accept: req.headers.accept ?? 'application/json',
    }
    if (body.length > 0) {
      headers['content-type'] = req.headers['content-type'] ?? 'application/json'
      headers['content-length'] = String(body.length)
    }
    // Origin/sec-fetch-site deliberately NOT forwarded: the bridge fence treats
    // the gateway as a loopback driver (no Origin header ⇒ token fence only).
    const upstream = http.request({
      host: '127.0.0.1',
      port: bridgePort,
      method: req.method,
      // The `/api` prefix is gateway-local: the bridge command listener routes
      // are `/health`, `/projection`, … — strip the prefix, keep the query.
      path: (subPath === '' ? '/' : subPath) + search,
      headers,
    }, (up) => {
      const forward = {}
      for (const key of ['content-type', 'content-length', 'cache-control']) {
        if (up.headers[key] !== undefined) forward[key] = up.headers[key]
      }
      res.writeHead(up.statusCode ?? 502, forward)
      up.pipe(res)
    })
    upstream.on('error', (error) => {
      log(`gateway proxy lỗi: ${String(error?.message ?? error)}`)
      if (!res.headersSent) sendJson(res, 503, { ok: false, code: 'BRIDGE_UNREACHABLE', error: `bridge chưa sẵn sàng: ${String(error?.message ?? error)}` })
      else res.destroy()
    })
    if (body.length > 0) upstream.write(body)
    upstream.end()
  }

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      const subPath = url.pathname.slice('/api'.length) || '/'
      void proxyToBridge(req, res, subPath === '/' ? '' : subPath, url.search).catch((error) => {
        if (!res.headersSent) sendJson(res, 500, { ok: false, error: String(error?.message ?? error) })
      })
      return
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendJson(res, 405, { ok: false, error: 'gateway chỉ phục vụ static + /api proxy' })
      return
    }
    serveStatic(req, res, url.pathname)
  })

  return {
    server,
    listen: () => new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(port, '127.0.0.1', () => {
        server.off('error', reject)
        log(`axioren gateway: http://127.0.0.1:${port} → bridge 127.0.0.1:${bridgePort}`)
        resolve(port)
      })
    }),
    close: () => new Promise((resolve) => {
      server.closeAllConnections?.()
      server.close(() => resolve())
    }),
  }
}