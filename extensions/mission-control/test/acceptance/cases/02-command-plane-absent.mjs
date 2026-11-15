// 02-command-plane-absent.mjs — capability command plane (dispatch theo requestId,
// hai owner tranh task, fencing token, handoff sau heartbeat) CHƯA có trong backend.
//
// Case này KHÔNG giả PASS: nó chỉ ra bằng chứng runtime rằng các đường đó không
// tồn tại, rồi ghi BLOCKED kèm nguyên nhân. Không dùng mock để thay thế.

import { startHost } from '../harness/app-host.mjs'
import { bearer, request } from '../harness/http.mjs'
import { goalAdmittedEvent, receiptFixtures } from '../../fixtures/journal-events.mjs'

export const meta = {
  id: '02-command-plane-absent',
  title: 'Command plane (requestId/owner/fencing/handoff) chưa tồn tại — BLOCKED có bằng chứng',
  kind: 'runtime',
  covers: ['request-id-dedupe', 'owner-contention', 'fencing-token', 'heartbeat-handoff'],
}

const COMMAND_PATHS = ['/api/dispatch', '/api/command', '/api/tasks', '/api/lease', '/api/handoff']

export async function run(t) {
  const scratch = t.scratch
  await scratch.writeJournal(goalAdmittedEvent())
  await scratch.writeReceipts(receiptFixtures())

  const host = await startHost({ scratch })
  try {
    const headers = { ...bearer(host.token), 'content-type': 'application/json' }
    const body = JSON.stringify({ requestId: 'req-1', taskId: 'task-acceptance-queued', owner: 'owner-b', fencingToken: 1 })
    const probes = {}
    for (const path of COMMAND_PATHS) {
      const post = await request({ port: host.port, path, method: 'POST', headers, body })
      const get = await request({ port: host.port, path, headers: bearer(host.token) })
      probes[path] = { post: post.status, get: get.status, postError: post.json?.error ?? null }
    }
    t.record('commandEndpointProbes', probes)
    t.ok('mọi đường command/lease/handoff đều bị từ chối (405 khi có token, 404 khi GET)', Object.values(probes).every(probe => probe.post === 405 && probe.get === 404), probes)

    const observation = await request({ port: host.port, path: '/api/observe', headers: bearer(host.token) })
    const payload = observation.json ?? {}
    const taskKeys = Object.keys(payload.registry?.projection?.tasks?.[0] ?? {})
    const fleetKeys = Object.keys(payload.fleet?.[0] ?? {})
    t.record('observationContract', {
      topLevelKeys: Object.keys(payload).sort(),
      taskKeys,
      fleetKeys,
      heartbeatValues: (payload.fleet ?? []).map(worker => worker.heartbeat ?? null),
      taskStatuses: (payload.registry?.projection?.tasks ?? []).map(task => task.status),
    })

    t.ok('observation tự khai read-only', payload.readOnly === true)
    t.ok('không có trường owner/lease/fencingToken trong task projection', !taskKeys.some(key => /owner|lease|fenc/i.test(key)), { taskKeys })
    t.ok('không có heartbeat thật (null = UNKNOWN, không bịa)', (payload.fleet ?? []).every(worker => worker.heartbeat === null))
    t.ok('trạng thái worker khai UNKNOWN thay vì đoán', (payload.fleet ?? []).every(worker => worker.status === 'UNKNOWN'))
    t.ok('message 405 nói rõ chưa có command adapter', String(probes['/api/dispatch']?.postError ?? '').includes('Command adapter unavailable'))

    t.blocked('RequestId trùng không dispatch hai lần', 'Không có endpoint dispatch nào (POST /api/dispatch,/api/command,/api/tasks đều 405 "Command adapter unavailable; no action dispatched"). Không thể kiểm chứng dedupe requestId ở runtime; không thay bằng mock.')
    t.blocked('Hai owner tranh cùng task: writer thứ hai bị từ chối', 'Không có endpoint assign/claim/owner; task projection không có trường owner. Không có bề mặt để tranh chấp.')
    t.blocked('Fencing token cũ không được ghi hoặc chuyển trạng thái', 'Không có đường ghi trạng thái (mọi method khác GET đều 405) và payload không có fencingToken; không có gì để so token cũ/mới.')
    t.blocked('Worker mất heartbeat/stop: handoff bị chặn tới khi xác minh ngừng ghi', 'Heartbeat luôn null (process tồn tại ≠ heartbeat) và không có endpoint handoff. Không thể kiểm chứng điều kiện chặn handoff.')
  } finally {
    await host.dispose().catch(async () => { await host.kill() })
  }
}
