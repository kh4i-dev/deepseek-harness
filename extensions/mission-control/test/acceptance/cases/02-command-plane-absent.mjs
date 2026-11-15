// 02-command-plane-absent.mjs — nay là case ĐẢO: command plane ĐÃ được mount trong
// host thật, nên case này chứng minh hành vi thật thay vì ghi nhận sự vắng mặt.
//
// Điều chứng minh được ở runtime: route sống, auth đứng trước side effect, allowlist
// trường nghiêm, và requestId dedupe thật qua receipt bền vững trong journal.
// Điều CHƯA chứng minh được vẫn ghi BLOCKED kèm lý do đúng: host này không sở hữu
// orchestration engine/runtime nên chưa có bề mặt tranh owner, fencing hay handoff.

import { startHost } from '../harness/app-host.mjs'
import { bearer, request } from '../harness/http.mjs'
import { goalAdmittedEvent, receiptFixtures } from '../../fixtures/journal-events.mjs'

export const meta = {
  id: '02-command-plane-absent',
  title: 'Command plane đã mount: auth, allowlist, dedupe requestId thật — phần cần engine vẫn BLOCKED',
  kind: 'runtime',
  covers: ['request-id-dedupe', 'command-auth', 'strict-allowlist'],
}

const COMMAND_PATHS = ['/api/dispatch', '/api/command', '/api/tasks', '/api/lease', '/api/handoff']

export async function run(t) {
  const scratch = t.scratch
  await scratch.writeJournal(goalAdmittedEvent())
  await scratch.writeReceipts(receiptFixtures())

  const host = await startHost({ scratch })
  try {
    const headers = { ...bearer(host.token), 'content-type': 'application/json' }
    const post = (path, body) => request({ port: host.port, path, method: 'POST', headers, body: JSON.stringify(body) })

    // 1) Những đường KHÔNG thuộc contract vẫn phải bị từ chối, không được im lặng nhận.
    const probes = {}
    for (const path of COMMAND_PATHS) {
      const withToken = await post(path, { requestId: 'case02-probe-0001' })
      const get = await request({ port: host.port, path, headers: bearer(host.token) })
      probes[path] = { post: withToken.status, get: get.status, code: withToken.json?.code ?? null }
    }
    t.record('commandEndpointProbes', probes)
    t.ok('chỉ /api/command là route command; các đường khác vẫn bị từ chối',
      probes['/api/command'].post !== 405 && COMMAND_PATHS.filter(p => p !== '/api/command').every(p => probes[p].post === 405), probes)
    t.ok('GET trên các đường command không trả dữ liệu (404)', COMMAND_PATHS.every(p => probes[p].get === 404), probes)

    // 2) Auth đứng TRƯỚC mọi side effect.
    const noToken = await request({ port: host.port, path: '/api/command', method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ command: 'dispatch.pause', payload: { requestId: 'case02-noauth-0001' } }) })
    t.eqStrict('command không token bị chặn ở auth (401)', noToken.status, 401)

    // 3) Surface tự khai đúng những gì được hiện thực.
    const surface = await request({ port: host.port, path: '/api/command/surface', headers: bearer(host.token) })
    t.record('commandSurface', surface.json)
    t.ok('surface liệt kê command đã hiện thực', Array.isArray(surface.json?.commands) && surface.json.commands.includes('task.assign'), surface.json)

    // 4) Contract nghiêm: command lạ, trường lạ và requestId sai đều bị từ chối.
    const unknownCommand = await post('/api/command', { command: 'goal.teleport', payload: { requestId: 'case02-unknown-0001' } })
    t.eqStrict('command không hiện thực => 501', unknownCommand.status, 501)
    t.eqStrict('mã lỗi nêu đúng UNSUPPORTED', unknownCommand.json?.code, 'UNSUPPORTED')

    const unknownField = await post('/api/command', { command: 'dispatch.pause', payload: { requestId: 'case02-field-0001', pid: 1234 } })
    t.eqStrict('trường lạ bị từ chối (allowlist nghiêm) => 422', unknownField.status, 422)
    t.ok('lý do nêu rõ trường bị từ chối', String(unknownField.json?.reason ?? '').includes('unknown fields'), unknownField.json)

    const badRequestId = await post('/api/command', { command: 'dispatch.pause', payload: { requestId: 'short' } })
    t.eqStrict('requestId sai định dạng => 422', badRequestId.status, 422)

    // 5) DEDUPE THẬT: cùng requestId chạy đúng một lần, lần hai trả lại kết quả đã ghi.
    const requestId = 'case02-dedupe-0001'
    const payload = { requestId, reason: 'acceptance dedupe probe' }
    const first = await post('/api/command', { command: 'dispatch.pause', payload })
    const second = await post('/api/command', { command: 'dispatch.pause', payload })
    t.record('dedupe', { first: first.json?.code, second: second.json?.code, duplicateFlag: second.json?.duplicate ?? null })
    t.ok('requestId không bị coi là lỗi hệ thống ở lần đầu', first.status !== 500 && first.json?.code !== 'INTERNAL', first.json)
    t.eqStrict('lần hai cùng requestId => DUPLICATE', second.json?.code, 'DUPLICATE')
    t.eqStrict('DUPLICATE tự khai là bản lặp', second.json?.duplicate, true)
    t.eqStrict('bản lặp trả lại đúng kết quả đã ghi', second.json?.reason, first.json?.reason)
    t.eqStrict('requestId trùng KHÔNG chạy handler lần nữa', second.json?.ok, first.json?.ok)

    // 6) Cùng requestId nhưng payload khác là xung đột, không phải bản lặp.
    const conflicting = await post('/api/command', { command: 'dispatch.pause', payload: { requestId, reason: 'payload khác hoàn toàn' } })
    t.eqStrict('cùng requestId khác payload => 409', conflicting.status, 409)
    t.eqStrict('mã lỗi nêu đúng CONFLICT', conflicting.json?.code, 'CONFLICT')

    // 7) Receipt bền vững: journal canonical phải có accepted + completed cho requestId này.
    const journal = await scratch.readJournal()
    t.ok('journal ghi axio.command.accepted', journal.includes('axio.command.accepted'))
    t.ok('journal ghi axio.command.completed', journal.includes('axio.command.completed'))
    t.ok('journal gắn đúng requestId đã dùng', journal.includes(requestId))

    // 8) Observation vẫn tự khai đúng mức hiện thực.
    const observation = await request({ port: host.port, path: '/api/observe', headers: bearer(host.token) })
    const observed = observation.json ?? {}
    t.ok('observation tự khai read-only', observed.readOnly === true)
    t.ok('worker vẫn khai UNKNOWN thay vì đoán', (observed.fleet ?? []).every(worker => worker.status === 'UNKNOWN'))

    t.blocked('Hai owner tranh cùng task: writer thứ hai bị từ chối', 'Route command đã sống, nhưng host acceptance này không sở hữu orchestration engine/runtime nên task.assign không có engine để cấp lease — chưa có bề mặt tranh chấp thật.')
    t.blocked('Fencing token cũ không được ghi hoặc chuyển trạng thái', 'Lease/fence do command plane quản lý, nhưng chỉ được cấp qua handler assign/resume cần engine; chưa có engine trong host này để so token cũ/mới.')
    t.blocked('Worker mất heartbeat/stop: handoff bị chặn tới khi xác minh ngừng ghi', 'Không có runtime-owned handle trong host acceptance này (heartbeat luôn null), nên chưa kiểm chứng được điều kiện chặn handoff.')
  } finally {
    await host.dispose().catch(async () => { await host.kill() })
  }
}
