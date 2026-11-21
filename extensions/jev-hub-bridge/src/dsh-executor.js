// dsh-executor.js — Executor B "dsh-agent-loop": spawn mot process con DSH CLI
// headless (agent-loop THAT cua DSH) — model = faux-nim (plugin adapter, KHONG
// model that; NIM-chay-that = unknown).
//
// GATE 2.1 P0 (JEV-R-005 điều kiện 1): spawn FAIL-CLOSED theo isolation — thiếu
// AXIO_DSH_HOME/DSH_HOME hợp lệ / path tương đối / ngoài scratch root được cấp /
// trỏ vào ~/.dsh thật ⇒ IsolationError CÓ CẤU TRÚC, KHÔNG spawn, KHÔNG fallback.
// config isolation resolve MỘT lần ở index.js (isolation.js — một nguồn) rồi
// truyền vào đây; spawn kiểm TRƯỚC KHI spawn (phòng thủ sâu — engine cũng gate).
//
// Ranh giới: tool-call trong phiên do DSH duyet (permission workspace-write +
// approval policy cua CLI); bridge khong tra loi permission nao (§5.2).
// Idempotency khong native o process spawn ⇒ nam o JOURNAL cua bridge
// (recover.js): chi spawn lai khi side-effect chua xay ra.

import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { IsolationError, ISOLATION_CODES } from './isolation.js'
import { declareCapabilities } from './dispatcher/agent-execution-adapter.js'

// G1 capability metadata (REVIEW-12) cho đường dsh-agent-loop, khai từ GÓC NHÌN
// CỦA BRIDGE: vòng agent native thuộc về process con DSH — bridge quan sát qua
// exit/journal và KHÔNG can thiệp từng model call/tool call. Những gì bridge
// làm được (permission gate trước spawn, supervised stop terminal) khai
// supported; những gì không thấy (stream, usage, model selection) khai
// unsupported — declaration không được vượt runtime.
const DSH_EXECUTION_CAPABILITIES = {
  nativeToolCalling: { supported: true, reason: 'vòng agent native của DSH tự xử lý tool calls trong process con; bridge không can thiệp từng call' },
  streaming: { supported: false, reason: 'bridge quan sát qua exit + workspace inventory; không thấy stream từ process con' },
  usageSignals: { supported: false, reason: 'dsh headless không phơi usage runtime cho bridge; usage stays UNKNOWN trên đường này' },
  permissionInterception: { supported: true, reason: 'engine gate spec.writes TRƯỚC spawn (checkTaskWrites) — side effect ngoài ranh giới không bao giờ được spawn' },
  cancellation: { supported: true, reason: 'supervised stop qua command plane là TERMINAL (không recovery); cancel tới đúng owner: process con DSH' },
  sessionPersistence: { supported: true, reason: 'DSH sở hữu native session log của nó; bridge không sao chép vào orchestration journal (một nguồn mỗi bên)' },
  modelProviderSelection: { supported: false, reason: 'provider/model do profile DSH sở hữu; bridge không chọn model cho vòng native' },
  structuredExecutionEvents: { supported: true, reason: 'spawn intent/dispatched/worker exit/reconciled/loop-owner qua engine.ev() (một writer); không có receipt từng tool call — ranh giới native' },
}

