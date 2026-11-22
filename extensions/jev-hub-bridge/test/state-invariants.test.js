// state-invariants.test.js — P0 (master goal) canonical-journal invariants:
//   A01 — rebuild projection từ CÙNG journal hai lần cho state giống hệt nhau.
//   A02 — duplicate seq (cùng nội dung) áp đúng MỘT lần; seq trùng khác nội dung ⇒ fail-closed.
//   A03 — gap/noncontiguous seq bị TỪ CHỐI có cấu trúc, không âm thầm bỏ qua.
//   A10 — corrupt journal fail-closed (không tự tạo state trắng); snapshot có state
//         mà không có canonical events cũng bị từ chối.
//   TORN-TAIL — crash giữa append: dòng cuối dở được bỏ đúng contract (event chưa
//         commit), load thành công với prefix, append sau đó truncate phần dở
//         trước khi ghi — lần load sau vẫn nhất quán.
// Mọi kịch bản trên BridgeStore THẬT với journal trong tmp home.

import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { BridgeStore, foldEvents, readEventsFile } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'
import { goalVerdict } from '../src/contract.js'

function tmpHome() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'axio-p0-'))
}

const ev = (seq, type, extra = {}) => JSON.stringify({ seq, at: '2026-11-22T00:00:00.000Z', type, goalId: 'g1', taskId: null, payload: {}, ...extra })

test('A01 — foldEvents deterministic: hai lần rebuild cùng journal ⇒ state giống hệt', () => {
  const events = [
    ev(1, 'axio.goal.accepted', { payload: { text: 'p0' } }),
    ev(2, 'axio.task.planned', { taskId: 't1', payload: { taskId: 't1', name: 'n', executor: 'dsh-agent-loop', status: 'accepted' } }),
    ev(3, 'axio.task.done', { taskId: 't1', payload: { from: 'verifying', reason: 'r' } }),
    ev(4, 'axio.verdict.issued', { payload: { verdict: 'verified' } }),
  ].map(s => JSON.parse(s))
  const a = foldEvents(events)
  const b = foldEvents([...events].reverse()) // thứ tự đầu vào không đổi kết quả (sort theo seq)
  assert.deepEqual(a, b)
  assert.equal(a.goals[0]?.verdict, 'verified')
})

test('A02 — duplicate seq cùng nội dung áp MỘT lần; khác nội dung ⇒ fail-closed', () => {
  const home = tmpHome()
  const store = new BridgeStore(home)
  store.load()
  store.acquireWriter()
  store.append('axio.goal.accepted', { goalId: 'g-dup', payload: { text: 'dup' } })
  const events = readEventsFile(store.eventsPath)
  const state1 = foldEvents([...events, events[0]]) // trùng seq, cùng dòng
  const state2 = foldEvents(events)
  assert.deepEqual(state1, state2, 'duplicate event không double-count')
  store.close()

  // Conflicting duplicate trên ĐĨA ⇒ fail-closed khi đọc lại.
  const home2 = tmpHome()
  fs.writeFileSync(path.join(home2, 'events.jsonl'), ev(1, 'axio.goal.accepted') + '\n' + ev(1, 'axio.verdict.issued', { payload: { verdict: 'failed' } }) + '\n', 'utf8')
  assert.throws(() => new BridgeStore(home2).load(), (e) => e.code === 'event-log-invalid' && /conflicting event sequence/.test(e.message))
})

test('A03 — gap/noncontiguous seq bị từ chối có cấu trúc (không âm thầm bỏ qua)', () => {
  const home = tmpHome()
  fs.writeFileSync(path.join(home, 'events.jsonl'), ev(1, 'axio.goal.accepted') + '\n' + ev(3, 'axio.verdict.issued') + '\n', 'utf8')
  assert.throws(() => new BridgeStore(home).load(), (e) => e.code === 'event-log-invalid' && /noncontiguous event sequence 3/.test(e.message))
})

test('A10 — corrupt journal fail-closed: không tự tạo state trắng; snapshot không có events cũng bị từ chối', () => {
  // Corrupt MIDDLE line ⇒ load throw, KHÔNG trả state rỗng.
  const home = tmpHome()
  fs.writeFileSync(path.join(home, 'events.jsonl'), ev(1, 'axio.goal.accepted') + '\n{corrupt\n' + ev(2, 'axio.verdict.issued') + '\n', 'utf8')
  assert.throws(() => new BridgeStore(home).load(), (e) => e.code === 'event-log-invalid' && /invalid JSON/.test(e.message))

  // Snapshot có state nhưng journal trống ⇒ từ chối (không nhận snapshot mồ côi).
  const home2 = tmpHome()
  fs.mkdirSync(path.join(home2, 'dsh-work'), { recursive: true })
  fs.writeFileSync(path.join(home2, 'state.json'), JSON.stringify({ version: 1, eventSeq: 5, goals: [{ goalId: 'g' }], tasks: [] }), 'utf8')
  assert.throws(() => new BridgeStore(home2).load(), (e) => e.code === 'event-log-invalid' && /snapshot has state without canonical events/.test(e.message))
})

