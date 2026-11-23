// Dump all visible buttons with their identifying attributes.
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
    const composer = document.querySelector('[contenteditable="true"][role="textbox"]')
    // Lấy container cha của composer rồi tìm tất cả button trong cây đó.
    let root = composer
    for (let i = 0; i < 6 && root.parentElement; i++) root = root.parentElement
    const buttons = [...root.querySelectorAll('button')].filter(b => b.offsetParent !== null)
      .map(b => ({
        aria: b.getAttribute('aria-label'),
        testid: b.getAttribute('data-testid'),
        cls: (b.className || '').toString().slice(0, 50),
        disabled: b.disabled,
      }))
    return { composerLen: composer?.textContent.length ?? 0, rootCls: (root.className || '').toString().slice(0, 50), buttonCount: buttons.length, buttons }
  })())`,
  returnByValue: true,
})
ws.close()
console.log(result.result.value.slice(0, 1800))
process.exit(0)
