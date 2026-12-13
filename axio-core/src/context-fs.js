// axio-core context-as-filesystem: mỗi run ghi vào .axio/runs/<runId>/ { events.jsonl, state.json,
// artifacts/ }; plan memo (HarnessMM) ở kho CHUNG rootDir/.axio/plans/ — tách khỏi crash-replay.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
export const SPILL_THRESHOLD_BYTES = 4096
export const STDERR_PREVIEW_BYTES = 2048
export const PREVIEW_HEAD_LINES = 40
export const PREVIEW_TAIL_LINES = 40
export const PRUNE_WINDOW_RATIO = 0.6
export const PRUNE_KEEP_LAST_TURNS = 6
export const CHARS_PER_TOKEN = 4
/** Ước lượng token thô (chars / charsPerToken, làm tròn lên) — giống harness PROMPT_CHARS_PER_TOKEN=4. */
export function estimateTokens(text, charsPerToken = CHARS_PER_TOKEN) {
  return Math.ceil(String(text).length / charsPerToken)
}

export class ContextFs {
  constructor(runDir, plansRoot = join(runDir, 'plans')) {
    this.runDir = runDir
    this.plansRoot = plansRoot
    this._seq = 0
    mkdirSync(join(runDir, 'artifacts'), { recursive: true })
    mkdirSync(this.plansRoot, { recursive: true })
  }

  static forRun(rootDir, runId) {
    return new ContextFs(join(rootDir, '.axio', 'runs', String(runId)), join(rootDir, '.axio', 'plans'))
  }

  appendEvent(type, payload = {}) {
    this._seq += 1
    appendFileSync(join(this.runDir, 'events.jsonl'), `${JSON.stringify({ seq: this._seq, ts: Date.now(), type, ...payload })}\n`)
  }

  writeState(state) {
    writeFileSync(join(this.runDir, 'state.json'), JSON.stringify(state, null, 2))
  }

  readState() {
    const p = join(this.runDir, 'state.json')
    return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : {}
  }

  spillArtifact(name, content) {
    const p = join(this.runDir, 'artifacts', name)
    writeFileSync(p, content)
    return p
  }

  /** Preview head+tail khi output vượt ngưỡng spill — model đọc phần còn lại bằng rg/sed. */
  static preview(content, name) {
    const s = String(content)
    const lines = s.split('\n')
    const split = lines.length > PREVIEW_HEAD_LINES + PREVIEW_TAIL_LINES
    const head = split ? lines.slice(0, PREVIEW_HEAD_LINES).join('\n') : s.slice(0, 2048)
    const tail = split ? lines.slice(-PREVIEW_TAIL_LINES).join('\n') : s.slice(-2048)
    const omitted = Buffer.byteLength(s) - Buffer.byteLength(head) - Buffer.byteLength(tail)
    return `${head}\n... [omitted ~${omitted} bytes -> artifacts/${name} (doc bang rg/sed)] ...\n${tail}`
  }

  static truncateStderr(stderr) {
    const s = String(stderr)
    if (Buffer.byteLength(s) <= STDERR_PREVIEW_BYTES) return s
    const half = Math.floor(STDERR_PREVIEW_BYTES / 2)
    return `${s.slice(0, half)}\n... [stderr bi cat ${Buffer.byteLength(s) - STDERR_PREVIEW_BYTES} bytes] ...\n${s.slice(-half)}`
  }

  /** memoKey đi vào đường dẫn file nên phải sanitize (memoKey là đầu vào của model, untrusted). */
  static planFile(plansRoot, memoKey) {
    return join(plansRoot, `${String(memoKey).replace(/[^A-Za-z0-9._-]/g, '_')}.json`)
  }

  readPlan(memoKey) {
    const p = ContextFs.planFile(this.plansRoot, memoKey)
    return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null
  }

  writePlan(memoKey, plan) {
    writeFileSync(ContextFs.planFile(this.plansRoot, memoKey), JSON.stringify(plan, null, 2))
  }

  /** Deterministic pruning: vượt PRUNE_WINDOW_RATIO * window ⇒ thay tool_result cũ hơn 6 lượt gần
   *  nhất bằng con trỏ artifact; giữ system prompt + user goal. KHÔNG gọi LLM phụ để tóm tắt. */
  pruneMessages(messages, { contextWindowTokens = 128_000 } = {}) {
    const budget = Math.floor(contextWindowTokens * PRUNE_WINDOW_RATIO)
    const est = (m) => estimateTokens(typeof m.content === 'string' ? m.content : JSON.stringify(m.content ?? ''))
    const out = messages.map((m) => ({ ...m }))
    if (out.reduce((n, m) => n + est(m), 0) <= budget) return out
    let seen = 0
    let boundary = -1
    for (let i = out.length - 1; i >= 0; i--) {
      if (out[i].role === 'assistant') {
        seen += 1
        if (seen === PRUNE_KEEP_LAST_TURNS) { boundary = i; break }
      }
    }
    for (let i = 0; i < boundary; i++) {
      if (out[i].role === 'tool') out[i].content = `[pruned: output cu — xem artifacts trong ${this.runDir} bang rg/sed]`
    }
    return out
  }
}
