// Find the clickable element at the composer's right edge via elementFromPoint.
const CONV_ID = '6af5da45-a8c8-83ec-89c2-36ac80318609'
const pages = await (await fetch('http://127.0.0.1:9223/json/list')).json()
const tab = pages.filter(p => p.type === 'page' && p.url.includes(`/c/${CONV_ID}`))[0]
const ws = new WebSocket(tab.webSocketDebuggerUrl)
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j })
let msgId = 0
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++msgId
  ws.send(JSON.stringify({ id, method, params }))
  const handler = (event) => {
    const d = JSON.parse(event.data)
    if (d.id === id) { ws.removeEventListener('message', handler); d.error ? reject(new Error(d.error.message)) : resolve(d.result) }
  }
  ws.addEventListener('message', handler)
})
const result = await send('Runtime.evaluate', {
  expression: `JSON.stringify((() => {
    const composer = document.querySelector('[contenteditable="true"][role="textbox"]')
    const cr = composer.getBoundingClientRect()
    const dpr = window.devicePixelRatio
    const vw = window.innerWidth
    // Quét các điểm dọc cạnh phải của composer.
    const points = []
    for (const fx of [0.92, 0.95, 0.97, 0.99]) {
      for (const fy of [0.3, 0.5, 0.7]) {
        const x = Math.round(cr.l + (cr.r - cr.l) * fx)
        const y = Math.round(cr.t + (cr.b - cr.t) * fy)
        const el = document.elementFromPoint(x, y)
        const clickable = el?.closest('button, [role="button"], [data-testid]')
        points.push({ x, y, tag: el?.tagName, cls: (el?.className || '').toString().slice(0, 30), clickable: clickable ? { tag: clickable.tagName, aria: clickable.getAttribute('aria-label'), testid: clickable.getAttribute('data-testid'), disabled: clickable.disabled ?? clickable.getAttribute('aria-disabled') } : null })
      }
    }
    return { dpr, vw, composerRect: { l: Math.round(cr.l), t: Math.round(cr.t), r: Math.round(cr.r), b: Math.round(cr.b) }, points }
  })())`,
  returnByValue: true,
})
ws.close()
console.log(result.result.value)
process.exit(0)
