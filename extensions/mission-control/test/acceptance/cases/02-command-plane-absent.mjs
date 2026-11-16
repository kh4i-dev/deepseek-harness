// 02-command-plane-absent.mjs — Q1 amendment (ChatGPT REVIEW-7): một panel
// standalone KHÔNG được tự giành journal ownership để sửa orchestration state.
// Host này không kết nối AXIOREN service owner (engine) ⇒ mount phải báo
// HOST_UNAVAILABLE, mọi command fail-closed 503, và journal KHÔNG bị ghi.
// Hành vi plane đầy đủ (auth, allowlist, dedupe, fence, dispatch) được nghiệm
// thu ở bridge host: extensions/jev-hub-bridge/test/command-http.test.js.

import { startHost } from '../harness/app-host.mjs'
import { bearer, request } from '../harness/http.mjs'
import { goalAdmittedEvent, receiptFixtures } from '../../fixtures/journal-events.mjs'

export const meta = {
  id: '02-command-plane-absent',
  title: 'Panel standalone không có service owner: HOST_UNAVAILABLE, command fail-closed, journal không bị giành quyền',
  kind: 'runtime',
  covers: ['host-unavailable', 'no-ownership-grab', 'command-auth', 'fail-closed'],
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

    // 0) Journal trước mọi request — mốc đối chiếu "không giành quyền ghi".
    const journalBefore = await scratch.readJournal()

    // 1) Auth đứng TRƯỚC mọi thứ (không token => 401, không phụ thuộc plane).
    const noToken = await request({ port: host.port, path: '/api/command', method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ command: 'dispatch.pause', payload: { requestId: 'case02-noauth-0001' } }) })
    t.eqStrict('command không token bị chặn ở auth (401)', noToken.status, 401)

    // 2) Surface tự khai HOST_UNAVAILABLE — không bịa surface giả.
    const surface = await request({ port: host.port, path: '/api/command/surface', headers: bearer(host.token) })
    t.record('commandSurface', surface.json)
    t.eqStrict('surface rỗng khi không có service owner', surface.json?.commands?.length, 0)
    t.ok('surface nêu đúng HOST_UNAVAILABLE', String(surface.json?.unavailable ?? '').includes('HOST_UNAVAILABLE'), surface.json)

    // 3) Đúng một route command (/api/command) => 503 REGISTRY_UNAVAILABLE kèm lý do
    // HOST_UNAVAILABLE; các đường không thuộc contract vẫn 405 như trước.
    const probes = {}
    for (const path of COMMAND_PATHS) {
      const withToken = await post(path, { command: 'dispatch.pause', payload: { requestId: 'case02-probe-0001' } })
      const get = await request({ port: host.port, path, headers: bearer(host.token) })
      probes[path] = { post: withToken.status, get: get.status, code: withToken.json?.code ?? null }
    }
    t.record('commandEndpointProbes', probes)
    t.eqStrict('route command POST => 503 (fail-closed)', probes['/api/command'].post, 503)
    t.eqStrict('mã lỗi nêu đúng REGISTRY_UNAVAILABLE', probes['/api/command'].code, 'REGISTRY_UNAVAILABLE')
    t.ok('các đường khác vẫn bị từ chối 405', COMMAND_PATHS.filter(p => p !== '/api/command').every(p => probes[p].post === 405), probes)
    t.ok('GET trên các đường command không trả dữ liệu (404)', COMMAND_PATHS.every(p => probes[p].get === 404), probes)
    const genericReason = (await post('/api/command', { command: 'dispatch.pause', payload: { requestId: 'case02-reason-0001' } })).json?.reason
    t.ok('lý do nêu rõ HOST_UNAVAILABLE', String(genericReason ?? '').includes('HOST_UNAVAILABLE'), { genericReason })

    // 4) KHÔNG GIÀNH QUYỀN GHI: journal nguyên byte sau toàn bộ loạt request —
    // không receipt, không lease event, không side effect nào được ghi.
    const journalAfter = await scratch.readJournal()
    t.eqStrict('journal không đổi byte nào sau các command bị chặn', journalAfter, journalBefore)

    // 5) Observation vẫn phục vụ bình thường (panel không chết vì không có plane).
    const observation = await request({ port: host.port, path: '/api/observe', headers: bearer(host.token) })
    const observed = observation.json ?? {}
    t.ok('observation vẫn trả khi không có service owner', observation.status === 200 && observed.readOnly === true, { status: observation.status })
    t.ok('worker vẫn khai UNKNOWN thay vì đoán', (observed.fleet ?? []).every(worker => worker.status === 'UNKNOWN'))

    t.blocked('Hai owner tranh cùng task: writer thứ hai bị từ chối', 'Host standalone này không sở hữu orchestration engine — theo Q1 amendment (REVIEW-7) nó không được giành journal; kịch bản tranh owner được nghiệm thu ở bridge host (host-runtime.e2e.test.js AC1).')
    t.blocked('Fencing token cũ không được ghi hoặc chuyển trạng thái', 'Fencing do command plane của service owner quản lý; standalone không có plane. Đã nghiệm thu ở bridge host (host-runtime.e2e.test.js AC2).')
    t.blocked('Worker mất heartbeat/stop: handoff bị chặn tới khi xác minh ngừng ghi', 'Handoff proof cần runtime-owned handle; đã nghiệm thu ở bridge host (host-runtime.e2e.test.js AC3).')
  } finally {
    await host.dispose().catch(async () => { await host.kill() })
  }
}
