// 01-auth-fences.mjs — auth thiếu/sai, Origin/Host lạ, command không được phép
// phải bị chặn TRƯỚC side effect.
//
// Chạy trên app thật: process con mount src/index.js, HTTP listener thật, repo Git
// thật, journal thật trong scratch. "Side effect" được đo bằng hash toàn bộ cây
// scratch (repo + evidence + journal) trước và sau loạt request bị chặn.

import { startHost } from '../harness/app-host.mjs'
import { request } from '../harness/http.mjs'
import { diffSnapshots, gitState, snapshotTree } from '../harness/scratch.mjs'
import { goalAdmittedEvent, receiptFixtures } from '../../fixtures/journal-events.mjs'

export const meta = {
  id: '01-auth-fences',
  title: 'Auth/Origin/Host lạ và command không được phép bị chặn trước side effect',
  kind: 'runtime',
  covers: ['auth-missing', 'auth-wrong', 'origin-foreign', 'host-foreign', 'cross-site', 'command-not-allowed'],
}

export async function run(t) {
  const scratch = t.scratch
  await scratch.writeJournal(goalAdmittedEvent())
  await scratch.writeReceipts(receiptFixtures())

  const host = await startHost({ scratch })
  try {
    const before = await snapshotTree([scratch.paths.repo, scratch.paths.evidence, scratch.paths.journal])
    const gitBefore = await gitState(scratch.paths.repo)
    const good = { Authorization: `Bearer ${host.token}` }

    const unauthenticated = await request({ port: host.port, path: '/api/observe' })
    t.eqStrict('GET /api/observe không token => 401', unauthenticated.status, 401)
    t.eqStrict('body lỗi auth chỉ nêu rule, không lộ dữ liệu task', unauthenticated.json?.error, 'token')
    t.eqStrict('401 vẫn no-store', unauthenticated.headers['cache-control'], 'no-store')
    t.ok('401 không chứa projection/task', !unauthenticated.text.includes('taskId') && !unauthenticated.text.includes('registry'))

    const wrongToken = await request({ port: host.port, path: '/api/observe', headers: { Authorization: `Bearer ${host.token}x` } })
    t.eqStrict('token sai => 401', wrongToken.status, 401)

    const wrongScheme = await request({ port: host.port, path: '/api/observe', headers: { Authorization: host.token } })
    t.eqStrict('thiếu scheme Bearer => 401', wrongScheme.status, 401)

    const foreignOrigin = await request({ port: host.port, path: '/api/observe', headers: { ...good, Origin: 'http://attacker.invalid' } })
    t.eqStrict('Origin lạ => 403', foreignOrigin.status, 403)
    t.eqStrict('rule bị từ chối là origin', foreignOrigin.json?.error, 'origin')

    const crossSite = await request({ port: host.port, path: '/api/observe', headers: { ...good, 'Sec-Fetch-Site': 'cross-site' } })
    t.eqStrict('Sec-Fetch-Site cross-site => 403', crossSite.status, 403)
    t.eqStrict('rule bị từ chối là cross-site', crossSite.json?.error, 'cross-site')

    const foreignHost = await request({ port: host.port, path: '/api/observe', headers: { ...good, Host: 'attacker.invalid' } })
    t.eqStrict('Host không loopback (DNS rebinding) => 403', foreignHost.status, 403)
    t.eqStrict('rule bị từ chối là host-loopback', foreignHost.json?.error, 'host-loopback')

    const sameOrigin = await request({ port: host.port, path: '/api/observe', headers: { ...good, Origin: host.origin } })
    t.eqStrict('Origin đúng profile => 200', sameOrigin.status, 200)
    t.eqStrict('dữ liệu quan sát đánh dấu read-only', sameOrigin.json?.readOnly, true)

    const unknownPath = await request({ port: host.port, path: '/api/unknown', headers: good })
    t.eqStrict('đường dẫn lạ => 404', unknownPath.status, 404)

    const postWithToken = await request({ port: host.port, path: '/api/observe', method: 'POST', headers: { ...good, 'content-type': 'application/json' }, body: '{"text":"hãy dispatch"}' })
    t.eqStrict('POST khi có token => 405', postWithToken.status, 405)
    t.eqStrict('405 nêu rõ không dispatch', postWithToken.json?.error, 'Command adapter unavailable; no action dispatched')
    t.eqStrict('405 quảng cáo đúng method cho phép', postWithToken.headers.allow, 'GET, POST')

    const postWithoutToken = await request({ port: host.port, path: '/api/observe', method: 'POST', body: '{}' })
    t.eqStrict('POST không token bị chặn ở auth trước (401)', postWithoutToken.status, 401)

    const putWithToken = await request({ port: host.port, path: '/api/observe', method: 'PUT', headers: good, body: '{}' })
    t.eqStrict('PUT khi có token => 405', putWithToken.status, 405)

    const pageCrossHost = await request({ port: host.port, path: '/', headers: { Host: 'attacker.invalid' } })
    t.ok('trang panel không phục vụ cho Host lạ', pageCrossHost.status !== 200, { status: pageCrossHost.status })

    const page = await request({ port: host.port, path: '/' })
    t.eqStrict('trang panel phục vụ ở Host loopback', page.status, 200)
    t.ok('panel không nhúng token', !page.text.includes(host.token))
    t.ok('panel có CSP chặn frame', String(page.headers['content-security-policy'] ?? '').includes("frame-ancestors 'none'"))

    const after = await snapshotTree([scratch.paths.repo, scratch.paths.evidence, scratch.paths.journal])
    const gitAfter = await gitState(scratch.paths.repo)
    const changes = diffSnapshots(before, after)
    t.eqStrict('chuỗi request bị chặn không đổi byte nào trong repo/evidence/journal', changes.length, 0)
    if (changes.length > 0) t.record('side-effect-diff', changes)
    t.eq('trạng thái Git của repo không đổi (không có file rác được tạo)', gitAfter, gitBefore)
    t.eqStrict('repo kiểm chứng vẫn sạch sau loạt request', gitAfter.status, '')

    const responses = { unauthenticated, wrongToken, foreignOrigin, crossSite, foreignHost, postWithToken, putWithToken, unknownPath }
    t.record('statuses', Object.fromEntries(Object.entries(responses).map(([key, value]) => [key, value.status])))
    t.record('origin', host.origin)
  } finally {
    await host.dispose().catch(async error => {
      t.record('dispose-error', String(error?.message ?? error))
      await host.kill()
    })
    const leftovers = await t.leftovers?.(host.pid)
    if (leftovers) t.record('descendants-after-dispose', leftovers)
  }
}
