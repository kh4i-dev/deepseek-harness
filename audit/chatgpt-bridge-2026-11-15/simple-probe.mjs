// Minimal probe: dpr, viewport, elementFromPoint at composer right edge.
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
const expr = [
  '(() => {',
  '  const c = document.querySelector("[contenteditable=true][role=textbox]")',
  '  const r = c.getBoundingClientRect()',
  '  const dpr = window.devicePixelRatio',
  '  const results = []',
  '  for (const fx of [0.93, 0.96, 0.99]) {',
  '    for (const fy of [0.4, 0.6]) {',
  '      const x = Math.round(r.left + (r.right - r.left) * fx)',
  '      const y = Math.round(r.top + (r.bottom - r.top) * fy)',
  '      const el = document.elementFromPoint(x, y)',
  '      results.push({ x, y, tag: el ? el.tagName : null, btn: el ? (el.closest("button") ? el.closest("button").getAttribute("aria-label") : null) : null })',
  '    }',
  '  }',
  '  return JSON.stringify({ dpr, vw: window.innerWidth, vh: window.innerHeight, rect: { l: Math.round(r.left), t: Math.round(r.top), rt: Math.round(r.right), b: Math.round(r.bottom) }, results })',
  '})()',
].join('\n')
const result = await send('Runtime.evaluate', { expression: expr, returnByValue: true })
ws.close()
console.log(result?.result?.value ?? JSON.stringify(result))
process.exit(0)
