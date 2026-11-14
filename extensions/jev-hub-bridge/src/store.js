// store.js — PROJECTION RIENG cua plugin jev-hub-bridge (quyet dinh JEV-R-003 Q1).
//
// Nguon su that cua bridge state = 2 file trong home cua plugin:
//   - events.jsonl : append-only, moi dong {seq, at, type, goalId, taskId, payload}
//   - state.json   : snapshot hien tai (goals + tasks) — ghi ATOMIC (tmp + rename)
//
// KHONG ghi vao session log DSH (xem README §"Quyết định projection").
// eventSeq = seq don dieu tang — reconnect doc `since=<seq>`.

import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'

export function sha256(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

export class BridgeStore {
  constructor(homeDir) {
    this.homeDir = homeDir
    this.eventsPath = path.join(homeDir, 'events.jsonl')
    this.statePath = path.join(homeDir, 'state.json')
    this.state = { version: 1, instanceId: null, startedAt: null, goals: [], tasks: [], eventSeq: 0 }
    this.listeners = new Set()
  }

  load() {
    fs.mkdirSync(this.homeDir, { recursive: true })
    if (fs.existsSync(this.statePath)) {
      try {
        this.state = JSON.parse(fs.readFileSync(this.statePath, 'utf8'))
      } catch (error) {
        // state hong = fail-closed: khong im lang tao trang thai moi lam mat bang chung.
        throw new Error(`bridge state.json doc khong duoc (${String(error)}) — FAIL-CLOSED, yêu cầu kiểm tra thủ công`)
      }
    }
    return this.state
  }

  get eventSeq() {
    return this.state.eventSeq ?? 0
  }

  onEvent(fn) {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  /** Ghi 1 event + cap nhat state + flush state.json (atomic). */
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
    fs.appendFileSync(this.eventsPath, `${JSON.stringify(event)}\n`, 'utf8')
    for (const fn of this.listeners) {
      try { fn(event) } catch { /* listener loi khong duoc lam chet store */ }
    }
    this.flush()
    return event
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
