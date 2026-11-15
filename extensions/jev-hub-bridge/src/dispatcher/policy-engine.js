// policy-engine.js — Policy Engine của Universal Tool Dispatcher (directive §4-A).
//
// Vị trí trong pipeline: Model → tool_calls → Schema Validator → [POLICY ENGINE] → Executor Adapter.
//
// NGUYÊN TẮC (directive): dùng policy.js HIỆN CÓ (workspace + RUN_SCRATCH allow,
// ngoài ⇒ ask/deny; long-path 8.3 safe) — KHÔNG viết ranh giới thứ hai. Model
// KHÔNG TỰ CẤP QUYỀN cho chính nó: quyết định allow CHỈ đến từ (a) policy đánh
// giá path/command nằm trong ranh giới, và (b) permissionChannel do CALLER cấu
// hình (policy owner) — output của model chỉ là YÊU CẦU, không phải quyền.
//
// Hành vi:
//   - tool ghi (fs_write / cli_run) :
//       path TRONG ranh giới  ⇒ 'allow' (hoặc 'ask' khi writeApproval='ask' — luồng
//                                T11: xin → duyệt qua channel → allow → execute)
//       path NGOÀI ranh giới  ⇒ theo mode: 'deny' (T12: deny thuần) | 'ask' (channel
//                                duyệt; KHÔNG có channel ⇒ fail-closed deny)
//   - tool đọc (fs_read/fs_list) : ngoài ranh giới ⇒ deny (không mở ask cho đọc —
//       trung thực với policy.js hiện có vốn chỉ định nghĩa ranh giới GHI; ghi rõ).
//   - tool native : 'allow' (function thuần nội bộ, không side effect bên ngoài —
//       chạy trong process, không I/O ngoài tham số).
//   - tool stub (mcp/acp/browser/gui/remote): 'allow' đi tiếp pipeline (adapter stub
//       trả NOT_IMPLEMENTED — policy không chặn vì không có side effect thật).
//
// Mức tin cậy: pure + unit test; kết luận runtime đến từ test/live evidence.

import path from 'node:path'
import { checkWritePath } from '../policy.js'

const WRITE_TOOLS = new Set(['fs_write', 'cli_run'])
const READ_TOOLS = new Set(['fs_read', 'fs_list'])

/**
 * @param {object} opts
 * @param {{mode:'deny'|'ask', roots:Array<{kind:string,root:string}>}} opts.policy — resolvePolicyConfig() hiện có.
 * @param {string} opts.workspaceDir — root join path tương đối.
 * @param {'allow'|'ask'} [opts.writeApproval='allow'] — luồng duyệt write TRONG ranh giới:
 *   'ask' ⇒ mọi write tool-call trả 'ask' và CHỈ execute khi channel cho phép (T11).
 * @param {null|(ctx: {toolName:string, args:object, inBoundary:boolean, policyEvidence:object}) => Promise<{decision:'allow'|'deny', by:string, reason:string}>} [opts.permissionChannel]
 */
export function createDispatcherPolicy({ policy, workspaceDir, writeApproval = 'allow', permissionChannel = null }) {
  return {
    id: 'dispatcher-policy-v1',
    mode: policy.mode,
    writeApproval,
    hasChannel: typeof permissionChannel === 'function',
    /**
     * Đánh giá MỘT tool_call. KHÔNG thực thi gì — chỉ quyết.
     * @returns {Promise<{decision:'allow'|'deny'|'ask', rule:string, reason:string, inBoundary:boolean|null, channel:null|{decision:string, by:string, reason:string}}>}
     */
    async evaluate(toolName, args) {
      // native + stub: không side effect ngoài ranh giới — allow đi tiếp.
      if (!WRITE_TOOLS.has(toolName) && !READ_TOOLS.has(toolName)) {
        return { decision: 'allow', rule: 'allow:native-or-stub', reason: 'tool nội bộ thuần hoặc adapter stub (không side effect đĩa/process)', inBoundary: null, channel: null }
      }

      const rawPath = String(args.file_path ?? args.path ?? args.cwd ?? '')
      const abs = path.isAbsolute(rawPath) ? path.resolve(rawPath) : path.resolve(workspaceDir, rawPath)
      const verdict = checkWritePath(abs, policy) // MỘT nguồn: policy.js hiện có (workspace + run-scratch)
      const inBoundary = verdict.decision === 'allow'

      if (READ_TOOLS.has(toolName)) {
        if (inBoundary) return { decision: 'allow', rule: verdict.rule, reason: `đọc trong ranh giới (${verdict.reason})`, inBoundary: true, channel: null }
        return { decision: 'deny', rule: 'read-outside-boundary', reason: 'đọc ngoài ranh giới (workspace + run-scratch) — deny (không mở kênh ask cho đọc)', inBoundary: false, channel: null }
      }

      // WRITE (fs_write | cli_run):
      if (inBoundary && writeApproval !== 'ask') {
        return { decision: 'allow', rule: verdict.rule, reason: `ghi trong ranh giới — ${verdict.reason}`, inBoundary: true, channel: null }
      }
      // Cần duyệt: writeApproval='ask' (trong ranh giới) HOẶC ngoài ranh giới với mode 'ask'.
      if (policy.mode === 'deny' && !inBoundary) {
        return { decision: 'deny', rule: verdict.rule, reason: `ghi NGOÀI ranh giới — policy deny chặn trước khi execute (T12): ${verdict.reason}`, inBoundary: false, channel: null }
      }
      if (typeof permissionChannel !== 'function') {
        return {
          decision: 'deny', rule: 'ask-no-channel', reason: 'cần phê duyệt nhưng KHÔNG có permissionChannel — fail-closed (model không tự cấp quyền)', inBoundary, channel: null,
        }
      }
      const channel = await permissionChannel({ toolName, args, inBoundary, policyEvidence: { rule: verdict.rule, reason: verdict.reason, abs } })
      if (channel?.decision === 'allow') {
        return {
          decision: 'allow', rule: inBoundary ? 'approved-in-boundary' : 'approved-by-channel', reason: 'permissionChannel cho phép (quyền đến từ policy owner, KHÔNG từ model)', inBoundary,
          channel: { decision: 'allow', by: channel.by ?? 'channel', reason: channel.reason ?? null },
        }
      }
      return {
        decision: 'deny', rule: 'denied-by-channel', reason: `permissionChannel từ chối: ${channel?.reason ?? 'không rõ lý do'}`, inBoundary,
        channel: { decision: 'deny', by: channel?.by ?? 'channel', reason: channel?.reason ?? null },
      }
    },
  }
}
