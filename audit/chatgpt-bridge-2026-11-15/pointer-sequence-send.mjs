// Full synthetic pointer event sequence on the Send button.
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
// Focus composer thật (148 chars còn).
const rectProbe = await send('Runtime.evaluate', {
  expression: `JSON.stringify((() => { const composers = [...document.querySelectorAll('[contenteditable="true"][role="textbox"]')]; const v = composers.find(c => { const r = c.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight && c.textContent.length > 50 }); if (!v) return null; const r = v.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top) } })())`,
  returnByValue: true,
})
const rect = JSON.parse(rectProbe.result.value)
if (!rect) { console.log('no real composer with text'); ws.close(); process.exit(1) }
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.l + 80, y: rect.t + 15, button: 'left', clickCount: 1 })
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.l + 80, y: rect.t + 15, button: 'left', clickCount: 1 })
await new Promise(r => setTimeout(r, 400))
// Tab đến Send.
let found = false
for (let i = 0; i < 8 && !found; i += 1) {
  const p = await send('Runtime.evaluate', { expression: `JSON.stringify({ aria: document.activeElement.getAttribute('aria-label') })`, returnByValue: true })
  if (JSON.parse(p.result.value).aria === 'Send') { found = true; break }
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  await new Promise(r => setTimeout(r, 250))
}
if (!found) { console.log('Send not reached'); ws.close(); process.exit(1) }
// Full pointer event sequence trên activeElement.
const seqResult = await send('Runtime.evaluate', {
  expression: `(() => {
    const btn = document.activeElement
    const r = btn.getBoundingClientRect()
    const opts = { bubbles: true, cancelable: true, composed: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0, pointerId: 1, pointerType: 'mouse', isPrimary: true }
    btn.dispatchEvent(new PointerEvent('pointerover', opts))
    btn.dispatchEvent(new PointerEvent('pointerenter', opts))
    btn.dispatchEvent(new MouseEvent('mouseover', opts))
    btn.dispatchEvent(new PointerEvent('pointerdown', opts))
    btn.dispatchEvent(new MouseEvent('mousedown', opts))
    btn.dispatchEvent(new PointerEvent('pointerup', opts))
    btn.dispatchEvent(new MouseEvent('mouseup', opts))
    btn.dispatchEvent(new MouseEvent('click', opts))
    return 'sequence dispatched on ' + btn.getAttribute('aria-label')
  })()`,
  returnByValue: true,
})
console.log(seqResult.result.value)
await new Promise(r => setTimeout(r, 6000))
const verify = await send('Runtime.evaluate', {
  expression: `JSON.stringify({ composers: [...document.querySelectorAll('[contenteditable="true"][role="textbox"]')].map(c => c.textContent.length), generating: !!document.querySelector('button[aria-label*="Stop"]') })`,
  returnByValue: true,
})
ws.close()
console.log('verify:', verify.result.value)
process.exit(0)
