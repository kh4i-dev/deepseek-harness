// store.js — PROJECTION RIENG cua plugin axioren-orchestrator (quyet dinh JEV-R-003 Q1).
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

import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { requestSidecar } from './sidecar-client.js'

export function sha256(data) {
  return Buffer.isBuffer(data) || ArrayBuffer.isView(data)
    ? createHash('sha256').update(data).digest('hex')
    : createHash('sha256').update(data, 'utf8').digest('hex')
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
  const seen = new Map()
  const ordered = (Array.isArray(rawEvents) ? rawEvents : [])
    .filter((e) => e && typeof e === 'object' && Number.isFinite(e.seq))
    .filter((e) => { const value = JSON.stringify(e); if (seen.has(e.seq)) { if (seen.get(e.seq) !== value) throw journalError(`conflicting event sequence ${e.seq}`); return false }; seen.set(e.seq, value); return true })
    .sort((a, b) => a.seq - b.seq)
  const state = { version: 1, instanceId: null, startedAt: null, goals: [], tasks: [], discussions: [], eventSeq: 0 }
  for (const e of ordered) applyEventToState(state, e)
  return state
}

/** Read canonical events; malformed records, gaps or conflicting sequences block recovery. */
/**
 * Đọc canonical event log. Fail-closed (A10): JSON hỏng ở GIỮA file, field lệch,
 * seq trùng với nội dung khác, hoặc gap seq ⇒ throw event-log-invalid — không
 * bao giờ tự tạo state trắng che lỗi. Ngoại lệ duy nhất: TORN TAIL — dòng cuối
 * hỏng do crash giữa write và fsync của một lần append (mọi dòng trước hợp lệ)
 * được coi là "event chưa commit" và bị bỏ, kèm callback onTornTail để caller
 * ghi diagnostic; append() sẽ truncate phần dở trước khi ghi event mới.
 */
export function readEventsFile(eventsPath, options = {}) {
  return readJournal(eventsPath, options).events
}

/** `readEventsFile` plus the committed lines and whether the file must be rewritten before the next append. */
function readJournal(eventsPath, { onTornTail } = {}) {
  if (!fs.existsSync(eventsPath)) return { events: [], lines: [], unterminated: false }
  const raw = fs.readFileSync(eventsPath, 'utf8')
  let unterminated = raw.length > 0 && !raw.endsWith('\n')
  const lines = raw.split('\n').filter(line => line.trim() !== '')
  if (lines.length > 0) {
    let tailValid = true
    try { JSON.parse(lines[lines.length - 1]) } catch { tailValid = false }
    if (!tailValid) {
      const dropped = lines.pop()
      unterminated = true
      onTornTail?.({ droppedChars: dropped.length, at: new Date().toISOString() })
    }
  }
  const out = [], seen = new Map()
  for (const line of lines) {
    let event
    try { event = JSON.parse(line) } catch (cause) { throw journalError('invalid JSON in canonical event log', cause) }
    if (!Number.isSafeInteger(event?.seq) || event.seq < 1 || typeof event.type !== 'string') throw journalError('invalid event fields')
    if (seen.has(event.seq)) {
      if (seen.get(event.seq) !== line) throw journalError(`conflicting event sequence ${event.seq}`)
      continue
    }
    if (event.seq !== out.length + 1) throw journalError(`noncontiguous event sequence ${event.seq}`)
    seen.set(event.seq, line); out.push(event)
  }
  return { events: out, lines: [...seen.values()], unterminated }
}

function journalError(message, cause) {
  const error = new Error(message, { cause }); error.code = 'event-log-invalid'; return error
}

