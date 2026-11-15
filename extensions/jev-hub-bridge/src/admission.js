// admission.js — VALIDATE ADMISSION của goal TRƯỚC mọi event/spawn (P1-01/P1-05).
//
// Vì sao có file này (audit độc lập 15/11, `audit/independent-2026-11-15-161205`):
//   - P1-05: hai part TRÙNG `name` ⇒ taskId trùng ⇒ engine dispatch CẢ HAI (2 spawn)
//     nhưng store upsert theo taskId ⇒ state chỉ giữ 1 task. Một side effect chạy
//     mà KHÔNG được state tracking — phá exactly-once.
//   - P1-01: `dependsOn` chỉ là dữ liệu HIỂN THỊ; dispatch bỏ qua prerequisite;
//     dependency trỏ tên không tồn tại cũng được chấp nhận.
//
// Nguyên tắc: admission là ranh giới tin cậy — dữ liệu ở đây đến từ HTTP/model
// JSON, nên PHẢI validate (không tin TypeScript). Fail ⇒ `AdmissionError` có cấu
// trúc, KHÔNG ghi event, KHÔNG tạo task, KHÔNG spawn (không partial admission).

/** Lỗi admission có cấu trúc — caller (HTTP) map `code` sang status, không đoán. */
export class AdmissionError extends Error {
  /**
   * @param {string} code — mã máy đọc được (vd `duplicate-task-name`).
   * @param {string} message — thông báo cho người đọc.
   * @param {object} [issues] — chi tiết từng vi phạm (path + lý do).
   */
  constructor(code, message, issues = []) {
    super(message)
    this.name = 'AdmissionError'
    this.code = code
    this.issues = issues
    this.admissionRejected = true
  }
}

/** Tên task hợp lệ: định danh được, không rỗng, không ký tự điều khiển. */
const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/

/**
 * Tên unique trong MỘT goal: taskId = `axio-<goalId>-<name>`.
 * @param {Array<object>} parts
 * @returns {string[]} tên bị trùng (đã sort, unique)
 */
export function findDuplicateNames(parts) {
  const seen = new Set()
  const dup = new Set()
  for (const p of parts) {
    const name = String(p?.name ?? '')
    if (seen.has(name)) dup.add(name)
    seen.add(name)
  }
  return [...dup].sort()
}

/**
 * Kiểm tra DAG của các part: mọi `dependsOn` phải trỏ tới part CÓ THẬT trong cùng
 * goal (resolve theo `name`), không tự trỏ chính mình, và không có chu trình.
 * @param {Array<object>} parts
 * @returns {{unknown: Array<{name: string, dependsOn: string}>, selfDeps: string[], cycles: string[][]}}
 */
export function checkDependencyGraph(parts) {
  const names = new Set(parts.map((p) => String(p?.name ?? '')))
  const unknown = []
  const selfDeps = []
  for (const p of parts) {
    const name = String(p?.name ?? '')
    for (const raw of Array.isArray(p?.dependsOn) ? p.dependsOn : []) {
      const dep = String(raw)
      if (!names.has(dep)) unknown.push({ name, dependsOn: dep })
      else if (dep === name) selfDeps.push(name)
    }
  }
  return { unknown, selfDeps, cycles: findCycles(parts) }
}

/**
 * Chu trình trong DAG (DFS ba màu). Chỉ trả chu trình ĐẦU TIÊN của mỗi thành phần
 * liên thông — đủ để báo lỗi, không cần liệt kê mọi chu trình.
 * @param {Array<object>} parts
 * @returns {string[][]} mỗi phần tử là một đường chu trình (tên các part)
 */
export function findCycles(parts) {
  const graph = new Map()
  for (const p of parts) {
    const name = String(p?.name ?? '')
    const deps = (Array.isArray(p?.dependsOn) ? p.dependsOn : []).map(String).filter((d) => d !== name)
    graph.set(name, deps)
  }
  const WHITE = 0
  const GRAY = 1
  const BLACK = 2
  const color = new Map([...graph.keys()].map((n) => [n, WHITE]))
  const stack = []
  const cycles = []
  const visit = (node) => {
    color.set(node, GRAY)
    stack.push(node)
    for (const dep of graph.get(node) ?? []) {
      if (!graph.has(dep)) continue // unknown xử lý riêng — không tính là chu trình
      const c = color.get(dep)
      if (c === GRAY) {
        cycles.push([...stack.slice(stack.indexOf(dep)), dep])
      } else if (c === WHITE) {
        visit(dep)
      }
    }
    stack.pop()
    color.set(node, BLACK)
  }
  for (const node of graph.keys()) {
    if (color.get(node) === WHITE) visit(node)
  }
  return cycles
}

