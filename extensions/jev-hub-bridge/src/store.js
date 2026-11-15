// store.js — PROJECTION RIENG cua plugin jev-hub-bridge (quyet dinh JEV-R-003 Q1).
//
// Nguon su that cua bridge state = 2 file trong home cua plugin:
//   - events.jsonl : append-only, moi dong {seq, at, type, goalId, taskId, payload}
//     — NGUON CANONICAL: state.json CHI la snapshot co the rebuild tu day.
//   - state.json   : snapshot hien tai (goals + tasks) — ghi ATOMIC (tmp + rename)
//
// KHONG ghi vao session log DSH (xem README §"Quyết định projection").
// eventSeq = seq don dieu tang — reconnect doc `since=<seq>`.
//
// RECOVERY (hardening GATE 1.5): state.json BI XOA/THIEU ⇒ rebuild TOAN BO tu
// events.jsonl qua foldEvents() (dedupe theo seq + sap xep lai + fold tung event).
// Cac truong chi-ton-tai-o-snapshot (lease, outPath/errPath log, instanceId,
// startedAt) LA RUNTIME-ONLY — mat di khong anh huong resume (documented trong
// test/projection-recovery.test.js).

import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'

export function sha256(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

/** Trang thai task tu suffix event `axio.task.<status>`; null neu khong phai. */
const STATUS_TYPES = ['running', 'interrupted', 'recovering', 'verifying', 'done', 'blocked', 'failed', 'cancelled']

/**
 * Fold một danh sách event (không cần thứ tự) thành state.
 * - event KHÔNG có seq hợp lệ hoặc dòng hỏng (crash giữa append) → bỏ.
 * - seq TRÙNG (duplicate) → chỉ áp dụng LẦN ĐẦU (exactly-once read).
 * - sắp xếp theo seq tăng trước khi fold (out-of-order an toàn).
 */
export function foldEvents(rawEvents) {
  const seen = new Set()
  const ordered = (Array.isArray(rawEvents) ? rawEvents : [])
    .filter((e) => e && typeof e === 'object' && Number.isFinite(e.seq))
    .filter((e) => { if (seen.has(e.seq)) return false; seen.add(e.seq); return true })
    .sort((a, b) => a.seq - b.seq)
  const state = { version: 1, instanceId: null, startedAt: null, goals: [], tasks: [], eventSeq: 0 }
  for (const e of ordered) applyEventToState(state, e)
  return state
}

/** Đọc events.jsonl (bỏ dòng hỏng) → mảng event. */
export function readEventsFile(eventsPath) {
  if (!fs.existsSync(eventsPath)) return []
  const out = []
  for (const line of fs.readFileSync(eventsPath, 'utf8').split('\n')) {
    const t = line.trim()
    if (!t.startsWith('{')) continue
    try { out.push(JSON.parse(t)) } catch { /* dòng hỏng giữa crash — bỏ */ }
  }
  return out
}

function applyEventToState(state, e) {
  const p = e.payload ?? {}
  const task = e.taskId ? state.tasks.find((t) => t.taskId === e.taskId) : null
  const goal = e.goalId ? state.goals.find((g) => g.goalId === e.goalId) : null
  switch (e.type) {
    case 'axio.goal.accepted': {
      if (!e.goalId || state.goals.some((g) => g.goalId === e.goalId)) break
      state.goals.push({ goalId: e.goalId, text: p.text ?? '', createdAt: e.at, verdict: null, verdictAt: null, tasks: [] })
      break
    }
    case 'axio.task.planned': {
      if (!p.taskId || state.tasks.some((t) => t.taskId === p.taskId)) break
      state.tasks.push({
        taskId: p.taskId, goalId: e.goalId ?? null, name: p.name ?? p.taskId, kind: p.kind ?? null,
        executor: p.executor ?? null, idempotencyKey: p.idempotencyKey ?? `axio:${e.goalId}:${p.name}`,
        title: p.title ?? p.name ?? p.taskId, spec: p.spec ?? {}, complexity: p.complexity ?? 'unknown',
        // GATE 2.1 (P2): dependencies đi vào planned event — rebuild từ events đầy đủ.
        dependencies: Array.isArray(p.dependencies) ? p.dependencies.map(String) : [],
        status: p.status ?? 'accepted', statusReason: p.statusReason ?? null, statusChangedAt: e.at,
        attempts: 0, maxAttempts: p.maxAttempts ?? 2, sideEffects: [],
        budget: { tokenBudget: p.tokenBudget ?? null, usedTokens: null, tokensUnknown: true },
        verify: { checks: p.verifyChecks ?? [], passed: null, ranAt: null, source: null },
        hub: null, dsh: null, lease: null, verdict: null,
      })
      if (goal && !goal.tasks.includes(p.taskId)) goal.tasks.push(p.taskId)
      break
    }
    case 'axio.route.decided': {
      if (task) task.routeDecision = { at: e.at, ruleId: p.ruleId ?? null, chosen: p.chosen ?? null, reason: p.reason ?? null, criteria: p.criteria ?? null }
      break
    }
    case 'axio.task.accepted': {
      if (task && p.executor) { task.executor = p.executor; task.kind = p.kind ?? task.kind }
      break
    }
    case 'axio.task.side_effect.planned': {
      if (!task || !p.writeId) break
      if (task.sideEffects.some((w) => w.writeId === p.writeId)) break
      const idx = Number(String(p.writeId).split(':w')[1]) - 1
      const write = Number.isInteger(idx) && task.spec?.writes?.[idx] ? task.spec.writes[idx] : null
      task.sideEffects.push({
        writeId: p.writeId, path: p.path ?? write?.path ?? null,
        content: write?.content ?? null, expectedSha256: p.sha256 ?? (write ? sha256(write.content) : null),
        acknowledgedAt: null, reconciledFrom: null,
      })
      break
    }
    case 'axio.task.dispatched': {
      if (!task) break
      task.attempts = Math.max(task.attempts, typeof p.attempt === 'number' ? p.attempt : 0)
      if (p.executor === 'dsh-agent-loop') {
        task.dsh = { ...(task.dsh ?? {}), pid: p.pid ?? task.dsh?.pid ?? null, spawnCount: (task.dsh?.spawnCount ?? 0) + 1, exitCode: task.dsh?.exitCode ?? null }
      } else if (p.executor === 'hub-orchestrator') {
        task.hub = { ...(task.hub ?? {}), hubTaskId: p.hubTaskId ?? task.hub?.hubTaskId ?? null, runId: p.runId ?? task.hub?.runId ?? null, admissionKey: task.idempotencyKey }
      }
      break
    }
    case 'axio.task.side_effect.acked': {
      const w = task?.sideEffects?.find((x) => x.writeId === p.writeId)
      if (w && !w.acknowledgedAt) w.acknowledgedAt = e.at
      break
    }
    case 'axio.task.reconciled': {
      const w = task?.sideEffects?.find((x) => x.writeId === p.writeId)
      if (w && p.state === 'written') { w.acknowledgedAt = w.acknowledgedAt ?? e.at; w.reconciledFrom = p.reconciledFrom ?? e.at }
      break
    }
    case 'axio.task.verify': {
      if (task) {
        task.verify = { checks: task.verify.checks, passed: p.passed ?? null, results: p.results ?? [], ranAt: e.at, source: p.source ?? null }
        if ('tokensUsed' in p && typeof p.tokensUsed === 'number') { task.budget.usedTokens = p.tokensUsed; task.budget.tokensUnknown = false }
        // GATE 2: verify evidence của Hub (verification/review) đi kèm event — fold lại.
        if (p.verification !== undefined || p.review !== undefined) {
          task.hub = { ...(task.hub ?? {}), verifyEvidence: { ...(task.hub?.verifyEvidence ?? {}), verification: p.verification ?? task.hub?.verifyEvidence?.verification ?? null, review: p.review ?? task.hub?.verifyEvidence?.review ?? null } }
        }
      }
      break
    }
    case 'axio.task.hub.subtasks': {
      // GATE 3.5 mục 9 (census): subtask nội bộ của run Hub (từ status Hub) —
      // fold để projection/replay giữ quan hệ bridge-task ↔ Hub-subtask.
      if (task) {
        task.hub = {
          ...(task.hub ?? {}),
          subtasks: {
            count: typeof p.count === 'number' ? p.count : null,
            nodes: Array.isArray(p.nodes) ? p.nodes : null,
            source: p.source ?? null,
            at: e.at,
          },
        }
      }
      break
    }
    case 'axio.task.permission.blocked': {
      // GATE 2 mục 7: ranh giới ghi chặn side effect TRƯỚC dispatch — fold đủ để
      // rebuild state.json sau crash không mất bằng chứng permission.
      if (task) {
        task.permission = {
          mode: p.mode ?? null, decision: p.decision ?? null, checked: p.checked ?? null,
          violations: p.violations ?? [], enforcedAt: e.at, sideEffectBlocked: p.sideEffectBlocked === true,
        }
      }
      break
    }
    case 'axio.task.isolation.blocked': {
      // GATE 2.1 P0: isolation fail-closed chặn spawn — fold để rebuild giữ bằng chứng.
      if (task) {
        task.isolation = {
          ok: false, code: p.code ?? null, message: p.message ?? null, detail: p.detail ?? {},
          enforcedAt: e.at, spawnBlocked: p.spawnBlocked === true, doNotDeleteRealHome: p.doNotDeleteRealHome === true,
        }
      }
      break
    }
    case 'axio.task.review': {
      // GATE 2.1 P1: review độc lập — fold lịch sử (REJECT → repair → APPROVED).
      if (task) {
        const history = [...(task.review?.history ?? []), { at: e.at, verdict: p.verdict ?? null, blockers: p.blockers ?? [] }]
        task.review = {
          reviewer: p.reviewer ?? task.review?.reviewer ?? null,
          verdict: p.verdict ?? task.review?.verdict ?? null,
          blockers: p.blockers ?? [],
          checks: p.checks ?? task.review?.checks ?? null,
          reviewedAt: e.at,
          repairs: typeof p.repairs === 'number' ? p.repairs : task.review?.repairs ?? 0,
          maxRepairs: typeof p.maxRepairs === 'number' ? p.maxRepairs : task.review?.maxRepairs ?? 1,
          history,
        }
      }
      break
    }
    case 'axio.task.repair': {
      // GATE 2.1 P1: repair có giới hạn sau REJECT — fold để rebuild giữ dấu vết.
      if (task) {
        task.repair = {
          lastCause: p.cause ?? null, repairs: typeof p.repairs === 'number' ? p.repairs : task.repair?.repairs ?? 0,
          maxRepairs: typeof p.maxRepairs === 'number' ? p.maxRepairs : task.repair?.maxRepairs ?? 1,
          nextAttempt: typeof p.nextAttempt === 'number' ? p.nextAttempt : task.repair?.nextAttempt ?? null,
          bounded: p.bounded === true, at: e.at,
        }
      }
      break
    }
    case 'axio.task.artifact.diff': {
      // GATE 2 điều kiện 2: diff evidence — fold theo file (1 file 1 event).
      if (task) {
        task.artifact = task.artifact ?? { source: null, files: [] }
        const files = Array.isArray(task.artifact.files) ? task.artifact.files : []
        const i = files.findIndex((f) => f.path === p.path)
        const entry = { path: p.path, sizeBytes: p.sizeBytes ?? null, diff: { source: p.diffSource ?? null, text: null, truncated: p.truncated === true } }
        if (i >= 0) files[i] = { ...files[i], ...entry }
        else files.push(entry)
        task.artifact.files = files
        if (p.diffSource && !task.artifact.source) task.artifact.source = p.diffSource
      }
      break
    }
    case 'axio.verdict.issued': {
      if (goal) { goal.verdict = p.verdict ?? goal.verdict; goal.verdictAt = e.at }
      break
    }
    default: {
      if (e.type?.startsWith('axio.task.')) {
        const to = e.type.slice('axio.task.'.length)
        if (STATUS_TYPES.includes(to) && task && task.status !== to) {
          task.status = to
          task.statusReason = p.reason ?? null
          task.statusChangedAt = e.at
          if (to === 'done' && task.verify?.passed === true) task.verdict = task.verdict ?? 'verified'
          if (to === 'blocked') task.verdict = task.verdict ?? 'blocked'
          if (to === 'failed') task.verdict = task.verdict ?? 'rejected'
        }
      }
    }
  }
  state.eventSeq = Math.max(state.eventSeq, e.seq)
}

export class BridgeStore {
  constructor(homeDir) {
    this.homeDir = homeDir
    this.eventsPath = path.join(homeDir, 'events.jsonl')
    this.statePath = path.join(homeDir, 'state.json')
    this.state = { version: 1, instanceId: null, startedAt: null, goals: [], tasks: [], eventSeq: 0 }
    this.listeners = new Set()
    this._writerId = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  }

  /**
   * Load state: canonical source là events.jsonl. state.json chỉ là snapshot cache.
   * Nếu CẢ HAI đều tồn tại → RECONCILE: so sánh seq, phát hiện conflict, rebuild từ events.
   * Fail-closed khi: state.json corrupt, hoặc seq conflict không tự giải quyết được.
   */
  load() {
    fs.mkdirSync(this.homeDir, { recursive: true })

    const hasState = fs.existsSync(this.statePath)
    const hasEvents = fs.existsSync(this.eventsPath)

    if (!hasState && !hasEvents) {
      this.state = { version: 1, instanceId: this._writerId, startedAt: new Date().toISOString(), goals: [], tasks: [], eventSeq: 0 }
      this.flush()
      return this.state
    }

    // Đọc events.jsonl (nguồn canonical) — luôn làm đầu tiên.
    const rawEvents = hasEvents ? readEventsFile(this.eventsPath) : []
    const foldedFromEvents = foldEvents(rawEvents)
    const eventsMaxSeq = foldedFromEvents.eventSeq ?? 0

    if (!hasState) {
      // Chỉ có events → rebuild và ghi snapshot mới.
      this.state = { ...foldedFromEvents, instanceId: this._writerId }
      this.flush()
      return this.state
    }

    // CẢ HAI CÓ → RECONCILE.
    let stateFromFile
    try {
      stateFromFile = JSON.parse(fs.readFileSync(this.statePath, 'utf8'))
    } catch (error) {
      // state.json corrupt → FAIL-CLOSED, KHÔNG tự rebuild (có thể gây mất data nếu events cũng hỏng).
      throw new Error(`bridge state.json corrupt (${String(error)}) — FAIL-CLOSED, cần kiểm tra thủ công events.jsonl`)
    }

    const stateMaxSeq = stateFromFile.eventSeq ?? 0
    const stateInstanceId = stateFromFile.instanceId ?? null

    // Conflict detection:
    if (stateMaxSeq > eventsMaxSeq) {
      // state.json có seq CAO HƠN events.jsonl → state có event chưa flush vào log (crash giữa append/flush).
      // Đây là WINDOW crash: event đã ghi state nhưng CHƯA kịp ghi events.jsonl.
      // Không thể tự phục hồi an toàn → FAIL-CLOSED, báo owner.
      throw new Error(
        `RECONCILE CONFLICT: state.json seq=${stateMaxSeq} > events.jsonl seq=${eventsMaxSeq}. ` +
        `Event có thể đã ghi state nhưng CHƯA append log. Cần audit thủ công — KHÔNG tự reconcile.`
      )
    }

    if (stateMaxSeq < eventsMaxSeq) {
      // events.jsonl có seq CAO HƠN state.json → state.json stale (chưa flush sau append cuối).
      // An toàn: rebuild từ events (nguồn canonical) và ghi đè state.json mới.
      this.log?.(`RECONCILE: events seq=${eventsMaxSeq} > state seq=${stateMaxSeq} — rebuild từ events.jsonl`)
      this.state = { ...foldedFromEvents, instanceId: this._writerId }
      this.flush()
      return this.state
    }

    // stateMaxSeq === eventsMaxSeq: kiểm tra instanceId ownership.
    if (stateInstanceId && stateInstanceId !== this._writerId) {
      // Writer khác đã ghi state.json. Có thể là process trước crash, hoặc writer song song.
      // Fail-closed: không cho ghi đè lẫn nhau.
      throw new Error(
        `RECONCILE CONFLICT: state.json instanceId=${stateInstanceId} ≠ current=${this._writerId}. ` +
        `Writer song song hoặc process cũ chưa cleanup. KHÔNG tự resolve.`
      )
    }

    // Seq khớp, instanceId khớp (hoặc state không có instanceId — legacy) → OK, dùng state.
    this.state = { ...stateFromFile, instanceId: this._writerId }
    return this.state
  }

  get eventSeq() {
    return this.state.eventSeq ?? 0
  }

  onEvent(fn) {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  /** Ghi 1 event + cap nhat state + flush state.json (atomic best-effort). */
  append(type, { goalId = null, taskId = null, payload = {} } = {}) {
    this.state.eventSeq = (this.state.eventSeq ?? 0) + 1
    const event = {
      seq: this.state.eventSeq,
      at: new Date().toISOString(),
      type,
      goalId,
      taskId,
      payload,
    }
    // Ghi event vào events.jsonl TRƯỚC — đây là canonical log.
    fs.appendFileSync(this.eventsPath, `${JSON.stringify(event)}\n`, 'utf8')
    // Cập nhật state trong bộ nhớ.
    for (const fn of this.listeners) {
      try { fn(event) } catch { /* listener loi khong duoc lam chet store */ }
    }
    // Flush state.json (atomic tmp→rename). Crash giữa append và flush ⇒ load() sẽ detect conflict
    // (stateMaxSeq < eventsMaxSeq) và rebuild từ events.jsonl — an toàn vì events là nguồn chuẩn.
    this.flush()
    return event
  }

  /** Optional logger for reconciliation messages. */
  set log(fn) {
    this._log = fn
  }

  /** Ghi state.json ATOMIC (ghi tmp rồi rename) — tránh file lưỡa khi crash giữa ghi. */
  flush() {
    const tmp = `${this.statePath}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), 'utf8')
    fs.renameSync(tmp, this.statePath)
  }

  upsertTask(task) {
    const i = this.state.tasks.findIndex((t) => t.taskId === task.taskId)
    if (i >= 0) this.state.tasks[i] = task
    else this.state.tasks.push(task)
    this.flush()
  }

  getTask(taskId) {
    return this.state.tasks.find((t) => t.taskId === taskId) ?? null
  }

  upsertGoal(goal) {
    const i = this.state.goals.findIndex((g) => g.goalId === goal.goalId)
    if (i >= 0) this.state.goals[i] = goal
    else this.state.goals.push(goal)
    this.flush()
  }

  getGoal(goalId) {
    return this.state.goals.find((g) => g.goalId === goalId) ?? null
  }

  /** Events từ seq+1 (reconnect). */
  eventsSince(sinceSeq, limit = 500) {
    if (!fs.existsSync(this.eventsPath)) return []
    const out = []
    const lines = fs.readFileSync(this.eventsPath, 'utf8').split('\n').filter(Boolean)
    for (const line of lines) {
      try {
        const e = JSON.parse(line)
        if (e.seq > sinceSeq) out.push(e)
        if (out.length >= limit) break
      } catch { /* dong rac bo qua */ }
    }
    return out
  }
}

/**
 * Kiểm side-effect trên đĩa — nguồn kiểm "write có xảy ra hay chưa" (Q3).
 * Không chứng minh được ⇒ trả { state: 'ambiguous' } → fail-closed.
 */
export function inspectWrite(write, workRoot) {
  const full = path.isAbsolute(write.path) ? write.path : path.join(workRoot, write.path)
  if (!fs.existsSync(full)) return { state: 'absent', full }
  let text
  try { text = fs.readFileSync(full, 'utf8') } catch (error) {
    return { state: 'ambiguous', full, reason: `doc file loi: ${String(error)}` }
  }
  const hash = sha256(text)
  if (write.expectedSha256 && hash !== write.expectedSha256) {
    return { state: 'ambiguous', full, reason: `sha256 khong khop (expect ${write.expectedSha256.slice(0, 12)}, disk ${hash.slice(0, 12)})` }
  }
  return { state: 'written', full, hash }
}
