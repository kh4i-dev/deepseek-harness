// Keyboard path: focus real composer, type, Tab to the send button, Enter.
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
// 1. Click focus composer thật + gõ text ngắn.
const rectProbe = await send('Runtime.evaluate', {
  expression: `JSON.stringify((() => { const composers = [...document.querySelectorAll('[contenteditable="true"][role="textbox"]')]; const v = composers.find(c => { const r = c.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight }); if (!v) return null; const r = v.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), rt: Math.round(r.right), b: Math.round(r.bottom) } })())`,
  returnByValue: true,
})
const rect = JSON.parse(rectProbe.result.value)
if (!rect) { console.log('no visible composer'); ws.close(); process.exit(1) }
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.l + 80, y: rect.t + 15, button: 'left', clickCount: 1 })
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.l + 80, y: rect.t + 15, button: 'left', clickCount: 1 })
await new Promise(r => setTimeout(r, 400))
await send('Input.insertText', { text: 'REVIEW-15 progress: E02-A closed (composition 5/5), memory-retention bug fixed. Accept? Next: host-loader introspection or G4?' })
await new Promise(r => setTimeout(r, 1000))
// 2. Tab → xem activeElement.
await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
await new Promise(r => setTimeout(r, 300))
const focusProbe = await send('Runtime.evaluate', {
  expression: `JSON.stringify((() => { const a = document.activeElement; return { tag: a.tagName, aria: a.getAttribute('aria-label'), testid: a.getAttribute('data-testid'), cls: (a.className || '').toString().slice(0, 40) } })())`,
  returnByValue: true,
})
console.log('after Tab:', focusProbe.result.value)
const focused = JSON.parse(focusProbe.result.value)
// 3. Nếu focus rơi vào nút send-ish → Enter. Nếu không, Tab tiếp tối đa 4 lần.
let attempts = 0
while (attempts < 4) {
  const label = ((focused.aria ?? '') + (focused.testid ?? '')).toLowerCase()
  if (label.includes('send') || label.includes('gửi')) break
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  await new Promise(r => setTimeout(r, 200))
  const p2 = await send('Runtime.evaluate', { expression: `JSON.stringify({ aria: document.activeElement.getAttribute('aria-label'), testid: document.activeElement.getAttribute('data-testid') })`, returnByValue: true })
  focused.aria = JSON.parse(p2.result.value).aria
  focused.testid = JSON.parse(p2.result.value).testid
  console.log('Tab again →', p2.result.value)
  attempts += 1
}
// 4. Enter trên element đang focus.
await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
await new Promise(r => setTimeout(r, 5000))
const verify = await send('Runtime.evaluate', {
  expression: `JSON.stringify({ generating: !!document.querySelector('button[aria-label*="Stop"]'), mainHasNudge: (document.querySelector('main')?.innerText ?? '').includes('memory-retention bug fixed') })`,
  returnByValue: true,
})
ws.close()
console.log('verify:', verify.result.value)
process.exit(0)
