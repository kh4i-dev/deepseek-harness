// Read the last conversation turns via the new DOM structure (main div[class*="turn"]).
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
    return turns.slice(-2).map((t, i) => ({ idx: turns.length - 2 + i, text: t.innerText.slice(0, 2500) }))
  })())`,
  returnByValue: true,
})
ws.close()
const turns = JSON.parse(result.result.value)
for (const t of turns) {
  console.log(`=== TURN ${t.idx} ===`)
  console.log(t.text)
  console.log()
}
process.exit(0)
