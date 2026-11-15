// 06-restart-no-duplicate.mjs — restart/reconnect không tạo task hoặc dispatch trùng.
//
// Đo trên app thật: cùng một scratch, dừng host rồi mở lại. Nguồn canonical
// (events.jsonl) phải giữ NGUYÊN BYTE, tập task trong projection phải trùng khít,
// và listener cũ phải đóng hẳn (không còn cổng mồ côi).

import { createHash } from 'node:crypto'

import { startHost } from '../harness/app-host.mjs'
import { bearer, request } from '../harness/http.mjs'
import { goalAdmittedEvent, receiptFixtures } from '../../fixtures/journal-events.mjs'

export const meta = {
  id: '06-restart-no-duplicate',
  title: 'Restart/reconnect không tạo task hoặc dispatch trùng',
  kind: 'runtime',
  covers: ['restart-idempotent', 'no-duplicate-task', 'no-duplicate-dispatch'],
}

const sha256 = text => createHash('sha256').update(text, 'utf8').digest('hex')

/** requestId gieo ở lần chạy đầu, để lần chạy sau chứng minh receipt bền vững. */
const DUP_REQUEST_ID = 'case06-restart-dedupe-0001'
const DUP_COMMAND = { command: 'dispatch.pause', payload: { requestId: DUP_REQUEST_ID, reason: 'restart dedupe probe' } }

export async function run(t) {
  const scratch = t.scratch
  await scratch.writeJournal(goalAdmittedEvent())
  await scratch.writeReceipts(receiptFixtures())

  const first = await startHost({ scratch })
  let firstObservation
  try {
    // Gieo một command THẬT trước khi quan sát, để receipt nằm trong journal rồi
    // được kiểm lại sau restart. Command này không tạo task nên số task vẫn là 3.
    const seeded = await request({ port: first.port, path: '/api/command', method: 'POST', headers: { ...bearer(first.token), 'content-type': 'application/json' }, body: JSON.stringify(DUP_COMMAND) })
    t.ok('lần chạy đầu nhận command thật (không còn 405)', seeded.status !== 405, { status: seeded.status, code: seeded.json?.code })
    t.record('seededCommand', { status: seeded.status, code: seeded.json?.code ?? null })

    const response = await request({ port: first.port, path: '/api/observe', headers: bearer(first.token) })
    t.eqStrict('lần chạy đầu quan sát được', response.status, 200)
    firstObservation = response.json
    t.eqStrict('lần chạy đầu thấy đủ 3 task', firstObservation?.registry?.projection?.tasks?.length, 3)
    t.eqStrict('lần chạy đầu thấy registry từ journal cấu hình', firstObservation?.registry?.source, scratch.journalPath)
  } finally {
    await first.dispose()
  }

  const journalAfterFirst = await scratch.readJournal()
  const portAfterDispose = first.port
  const closedProbe = await request({ port: portAfterDispose, path: '/api/observe', headers: bearer(first.token) })
  t.ok('listener cũ đã đóng sau khi dừng (không còn cổng mồ côi)', closedProbe.status === null, { status: closedProbe.status, error: closedProbe.error })

  const second = await startHost({ scratch })
  try {
    const response = await request({ port: second.port, path: '/api/observe', headers: bearer(second.token) })
    t.eqStrict('sau restart vẫn quan sát được', response.status, 200)
    const secondObservation = response.json

    const idsBefore = (firstObservation?.registry?.projection?.tasks ?? []).map(task => task.taskId).sort()
    const idsAfter = (secondObservation?.registry?.projection?.tasks ?? []).map(task => task.taskId).sort()
    t.eq('tập task sau restart trùng khít lần đầu', idsAfter, idsBefore)
    t.eqStrict('eventSeq của projection không tăng sau restart', secondObservation?.registry?.projection?.eventSeq, firstObservation?.registry?.projection?.eventSeq)
    t.eqStrict('số goal không tăng sau restart', secondObservation?.registry?.projection?.goals?.length, 1)

    const journalAfterSecond = await scratch.readJournal()
    t.eqStrict('journal giữ nguyên byte-for-byte sau restart', sha256(journalAfterSecond), sha256(journalAfterFirst))
    t.eqStrict('không có bản ghi event nào được thêm', journalAfterSecond, journalAfterFirst)

    t.record('journal', { path: scratch.journalPath, sha256: sha256(journalAfterSecond), bytes: Buffer.byteLength(journalAfterSecond, 'utf8'), lines: journalAfterSecond.trimEnd().split('\n').length })
    t.record('taskIds', idsAfter)
    t.record('ports', { first: first.port, second: second.port })
    t.ok('restart cấp port mới (không tái sử dụng listener cũ đang treo)', first.port !== second.port)

    const commandAttempt = await request({ port: second.port, path: '/api/observe', method: 'POST', headers: { ...bearer(second.token), 'content-type': 'application/json' }, body: '{"requestId":"dup-after-restart","command":"dispatch"}' })
    t.eqStrict('sau restart vẫn không có đường dispatch', commandAttempt.status, 405)
    t.record('postAfterRestart', { status: commandAttempt.status, error: commandAttempt.json?.error })

    // Dedupe XUYÊN RESTART: receipt bền vững trong journal canonical, nên lần chạy
    // sau phải nhận ra requestId cũ và KHÔNG ghi thêm gì. Đây là bằng chứng runtime,
    // không phải mock: hai process host khác nhau trên cùng một scratch.
    const journalBeforeReplay = await scratch.readJournal()
    const replay = await request({ port: second.port, path: '/api/command', method: 'POST', headers: { ...bearer(second.token), 'content-type': 'application/json' }, body: JSON.stringify(DUP_COMMAND) })
    const journalAfterReplay = await scratch.readJournal()
    t.record('replayAfterRestart', { status: replay.status, code: replay.json?.code ?? null, duplicate: replay.json?.duplicate ?? null })
    t.eqStrict('cùng requestId sau restart => DUPLICATE', replay.json?.code, 'DUPLICATE')
    t.eqStrict('bản lặp tự khai là bản lặp', replay.json?.duplicate, true)
    t.eqStrict('bản lặp KHÔNG ghi thêm event nào vào journal', sha256(journalAfterReplay), sha256(journalBeforeReplay))
    t.ok('requestId không dispatch lần hai sau restart', replay.json?.duplicate === true && replay.json?.ok !== null)
  } finally {
    await second.dispose()
  }
}
