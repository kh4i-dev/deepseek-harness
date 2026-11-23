// Click "Undo last edit" to restore the original message state.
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
  expression: `(() => {
    const undo = [...document.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === 'Undo last edit' && b.offsetParent !== null)
    undo?.click()
    return undo ? 'undo clicked' : 'no undo button'
  })()`,
  returnByValue: true,
})
await new Promise(r => setTimeout(r, 2500))
const state = await send('Runtime.evaluate', {
  expression: `JSON.stringify((() => {
    const composer = document.querySelector('[contenteditable="true"][role="textbox"]')
    return { composerLen: composer?.textContent.length ?? 0, mainTextLen: document.querySelector('main')?.innerText.length ?? 0 }
  })())`,
  returnByValue: true,
})
ws.close()
console.log(result.result.value, '|', state.result.value)
process.exit(0)