export class DshExecutor {
  constructor({ cliEntry, dshHome, agentsHome, patchFile, tsxEsm, isolation = null, log = () => {} }) {
    this.children = new Map()
    // Ngân sách token: hợp đồng executor khai báo khả năng enforce THẬT. DSH
    // headless không phơi usage trong lúc chạy và không có cơ chế dừng theo
    // token, nên adapter này chỉ chặn được ở admission. Khai báo tường minh để
    // engine không tuyên bố enforce khi mới chỉ truyền ngân sách xuống.
    this.budgetCapability = {
      hardCap: false,
      usageSignal: false,
      reason: 'headless CLI exposes no run-time token usage and no token-based stop',
    }
    this.cliEntry = cliEntry
    this.dshHome = dshHome
    this.agentsHome = agentsHome
    this.patchFile = patchFile
    // Isolation config (GATE 2.1 P0): bắt buộc cho spawn thật. Null ⇒ fail-closed.
    this.isolation = isolation
    // tsx/esm phải resolve theo ĐƯỜNG TUYỆT ĐỐI: cwd của process con là workspace
    // task (không có node_modules) — `--import tsx/esm` bare sẽ ERR_MODULE_NOT_FOUND
    // (observed 15/11, log dsh-b-*.stderr.log). cliEntry = <repo>/apps/cli/src/bin.ts
    // ⇒ src → cli → apps → <repo> (3 cấp "..") nơi tsx nằm ở root node_modules.
    this.tsxEsm = tsxEsm ?? process.env.AXIO_TSX_ESM
      ?? pathToFileURL(path.resolve(path.dirname(cliEntry), '..', '..', '..', 'node_modules', 'tsx', 'dist', 'esm', 'index.mjs')).href
    this.log = log
  }

  /**
   * G1.2: capability descriptor cho đường dsh-agent-loop — declareCapabilities
   * fail loud khi thiếu/lạ, nên descriptor này luôn ĐỦ 8 mục và trùng khớp
   * danh mục đóng của AgentExecutionAdapter (một nguồn capability metadata).
   */
  describeCapabilities() {
    return declareCapabilities(DSH_EXECUTION_CAPABILITIES)
  }

  /**
   * Cổng isolation TRƯỚC spawn (P0 — fail-closed). Ném IsolationError CÓ CẤU TRÚC
   * khi không spawn được an toàn; KHÔNG bao giờ fallback về ~/.dsh thật.
   */
  assertSpawnIsolation() {
    const iso = this.isolation
    if (!iso || iso.ok !== true) {
      throw new IsolationError({
        code: iso?.code ?? ISOLATION_CODES.NOT_CONFIGURED,
        message: iso?.message ?? 'isolation chưa resolve — KHÔNG spawn worker (fail-closed, không fallback)',
        detail: iso?.detail ?? {},
      })
    }
    // Home dùng cho process con CHỈ LẤY từ canonical đã xác thực — không đọc lại env
    // (env có thể bị thay giữa chừng; canonical đã realpath + kiểm trong scratch).
    this.dshHome = iso.dshHome
    this.agentsHome = iso.agentsHome
  }

