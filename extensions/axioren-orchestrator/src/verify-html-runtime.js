import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import vm from 'node:vm'

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
}

function isRemoteOrFragment(ref) {
  return /^(https?:|data:|blob:|javascript:|mailto:|\/\/|#)/i.test(ref)
}

function parseAttributes(tag) {
  const attrs = {}
  const re = /([a-zA-Z_:][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g
  let m
  while ((m = re.exec(tag)) !== null) {
    const key = m[1].toLowerCase()
    const val = m[2] ?? m[3] ?? m[4] ?? ''
    attrs[key] = val
  }
  return attrs
}

function resolveInsideWorkDir(workDir, baseDir, ref) {
  const cleanRef = String(ref ?? '').split(/[?#]/)[0].trim()
  if (!cleanRef) return null
  const target = cleanRef.startsWith('/')
    ? path.resolve(workDir, cleanRef.slice(1))
    : path.resolve(baseDir, cleanRef)
  const root = path.resolve(workDir)
  if (target !== root && !target.startsWith(root + path.sep)) {
    return { escaped: true, target, cleanRef }
  }
  return { escaped: false, target, cleanRef }
}

function extractInlineCallTargets(html, inlineScripts) {
  const names = new Set()
  const attrRe = /\son[a-z]+\s*=\s*(?:"([^"]*)"|'([^']*)')/gi
  let m
  while ((m = attrRe.exec(html)) !== null) {
    const snippet = m[1] ?? m[2] ?? ''
    const callRe = /\b([A-Za-z_$][\w$]*)\s*\(/g
    let cm
    while ((cm = callRe.exec(snippet)) !== null) names.add(cm[1])
  }
  for (const code of inlineScripts) {
    const callRe = /\b([A-Za-z_$][\w$]*)\s*\(/g
    let cm
    while ((cm = callRe.exec(code)) !== null) names.add(cm[1])
  }
  return names
}

/**
 * Discover a local Chromium/Chrome/Edge executable for headless runtime verification.
 * @param {NodeJS.ProcessEnv} [env] Environment map checked for AXIO_VERIFY_CHROME_PATH.
 * @returns {string | null}
 */
export function discoverChromiumBinary(env = process.env) {
  const explicit = env?.AXIO_VERIFY_CHROME_PATH
  if (typeof explicit === 'string' && explicit.trim() && fs.existsSync(explicit.trim())) {
    return explicit.trim()
  }

  const localAppData = env?.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local')
  const pwRoot = path.join(localAppData, 'ms-playwright')
  if (fs.existsSync(pwRoot)) {
    let entries = []
    try {
      entries = fs.readdirSync(pwRoot, { withFileTypes: true }).filter((d) => d.isDirectory())
    } catch {
      entries = []
    }
    const candidates = entries
      .map((d) => ({ name: d.name, rev: Number((d.name.match(/-(\d+)$/) ?? [])[1] ?? 0) }))
      .sort((a, b) => b.rev - a.rev)

    for (const dir of candidates) {
      const chromeWin = path.join(pwRoot, dir.name, 'chrome-win64', 'chrome.exe')
      if (fs.existsSync(chromeWin)) return chromeWin
      const headlessWin = path.join(pwRoot, dir.name, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe')
      if (fs.existsSync(headlessWin)) return headlessWin
    }
  }

  const fallbacks = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ]
  for (const candidate of fallbacks) {
    if (fs.existsSync(candidate)) return candidate
  }
  return null
}

/**
 * Perform deterministic static checks on an HTML page and its local scripts/stylesheets.
 * Catches missing local assets, classic `<script>` ESM syntax errors (`export`/`import`),
 * and HTML/inline-script calls into unexposed `<script type="module">` exports.
 * @param {object} options
 * @param {string} options.workDir Root workspace directory.
 * @param {string} options.htmlPath Path to the HTML file (relative to workDir or absolute).
 * @returns {{ ok: boolean, errors: string[], detail: string | null, checkedAssets: string[], mode: 'static' }}
 */
export function verifyHtmlStatic({ workDir, htmlPath }) {
  const fullHtml = path.isAbsolute(htmlPath) ? path.resolve(htmlPath) : path.resolve(workDir, htmlPath)
  const errors = []
  const checkedAssets = []

  if (!fs.existsSync(fullHtml)) {
    const msg = `missing html file: ${htmlPath}`
    return { ok: false, errors: [msg], detail: msg, checkedAssets, mode: 'static' }
  }

  let html = ''
  try {
    html = fs.readFileSync(fullHtml, 'utf8')
  } catch (err) {
    const msg = `cannot read html ${htmlPath}: ${err.message}`
    return { ok: false, errors: [msg], detail: msg, checkedAssets, mode: 'static' }
  }

  const htmlDir = path.dirname(fullHtml)
  const classicInlineScripts = []
  const moduleSources = []

  const linkRe = /<link\b([^>]*)>/gi
  let lm
  while ((lm = linkRe.exec(html)) !== null) {
    const attrs = parseAttributes(lm[1])
    const rel = String(attrs.rel ?? '').toLowerCase()
    const href = attrs.href
    if (!href || !rel.includes('stylesheet') || isRemoteOrFragment(href)) continue
    const resolved = resolveInsideWorkDir(workDir, htmlDir, href)
    if (!resolved || resolved.escaped || !fs.existsSync(resolved.target)) {
      errors.push(`missing local asset: ${href}`)
    } else {
      checkedAssets.push(path.relative(workDir, resolved.target))
    }
  }

  const scriptRe = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi
  let sm
  while ((sm = scriptRe.exec(html)) !== null) {
    const attrs = parseAttributes(sm[1])
    const body = sm[2] ?? ''
    const type = String(attrs.type ?? '').trim().toLowerCase()
    if (type === 'application/json' || type === 'application/ld+json' || type === 'importmap') continue
    const isModule = type === 'module'

    if (attrs.src) {
      if (isRemoteOrFragment(attrs.src)) continue
      const resolved = resolveInsideWorkDir(workDir, htmlDir, attrs.src)
      if (!resolved || resolved.escaped || !fs.existsSync(resolved.target)) {
        errors.push(`missing local asset: ${attrs.src}`)
        continue
      }
      checkedAssets.push(path.relative(workDir, resolved.target))
      const code = fs.readFileSync(resolved.target, 'utf8')
      if (isModule) {
        moduleSources.push({ path: attrs.src, code })
      } else {
        try {
          new vm.Script(code, { filename: attrs.src })
        } catch (err) {
          errors.push(`${attrs.src}: ${err.name}: ${err.message}`)
        }
      }
    } else if (body.trim()) {
      if (!isModule) {
        classicInlineScripts.push(body)
        try {
          new vm.Script(body, { filename: `${path.basename(fullHtml)}#inline` })
        } catch (err) {
          errors.push(`inline script: ${err.name}: ${err.message}`)
        }
      }
    }
  }

  if (moduleSources.length > 0) {
    const callTargets = extractInlineCallTargets(html, classicInlineScripts)
    for (const mod of moduleSources) {
      const exportRe = /\bexport\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/g
      let em
      while ((em = exportRe.exec(mod.code)) !== null) {
        const fnName = em[1]
        if (callTargets.has(fnName) && !new RegExp(`(?:window|globalThis)\\.${fnName}\\b`).test(mod.code)) {
          errors.push(
            `module-scope mismatch: ${mod.path} exports '${fnName}' inside <script type="module"> without attaching to window.${fnName}, so inline HTML handler/script cannot call it`
          )
        }
      }
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    detail: errors.length > 0 ? errors.join('; ') : null,
    checkedAssets,
    mode: 'static',
  }
}

function startStaticServer(workDir) {
  const root = path.resolve(workDir)
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/+/, '')
    const full = path.resolve(root, rel || 'index.html')
    if ((full !== root && !full.startsWith(root + path.sep)) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
      if (rel === 'favicon.ico') {
        res.writeHead(204)
        res.end()
        return
      }
      res.writeHead(404)
      res.end('Not found')
      return
    }
    const ext = path.extname(full).toLowerCase()
    res.writeHead(200, { 'content-type': MIME_TYPES[ext] || 'application/octet-stream' })
    fs.createReadStream(full).pipe(res)
  })
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => resolve(server))
  })
}

async function fetchPageTargetWsUrl(port, deadlineMs) {
  while (Date.now() < deadlineMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`)
      if (res.ok) {
        const list = await res.json()
        const target = Array.isArray(list)
          ? list.find((t) => t.type === 'page' && typeof t.webSocketDebuggerUrl === 'string') ?? list[0]
          : null
        if (target?.webSocketDebuggerUrl) return target.webSocketDebuggerUrl
      }
    } catch {
      // DevTools HTTP endpoint may still be binding.
    }
    await new Promise((r) => setTimeout(r, 80))
  }
  throw new Error('Timed out waiting for Chromium DevTools /json/list target')
}

function formatCdpException(params) {
  const details = params?.exceptionDetails ?? {}
  const baseText = details.text || 'Uncaught exception'
  const desc = details.exception?.description
  const loc = details.url ? ` (${path.basename(details.url)}:${(details.lineNumber ?? 0) + 1})` : ''
  if (desc && typeof desc === 'string') {
    const firstLine = desc.split('\n')[0]
    return `${baseText}: ${firstLine}${loc}`
  }
  return `${baseText}${loc}`
}

/**
 * Launch an ephemeral headless Chromium instance over CDP to verify page load,
 * asset responses, uncaught exceptions, console.error calls, and non-empty rendered DOM.
 * @param {object} options
 * @param {string} options.workDir Root workspace directory.
 * @param {string} options.htmlPath Target HTML path.
 * @param {string} options.chromePath Path to Chromium binary.
 * @param {number} [options.timeoutMs=12000] Timeout in milliseconds.
 * @returns {Promise<{ ok: boolean, errors: string[], detail: string | null, mode: 'browser', url: string }>}
 */
export async function verifyHtmlBrowser({ workDir, htmlPath, chromePath, timeoutMs = 12000 }) {
  const fullHtml = path.isAbsolute(htmlPath) ? path.resolve(htmlPath) : path.resolve(workDir, htmlPath)
  const relHtml = path.relative(path.resolve(workDir), fullHtml).replace(/\\/g, '/')
  const server = await startStaticServer(workDir)
  const httpPort = server.address().port
  const baseUrl = `http://127.0.0.1:${httpPort}`
  const targetUrl = `${baseUrl}/${relHtml}`
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-chrome-'))

  let proc = null
  let ws = null
  const errors = []

  try {
    proc = spawn(
      chromePath,
      [
        '--headless=new',
        '--disable-gpu',
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-background-networking',
        '--disable-extensions',
        '--remote-debugging-port=0',
        `--user-data-dir=${profileDir}`,
        'about:blank',
      ],
      { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true },
    )

    const deadline = Date.now() + timeoutMs
    const cdpPort = await new Promise((resolve, reject) => {
      let stderrBuf = ''
      const timer = setTimeout(() => {
        reject(new Error(`Chromium DevTools failed to start within ${timeoutMs}ms: ${stderrBuf.slice(-300)}`))
      }, Math.max(1000, deadline - Date.now()))
      proc.stderr.on('data', (chunk) => {
        stderrBuf += chunk.toString('utf8')
        const m = stderrBuf.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//)
        if (m) {
          clearTimeout(timer)
          resolve(Number(m[1]))
        }
      })
      proc.once('error', (err) => {
        clearTimeout(timer)
        reject(err)
      })
      proc.once('exit', (code) => {
        clearTimeout(timer)
        reject(new Error(`Chromium exited early (${code}): ${stderrBuf.slice(-300)}`))
      })
    })

    const wsUrl = await fetchPageTargetWsUrl(cdpPort, deadline)
    ws = new WebSocket(wsUrl)
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('WebSocket connect timeout')), 5000)
      ws.addEventListener('open', () => { clearTimeout(timer); resolve() }, { once: true })
      ws.addEventListener('error', (ev) => { clearTimeout(timer); reject(new Error(`WebSocket error: ${ev?.message ?? 'failed'}`)) }, { once: true })
    })

    let nextId = 1
    const pending = new Map()
    let resolveLoad = null
    const loadPromise = new Promise((resolve) => { resolveLoad = resolve })

    ws.addEventListener('message', (event) => {
      let msg
      try { msg = JSON.parse(String(event.data)) } catch { return }
      if (msg.id !== undefined) {
        const entry = pending.get(msg.id)
        if (entry) {
          pending.delete(msg.id)
          if (msg.error) entry.reject(new Error(msg.error.message || 'CDP error'))
          else entry.resolve(msg.result)
        }
        return
      }
      if (msg.method === 'Page.loadEventFired') {
        resolveLoad?.()
      } else if (msg.method === 'Runtime.exceptionThrown') {
        errors.push(formatCdpException(msg.params))
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
        const argsText = (msg.params.args ?? []).map((a) => a.value ?? a.description ?? '').filter(Boolean).join(' ')
        if (argsText) errors.push(`console.error: ${argsText}`)
      } else if (msg.method === 'Network.responseReceived') {
        const resp = msg.params?.response
        if (resp && typeof resp.url === 'string' && resp.url.startsWith(baseUrl) && resp.status >= 400) {
          errors.push(`HTTP ${resp.status} for ${resp.url.slice(baseUrl.length)}`)
        }
      }
    })

    const sendCdp = (method, params = {}) => new Promise((resolve, reject) => {
      const id = nextId++
      const timer = setTimeout(() => {
        pending.delete(id)
        reject(new Error(`CDP timeout calling ${method}`))
      }, Math.max(1000, deadline - Date.now()))
      pending.set(id, {
        resolve: (res) => { clearTimeout(timer); resolve(res) },
        reject: (err) => { clearTimeout(timer); reject(err) },
      })
      ws.send(JSON.stringify({ id, method, params }))
    })

    await sendCdp('Page.enable')
    await sendCdp('Runtime.enable')
    await sendCdp('Network.enable')
    await sendCdp('Page.navigate', { url: targetUrl })

    await Promise.race([
      loadPromise,
      new Promise((_, reject) => setTimeout(() => reject(new Error(`Timed out loading ${relHtml}`)), Math.max(1000, deadline - Date.now()))),
    ])
    await new Promise((r) => setTimeout(r, 400))

    const evalRes = await sendCdp('Runtime.evaluate', {
      expression: '(() => ({ hasBody: !!document.body, childCount: document.body ? document.body.children.length : 0, textLen: document.body ? (document.body.innerText || "").trim().length : 0 }))()',
      returnByValue: true,
    })
    const dom = evalRes?.result?.value
    if (!dom?.hasBody || (dom.childCount === 0 && dom.textLen === 0)) {
      errors.push('rendered DOM body is empty after page load')
    }
  } catch (err) {
    errors.push(`browser smoke check error: ${err.message}`)
  } finally {
    try { ws?.close() } catch { /* ignore */ }
    if (proc && !proc.killed) {
      try { proc.kill('SIGKILL') } catch { /* ignore */ }
      await new Promise((r) => {
        const t = setTimeout(r, 800)
        proc.once('exit', () => { clearTimeout(t); r() })
      })
    }
    try { server.close() } catch { /* ignore */ }
    try { fs.rmSync(profileDir, { recursive: true, force: true }) } catch { /* ignore */ }
  }

  return {
    ok: errors.length === 0,
    errors,
    detail: errors.length > 0 ? errors.join('; ') : null,
    mode: 'browser',
    url: targetUrl,
  }
}