/**
 * Validate TOÀN BỘ admission của một goal. Throw `AdmissionError` ở vi phạm ĐẦU
 * TIÊN theo thứ tự ưu tiên (identity → cấu trúc → DAG) để thông báo ổn định.
 *
 * @param {object} goal — `{ goalId, text?, parts }`.
 * @returns {{parts: Array<object>}} parts đã chuẩn hoá (name String, dependsOn String[]).
 * @throws {AdmissionError} mã: `parts-invalid`, `duplicate-task-name`, `task-name-invalid`,
 *   `dependency-unknown`, `dependency-self`, `dependency-cycle`.
 */
export function validateGoalAdmission(goal) {
  const rawParts = goal?.parts
  if (!Array.isArray(rawParts) || rawParts.length === 0) {
    throw new AdmissionError('parts-invalid', 'goal.parts phải là mảng KHÔNG rỗng')
  }
  const parts = rawParts.map((p) => ({
    ...p,
    name: String(p?.name ?? ''),
    dependsOn: (Array.isArray(p?.dependsOn) ? p.dependsOn : []).map(String),
  }))

  const badNames = parts.filter((p) => !NAME_RE.test(p.name)).map((p) => (p.name === '' ? '(rỗng)' : p.name))
  if (badNames.length > 0) {
    throw new AdmissionError(
      'task-name-invalid',
      `task name không hợp lệ (chỉ [A-Za-z0-9._-], bắt đầu bằng chữ/số, ≤64 ký tự): ${badNames.join(', ')}`,
      badNames.map((n) => ({ path: `parts[${n}].name`, reason: 'invalid-name' })),
    )
  }

  // P1-05: taskId = `axio-<goalId>-<name>` ⇒ trùng name = trùng identity = 1 state
  // slot cho 2 side effect. Chặn TRƯỚC khi ghi bất kỳ event nào.
  const duplicates = findDuplicateNames(parts)
  if (duplicates.length > 0) {
    throw new AdmissionError(
      'duplicate-task-name',
      `task name TRÙNG trong cùng goal (mỗi name phải unique vì taskId suy từ name): ${duplicates.join(', ')}`,
      duplicates.map((n) => ({ path: `parts[${n}].name`, reason: 'duplicate' })),
    )
  }

  const { unknown, selfDeps, cycles } = checkDependencyGraph(parts)
  if (unknown.length > 0) {
    throw new AdmissionError(
      'dependency-unknown',
      `dependsOn trỏ tới task KHÔNG tồn tại trong goal: ${unknown.map((u) => `${u.name}→${u.dependsOn}`).join(', ')}`,
      unknown.map((u) => ({ path: `parts[${u.name}].dependsOn`, reason: `unknown:${u.dependsOn}` })),
    )
  }
  if (selfDeps.length > 0) {
    throw new AdmissionError(
      'dependency-self',
      `task tự phụ thuộc chính nó: ${selfDeps.join(', ')}`,
      selfDeps.map((n) => ({ path: `parts[${n}].dependsOn`, reason: 'self' })),
    )
  }
  if (cycles.length > 0) {
    throw new AdmissionError(
      'dependency-cycle',
      `chu trình dependency: ${cycles.map((c) => c.join(' → ')).join(' | ')}`,
      cycles.map((c) => ({ path: 'parts.dependsOn', reason: `cycle:${c.join('>')}` })),
    )
  }
  return { parts }
}

/**
 * Task nào ĐƯỢC PHÉP dispatch ngay (P1-01): mọi dependency đã ở trạng thái kết
 * thúc TỐT (`done`). Dependency `failed`/`blocked`/`cancelled` ⇒ KHÔNG bao giờ
 * dispatch (caller chuyển task sang blocked — fail-closed, không chạy mù).
 *
 * @param {object} task — task của bridge (có `dependencies` + `status`).
 * @param {(name: string) => object|null} lookupByName — tra task theo `name` trong cùng goal.
 * @returns {{ready: boolean, reason: string|null, pending: string[], failed: string[]}}
 */
export function dependencyGate(task, lookupByName) {
  const deps = Array.isArray(task?.dependencies) ? task.dependencies : []
  if (deps.length === 0) return { ready: true, reason: null, pending: [], failed: [] }
  const pending = []
  const failed = []
  for (const dep of deps) {
    const t = lookupByName(dep)
    if (!t) {
      // Admission đã chặn unknown dependency; tới đây nghĩa là state thiếu ⇒ fail-closed.
      failed.push(dep)
      continue
    }
    if (t.status === 'done') continue
    if (t.status === 'failed' || t.status === 'blocked' || t.status === 'cancelled') failed.push(dep)
    else pending.push(dep)
  }
  if (failed.length > 0) return { ready: false, reason: `dependency không thành công: ${failed.join(', ')}`, pending, failed }
  if (pending.length > 0) return { ready: false, reason: `chờ dependency: ${pending.join(', ')}`, pending, failed }
  return { ready: true, reason: null, pending: [], failed: [] }
}
