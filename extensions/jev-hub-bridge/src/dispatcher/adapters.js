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
import { createGrantedCli } from './cli-capability.js'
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
          return { ok: true, result: { path: full, bytes: Buffer.byteLength(text, 'utf8'), ...readPage(text, args.offset, args.column) } }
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

/** Largest page of fs_read, measured as the JSON the model receives; it must stay below MAX_TOOL_RESULT_CHARS. */
const MAX_PAGE_CHARS = 16_000
/** Room for the tool result wrapper, path/bytes and page metadata around the content. */
const PAGE_META_RESERVE = 700

function positiveInt(value, fallback) {
  return Number.isInteger(value) && value >= 1 ? value : fallback
}

function jsonInnerLength(value) {
  return JSON.stringify(value).length - 2
}

const isHighSurrogate = (code) => code >= 0xD800 && code <= 0xDBFF
const isLowSurrogate = (code) => code >= 0xDC00 && code <= 0xDFFF

/**
 * One page of a text file, cut between lines or inside a very long line; `column` is the 1-based
 * character position on the offset line. A line cut returns next_offset (the same line) and
 * next_column (the next character), so a long line can be read to the end in bounded pages.
 */
function readPage(text, offset, column) {
  const lines = text.split('\n')
  const first = positiveInt(offset, 1) - 1
  if (first >= lines.length) return { content: '', total_lines: lines.length }
  const budget = MAX_PAGE_CHARS - PAGE_META_RESERVE
  const firstLine = lines[first]
  let start = positiveInt(column, 1) - 1
  if (start > firstLine.length) start = firstLine.length
  if (start > 0 && start < firstLine.length && isLowSurrogate(firstLine.charCodeAt(start)) && isHighSurrogate(firstLine.charCodeAt(start - 1))) start += 1

  let content = ''
  let used = 0
  let nextOffset
  let nextColumn
  let lineCut = false

  for (let lineIdx = first; lineIdx < lines.length; lineIdx += 1) {
    const line = lines[lineIdx]
    const rest = lineIdx === first ? line.slice(start) : line
    const sep = lineIdx > first ? '\n' : ''
    const sepLen = sep ? 2 : 0
    const restLen = jsonInnerLength(rest)

    if (used + sepLen + restLen <= budget) {
      content += sep + rest
      used += sepLen + restLen
      continue
    }

    if (lineIdx > first) {
      nextOffset = lineIdx + 1
      break
    }

    const available = budget - used - sepLen
    let take = 0
    let cost = 0
    while (take < rest.length) {
      const code = rest.charCodeAt(take)
      const pair = isHighSurrogate(code) && take + 1 < rest.length && isLowSurrogate(rest.charCodeAt(take + 1))
      const step = pair ? 2 : 1
      const pieceLen = jsonInnerLength(rest.slice(take, take + step))
      if (take > 0 && cost + pieceLen > available) break
      cost += pieceLen
      take += step
    }
    content += sep + rest.slice(0, take)
    lineCut = true
    nextOffset = lineIdx + 1
    nextColumn = (lineIdx === first ? start : 0) + take + 1
    break
  }

  return {
    content,
    total_lines: lines.length,
    ...(nextOffset !== undefined ? { next_offset: nextOffset } : {}),
    ...(nextColumn !== undefined ? { next_column: nextColumn } : {}),
    ...(lineCut ? { line_cut: true } : {}),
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
export function createCliAdapter(options) {
  return createGrantedCli(options)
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
