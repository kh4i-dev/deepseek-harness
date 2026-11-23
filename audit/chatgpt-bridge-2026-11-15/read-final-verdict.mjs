// Wait for the REVIEW-15 FINAL generation and read the verdict.
const CONV_ID = '6af5da45-a8c8-83ec-89c2-36ac80318609'
const target = '7724658754B5B4148183F7866DF2E0A2'
const pages = await (await fetch('http://127.0.0.1:9223/json/list')).json()
const tab = pages.find(p => p.id === target) ?? pages.find(p => p.type === 'page' && p.url.includes(`/c/${CONV_ID}`))
const ws = new WebSocket(tab.webSocketDebuggerUrl)
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; setTimeout(j, 5000) })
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
let generating = true
for (let i = 0; i < 40 && generating; i += 1) {
  await new Promise(r => setTimeout(r, 5000))
  const p = await send('Runtime.evaluate', { expression: `!!document.querySelector('button[aria-label*="Stop"]')`, returnByValue: true })
  generating = p.result.value === true
  console.log(`[${i * 5}s] generating: ${generating}`)
}
const result = await send('Runtime.evaluate', {
  expression: `JSON.stringify((() => {
    const main = document.querySelector('main')
    const text = main ? main.innerText : ''
    const marker = 'AXIOREN-REVIEW request AXIOREN-REVIEW-15-FINAL'
    const at = text.lastIndexOf(marker)
    return { found: at >= 0, after: at >= 0 ? text.slice(at, at + 2400) : text.slice(-1500) }
  })())`,
  returnByValue: true,
})
ws.close()
console.log(result.result.value)
process.exit(0)
