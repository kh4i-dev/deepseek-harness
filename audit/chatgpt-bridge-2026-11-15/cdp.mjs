// Minimal CDP client over the loopback debugging endpoint. Node >=22 provides a
// global WebSocket, so this needs no dependency and nothing is exposed off-host.
import { setTimeout as delay } from 'node:timers/promises'

const ENDPOINT = 'http://127.0.0.1:9223'

/** List page targets on the debugging endpoint. */
export async function listPages() {
  const res = await fetch(`${ENDPOINT}/json/list`)
  if (!res.ok) throw new Error(`CDP list failed: HTTP ${res.status}`)
  const targets = await res.json()
  return targets.filter((t) => t.type === 'page')
}

/** Find the tab whose URL contains the given conversation id, or null. */
export async function findConversationTab(conversationId) {
  const pages = await listPages()
  return pages.find((p) => p.url.includes(`/c/${conversationId}`)) ?? null
}

/** A thin session bound to one page target. */
export class CdpPage {
  #ws
  #nextId = 1
  #pending = new Map()
  #page

  constructor(page) { this.#page = page }

  get info() { return { id: this.#page.id, url: this.#page.url, title: this.#page.title } }

  static async attach(conversationId) {
    const page = await findConversationTab(conversationId)
    if (!page) throw new Error(`no tab for conversation ${conversationId}`)
    return CdpPage.attachPage(page)
  }

  /** Attach to one specific page target, e.g. the visible tab among duplicates. */
  static async attachPage(page) {
    const session = new CdpPage(page)
    await session.#connect(page.webSocketDebuggerUrl)
    return session
  }

  async #connect(url) {
    this.#ws = new WebSocket(url)
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('CDP connect timeout')), 10_000)
      this.#ws.addEventListener('open', () => { clearTimeout(timer); resolve() }, { once: true })
      this.#ws.addEventListener('error', (e) => { clearTimeout(timer); reject(new Error(`CDP connect error: ${e?.message ?? 'unknown'}`)) }, { once: true })
    })
    this.#ws.addEventListener('message', (event) => {
      let msg
      try { msg = JSON.parse(event.data) } catch { return }
      if (msg.id && this.#pending.has(msg.id)) {
        const { resolve, reject } = this.#pending.get(msg.id)
        this.#pending.delete(msg.id)
        if (msg.error) reject(new Error(`${msg.error.message} (${msg.error.code})`))
        else resolve(msg.result)
      }
    })
  }

  send(method, params = {}) {
    const id = this.#nextId++
    return new Promise((resolve, reject) => {
      this.#pending.set(id, { resolve, reject })
      this.#ws.send(JSON.stringify({ id, method, params }))
      setTimeout(() => {
        if (this.#pending.has(id)) { this.#pending.delete(id); reject(new Error(`CDP timeout: ${method}`)) }
      }, 30_000)
    })
  }

  /** Evaluate an expression in the page and return its value. */
  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (result.exceptionDetails) throw new Error(`page threw: ${result.exceptionDetails.exception?.description ?? result.exceptionDetails.text}`)
    return result.result.value
  }

  /** Focus the composer with a real click, then insert text without a keyboard map. */
  async insertText(text) {
    await this.send('Input.insertText', { text })
  }

  async clickSelector(selector) {
    const box = await this.evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)})
      if (!el) return null
      const r = el.getBoundingClientRect()
      return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height }
    })()`)
    if (!box || box.w === 0 || box.h === 0) throw new Error(`selector not clickable: ${selector}`)
    for (const type of ['mousePressed', 'mouseReleased']) {
      await this.send('Input.dispatchMouseEvent', { type, x: box.x, y: box.y, button: 'left', clickCount: 1 })
    }
    return box
  }

  close() { try { this.#ws?.close() } catch { /* socket already gone */ } }
}

export { delay }