function applyEventToState(state, e) {
  const p = e.payload ?? {}
  const task = e.taskId ? state.tasks.find((t) => t.taskId === e.taskId) : null
  const goal = e.goalId ? state.goals.find((g) => g.goalId === e.goalId) : null
  switch (e.type) {
    // R4 Decision Gate: resolution hợp lệ (first-resolution-wins) trả task về
    // 'accepted' — rebuild từ events tái lập đúng trạng thái sau resolution.
    case 'team/gate': {
      if (e.payload?.status === 'open' && task) {
        task.gate = { gateId: e.payload.gateId, type: e.payload.type, paths: structuredClone(e.payload.paths ?? []), status: 'open', openedAt: e.at ?? null }
      }
      if (e.payload?.status === 'resolved' && task) {
        task.status = 'accepted'
        task.statusReason = `gate resolved: ${e.payload.resolution ?? ''}`
        if (task.gate) { task.gate.status = 'resolved'; task.gate.resolution = e.payload.resolution ?? '' }
      }
      break
    }
    // R4b: replanned hợp đồng side-effect theo gate resolution — rebuild tái
    // lập expectedSha256 mới; replay/resume tái dựng nguyên vẹn quyết định.
    case 'axio.task.side_effect.replanned': {
      if (task && Array.isArray(task.sideEffects)) {
        const effect = task.sideEffects.find((s) => s.path === e.payload?.path)
        if (effect && effect.expectedSha256 === e.payload?.supersedesPlannedSha) {
          effect.expectedSha256 = e.payload.newPlannedSha
          effect.reconcileState = 'replanned'
          effect.replannedFrom = e.payload.gateId ?? null
          // The reviewer checks these against the replanned event, so a rebuilt task needs them too.
          effect.replannedDispatchId = e.payload.dispatchId ?? null
          effect.replannedSupersedesSha = e.payload.supersedesPlannedSha
          effect.replannedNewSha = e.payload.newPlannedSha
          task.replannedEvents = [...(task.replannedEvents ?? []), structuredClone(e.payload)]
          // R4c: đồng bộ hợp đồng ghi (spec.writes.content) theo mergedContent —
          // replay từ log tái lập đúng spec.writes mà admission đã chốt.
          if (typeof e.payload?.mergedContent === 'string' && task.spec) {
            const sw = (task.spec.writes ?? []).find((x) => x.path === e.payload.path)
            if (sw) sw.content = e.payload.mergedContent
          }
        }
      }
      break
    }
    case 'axio.goal.admitted': {
      if (!p.goal || !Array.isArray(p.tasks)) throw journalError('incomplete goal admission')
      if (!state.goals.some(g => g.goalId === e.goalId)) {
        state.goals.push(structuredClone(p.goal))
        state.tasks.push(...structuredClone(p.tasks))
      }
      break
    }
    case 'axio.goal.accepted': {
      if (!e.goalId || state.goals.some((g) => g.goalId === e.goalId)) break
      state.goals.push({
        goalId: e.goalId,
        text: p.text ?? '',
        createdAt: e.at,
        verdict: null,
        verdictAt: null,
        tasks: [],
        ...(p.projectDir ? { projectDir: p.projectDir } : {}),
        ...(p.sessionId ? { sessionId: p.sessionId } : {}),
        ...(p.plannerModel ? { plannerModel: p.plannerModel } : {}),
      })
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
    case 'axio.workspace.quarantined': { state.workspaceQuarantined = true; break }
    case 'axio.task.workspace.before': {
      if (task) task.workspaceBefore = p
      break
    }
    case 'axio.task.workspace.review': {
      if (task) { task.artifact ??= { files: [] }; task.artifact.workspace = p }
      break
    }
    case 'axio.task.spawn.intent': {
      if (task) { task.spawnIntent = p; task.attempts = Math.max(task.attempts, p.attempt ?? 0) }
      break
    }
    // G1.4 A2: canonical worker.* lifecycle events fold into the same task view
    // model the Board/Inspector already render (dsh.workerId/attemptId/exitCode).
    case 'worker.running': {
      if (task) {
        task.dsh = {
          ...(task.dsh ?? {}),
          workerId: p.workerId ?? task.dsh?.workerId ?? null,
          attemptId: p.attemptId ?? task.dsh?.attemptId ?? null,
          pid: p.pid ?? task.dsh?.pid ?? null,
          workerState: 'running',
        }
      }
      break
    }
    case 'worker.stopping': {
      if (task) { task.dsh = { ...(task.dsh ?? {}), workerState: 'stopping' } }
      break
    }
    case 'worker.exited': {
      if (task) {
        task.dsh = { ...(task.dsh ?? {}), workerState: 'exited', exitCode: p.exitCode ?? task.dsh?.exitCode ?? null, workerId: p.workerId ?? task.dsh?.workerId ?? null, attemptId: p.attemptId ?? task.dsh?.attemptId ?? null }
      }
      break
    }
    // G2 Phase D1.3: structured-stdio I/O faults fold into per-task counters the
    // Inspector renders. Only journaled metadata (counts, codes) — never bytes.
    case 'worker.frame.invalid':
    case 'worker.output.overflow':
    case 'worker.io.timeout':
    case 'worker.io.eof':
    case 'worker.protocol.error':
    case 'worker.io.stats': {
      if (task) {
        const io = task.dsh?.io ?? { invalidFrames: 0, droppedFrames: 0, droppedBytes: 0, timeouts: 0, eofs: 0, bytesRead: 0, bytesWritten: 0, framesReceived: 0, degraded: false, lastType: null, lastAt: null }
        if (e.type === 'worker.frame.invalid' || e.type === 'worker.protocol.error') io.invalidFrames += 1
        if (e.type === 'worker.output.overflow') {
          io.droppedFrames += Number(p.detail?.droppedFrames ?? 0)
          io.droppedBytes += Number(p.detail?.droppedBytes ?? 0)
        }
        if (e.type === 'worker.io.timeout') io.timeouts += 1
        if (e.type === 'worker.io.eof') io.eofs += 1
        if (e.type === 'worker.io.stats') {
          // Terminal summary: authoritative totals for this attempt.
          io.bytesRead = Number(p.detail?.bytesRead ?? 0)
          io.bytesWritten = Number(p.detail?.bytesWritten ?? 0)
          io.framesReceived = Number(p.detail?.framesReceived ?? 0)
          io.droppedFrames = Math.max(io.droppedFrames, Number(p.detail?.droppedFrames ?? 0))
          io.droppedBytes = Math.max(io.droppedBytes, Number(p.detail?.droppedBytes ?? 0))
        }
        io.degraded = io.invalidFrames > 0 || io.droppedFrames > 0 || io.droppedBytes > 0 || io.timeouts > 0
        io.lastType = e.type
        io.lastAt = e.at
        task.dsh = { ...(task.dsh ?? {}), io }
      }
      break
    }
    case 'axio.task.worker.exit': {
      if (task) {
        task.dsh ??= {}
        task.dsh.exitCode = p.code
        task.workerExited = true
        // G1.3: native session evidence của phiên DSH — rebuild giữ được sessionId
        // + final summary từ canonical journal (không chỉ snapshot runtime).
        if (p.sessionId || p.finalText || p.reason) {
          task.dsh.final = { sessionId: p.sessionId ?? null, finalText: p.finalText ?? null, reason: p.reason ?? null, toolCalls: p.toolCalls ?? null, lines: null }
        }
      }
      break
    }
    case 'axio.task.side_effect.planned': {
      if (!task || !p.writeId) break
      if (task.sideEffects.some((w) => w.writeId === p.writeId)) break
      const idx = Number(String(p.writeId).split(':w')[1]) - 1
      const write = Number.isInteger(idx) && task.spec?.writes?.[idx] ? task.spec.writes[idx] : null
      const hasExplicitSha = Object.prototype.hasOwnProperty.call(p, 'sha256')
      task.sideEffects.push({
        writeId: p.writeId, path: p.path ?? write?.path ?? null,
        content: write?.content ?? null,
        expectedSha256: hasExplicitSha ? p.sha256 : (write && write.unpinned !== true && write.expectedSha256 !== null ? sha256(write.content) : null),
        acknowledgedAt: null, reconciledFrom: null,
      })
      break
    }
    case 'axio.task.dispatched': {
      if (!task) break
      task.attempts = Math.max(task.attempts, typeof p.attempt === 'number' ? p.attempt : 0)
      if (p.executor === 'dsh-agent-loop') {
        // Derived from the event's attempt, never incremented: folding the same
        // dispatch event twice (append then load) must not double-count a spawn.
        const attempt = Number.isInteger(p.attempt) ? p.attempt : (task.dsh?.attempt ?? 0) + 1
        task.dsh = { ...(task.dsh ?? {}), pid: p.pid ?? task.dsh?.pid ?? null, attempt, spawnCount: Math.max(task.dsh?.spawnCount ?? 0, attempt), exitCode: task.dsh?.exitCode ?? null }
      } else if ('pid' in p) {
        // An external CLI agent: boot recovery needs its pid and attempt to prove it is gone.
        task.byoa = { ...(task.byoa ?? {}), executor: p.executor, attempt: p.attempt ?? null, runId: p.runId ?? null, pid: p.pid ?? null, cwd: p.cwd ?? null, model: p.model ?? null }
        task.workerExited = false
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
    case 'axio.task.verify.started': {
      // R7 checkpoint-per-step: verify là 1 node của pipeline — started mở claim
      // durable (in-flight); replay/resume đọc từ journal, không từ Set in-proc.
      if (task) task.verifyInFlight = { seq: e.seq, at: e.at }
      break
    }
    case 'axio.task.verify.abandoned': {
      // R7: verify chết giữa chừng trong cùng process (exception/stop) — xóa claim
      // để attempt kế tiếp không bị chặn vĩnh viễn; sau crash thì bootSeq mới
      // tự làm started cũ thành stale (xem guard verifyTask).
      if (task) task.verifyInFlight = null
      break
    }
    case 'axio.task.verify': {
      // R7: event kết-quả verify KHÔNG clear claim — verifyTask còn captureArtifactDiff
      // → review → settle SAU khi event này fire; clear ở đây mở cửa verify trùng lọt
      // guard trong cửa sổ đó (deadlock). Claim được clear khi pipeline settle
      // (done/failed/blocked/cancelled/recovering — case default STATUS_TYPES) hoặc
      // khi verify chết giữa chừng (abandoned).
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
    case 'axio.task.budget.blocked': {
      // P2-08: ngân sách token chặn trước mọi lời gọi model — fold để rebuild
      // state.json sau crash vẫn giữ bằng chứng đã chặn và số token đã dùng.
      if (task) {
        task.budget = {
          tokenBudget: p.tokenBudget ?? null,
          usedTokens: typeof p.usedTokens === 'number' ? p.usedTokens : null,
          tokensUnknown: p.tokensUnknown !== false,
          enforced: p.enforced ?? null,
        }
      }
      break
    }
    case 'axio.task.budget.declared': {
      // P2-08 Q2: ngân sách token + khả năng enforce THẬT của executor đi vào
      // journal — rebuild không được nâng "đã truyền" thành "đã enforce".
      if (task) {
        task.budget = {
          ...(task.budget ?? {}),
          tokenBudget: p.tokenBudget ?? null,
          runtimeEnforcement: p.runtimeEnforcement ?? 'BUDGET_ENFORCEMENT_UNSUPPORTED',
          enforcementSource: p.source ?? null,
        }
      }
      break
    }
    case 'axio.task.budget.used': {
      // REVIEW-11 P2: usage THẬT của vòng model (dispatcher) — chỉ fold khi
      // usage signal là thật (tokensUnknown === false); rebuild không được suy
      // usage từ số khác, và "used" không bao giờ nâng thành "enforced".
      if (task && p.tokensUnknown === false && typeof p.usedTokens === 'number') {
        task.budget = {
          ...(task.budget ?? {}),
          usedTokens: p.usedTokens,
          tokensUnknown: false,
        }
      }
      break
    }
    case 'axio.task.loop.owner': {
      // G1 (REVIEW-12): trace loop ownership — event CUỐI cùng của task là bản
      // ghi owner hiện hành (mở khi dispatch, đóng khi vòng kết thúc/lỗi), nên
      // rebuild state.json từ events vẫn giữ được bằng chứng G1-A01.
      if (task && p && typeof p === 'object' && typeof p.runId === 'string') {
        task.loopOwner = { ...p }
        // The engine closes a CLI agent's loop only after the process is gone.
        if (p.open === false && task.byoa?.runId === p.runId) task.workerExited = true
      }
      break
    }
    case 'axio.discuss.started': {
      if (!Array.isArray(state.discussions)) state.discussions = []
      if (!p.discussId || state.discussions.some((d) => d.discussId === p.discussId)) break
      state.discussions.push({
        discussId: p.discussId,
        topic: p.topic ?? '',
        participants: Array.isArray(p.participants) ? [...p.participants] : [],
        rounds: p.rounds ?? 2,
        maxRounds: p.maxRounds ?? p.rounds ?? 2,
        tokenBudget: p.tokenBudget ?? null,
        status: 'running',
        phase: 'turns',
        createdAt: e.at,
        requestId: p.requestId ?? null,
        fence: 0,
        activeTurn: null,
        turns: [],
        rejections: [],
        tokensUsed: 0,
        minutes: null,
        error: null,
        closedAt: null,
        approvedAt: null,
        approvedBy: null,
      })
      break
    }
    case 'axio.discuss.turn.leased': {
      const disc = state.discussions?.find((d) => d.discussId === p.discussId) ?? null
      if (disc) {
        const fence = Number.isInteger(p.fence) ? p.fence : (disc.fence ?? 0) + 1
        disc.fence = Math.max(disc.fence ?? 0, fence)
        disc.activeTurn = { turnId: p.turnId ?? null, round: p.round ?? null, participant: p.participant ?? null, agent: p.agent ?? p.participant ?? null, model: p.model ?? null, fence, status: 'leased', leasedAt: e.at }
        disc.status = 'running'
      }
      break
    }
    case 'axio.discuss.turn.appended': {
      const disc = state.discussions?.find((d) => d.discussId === p.discussId) ?? null
      if (disc && p.turnId && !disc.turns.some((t) => t.turnId === p.turnId)) {
        disc.turns.push({
          turnId: p.turnId,
          round: p.round ?? null,
          participant: p.participant ?? null,
          agent: p.agent ?? p.participant ?? null,
          model: p.model ?? null,
          fence: p.fence ?? null,
          text: p.text ?? '',
          truncated: p.truncated === true,
          tokens: typeof p.tokens === 'number' ? p.tokens : null,
          durationMs: typeof p.durationMs === 'number' ? p.durationMs : null,
          at: e.at,
        })
        const add = typeof p.tokensUsed === 'number' ? p.tokensUsed : (typeof p.tokens === 'number' ? p.tokens : 0)
        disc.tokensUsed = Math.max(disc.tokensUsed ?? 0, add)
        disc.fence = Math.max(disc.fence ?? 0, Number.isInteger(p.fence) ? p.fence : 0)
        if (disc.activeTurn?.turnId === p.turnId) disc.activeTurn = null
      }
      break
    }
    case 'axio.discuss.turn.rejected': {
      const disc = state.discussions?.find((d) => d.discussId === p.discussId) ?? null
      if (disc) {
        disc.rejections = [...(disc.rejections ?? []), { turnId: p.turnId ?? null, round: p.round ?? null, participant: p.participant ?? null, fence: p.fence ?? null, reason: p.reason ?? null, at: e.at }]
        if (disc.activeTurn?.turnId === p.turnId) disc.activeTurn = null
      }
      break
    }
    case 'axio.discuss.closed': {
      const disc = state.discussions?.find((d) => d.discussId === p.discussId) ?? null
      if (disc) {
        disc.status = p.status ?? 'closed'
        disc.minutes = p.minutes ?? null
        disc.error = p.error ?? null
        disc.tokensUsed = typeof p.tokensUsed === 'number' ? p.tokensUsed : (disc.tokensUsed ?? 0)
        disc.closedAt = e.at
        disc.activeTurn = null
      }
      break
    }
    case 'axio.discuss.approved': {
      const disc = state.discussions?.find((d) => d.discussId === p.discussId) ?? null
      if (disc) {
        disc.approvedAt = e.at
        disc.approvedBy = p.approvedBy ?? null
      }
      break
    }
    case 'axio.task.model.fallback': {
      if (task && typeof p.to === 'string') {
        task.modelFallback = { current: p.to, tried: Array.isArray(p.tried) ? [...p.tried] : [] }
        task.byoa = { ...(task.byoa ?? {}), model: p.to }
      }
      break
    }
    case 'axio.model.cooldown': {
      if (typeof p.key === 'string' && typeof p.until === 'string') {
        const open = Object.entries(state.modelCooldowns ?? {}).filter(([, entry]) => entry.until > e.at)
        state.modelCooldowns = { ...Object.fromEntries(open), [p.key]: { until: p.until, code: p.code ?? null } }
      }
      break
    }
    case 'axio.task.review': {
      // GATE 2.1 P1: review độc lập — fold lịch sử (REJECT → repair → APPROVED).
      if (task) {
        // Keyed by event sequence so folding the same review twice (append then
        // load) records one entry rather than duplicating the history.
        const prior = task.review?.history ?? []
        const history = prior.some((entry) => entry.seq === e.seq) ? prior : [...prior, { seq: e.seq, at: e.at, verdict: p.verdict ?? null, blockers: p.blockers ?? [] }]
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
        const entry = { path: p.path, sizeBytes: p.sizeBytes ?? null, diff: { source: p.diffSource ?? null, text: p.diffText ?? null, truncated: p.truncated === true } }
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
    // A dependent task looks for this work after a restart too: at the last checkpoint, or where it was merged.
    case 'axio.task.checkpoint': {
      if (task && !task.checkpoints?.some((c) => c.ref === p.ref && c.sha === p.sha)) {
        task.checkpoints = [...(task.checkpoints ?? []), { turn: p.turn, ref: p.ref, sha: p.sha, changed: p.changed, message: p.message, at: p.at }]
      }
      break
    }
    case 'axio.task.merged': {
      if (task) task.merge = { status: 'merged', sha: p.sha, branch: p.branch, targetBranch: p.targetBranch, mergedAt: task.merge?.mergedAt ?? e.at }
      break
    }
    case 'axio.task.architect.plan': {
      // R9 Architect/Editor: plan của architect phase fold vào task — replay giữ
      // được kế hoạch đã dẫn dắt editor run.
      if (task) task.architect = { model: p.model ?? null, plan: p.plan ?? '', at: e.at }
      break
    }
    case 'axio.run.eval': {
      // R8 eval per-run: eval tổng hợp của run fold vào goal — replay tái lập
      // đúng số liệu mà không cần đọc lại toàn bộ event để đếm.
      if (goal) {
        goal.eval = {
          version: p.version ?? 1,
          verdict: p.verdict ?? null,
          tasks: p.tasks ?? null,
          repairs: p.repairs ?? 0,
          attempts: p.attempts ?? 0,
          dispatches: p.dispatches ?? null,
          gates: p.gates ?? 0,
          tokensUsed: p.tokensUsed ?? null,
          tokensKnown: p.tokensKnown ?? false,
          at: e.at,
        }
      }
      break
    }
    // R5: heartbeat gia hạn task lease — fold last-wins để replay journal tái lập
    // đúng lease đã gia hạn; fold cùng event nhiều lần cho cùng một kết quả (idempotent).
    case 'axio.task.lease.heartbeat': {
      if (task && p.lease && typeof p.lease === 'object') task.lease = { ...p.lease }
      break
    }
    // R5 reaper: đánh dấu mốc lease hết hạn không heartbeat (trạng thái interrupted
    // được fold qua event axio.task.interrupted ở default bên dưới).
    case 'axio.task.lease.expired': {
      if (task) task.leaseExpiredAt = e.at
      break
    }
    default: {
      if (e.type?.startsWith('axio.task.')) {
        const to = e.type.slice('axio.task.'.length)
        if (STATUS_TYPES.includes(to) && task) {
          if (task.status !== to) {
            task.status = to
            task.statusReason = p.reason ?? null
            task.statusChangedAt = e.at
            if (to === 'done' && task.verify?.passed === true) task.verdict = task.verdict ?? 'verified'
            if (to === 'blocked') task.verdict = task.verdict ?? 'blocked'
            if (to === 'failed') task.verdict = task.verdict ?? 'rejected'
          }
          // R7: claim verify sống hết vòng đời pipeline verifyTask — clear khi pipeline
          // settle (done/failed/blocked/cancelled) hoặc trả điều khiển về dispatch để
          // repair (recovering; attempt kế tiếp tự mở claim mới qua verify.started).
          // Trạng thái giữa chừng (running/verifying/interrupted) giữ nguyên claim —
          // canTransition đảm bảo verifying chỉ ra qua đúng các trạng thái này. Clear
          // NẰM NGOÀI guard status-trùng: setTask mutate object TRƯỚC khi append nên
          // live-fold không bao giờ thấy status !== to (chỉ replay mới thấy).
          if (['done', 'failed', 'blocked', 'cancelled', 'recovering'].includes(to)) task.verifyInFlight = null
        }
      }
    }
  }
  state.eventSeq = Math.max(state.eventSeq, e.seq)
}

export class BridgeStore {
  constructor(homeDir, { sidecar = null } = {}) {
    this.homeDir = homeDir
    this.eventsPath = path.join(homeDir, 'events.jsonl')
    this.statePath = path.join(homeDir, 'state.json')
    this.state = { version: 1, instanceId: null, startedAt: null, goals: [], tasks: [], discussions: [], eventSeq: 0 }
    this.listeners = new Set()
    // Committed journal lines and the file they were read from; `#journal()` re-reads when the file differs.
    this.journalCache = null
    // When present, the independent Rust process is the only writer. This store
    // keeps the historical synchronous API and a local read/snapshot cache.
    this.sidecar = sidecar
  }

  /** The log determines durable state; snapshots are replaceable checkpoints. */
  load() {
    fs.mkdirSync(this.homeDir, { recursive: true })
    this.journalCache = null
    const { events } = this.#journal({ onTornTail: info => { this.tornTailRecovered = info } })
    if (events.length) {
      this.state = foldEvents(events)
      this.flush()
    } else if (fs.existsSync(this.statePath)) {
      let snapshot
      try { snapshot = JSON.parse(fs.readFileSync(this.statePath, 'utf8')) } catch (cause) { throw journalError('snapshot cannot be recovered without canonical events', cause) }
      if (snapshot.eventSeq || snapshot.tasks?.length || snapshot.goals?.length) throw journalError('snapshot has state without canonical events')
    }
    return this.state
  }

  /** Size and time of the journal file, or null when there is none. */
  #journalStamp() {
    const stat = fs.statSync(this.eventsPath, { throwIfNoEntry: false })
    return stat ? { size: stat.size, mtimeMs: stat.mtimeMs } : null
  }

  /**
   * Validated journal content. The file is read again only when someone else changed it, so the cost
   * of an append or a tail read does not grow with the history.
   */
  #journal(options) {
    const stamp = this.#journalStamp()
    const known = this.journalCache
    if (known && known.stamp?.size === stamp?.size && known.stamp?.mtimeMs === stamp?.mtimeMs) return known
    const { events, lines, unterminated } = readJournal(this.eventsPath, options)
    this.journalCache = { stamp, lines, unterminated }
    return { ...this.journalCache, events }
  }

  /** Verify the Rust writer or hold the legacy SQLite lock until close/process death. */
  acquireWriter() {
    if (this.sidecar) {
      if (this.sidecarReady) return
      requestSidecar({ ...this.sidecar, request: { op: 'ping' } })
      this.sidecarReady = true
      return
    }
    if (this.writerDb) return
    fs.mkdirSync(this.homeDir, { recursive: true })
    const db = new DatabaseSync(path.join(this.homeDir, 'writer.sqlite'))
    try { db.exec('PRAGMA busy_timeout=0; BEGIN IMMEDIATE') } catch (cause) {
      db.close()
      const error = new Error('bridge home already has an active writer', { cause }); error.code = 'writer-busy'; throw error
    }
    this.writerDb = db
  }

  /** Release this store's readiness or legacy writer ownership, never the sidecar process. */
  close() {
    this.closed = true
    if (this.sidecar) {
      this.sidecarReady = false
      return
    }
    if (!this.writerDb) return
    this.writerDb.close(); this.writerDb = null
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
    if (this.failed) throw journalError('writer failed; restart and reconcile before further effects')
    const temporaryOwner = !this.sidecar && !this.writerDb
    this.acquireWriter()
    try {
      let event
      if (this.sidecar) {
        const response = requestSidecar({ ...this.sidecar, request: { op: 'append', type, goalId, taskId, payload } })
        event = response.event
        if (!event || event.seq !== this.eventSeq + 1 || event.type !== type) throw journalError('sidecar returned an unexpected event; restart and reconcile')
      } else {
        const { lines, unterminated, stamp } = this.#journal()
        const head = lines.length
        if (head !== this.eventSeq) throw journalError('writer state is stale; reload canonical events')
        event = { seq: head + 1, at: new Date().toISOString(), type, goalId, taskId, payload }
        // Torn tail (crash giữa append): canonical đã bỏ dòng dở — truncate file về
        // đúng phần hợp lệ TRƯỚC khi ghi event mới, nếu không dòng dở sẽ nằm giữa
        // log và lần load sau fail-closed vì corrupt middle line.
        if (unterminated) fs.writeFileSync(this.eventsPath, lines.map(line => `${line}\n`).join(''), 'utf8')
        const line = JSON.stringify(event)
        const before = unterminated ? this.#journalStamp().size : stamp?.size ?? 0
        const fd = fs.openSync(this.eventsPath, 'a')
        try { fs.writeFileSync(fd, `${line}\n`, 'utf8'); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
        lines.push(line)
        const written = this.#journalStamp()
        // Anything but our own line in the file means another writer: read it again next time.
        this.journalCache = written?.size === before + Buffer.byteLength(line) + 1
          ? { stamp: written, lines, unterminated: false }
          : null
      }
      // Fold the appended event into memory so a live host reads the same state a
      // restart would rebuild from the journal; without this, a task stays absent
      // from the registry until the next load().
      applyEventToState(this.state, event)
      this.state.eventSeq = event.seq
      this.flush()
      for (const fn of this.listeners) fn(event)
      return event
    } catch (error) { this.failed = true; throw error }
    finally { if (temporaryOwner) this.close() }
  }

  /** Ghi state.json ATOMIC (ghi tmp rồi rename) — tránh file lưỡa khi crash giữa ghi. */
  flush() {
    const tmp = `${this.statePath}.tmp`
    let fd
    try { fd = fs.openSync(tmp, 'w') } catch (error) {
      // R4 FIX_PROMPT: chỉ nuốt ENOENT khi store ĐÃ close/disposed (dọn sau
      // phiên); một session đang sống mà mất dir là lỗi thật — ném lại fail-loud.
      if (error?.code === 'ENOENT' && this.closed === true) return
      throw error
    }
    try { fs.writeFileSync(fd, JSON.stringify(this.state, null, 2), 'utf8'); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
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
    const since = Number(sinceSeq)
    if (Number.isNaN(since)) return []
    // Sequences start at 1 without gaps, so an event's index is its sequence minus one. Each call
    // parses its own objects: callers fold them into state that is changed later.
    return this.#journal().lines.slice(Math.max(0, Math.floor(since))).slice(0, limit).map(line => JSON.parse(line))
  }
}

/**
 * Kiểm side-effect trên đĩa — nguồn kiểm "write có xảy ra hay chưa" (Q3).
 * Không chứng minh được ⇒ trả { state: 'ambiguous' } → fail-closed.
 */
export function inspectWrite(write, workRoot) {
  const full = path.isAbsolute(write.path) ? write.path : path.join(workRoot, write.path)
  if (!fs.existsSync(full)) return { state: 'absent', full }
  let data
  try { data = fs.readFileSync(full) } catch (error) {
    return { state: 'ambiguous', full, reason: `doc file loi: ${String(error)}` }
  }
  const hash = sha256(data)
  if (write.expectedSha256 && hash !== write.expectedSha256) {
    return { state: 'ambiguous', full, reason: `sha256 khong khop (expect ${write.expectedSha256.slice(0, 12)}, disk ${hash.slice(0, 12)})` }
  }
  return { state: 'written', full, hash }
}
