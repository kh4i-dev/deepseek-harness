// journal-events.mjs — fixture dữ liệu nguồn canonical cho acceptance.
//
// Chỉ là DỮ LIỆU vào (event JSONL của bridge, receipt JSON). Không chứa logic sản
// phẩm và không thay thế backend: mọi khẳng định vẫn phải đi qua API thật.

/**
 * Một goal + ba task đủ trạng thái để board có dữ liệu phân biệt được.
 * Sequence tăng đúng 1 và mỗi dòng kết thúc bằng '\n' — đúng định dạng canonical.
 * @param {{ goalId?: string }} [options]
 * @returns {object[]} Event đã sẵn sàng ghi thành JSONL.
 */
export function goalAdmittedEvent({ goalId = 'goal-acceptance-1' } = {}) {
  const at = '2026-11-15T10:00:00.000Z'
  const tasks = [
    { taskId: 'task-acceptance-running', goalId, name: 'running-task', title: 'Chạy acceptance trên app thật', kind: 'code', executor: 'dsh-agent-loop', status: 'running', idempotencyKey: `${goalId}:running-task` },
    { taskId: 'task-acceptance-queued', goalId, name: 'queued-task', title: 'Chờ writer thứ hai', kind: 'code', executor: 'dsh-agent-loop', status: 'accepted', idempotencyKey: `${goalId}:queued-task` },
    { taskId: 'task-acceptance-done', goalId, name: 'done-task', title: 'Đã xong phần đọc', kind: 'review', executor: 'hub-orchestrator', status: 'done', idempotencyKey: `${goalId}:done-task` },
  ]
  return [
    { seq: 1, at, type: 'axio.goal.admitted', goalId, payload: { goal: { goalId, text: 'goal acceptance', createdAt: at, verdict: null, verdictAt: null, tasks: tasks.map(task => task.taskId) }, tasks } },
    { seq: 2, at, type: 'axio.task.dispatched', goalId, taskId: 'task-acceptance-running', payload: { at } },
  ]
}

/** Hai receipt hợp lệ, một receipt JSON hỏng, và hai tên file phải bị reader bỏ qua. */
export function receiptFixtures() {
  return {
    'probe-one.json': JSON.stringify({ probe: 'probe-one', ok: true, checks: 3 }, null, 2),
    'probe-two.json': JSON.stringify({ probe: 'probe-two', ok: true, checks: 1 }, null, 2),
    'broken.json': '{"probe":"broken","ok":tru',
    'IGNORED-UPPER.json': JSON.stringify({ probe: 'ignored', ok: true }),
    'notes.txt': 'không phải receipt',
  }
}

/** Tên các receipt mà reader PHẢI trả về (khớp /^[a-z0-9-]+\.json$/ và parse được). */
export const VALID_RECEIPT_NAMES = ['probe-one.json', 'probe-two.json']

/**
 * Các biến thể journal cho case fail-closed: mỗi biến thể là một file JSONL.
 * `expect: 'valid'` ⇒ registry phải đọc được; ngược lại phải null + lỗi khớp pattern.
 * @returns {Array<{ name: string, file: string, text: string, expect: 'valid'|'invalid', errorPattern: RegExp }>}
 */
export function journalVariants() {
  const valid = goalAdmittedEvent()
  const lines = valid.map(event => JSON.stringify(event))
  return [
    { name: 'valid', file: 'events-valid', text: `${lines.join('\n')}\n`, expect: 'valid', errorPattern: /.*/ },
    { name: 'incomplete-append', file: 'events-incomplete', text: lines.join('\n'), expect: 'invalid', errorPattern: /incomplete/i },
    { name: 'sequence-gap', file: 'events-gap', text: `${[lines[0], JSON.stringify({ ...valid[1], seq: 3 })].join('\n')}\n`, expect: 'invalid', errorPattern: /ambiguous/i },
    { name: 'duplicate-sequence', file: 'events-duplicate', text: `${[lines[0], lines[0]].join('\n')}\n`, expect: 'invalid', errorPattern: /ambiguous/i },
    { name: 'invalid-json', file: 'events-broken', text: '{broken}\n', expect: 'invalid', errorPattern: /json|token|property/i },
  ]
}
