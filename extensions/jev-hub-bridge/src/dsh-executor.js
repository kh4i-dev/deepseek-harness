// dsh-executor.js — Executor B "dsh-agent-loop": spawn mot process con DSH CLI
// headless (agent-loop THAT cua DSH) — model = faux-nim (plugin adapter, KHONG
// model that; NIM-chay-that = unknown).
//
// Ranh giới: tool-call trong phiên do DSH duyet (permission workspace-write +
// approval policy cua CLI); bridge khong tra loi permission nao (§5.2).
// Idempotency khong native o process spawn ⇒ nam o JOURNAL cua bridge
// (recover.js): chi spawn lai khi side-effect chua xay ra.

import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export class DshExecutor {
  constructor({ cliEntry, dshHome, agentsHome, patchFile, tsxEsm, log = () => {} }) {
    this.cliEntry = cliEntry
    this.dshHome = dshHome
    this.agentsHome = agentsHome
    this.patchFile = patchFile
    // tsx/esm phải resolve theo ĐƯỜNG TUYỆT ĐỐI: cwd của process con là workspace
    // task (không có node_modules) — `--import tsx/esm` bare sẽ ERR_MODULE_NOT_FOUND
    // (observed 15/11, log dsh-b-*.stderr.log). cliEntry = <repo>/apps/cli/src/bin.ts
    // ⇒ src → cli → apps → <repo> (3 cấp "..") nơi tsx nằm ở root node_modules.
    this.tsxEsm = tsxEsm ?? process.env.AXIO_TSX_ESM
      ?? pathToFileURL(path.resolve(path.dirname(cliEntry), '..', '..', '..', 'node_modules', 'tsx', 'dist', 'esm', 'index.mjs')).href
    this.log = log
  }

  /**
   * Spawn 1 headless run. Trả handle { pid, exitPromise } — exitPromise resolve
   * { code, stdoutTail, stderrTail, killed }.
   * stdout/stderr ghi file (outPath/errPath) để evidence giữ nguyên sau crash.
   */
  spawn({ prompt, cwd, workRoot, fauxWrite = null }) {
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
    const env = { ...process.env }
    env.DSH_HOME = this.dshHome
    env.DSH_AGENTS_HOME = this.agentsHome
    env.DSH_TELEMETRY_DISABLED = '1'
    delete env.ELECTRON_RUN_AS_NODE
    // Faux-nim (Task B) đọc write spec từ env của process con — mỗi run một bộ.
    if (fauxWrite) {
      env.AXIO_FAUX_WRITE_PATH = fauxWrite.path
      env.AXIO_FAUX_WRITE_CONTENT = fauxWrite.content
    }

    this.log(`spawn dsh headless cwd=${cwd} patch=${this.patchFile ?? 'none'}`)
    const child = spawn(process.execPath, args, { cwd, env, stdio: ['ignore', out, err] })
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
    try {
      process.kill(pid)
      return true
    } catch {
      return false
    }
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
