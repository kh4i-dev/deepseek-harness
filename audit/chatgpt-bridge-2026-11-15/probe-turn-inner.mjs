// Probe the inner structure of the turn containers.
const CONV_ID = '6af5da45-a8c8-83ec-89c2-36ac80318609'
const pages = await (await fetch('http://127.0.0.1:9223/json/list')).json()
const tab = pages.filter(p => p.type === 'page' && p.url.includes(`/c/${CONV_ID}`))[0]
if (!tab) throw new Error('no conversation tab')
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
    const turns = [...document.querySelectorAll('main div[class*="turn"]')]
    const last = turns[turns.length - 1]
    if (!last) return { none: true }
    const walk = (el, depth) => {
      if (depth > 3) return null
      return {
        tag: el.tagName,
        cls: (el.className || '').toString().slice(0, 60),
        textLen: (el.innerText || '').length,
        childCount: el.children.length,
        children: [...el.children].slice(0, 4).map(c => walk(c, depth + 1)),
      }
    }
    return { tree: walk(last, 0) }
  })())`,
  returnByValue: true,
})
ws.close()
console.log(JSON.stringify(JSON.parse(result.result.value), null, 1).slice(0, 2500))
process.exit(0)
