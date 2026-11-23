// Full page reload, wait for full boot, then check the composer state.
const CONV_ID = '6af5da45-a8c8-83ec-89c2-36ac80318609'
const pages = await (await fetch('http://127.0.0.1:9223/json/list')).json()
const tab = pages.filter(p => p.type === 'page' && p.url.includes(`/c/${CONV_ID}`))[0]
const ws = new WebSocket(tab.webSocketDebuggerUrl)
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; setTimeout(j, 5000) })
ws.send(JSON.stringify({ id: 1, method: 'Page.reload', params: { ignoreCache: false } }))
await new Promise(r => setTimeout(r, 25_000))
const check = await send2(ws)
ws.close()
console.log(check)
process.exit(0)

function send2(socket) {
  return new Promise((resolve) => {
    socket.send(JSON.stringify({
      id: 2,
      method: 'Runtime.evaluate',
      params: {
        expression: `JSON.stringify((() => {
          const composers = [...document.querySelectorAll('[contenteditable="true"][role="textbox"]')].map((c, i) => { const r = c.getBoundingClientRect(); return { i, l: Math.round(r.left), t: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), len: c.textContent.length } })
          const main = document.querySelector('main')
          return { composers, textLen: main ? main.innerText.length : 0 }
        })())`,
        returnByValue: true,
      },
    }))
    const handler = (event) => {
      const d = JSON.parse(event.data)
      if (d.id === 2) { socket.removeEventListener('message', handler); resolve(d.result?.result?.value ?? 'eval failed') }
    }
    socket.addEventListener('message', handler)
    setTimeout(() => resolve('timeout'), 8000)
  })
}
