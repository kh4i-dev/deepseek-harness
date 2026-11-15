/** Authenticated loopback observation panel mounted by a named dsh profile. */
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { checkCommandAuth } from '../../jev-hub-bridge/src/bridge-auth.js'
import { observe } from './observe.js'

export const name = 'axioren-mission-control'

/** Mount a read-only panel; disposal closes only this plugin's listener.
 * @param {object} ctx Cordis context.
 * @returns {Promise<void>} Resolves when the loopback listener is ready.
 */
export async function apply(ctx) {
  const port = Number(process.env.AXIO_MC_PORT)
  const token = process.env.AXIO_MC_TOKEN
  const repo = process.env.AXIO_MC_REPO
  const gitBinary = process.env.AXIO_MC_GIT
  const powershellBinary = process.env.AXIO_MC_POWERSHELL
  if (!Number.isInteger(port) || (port !== 0 && port < 1024) || port > 65535 || !token || token.length < 32 || !repo) throw new Error('Mission Control requires AXIO_MC_PORT, AXIO_MC_REPO and a 32-character AXIO_MC_TOKEN')
  if (![gitBinary, powershellBinary].every(binary => typeof binary === 'string' && path.isAbsolute(binary) && fs.existsSync(binary))) throw new Error('Mission Control requires absolute AXIO_MC_GIT and AXIO_MC_POWERSHELL executables')
  let origin = `http://127.0.0.1:${port}`
  const html = fs.readFileSync(new URL('./panel.html', import.meta.url))
  let cached = null
  let pending = null
  let stopping = false
  const lifetime = new AbortController()
  const config = { repo, journal: process.env.AXIO_MC_JOURNAL, evidenceDir: process.env.AXIO_MC_EVIDENCE, gitBinary, powershellBinary, signal: lifetime.signal }
  const server = http.createServer((req, res) => {
    void handle(req, res).catch(error => {
      ctx.logger?.warn?.(`Mission Control observation failed: ${error.message}`)
      if (res.destroyed || res.writableEnded) return
      if (!res.headersSent) res.writeHead(503, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ error: 'Observation unavailable' }))
    })
  })
  async function handle(req, res) {
    res.on('error', error => ctx.logger?.warn?.(`Mission Control client response failed: ${error.message}`))
    res.setHeader('cache-control', 'no-store')
    res.setHeader('content-type', 'application/json')
    if (stopping) { res.writeHead(503); res.end(JSON.stringify({ error: 'Observation runtime stopping' })); return }
    const url = new URL(req.url, origin)
    const auth = checkCommandAuth({ headers: req.headers, token, getWebOrigin: () => origin })
    // Static page contains no task data or credentials.
    if (url.pathname === '/' && req.method === 'GET' && req.headers.host === new URL(origin).host) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'content-security-policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'" })
      res.end(html)
      return
    }
    if (!auth.ok) { res.writeHead(auth.status); res.end(JSON.stringify({ error: auth.rule })); return }
    if (req.method !== 'GET') { res.writeHead(405, { allow: 'GET' }); res.end(JSON.stringify({ error: 'Command adapter unavailable; no action dispatched' })); return }
    if (url.pathname !== '/api/observe') { res.writeHead(404); res.end('{}'); return }
    if (!cached || Date.now() - cached.at > 5000) {
      pending ??= observe(config).then(value => { cached = { at: Date.now(), value }; return value }).finally(() => { pending = null })
      await pending
    }
    if (!stopping && !res.destroyed && !res.writableEnded) res.end(JSON.stringify(cached.value))
  }
  server.requestTimeout = 20000
  server.headersTimeout = 10000
  ctx.effect(() => async () => {
    stopping = true
    lifetime.abort()
    const closed = new Promise(resolve => server.close(resolve))
    server.closeAllConnections()
    await Promise.allSettled([closed, pending])
  }, 'mission-control listener')
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject)
      origin = `http://127.0.0.1:${server.address().port}`
      ctx.logger?.info?.(`Mission Control observation panel: ${origin}`)
      resolve()
    })
  })
}
