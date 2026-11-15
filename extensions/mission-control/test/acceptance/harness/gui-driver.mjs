// gui-driver.mjs — điều khiển Chrome/Edge THẬT qua Chrome DevTools Protocol.
//
// Không dùng thư viện ngoài: Node 24 có WebSocket client toàn cục, CDP là JSON-RPC
// trên WebSocket. Nhờ vậy GUI acceptance chạy trên chính panel.html + /api/observe
// của sản phẩm, không phải DOM giả lập.

import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import path from 'node:path'

import { allocPort, waitFor } from './scratch.mjs'

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

/** Tìm browser Chromium có sẵn trên máy; null nếu không có (case GUI sẽ SKIP/BLOCKED). */
export function findBrowser() {
  const roots = [
    process.env.AXIOREN_ACCEPTANCE_CHROME,
    process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Google/Chrome/Application/chrome.exe'),
    process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Google/Chrome/Application/chrome.exe'),
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
    process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft/Edge/Application/msedge.exe'),
    process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft/Edge/Application/msedge.exe'),
  ].filter(Boolean)
  return roots.find(candidate => existsSync(candidate)) ?? null
}

function connect(url) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url)
    const pending = new Map()
    const listeners = new Set()
    let nextId = 1
    socket.addEventListener('open', () => resolve(api))
    socket.addEventListener('error', () => reject(new Error('không mở được WebSocket CDP')))
    socket.addEventListener('message', event => {
      let message
      try { message = JSON.parse(event.data) } catch { return }
      if (message.id !== undefined && pending.has(message.id)) {
        const { resolve: settle, reject: fail } = pending.get(message.id)
        pending.delete(message.id)
        if (message.error) fail(new Error(`CDP ${message.error.message}`))
        else settle(message.result ?? {})
        return
      }
      for (const listener of [...listeners]) listener(message)
    })
    const api = {
      send(method, params = {}, sessionId = undefined) {
        const id = nextId++
        const payload = { id, method, params }
        if (sessionId) payload.sessionId = sessionId
        return new Promise((resolve, reject) => {
          pending.set(id, { resolve, reject })
          socket.send(JSON.stringify(payload))
          setTimeout(() => {
            if (pending.delete(id)) reject(new Error(`CDP timeout: ${method}`))
          }, 30000)
        })
      },
      onMessage(listener) {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
      close() {
        try { socket.close() } catch { /* socket đã đóng */ }
      },
    }
  })
}

/**
 * Khởi chạy browser headless với profile RIÊNG trong scratch.
 * @param {{ binary: string, userDataDir: string, width?: number, height?: number }} options
 */
export async function launchBrowser({ binary, userDataDir, width = 1280, height = 1000 }) {
  const port = await allocPort()
  const process_ = spawn(binary, [
    '--headless=new',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-client-side-phishing-detection',
    '--disable-sync',
    '--disable-gpu',
    '--hide-scrollbars',
    '--mute-audio',
    `--window-size=${width},${height}`,
    'about:blank',
  ], { stdio: 'ignore', windowsHide: true })

  let version = null
  const deadline = Date.now() + 25000
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`)
      if (response.ok) { version = await response.json(); break }
    } catch { /* browser chưa sẵn sàng: thử lại */ }
    if (process_.exitCode !== null) break
    await sleep(120)
  }
  if (!version) {
    process_.kill()
    throw new Error('browser không mở CDP endpoint trong 25s')
  }
  const browser = await connect(version.webSocketDebuggerUrl)
  const closeSocket = browser.close
  browser.version = version.Browser
  browser.port = port
  browser.process = process_
  browser.close = () => {
    try { closeSocket() } catch { /* socket đã đóng */ }
    try { process_.kill() } catch { /* browser đã thoát */ }
  }
  return browser
}

/**
 * Mở một page (target) mới và trả API thao tác DOM.
 * @param {object} browser Browser handle từ launchBrowser.
 * @param {{ width?: number, height?: number }} [viewport]
 */
export async function newPage(browser, { width = 1280, height = 1000 } = {}) {
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' })
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true })
  const send = (method, params = {}) => browser.send(method, params, sessionId)
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })

  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (result.exceptionDetails) throw new Error(`page exception: ${result.exceptionDetails.text ?? 'unknown'} ${result.exceptionDetails.exception?.description ?? ''}`)
    return result.result?.value
  }

  const page = {
    targetId,
    sessionId,
    send,
    evaluate,
    /** Điều hướng và chờ load xong (hoặc quá hạn thì vẫn trả để test tự kiểm tra). */
    async goto(url, { timeoutMs = 20000 } = {}) {
      const loaded = new Promise(resolve => {
        const off = browser.onMessage(message => {
          if (message.method === 'Page.loadEventFired' && message.sessionId === sessionId) { off(); resolve(true) }
        })
        setTimeout(() => { off(); resolve(false) }, timeoutMs)
      })
      await send('Page.navigate', { url })
      await loaded
    },
    /** Chờ biểu thức trong page trả truthy. */
    async waitFor(expression, { timeoutMs = 15000 } = {}) {
      return waitFor(async () => {
        try { return (await evaluate(expression)) === true } catch { return false }
      }, { timeoutMs, intervalMs: 100 })
    },
    /** Chụp ảnh trang hiện tại ra file PNG. */
    async screenshot(filePath) {
      const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
      await writeFile(filePath, Buffer.from(data, 'base64'))
      return filePath
    },
    async close() {
      try { await browser.send('Target.closeTarget', { targetId }) } catch { /* target đã đóng */ }
    },
  }
  return page
}
