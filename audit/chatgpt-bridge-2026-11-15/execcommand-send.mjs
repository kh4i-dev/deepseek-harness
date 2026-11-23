// Final attempt: execCommand insertText (fires React event chain) + Tab + rect click.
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
// 1. Focus + clear + execCommand insertText.
const focusExpr = `(() => {
  const composers = [...document.querySelectorAll('[contenteditable="true"][role="textbox"]')]
  const v = composers.find(c => { const r = c.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight })
  if (!v) return 'no-visible-composer'
  v.focus()
  document.execCommand('selectAll', false, null)
  document.execCommand('delete', false, null)
  document.execCommand('insertText', false, 'REVIEW-15 progress: E02-A closed (composition 5/5), memory-retention bug fixed. Accept as REVIEW-15 progress? Next: host-loader introspection or G4?')
  return 'typed:' + v.textContent.length
})()`
const typeResult = await send('Runtime.evaluate', { expression: focusExpr, returnByValue: true })
console.log('type:', typeResult.result.value)
await new Promise(r => setTimeout(r, 1000))
// 2. Tab loop đến Send.
let found = false
for (let i = 0; i < 8 && !found; i += 1) {
  const p = await send('Runtime.evaluate', { expression: `JSON.stringify({ aria: document.activeElement.getAttribute('aria-label') })`, returnByValue: true })
  if (JSON.parse(p.result.value).aria === 'Send') { found = true; break }
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  await new Promise(r => setTimeout(r, 250))
}
if (!found) { console.log('Send not reached'); ws.close(); process.exit(1) }
// 3. Rect click.
const btnRect = await send('Runtime.evaluate', {
  expression: `JSON.stringify((() => { const r = document.activeElement.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) } })())`,
  returnByValue: true,
})
const pos = JSON.parse(btnRect.result.value)
console.log('Send center:', JSON.stringify(pos))
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pos.x, y: pos.y, button: 'left', clickCount: 1 })
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pos.x, y: pos.y, button: 'left', clickCount: 1 })
await new Promise(r => setTimeout(r, 6000))
const verify = await send('Runtime.evaluate', {
  expression: `JSON.stringify({ composers: [...document.querySelectorAll('[contenteditable="true"][role="textbox"]')].map(c => c.textContent.length), generating: !!document.querySelector('button[aria-label*="Stop"]') })`,
  returnByValue: true,
})
ws.close()
console.log('verify:', verify.result.value)
process.exit(0)
