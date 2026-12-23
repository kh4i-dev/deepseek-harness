// artifact-diff.js — BẰNG CHỨNG DIFF THẬT cho artifact (GATE 2, điều kiện 2).
//
// Điều kiện nghiệm thu: "task produce file thật + diff thật (Hub taskDiffs / git
// diff) — projection hiển thị evidence diff (không chỉ hash)".
//
// - Task B (DSH agent-loop): artifact là file trong workspace task — diff thật lấy
//   bằng `git diff --no-index -- /dev/null <file>` (đọc-thuần, KHÔNG cần repo,
//   KHÔNG đụng index workspace) qua child_process.execFile.
// - Task A (Hub orchestrator): diff do HUB sở hữu (A3/A4 — worktree + taskDiffs);
//   bridge chỉ ĐỌC `/v1/changes` (một nguồn, không tự chấm lại).
//
// Trung thực: git không có/không chạy được ⇒ trả { source: 'unavailable', reason }
// — KHÔNG tự bịa diff; hash+size vẫn giữ làm bằng chứng tồn tại.

import { execFile } from 'node:child_process'

const MAX_DIFF_CHARS = 4000

/**
 * Diff thật của 1 file (file mới — so với /dev/null). Không mutate workspace.
 * Trả { source, text, truncated, reason? }.
 */
export function gitDiffForFile(absPath, { maxChars = MAX_DIFF_CHARS } = {}) {
  return new Promise((resolve) => {
    execFile('git', ['diff', '--no-index', '--unified=3', '--', '/dev/null', absPath], {
      timeout: 10_000,
      windowsHide: true,
      maxBuffer: 4 * 1024 * 1024,
    }, (error, stdout) => {
      // git --no-index trả exit 1 khi CÓ khác biệt (không phải lỗi) — stdout vẫn là diff.
      const text = typeof stdout === 'string' ? stdout : ''
      if (!text.trim()) {
        resolve({ source: 'unavailable', text: null, truncated: false, reason: error ? `git error: ${String(error.message).slice(0, 120)}` : 'git returned no diff' })
        return
      }
      const truncated = text.length > maxChars
      resolve({ source: 'git diff --no-index', text: truncated ? text.slice(0, maxChars) : text, truncated })
    })
  })
}

/** Gói diff cho projection: cắt bớt + giữ nguồn. */
export function diffEvidence(result) {
  if (!result) return null
  return {
    source: result.source,
    text: result.text,
    truncated: result.truncated === true,
    reason: result.reason ?? null,
  }
}