test('TORN-TAIL — crash giữa append: load thành công với prefix; append sau đó truncate phần dở và nhất quán', () => {
  const home = tmpHome()
  const store = new BridgeStore(home)
  store.load()
  store.acquireWriter()
  store.append('axio.goal.accepted', { goalId: 'g-torn', payload: { text: 'prefix' } })
  store.append('axio.task.planned', { goalId: 'g-torn', taskId: 't-torn', payload: { taskId: 't-torn', name: 'n', executor: 'dsh-agent-loop', status: 'accepted' } })
  store.close()

  // Mô phỏng crash giữa append: dòng cuối bị ghi dở (không đóng JSON).
  const eventsPath = path.join(home, 'events.jsonl')
  fs.appendFileSync(eventsPath, '{"seq":3,"at":"2026-11-22T00:', 'utf8')
  assert.throws(() => JSON.parse(fs.readFileSync(eventsPath, 'utf8').trim().split('\n').at(-1)), 'tiền điều kiện: dòng cuối thực sự hỏng')

  // Load sau crash: torn tail được bỏ theo contract, state = prefix, diagnostic ghi nhận.
  const recovered = new BridgeStore(home)
  recovered.load()
  assert.equal(recovered.tornTailRecovered != null, true, 'torn-tail diagnostic được ghi nhận')
  assert.equal(recovered.eventSeq, 2, 'journal head = prefix hợp lệ')
  assert.equal(recovered.state.tasks.find(t => t.taskId === 't-torn')?.status, 'accepted')

  // Append sau recovery: truncate dòng dở TRƯỚC khi ghi ⇒ file luôn hợp lệ.
  recovered.acquireWriter()
  recovered.append('axio.task.running', { goalId: 'g-torn', taskId: 't-torn', payload: { from: 'accepted', reason: 'retry' } })
  recovered.close()
  const reread = new BridgeStore(home)
  reread.load()
  assert.equal(reread.eventSeq, 3, 'không double-count torn event')
  assert.equal(reread.state.tasks.find(t => t.taskId === 't-torn')?.status, 'running')
  // Toàn bộ dòng trong file parse được — không có corrupt middle line.
  for (const line of fs.readFileSync(eventsPath, 'utf8').split('\n').filter(l => l.trim())) JSON.parse(line)
})

test('A06 — engine.setTask từ chối transition trái contract với structured error; goalVerdict không trùng lặp', () => {
  const home = tmpHome()
  const store = new BridgeStore(home)
  store.load()
  const engine = new BridgeEngine({ store, hubExecutor: {}, dshExecutor: null, dirs: { workRoot: home, dshWork: home, hubWork: home }, isolation: null, scratchRoot: home })
  const task = { taskId: 't-inv', goalId: 'g-inv', name: 'n', status: 'accepted', sideEffects: [], verify: {}, budget: {} }
  store.upsertTask(task)
  // Bỏ cóc verification bắt buộc: accepted → done KHÔNG hợp lệ (phải qua verifying).
  assert.throws(() => engine.setTask(task, 'done', 'skip verification'), (e) => /transition khong hop le.*t-inv.*accepted -> done/.test(String(e.message)))
  assert.equal(task.status, 'accepted', 'transition bị từ chối KHÔNG đổi trạng thái')
  // Terminal không quay lại: done → running bị từ chối, verdict giữ nguyên.
  task.status = 'done'
  assert.throws(() => engine.setTask(task, 'running', 'resurrect terminal'), (e) => /transition khong hop le.*done -> running/.test(String(e.message)))
  assert.equal(task.status, 'done')
  assert.throws(() => engine.setTask(task, 'verifying', 're-verify terminal'), (e) => /transition khong hop le/.test(String(e.message)))
  // goalVerdict ưu tiên: failed > blocked > verified — một nguồn, không trùng lặp.
  assert.equal(goalVerdict([{ status: 'failed' }, { status: 'done' }]), 'rejected')
  assert.equal(goalVerdict([{ status: 'blocked' }, { status: 'done' }]), 'blocked')
  assert.equal(goalVerdict([{ status: 'done' }, { status: 'done' }]), 'verified')
  assert.equal(goalVerdict([{ status: 'running' }]), null)
})
