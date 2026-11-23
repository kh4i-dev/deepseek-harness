// Find the text-bearing blocks in the main conversation area.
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
    // Các container text lớn trong main, sắp theo thứ tự document.
    const blocks = [...document.querySelectorAll('main p, main h1, main h2, main h3, main li, main pre, main td')]
      .filter(el => (el.innerText || '').trim().length > 0)
    const lastBlocks = blocks.slice(-30).map(el => ({ tag: el.tagName, text: el.innerText.trim().slice(0, 150) }))
    return { blockCount: blocks.length, lastBlocks }
  })())`,
  returnByValue: true,
})
ws.close()
console.log(result.result.value.slice(0, 3500))
process.exit(0)
