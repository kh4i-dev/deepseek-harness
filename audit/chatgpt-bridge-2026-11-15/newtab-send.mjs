// Open a FRESH tab to the conversation, wait for boot, then send REVIEW-15 FINAL.
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
const here = import.meta.dirname
const repo = 'E:/Workspace/Projects/Axioren'
const head = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim()
// 1. Tạo tab mới qua CDP Target.createTarget.
const created = await (await fetch('http://127.0.0.1:9223/json/new?about:blank', { method: 'PUT' })).json()
console.log('new tab:', created.id)
const tab = created
await new Promise(r => setTimeout(r, 1500))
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
// 2. Navigate tới conversation.
await send('Page.navigate', { url: `https://chatgpt.com/c/${'6af5da45-a8c8-83ec-89c2-36ac80318609'}` })
await new Promise(r => setTimeout(r, 20_000))
// 3. Tìm composer trong tab mới.
const probe = await send('Runtime.evaluate', {
  expression: `JSON.stringify((() => {
    const composers = [...document.querySelectorAll('[contenteditable="true"][role="textbox"]')].map((c, i) => { const r = c.getBoundingClientRect(); return { i, l: Math.round(r.left), t: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) } })
    return { composers, url: location.href.slice(0, 60) }
  })())`,
  returnByValue: true,
})
console.log('fresh tab composers:', probe.result.value.slice(0, 400))
const parsed = JSON.parse(probe.result.value)
const good = parsed.composers.find(c => c.w > 300 && c.h > 20 && c.h < 200 && c.t >= 0 && c.t < 900)
if (!good) { console.log('no usable composer in fresh tab'); ws.close(); process.exit(1) }
console.log('usable composer:', JSON.stringify(good))
// 4. Click focus + gõ REVIEW-15 FINAL.
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: good.l + 100, y: good.t + 15, button: 'left', clickCount: 1 })
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: good.l + 100, y: good.t + 15, button: 'left', clickCount: 1 })
await new Promise(r => setTimeout(r, 500))
await send('Input.insertText', { text: [
  'AXIOREN-REVIEW request AXIOREN-REVIEW-15-FINAL',
  '',
  `HEAD ${head} — E02 CLOSED per your acceptance criteria. Ladder 13/13 PASSED (first fully green run with the observability flag on), bridge suite 246/246.`,
  '',
  'Acceptance: Live host gọi service constructor ✓ (rpc handler thật ok:true); Service+RPC trong live profile ✓ (direct composition row — root cause: insert rows tạo nameless entry, reproduced offline); Model/tool execution có spans correlation thật ✓ (DUAL QUERY: byDsh=2 spans native DSH sessionId + byFallback=6 spans verify/review/verdict, HTTP 200); Spans truy vấn được sau flush ✓ (bounded memory retention, composition 5/5); Disable plugin không ảnh hưởng execution ✓; Không secrets/event store thứ hai ✓; Không regression ✓.',
  '',
  'Client module row trong boot manifest: tracking riêng (host publisher handoff — không block spans).',
  '',
  'Câu hỏi: chấp nhận E02 PASS và REVIEW-15 FINAL không? Nếu PASS: Master Goal đóng, chuyển G4 Windows Event-Driven Worker Runtime.',
].join('\n') })
await new Promise(r => setTimeout(r, 1200))
// 5. Tab đến Send + full pointer sequence.
let found = false
for (let i = 0; i < 8 && !found; i += 1) {
  const p = await send('Runtime.evaluate', { expression: `JSON.stringify({ aria: document.activeElement.getAttribute('aria-label') })`, returnByValue: true })
  if (JSON.parse(p.result.value).aria === 'Send') { found = true; break }
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  await new Promise(r => setTimeout(r, 250))
}
if (!found) { console.log('Send not reached'); ws.close(); process.exit(1) }
const seqResult = await send('Runtime.evaluate', {
  expression: `(() => { const btn = document.activeElement; const r = btn.getBoundingClientRect(); const opts = { bubbles: true, cancelable: true, composed: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0, pointerId: 1, pointerType: 'mouse', isPrimary: true }; btn.dispatchEvent(new PointerEvent('pointerover', opts)); btn.dispatchEvent(new PointerEvent('pointerenter', opts)); btn.dispatchEvent(new MouseEvent('mouseover', opts)); btn.dispatchEvent(new PointerEvent('pointerdown', opts)); btn.dispatchEvent(new MouseEvent('mousedown', opts)); btn.dispatchEvent(new PointerEvent('pointerup', opts)); btn.dispatchEvent(new MouseEvent('mouseup', opts)); btn.dispatchEvent(new MouseEvent('click', opts)); return 'dispatched on ' + btn.getAttribute('aria-label') })()`,
  returnByValue: true,
})
console.log(seqResult.result.value)
await new Promise(r => setTimeout(r, 5000))
const verify = await send('Runtime.evaluate', {
  expression: `JSON.stringify({ composers: [...document.querySelectorAll('[contenteditable="true"][role="textbox"]')].map(c => c.textContent.length), generating: !!document.querySelector('button[aria-label*="Stop"]') })`,
  returnByValue: true,
})
ws.close()
console.log('verify:', verify.result.value)
fs.writeFileSync(path.join(here, 'evidence', 'sent-AXIOREN-REVIEW-15-FINAL.txt'), 'sent via fresh tab')
process.exit(0)
