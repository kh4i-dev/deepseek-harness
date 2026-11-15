// adapters.js — Executor Adapters của Universal Tool Dispatcher (directive §4-A).
//
// Pipeline: Model → tool_calls → Schema Validator → Policy Engine → [EXECUTOR ADAPTER] → Tool Result → Model.
//
// Adapter THẬT (hiện thực đầy đủ, chạy side effect có ranh giới):
//   1. `native`     — function nội bộ thuần (vd tính hash, đọc state) — KHÔNG I/O ngoài tham số.
//   2. `filesystem` — fs_read / fs_write / fs_list — MỌI path đi qua ranh giới policy
//                     (workspace + run-scratch allow; ngoài ⇒ deny/ask — policy.js hiện có
//                     là MỘT nguồn); adapter TỰ GATE LẠI khi ghi (phòng thủ sâu, đúng
//                     khuôn hai-lớp của GATE 2.1: engine gate + executor gate).
//   3. `cli`        — cli_run: spawn process THẬT (không shell) với timeout + capture
//                     stdout/stderr + allowlist binary + cwd phải trong ranh giới.
//
// Adapter KHÔNG HIỆN THỰC — chỉ khai CONTRACT + stub NOT_IMPLEMENTED (trung thực,
// KHÔNG giả thành công):
//   `mcp` / `acp` / `browser` / `gui` / `remote` — gọi tool ⇒ result { ok:false, code:'NOT_IMPLEMENTED' }.
//   Pipeline vẫn chạy đủ (validate + policy) trước khi tới stub — stub là ranh giới
//   trung thực, không phải đường tắt bỏ kiểm soát.
//
// KHÔNG BAO GIỜ: thực thi args chưa qua Schema Validator (dispatcher đảm bảo thứ
// tự) hay bypass Policy Engine (dispatcher gate TRƯỚC + adapter gate LẠI).

import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { checkWritePath } from '../policy.js'

/** Kết quả lỗi chuẩn của adapter — model đọc được, evidence ghi được. */
export function adapterError(code, message, extra = {}) {
  return { ok: false, code, error: message, ...extra }
}

// ---------------------------------------------------------------------------
// 1) NATIVE — function nội bộ thuần
// ---------------------------------------------------------------------------

/**
 * @param {Map<string, (args: object, ctx: object) => object>} handlers — name → function thuần.
 */
export function createNativeAdapter({ handlers }) {
  return {
    id: 'native',
    async execute(tool, args) {
      const fn = handlers.get(tool.name)
      if (!fn) return adapterError('no-native-handler', `tool ${tool.name} không có handler native`)
      const out = await fn(args, {})
      return { ok: true, result: out }
    },
  }
}

// ---------------------------------------------------------------------------
// 2) FILESYSTEM — read/write TRONG ranh giới (policy là MỘT nguồn, adapter gate lại)
// ---------------------------------------------------------------------------

/**
 * @param {object} opts
 * @param {{mode:string, roots:Array<{kind:string,root:string}>}} opts.policy — config từ resolvePolicyConfig().
 * @param {string} opts.workspaceDir — root join path tương đối.
 * @param {{mode:string, roots:Array<{kind:string,root:string}>}} opts.readPolicy — (tuỳ chọn) ranh giới đọc; mặc định dùng policy.
 */
export function createFilesystemAdapter({ policy, workspaceDir }) {
  const resolve = (p) => (path.isAbsolute(p) ? path.resolve(p) : path.resolve(workspaceDir, p))
  const guard = (toolPath) => checkWritePath(toolPath, policy) // allow trong boundary; ngoài ⇒ theo mode (deny/ask)
  return {
    id: 'filesystem',
    async execute(tool, args) {
      const toolPath = String(args.file_path ?? args.path ?? '')
      if (!toolPath) return adapterError('missing-path', 'thiếu file_path/path')
      const full = resolve(toolPath)
      if (tool.name === 'fs_write') {
        // PHÒNG THỦ SÂU: adapter tự gate LẠI theo ranh giới ghi — dispatcher đã
        // gate trước, gate này chặn đường gọi trực tiếp bỏ qua dispatcher.
        const g = guard(full)
        if (g.decision !== 'allow') return adapterError('policy-denied-adapter', `ghi ngoài ranh giới bị chặn tại adapter (${g.rule})`, { rule: g.rule })
        try {
          fs.mkdirSync(path.dirname(full), { recursive: true })
          fs.writeFileSync(full, String(args.content ?? ''), 'utf8')
          const bytes = Buffer.byteLength(String(args.content ?? ''), 'utf8')
          return { ok: true, result: { written: true, path: full, bytes } }
        } catch (error) {
          return adapterError('fs-write-failed', String(error).slice(0, 200), { path: full })
        }
      }
      if (tool.name === 'fs_read') {
        try {
          const text = fs.readFileSync(full, 'utf8')
          return { ok: true, result: { path: full, bytes: Buffer.byteLength(text, 'utf8'), content: text.slice(0, 20000) } }
        } catch (error) {
          // Lỗi THẬT từ đĩa (vd ENOENT) — trả kèm danh sách file hiện có để model
          // tự sửa path (T14: error → recovery). KHÔNG bịa nội dung.
          const available = listDir(workspaceDir)
          return adapterError('file-not-found', `không đọc được file: ${String(error).slice(0, 160)}`, { path: full, available })
        }
      }
      if (tool.name === 'fs_list') {
        return { ok: true, result: { dir: full, files: listDir(full) } }
      }
      return adapterError('unknown-fs-tool', `filesystem adapter không hỗ trợ ${tool.name}`)
    },
  }
}

