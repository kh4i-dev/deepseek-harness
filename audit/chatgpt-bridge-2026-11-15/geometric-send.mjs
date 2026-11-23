// Find the send button geometrically: rightmost enabled button on the composer's row.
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
// Dọn composer (nếu còn text từ probe trước) rồi gõ text.
await send('Runtime.evaluate', { expression: `document.querySelector('[contenteditable="true"][role="textbox"]')?.focus()` })
await new Promise(r => setTimeout(r, 300))
await send('Input.dispatchKeyEvent', { type: 'keyDown', modifiers: 2, key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65 })
await send('Input.dispatchKeyEvent', { type: 'keyUp', modifiers: 2, key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65 })
await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 })
await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 })
await new Promise(r => setTimeout(r, 400))
await send('Input.insertText', { text: 'Trả lời progress update AXIOREN-REVIEW-15-PROGRESS phía trên: chấp nhận như REVIEW-15 progress không? Tiếp theo: host-loader introspection hay G4?' })
await new Promise(r => setTimeout(r, 1000))
// Tìm nút theo hình học: cùng hàng composer (y giao nhau), x lớn hơn composer.
const probe = await send('Runtime.evaluate', {
  expression: `JSON.stringify((() => {
    const composer = document.querySelector('[contenteditable="true"][role="textbox"]')
    composer?.scrollIntoView({ block: 'nearest' })
    const cr = composer.getBoundingClientRect()
    const candidates = [...document.querySelectorAll('button')]
      .filter(b => b.offsetParent !== null)
      .map(b => ({ r: b.getBoundingClientRect(), aria: b.getAttribute('aria-label'), testid: b.getAttribute('data-testid'), disabled: b.disabled, cls: (b.className||'').toString().slice(0,30) }))
      .filter(b => b.r.left > cr.right - 10 && b.r.top > cr.top - 60 && b.r.top < cr.bottom + 60 && b.r.width > 0 && b.r.height > 0)
    return { composerRect: { l: Math.round(cr.left), t: Math.round(cr.top), r: Math.round(cr.right), b: Math.round(cr.bottom) }, composerLen: composer?.textContent.length ?? 0, candidates: candidates.map(c => ({ x: Math.round(c.r.left), y: Math.round(c.r.top), aria: c.aria, testid: c.testid, disabled: c.disabled })) }
  })())`,
  returnByValue: true,
})
const parsed = JSON.parse(probe.result.value)
console.log('composer:', JSON.stringify(parsed.composerRect), 'len:', parsed.composerLen)
console.log('candidates:', JSON.stringify(parsed.candidates))
// Click candidate ngoài cùng bên phải (nút send thường ở extreme right).
if (parsed.candidates.length > 0) {
  const target = parsed.candidates[parsed.candidates.length - 1]
  console.log('CLICKING:', JSON.stringify(target))
  await send('Runtime.evaluate', {
    expression: `(() => {
      const composer = document.querySelector('[contenteditable="true"][role="textbox"]')
      const cr = composer.getBoundingClientRect()
      const candidates = [...document.querySelectorAll('button')].filter(b => {
        if (b.offsetParent === null || b.disabled) return false
        const r = b.getBoundingClientRect()
        return r.left > cr.right - 10 && r.top > cr.top - 60 && r.top < cr.bottom + 60 && r.width > 0
      })
      const target = candidates[candidates.length - 1]
      target?.click()
      return target ? 'clicked' : 'none'
    })()`,
    returnByValue: true,
  })
  await new Promise(r => setTimeout(r, 3000))
  const final = await send('Runtime.evaluate', { expression: `document.querySelector('[contenteditable="true"][role="textbox"]')?.textContent?.length ?? 0`, returnByValue: true })
  console.log('COMPOSER AFTER CLICK:', final.result.value)
  console.log(final.result.value === 0 ? 'SENT ✓' : 'NOT SENT')
}
ws.close()
process.exit(0)
