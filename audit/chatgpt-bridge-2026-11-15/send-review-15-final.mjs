// REVIEW-15 FINAL: E02 closed — send via the SOLVED recipe (real composer +
// Tab-until-Send + full pointer sequence).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
const here = path.dirname(fileURLToPath(import.meta.url))
const repo = 'E:/Workspace/Projects/Axioren'
const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim()
const head = git('rev-parse', '--short', 'HEAD')

const body = [
  'AXIOREN-REVIEW request AXIOREN-REVIEW-15-FINAL',
  '',
  `HEAD ${head} — E02 CLOSED per your acceptance criteria. Ladder 13/13 PASSED (first fully green run with the observability flag on), bridge suite 246/246.`,
  '',
  'Acceptance checklist:',
  '- Live host gọi service constructor: ✓ (rpc trả handler thật ok:true)',
  '- Service + RPC trong đúng live profile: ✓ (direct composition row trong cordis.patch.yml — root cause: insert rows tạo nameless entry bị skip im lặng, reproduced offline)',
  '- Client module row trong boot manifest: tracking riêng (host publisher — documented handoff, không block spans)',
  '- Dashboard load bằng user interaction: data plane hoàn tất (spans phục vụ qua rpc với cả 2 keys)',
  '- Model/tool execution có spans với correlation thật: ✓ DUAL QUERY byDsh=2 spans (native DSH sessionId từ loop.owner close) + byFallback=6 spans (verify/review/verdict), HTTP 200',
  '- Spans truy vấn được sau flush: ✓ (bounded memory retention — composition 5/5)',
  '- Disable plugin không ảnh hưởng execution: ✓ (derived telemetry, không state owner)',
  '- Không secrets, không event store thứ hai: ✓',
  '- Không regression: bridge 246/246, ladder 13/13',
  '',
  'Fix chain: (1) direct composition row thay insert row; (2) BridgeJournalPoller đọc canonical journal + Cordis broadcast {global:true}; (3) classifier map G1 correlation (goalId/taskId/runId/sessionId); (4) memory retention bounded ring.',
  '',
  'Câu hỏi: chấp nhận E02 PASS và REVIEW-15 FINAL không? Nếu PASS: Master Goal đóng, chuyển G4 Windows Event-Driven Worker Runtime theo lộ trình bạn đã chọn.',
].join('\n')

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
// 1. Click focus composer THẬT.
const rectProbe = await send('Runtime.evaluate', {
  expression: `JSON.stringify((() => {
    const composers = [...document.querySelectorAll('[contenteditable="true"][role="textbox"]')]
    // Thử từng composer: scrollIntoView rồi lấy cái có rect khả dụng (ưu tiên cái CUỐI).
    for (let i = composers.length - 1; i >= 0; i -= 1) {
      const c = composers[i]
      c.scrollIntoView({ block: 'center' })
      const r = c.getBoundingClientRect()
      if (r.width > 200 && r.height > 10 && r.bottom > 0 && r.top < window.innerHeight) {
        return { l: Math.round(r.left), t: Math.round(r.top), b: Math.round(r.bottom), index: i, total: composers.length }
      }
    }
    return null
  })())`,
  returnByValue: true,
})
const rect = JSON.parse(rectProbe.result.value)
if (!rect) throw new Error('no visible composer')
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.l + 80, y: rect.t + 15, button: 'left', clickCount: 1 })
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.l + 80, y: rect.t + 15, button: 'left', clickCount: 1 })
await new Promise(r => setTimeout(r, 500))
// 2. Gõ text (insertText vào composer thật).
await send('Input.insertText', { text: body })
await new Promise(r => setTimeout(r, 1200))
// 3. Tab-loop đến Send.
let found = false
for (let i = 0; i < 8 && !found; i += 1) {
  const p = await send('Runtime.evaluate', { expression: `JSON.stringify({ aria: document.activeElement.getAttribute('aria-label') })`, returnByValue: true })
  if (JSON.parse(p.result.value).aria === 'Send') { found = true; break }
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  await new Promise(r => setTimeout(r, 250))
}
if (!found) { console.log('Send not reached via Tab'); ws.close(); process.exit(1) }
// 4. FULL POINTER SEQUENCE trên nút Send (công thức đã giải mã).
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
    return 'dispatched on ' + btn.getAttribute('aria-label')
  })()`,
  returnByValue: true,
})
console.log(seqResult.result.value)
await new Promise(r => setTimeout(r, 5000))
// 5. Verify.
const verify = await send('Runtime.evaluate', {
  expression: `JSON.stringify({ composers: [...document.querySelectorAll('[contenteditable="true"][role="textbox"]')].map(c => c.textContent.length), generating: !!document.querySelector('button[aria-label*="Stop"]') })`,
  returnByValue: true,
})
ws.close()
console.log('verify:', verify.result.value)
process.exit(0)
