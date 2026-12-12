// axio-core context-as-filesystem: mỗi run ghi vào .axio/runs/<runId>/
// { events.jsonl (append-only), state.json, artifacts/, plans/ }.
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
  constructor(runDir) {
    this.runDir = runDir
    this._seq = 0
    mkdirSync(join(runDir, 'artifacts'), { recursive: true })
    mkdirSync(join(runDir, 'plans'), { recursive: true })
  }

  static forRun(rootDir, runId) {
    return new ContextFs(join(rootDir, '.axio', 'runs', String(runId)))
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
    let head
    let tail
    if (lines.length > PREVIEW_HEAD_LINES + PREVIEW_TAIL_LINES) {
      head = lines.slice(0, PREVIEW_HEAD_LINES).join('\n')
      tail = lines.slice(-PREVIEW_TAIL_LINES).join('\n')
    } else { // ít dòng nhưng dài (1 dòng lớn): cắt theo byte để head/tail không trùng nhau
      head = s.slice(0, 2048)
      tail = s.slice(-2048)
    }
    const omitted = Buffer.byteLength(s) - Buffer.byteLength(head) - Buffer.byteLength(tail)
    return `${head}\n... [omitted ~${omitted} bytes -> artifacts/${name} (doc bang rg/sed)] ...\n${tail}`
  }

  static truncateStderr(stderr) {
    const s = String(stderr)
    if (Buffer.byteLength(s) <= STDERR_PREVIEW_BYTES) return s
    const half = Math.floor(STDERR_PREVIEW_BYTES / 2)
    return `${s.slice(0, half)}\n... [stderr bi cat ${Buffer.byteLength(s) - STDERR_PREVIEW_BYTES} bytes] ...\n${s.slice(-half)}`
  }

  readPlan(memoKey) {
    const p = join(this.runDir, 'plans', `${memoKey}.json`)
    return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null
  }

  writePlan(memoKey, plan) {
    writeFileSync(join(this.runDir, 'plans', `${memoKey}.json`), JSON.stringify(plan, null, 2))
  }

  /**
   * Deterministic pruning: khi tổng token uoc luong vuot PRUNE_WINDOW_RATIO * context window,
   * thay content của tool_result cũ hơn PRUNE_KEEP_LAST_TURNS luot gần nhất bằng con trỏ artifact.
   * Giữ nguyên system prompt + user goal + 6 lượt gần nhất. KHÔNG gọi LLM phụ để tóm tắt.
   */
  pruneMessages(messages, { contextWindowTokens = 128_000 } = {}) {
    const budget = Math.floor(contextWindowTokens * PRUNE_WINDOW_RATIO)
    const out = messages.map((m) => ({ ...m }))
    const est = (m) => estimateTokens(typeof m.content === 'string' ? m.content : JSON.stringify(m.content ?? ''))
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