  /**
   * Spawn 1 headless run. Trả handle { pid, exitPromise } — exitPromise resolve
   * { code, stdoutTail, stderrTail, killed }.
   * stdout/stderr ghi file (outPath/errPath) để evidence giữ nguyên sau crash.
   */
  spawn({ prompt, cwd, workRoot, fauxWrite = null }) {
    this.assertSpawnIsolation()
    fs.mkdirSync(cwd, { recursive: true })
    const stamp = Date.now()
    const outPath = path.join(workRoot, `dsh-b-${stamp}.stdout.log`)
    const errPath = path.join(workRoot, `dsh-b-${stamp}.stderr.log`)
    const out = fs.openSync(outPath, 'a')
    const err = fs.openSync(errPath, 'a')

    const args = []
    if (this.cliEntry.endsWith('.ts')) {
      // Source run cần tsx/esm với đường tuyệt đối (cwd con là workspace task).
      args.push('--import', this.tsxEsm)
    }
    // Launcher flags (--profile, --patch) PHẢI đứng trước app flags (--json...):
    // "Launcher flags must come before app arguments" — --patch sau app flags bị
    // headless chối "unknown option" (observed 15/11).
    args.push(this.cliEntry, '--profile', 'headless')
    if (this.patchFile) args.push('--patch', this.patchFile)
    args.push(
      '--json',
      '--permission-mode', 'workspace-write',
      '--approval-policy', 'never',
    )
    args.push(prompt)

    // Env BẮT BUỘC override: env agent có sẵn DSH_HOME trỏ home thật (bẫy đã ghi).
    // GATE 2.1 P0: giá trị đến từ isolation canonical (đã xác thực trong scratch),
    // KHÔNG từ env thô.
    const env = { ...process.env }
    env.DSH_HOME = this.isolation.dshHome
    env.DSH_AGENTS_HOME = this.isolation.agentsHome
    env.DSH_TELEMETRY_DISABLED = '1'
    delete env.ELECTRON_RUN_AS_NODE
    // Deployment may hold the faux worker open after its first turn: the crash
    // and stop tests need a live worker to act on, and the window is explicit
    // configuration rather than a hidden constant.
    if (env.AXIO_FAUX_SLOW_FINISH_MS) env.AXIO_FAUX_SLOW_FINISH_MS = String(env.AXIO_FAUX_SLOW_FINISH_MS)
    // Faux-nim (Task B) đọc write spec từ env của process con — mỗi run một bộ.
    if (fauxWrite) {
      env.AXIO_FAUX_WRITE_PATH = fauxWrite.path
      env.AXIO_FAUX_WRITE_CONTENT = fauxWrite.content
      // Số attempt hiện tại — faux adapter dùng cho knob corrupt-first (test cơ
      // chế P3: coder sai ở lượt 1, reviewer REJECT, repair lượt 2 viết đúng).
      env.AXIO_FAUX_ATTEMPT = String(fauxWrite.attempt ?? 1)
    }

    this.log(`spawn dsh headless cwd=${cwd} dshHome=${this.isolation.dshHome} patch=${this.patchFile ?? 'none'}`)
    const child = spawn(process.execPath, args, { cwd, env, stdio: ['ignore', out, err] })
    this.children.set(child.pid, child)
    child.once('exit', () => this.children.delete(child.pid))
    child.once('error', () => this.children.delete(child.pid))
    fs.closeSync(out)
    fs.closeSync(err)

    const exitPromise = new Promise((resolve) => {
      let killed = false
      child.on('exit', (code, signal) => {
        if (signal) killed = true
        resolve({
          code,
          signal,
          killed,
          stdoutTail: tailOf(outPath),
          stderrTail: tailOf(errPath),
          outPath,
          errPath,
        })
      })
      child.on('error', (error) => {
        resolve({ code: -1, error: String(error), killed, stdoutTail: tailOf(outPath), stderrTail: tailOf(errPath), outPath, errPath })
      })
    })

    return { pid: child.pid, exitPromise, outPath, errPath, child }
  }

  /** Kill có kiểm soát theo PID (dùng cho crash-test + dọn dẹp). */
  kill(pid) {
    const child = this.children.get(pid)
    return child ? child.kill('SIGKILL') : false
  }

  /** Kill only current child handles owned by this executor. */
  async dispose() {
    await Promise.all([...this.children.values()].map(child => new Promise(resolve => {
      child.once('exit', resolve); child.once('error', resolve); child.kill('SIGKILL')
    })))
  }

  /** Worker còn sống không (liveness — recovery dùng). */
  isAlive(pid) {
    if (!pid) return false
    try {
      process.kill(pid, 0)
      return true
    } catch {
      return false
    }
  }
}

function tailOf(file, maxBytes = 8000) {
  try {
    const text = fs.readFileSync(file, 'utf8')
    return text.length > maxBytes ? text.slice(-maxBytes) : text
  } catch {
    return ''
  }
}

/**
 * Đọc phiên DSH từ stdout --json: trả { sessionId, finalText, reason, toolCalls }.
 * Đầu vào = nội dung stdout (tail) — mọi dòng JSON một event.
 */
export function parseHeadlessStream(stdoutText) {
  const out = { sessionId: null, finalText: null, reason: null, toolCalls: [], lines: 0 }
  for (const line of String(stdoutText ?? '').split('\n')) {
    const t = line.trim()
    if (!t.startsWith('{')) continue
    try {
      const e = JSON.parse(t)
      out.lines += 1
      if (e.type === 'session' && e.sessionId) out.sessionId = e.sessionId
      if (e.type === 'final') { out.finalText = e.text ?? null; out.reason = e.reason ?? null }
      if (e.type === 'tool_call' && e.name) out.toolCalls.push({ name: e.name, id: e.id ?? null })
    } catch { /* dong rac */ }
  }
  return out
}
