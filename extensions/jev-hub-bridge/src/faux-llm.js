// faux-llm.js — Adapter "faux-nim": intelligence GIẢ cho agent-loop DSH (Task B).
// Đúng nghĩa "mock/faux NIM vì chưa có key" — KHÔNG gọi model thật; NIM-chạy-thật
// = unknown (trung thực). Duck-typing adapter: chỉ cần providerInfo() + stream()
// (LlmRuntime.registerAdapter không ép instanceof — observed đọc mã
// packages/llm/llm/src/index.ts prepareRoutes).
//
// Hành vi:
//   - Lượt ĐẦU (không tool result trong hội thoại): phát tool-call `write`
//     (path/content từ env AXIO_FAUX_WRITE_PATH / AXIO_FAUX_WRITE_CONTENT) +
//     usage + finish tool-calls → agent-loop chạy tool write THẬT của DSH.
//   - Lượt SAU (đã có tool result): chờ AXIO_FAUX_SLOW_FINISH_MS (cửa sổ kill cho
//     crash-test), rồi text xác nhận + usage + finish stop.
//   - Mỗi request ghi 1 dòng ndjson vào AXIO_FAUX_LOG (bằng chứng E2E).

import fs from 'node:fs'
import path from 'node:path'

export const name = 'faux-nim-adapter'

export const inject = ['llm']

export function apply(ctx) {
  const logPath = process.env.AXIO_FAUX_LOG
  const logLine = (obj) => {
    if (!logPath) return
    try { fs.mkdirSync(path.dirname(logPath), { recursive: true }); fs.appendFileSync(logPath, `${JSON.stringify(obj)}\n`) } catch { /* log không được làm chết adapter */ }
  }

  const adapter = {
    providerInfo(provider) {
      return { id: provider, name: 'AXIO Faux NIM (mock, 0 token thật)' }
    },
    providerRetryPolicy() {
      return undefined // dùng retry mặc định của runtime
    },
    async resolveModel(provider, model) {
      return { provider, id: model, name: `faux:${model}` }
    },
    async prepareCall(provider, model, _signal) {
      return {
        model: await this.resolveModel(provider, model, _signal),
        stream: (options) => this.stream(options),
      }
    },
    async *stream(options) {
      const messages = options.messages ?? []
      const hasToolResult = messages.some((m) => m?.role === 'tool')
      const model = String(options.model ?? '')
      logLine({ at: new Date().toISOString(), model, messages: messages.length, hasToolResult, kind: hasToolResult ? 'final' : 'write' })

      if (!hasToolResult) {
        const filePath = process.env.AXIO_FAUX_WRITE_PATH ?? 'axio-task-b.md'
        let content = process.env.AXIO_FAUX_WRITE_CONTENT ?? 'noi dung faux'
        // KNOB CƠ CHẾ TEST (GATE 2.1 P3 — JEV-R-005 nghiệm thu "REJECT 1 lần →
        // repair → PASS"): AXIO_FAUX_CORRUPT_FIRST=1 + AXIO_FAUX_ATTEMPT=1 ⇒
        // "coder" ghi SAI nội dung ở lượt ĐẦU (giả lập lỗi thật của worker);
        // repair (lượt ≥2) ghi đúng. KHÔNG dùng cho production; knob phải được
        // bật tường minh qua env của driver test và LUÔN lộ trong log bên dưới.
        const attempt = Number(process.env.AXIO_FAUX_ATTEMPT ?? '1')
        const corruptFirst = process.env.AXIO_FAUX_CORRUPT_FIRST === '1'
        // GATE 3: thu hẹp scope corrupt theo PATH (tùy chọn, backward-compatible) —
        // AXIO_FAUX_CORRUPT_PATH='task-b' ⇒ CHỈ file khớp substring bị corrupt ở
        // lượt 1; goal khác trong cùng run (vd kịch bản crash-recovery) không dính
        // knob. Không set ⇒ hành vi cũ (mọi lượt 1 đều corrupt).
        const corruptScope = process.env.AXIO_FAUX_CORRUPT_PATH ?? ''
        const inScope = !corruptScope || String(filePath).includes(corruptScope)
        const corrupted = corruptFirst && attempt === 1 && inScope
        if (corrupted) content = `${content} — SAI (lan 1: coder loi, doi repair)`
        const callId = `call_faux_${Date.now()}`
        logLine({ at: new Date().toISOString(), kind: 'write-spec', path: filePath, attempt, corruptFirst, corruptScope: corruptScope || null, inScope, corrupted, chars: content.length })
        // block-start tool-call → delta đủ args → block-end → usage → finish tool-calls
        yield { type: 'block-start', index: 0, blockType: 'tool-call' }
        yield {
          type: 'tool-call-delta', index: 0, id: callId, name: 'write',
          argumentsDelta: JSON.stringify({ file_path: filePath, content }),
        }
        yield {
          type: 'block-end', index: 0,
          block: { type: 'tool-call', id: callId, name: 'write', arguments: JSON.stringify({ file_path: filePath, content }) },
        }
        yield { type: 'usage', usage: { inputTokens: 120, outputTokens: 40 } }
        yield { type: 'finish', reason: { kind: 'tool-calls' } }
        return
      }

      // Cửa sổ kill: driver có thể kill process trong lúc này (write đã xảy ra,
      // worker chưa trả kết quả — đúng ca "write xong chưa ghi acknowledgment").
      const slow = Number(process.env.AXIO_FAUX_SLOW_FINISH_MS ?? 0)
      if (slow > 0) {
        await new Promise((resolve) => setTimeout(resolve, slow))
      }
      const text = `Da ghi file (faux-nim, 0 token that).`
      yield { type: 'block-start', index: 0, blockType: 'text' }
      yield { type: 'text-delta', index: 0, text }
      yield { type: 'block-end', index: 0, block: { type: 'text', text } }
      yield { type: 'usage', usage: { inputTokens: 160, outputTokens: 20 } }
      yield { type: 'finish', reason: { kind: 'stop' } }
    },
  }

  ctx.llm.registerAdapter(['faux-nim'], adapter)
}