/**
 * Run two-tier HTML runtime verification: static syntax/asset check followed by
 * headless Chromium page-load/DOM/console check when a browser binary is available.
 * @param {object} options
 * @param {string} options.workDir Workspace directory containing the page.
 * @param {string} options.htmlPath Target HTML file path.
 * @param {boolean} [options.enableBrowser] Set false or AXIO_VERIFY_BROWSER=0 to skip Chromium launch.
 * @param {string} [options.chromePath] Explicit Chromium executable path override.
 * @param {number} [options.timeoutMs=12000] Timeout for Chromium execution.
 * @returns {Promise<{ ok: boolean, errors: string[], detail: string | null, checkedAssets: string[], mode: string }>}
 */
export async function verifyHtmlRuntime({
  workDir,
  htmlPath,
  enableBrowser = process.env.AXIO_VERIFY_BROWSER !== '0',
  chromePath = undefined,
  timeoutMs = 12000,
}) {
  const staticRes = verifyHtmlStatic({ workDir, htmlPath })
  if (!staticRes.ok || !enableBrowser) {
    return staticRes
  }

  const bin = chromePath ?? discoverChromiumBinary()
  if (!bin) {
    return staticRes
  }

  // A browser-phase TIMEOUT is an environment condition (machine load), not a
  // content defect - one retry keeps a slow machine from spending a caller's
  // repair budget on a page that would pass when the browser starts promptly.
  let browserRes = await verifyHtmlBrowser({ workDir, htmlPath, chromePath: bin, timeoutMs })
  if (browserRes.detail !== null && browserRes.detail.includes('Timed out loading')) {
    browserRes = await verifyHtmlBrowser({ workDir, htmlPath, chromePath: bin, timeoutMs })
  }
  const combinedErrors = [...staticRes.errors, ...browserRes.errors]
  return {
    ok: combinedErrors.length === 0,
    errors: combinedErrors,
    detail: combinedErrors.length > 0 ? combinedErrors.join('; ') : null,
    checkedAssets: staticRes.checkedAssets,
    mode: 'static+browser',
  }
}
