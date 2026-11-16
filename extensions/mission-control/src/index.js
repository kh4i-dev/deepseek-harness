/** Authenticated loopback observation panel mounted by a named dsh profile. */
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { checkCommandAuth } from '../../jev-hub-bridge/src/bridge-auth.js'
import { observe } from './observe.js'
import { mountCommandPlane, HTTP_STATUS_BY_CODE, supervisorPrincipal, DEFAULT_SUPERVISOR_ROLE } from '../../jev-hub-bridge/src/command-plane/host-mount.js'

export const name = 'axioren-mission-control'

/** Largest command body accepted, so a caller cannot stream unbounded JSON at the panel. */
const COMMAND_BODY_LIMIT = 64 * 1024

/** POST routes mapped to command plane commands. `:taskId` is taken from the path. */
const COMMAND_ROUTES = Object.freeze({
  'POST /api/command': { command: null },
  'POST /api/task/:taskId/assign': { command: 'task.assign', fromPath: 'taskId' },
  'POST /api/task/:taskId/stop': { command: 'worker.stop', fromPath: 'taskId' },
  'POST /api/desktop/release': { command: 'desktop.release' },
  'POST /api/emergency/stop': { command: 'runtime.emergencyStop' },
})

/** Match a path to a command route.
 * @param {string} pathname Request path.
 * @param {string} method Request method.
 * @returns {{command: string|null, params: object}|null} Route match, or null when no route matches.
 */
function matchCommandRoute(pathname, method) {
  const direct = COMMAND_ROUTES[`${method} ${pathname}`]
  if (direct) return { ...direct, params: {} }
  if (method !== 'POST') return null
  const segments = pathname.split('/').filter(Boolean)
  if (segments.length === 4 && segments[0] === 'api' && segments[1] === 'task' && (segments[3] === 'assign' || segments[3] === 'stop')) {
    const route = COMMAND_ROUTES[`POST /api/task/:taskId/${segments[3]}`]
    return { ...route, params: { taskId: decodeURIComponent(segments[2]) } }
  }
  return null
}

/** Read and parse a bounded JSON request body.
 * @param {import('node:http').IncomingMessage} req Request stream.
 * @returns {Promise<object>} Parsed body.
 */
async function readJsonBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > COMMAND_BODY_LIMIT) throw new Error(`request body exceeds ${COMMAND_BODY_LIMIT} bytes`)
    chunks.push(chunk)
  }
  const text = Buffer.concat(chunks).toString('utf8').trim()
  if (text === '') return {}
  const parsed = JSON.parse(text)
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('request body must be a JSON object')
  return parsed
}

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
  // The command plane owns the canonical journal for the lifetime of this mount.
  const commandHost = mountCommandPlane({
    journalPath: config.journal,
    logger: message => ctx.logger?.warn?.(`Mission Control command plane: ${message}`),
  })
  const commandPrincipal = supervisorPrincipal(process.env.AXIO_MC_ROLE ?? DEFAULT_SUPERVISOR_ROLE)
  ctx.logger?.info?.(commandHost.plane
    ? 'Mission Control command plane mounted as the single journal writer'
    : `Mission Control command plane unavailable: ${commandHost.reason}`)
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
    if (req.method === 'GET' && url.pathname === '/api/command/surface') {
      res.writeHead(200)
      res.end(JSON.stringify(commandHost.plane ? commandHost.plane.surface() : { commands: [], executors: [], unavailable: commandHost.reason }))
      return
    }
    const commandRoute = matchCommandRoute(url.pathname, req.method)
    if (commandRoute) {
      if (!commandHost.plane) {
        res.writeHead(HTTP_STATUS_BY_CODE.REGISTRY_UNAVAILABLE)
        res.end(JSON.stringify({ ok: false, code: 'REGISTRY_UNAVAILABLE', reason: commandHost.reason }))
        return
      }
      let body
      try { body = await readJsonBody(req) } catch (error) {
        res.writeHead(HTTP_STATUS_BY_CODE.INVALID_COMMAND)
        res.end(JSON.stringify({ ok: false, code: 'INVALID_COMMAND', reason: error.message }))
        return
      }
      const command = commandRoute.command ?? body.command
      // A named route takes its payload flat; the generic route nests it or uses the flat body.
      const payload = commandRoute.command
        ? { ...body }
        : (body.payload && typeof body.payload === 'object' && !Array.isArray(body.payload) ? { ...body.payload } : Object.fromEntries(Object.entries(body).filter(([key]) => key !== 'command')))
      if (commandRoute.fromPath) payload[commandRoute.fromPath] = commandRoute.params[commandRoute.fromPath]
      const result = await commandHost.plane.execute({ command, payload, principal: commandPrincipal })
      res.writeHead(HTTP_STATUS_BY_CODE[result.code] ?? 500)
      res.end(JSON.stringify(result))
      return
    }
    if (req.method !== 'GET') { res.writeHead(405, { allow: 'GET, POST' }); res.end(JSON.stringify({ error: 'Command adapter unavailable; no action dispatched' })); return }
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
    // Release the journal writer lock only after this host stops serving.
    commandHost.close()
  }, 'mission-control listener and command plane')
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