function listDir(dir) {
  try {
    return fs.readdirSync(dir).filter((n) => !n.startsWith('.')).slice(0, 50)
  } catch {
    return []
  }
}

// ---------------------------------------------------------------------------
// 3) CLI — spawn process THẬT (timeout + capture, không shell)
// ---------------------------------------------------------------------------

/**
 * @param {object} opts
 * @param {string[]} opts.allowlist — tên binary được phép (vd ['node.exe','git.exe']); khớp CHÍNH XÁC basename.
 * @param {{mode:string, roots:Array<{kind:string,root:string}>}} opts.policy
 * @param {string} opts.workspaceDir
 * @param {number} opts.timeoutMs — mặc định 30_000; process quá hạn bị kill.
 */
export function createCliAdapter({ allowlist, policy, workspaceDir, timeoutMs = 30000 }) {
  const allowed = new Set(allowlist.map((a) => a.toLowerCase()))
  return {
    id: 'cli',
    async execute(tool, args) {
      if (tool.name !== 'cli_run') return adapterError('unknown-cli-tool', `cli adapter chỉ hỗ trợ cli_run, nhận ${tool.name}`)
      const argv = Array.isArray(args.command) ? args.command.map(String) : null
      if (!argv || argv.length === 0) return adapterError('missing-command', 'thiếu command (mảng argv, không shell)')
      const binary = path.basename(argv[0]).toLowerCase()
      if (!allowed.has(binary)) {
        return adapterError('binary-not-allowed', `binary '${argv[0]}' không trong allowlist (${[...allowed].join(', ')}) — chặn trước spawn`, { binary })
      }
      const cwd = path.resolve(String(args.cwd ?? workspaceDir))
      const g = checkWritePath(cwd, policy)
      if (g.decision !== 'allow') {
        return adapterError('policy-denied-adapter', `cwd ngoài ranh giới bị chặn tại adapter (${g.rule})`, { rule: g.rule })
      }
      // Spawn THẬT không shell; timeout + capture stdout/stderr (T14 evidence).
      return await new Promise((resolvePromise) => {
        let stdout = ''
        let stderr = ''
        let timedOut = false
        let child
        try {
          child = spawn(argv[0], argv.slice(1), { cwd, shell: false, windowsHide: true })
        } catch (error) {
          resolvePromise(adapterError('spawn-failed', String(error).slice(0, 200)))
          return
        }
        const timer = setTimeout(() => {
          timedOut = true
          try { child.kill('kill') } catch { /* đã chết */ }
        }, timeoutMs)
        child.stdout?.on('data', (d) => { stdout += String(d) })
        child.stderr?.on('data', (d) => { stderr += String(d) })
        child.on('error', (error) => {
          clearTimeout(timer)
          resolvePromise(adapterError('spawn-error', String(error).slice(0, 200)))
        })
        child.on('close', (code) => {
          clearTimeout(timer)
          resolvePromise({
            ok: true,
            result: {
              exitCode: code,
              timedOut,
              stdout: stdout.slice(0, 8000),
              stderr: stderr.slice(0, 4000),
              spawned: true,
            },
          })
        })
      })
    },
  }
}

// ---------------------------------------------------------------------------
// 4) STUBS — contract khai đủ, execute trả NOT_IMPLEMENTED (KHÔNG giả thành công)
// ---------------------------------------------------------------------------

export const STUB_ADAPTER_IDS = ['mcp', 'acp', 'browser', 'gui', 'remote']

/** Mỗi stub adapter trả NOT_IMPLEMENTED cho MỌI tool — trung thực về mức hiện thực. */
export function createStubAdapter(id) {
  return {
    id,
    stub: true,
    async execute(tool) {
      return adapterError('NOT_IMPLEMENTED', `adapter '${id}' chỉ khai CONTRACT — chưa hiện thực (không giả thành công). Tool: ${tool.name}`)
    },
  }
}
