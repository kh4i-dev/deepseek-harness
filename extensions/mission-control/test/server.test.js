import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { apply } from '../src/index.js'

test('observation server denies unauthenticated, cross-site and mutation requests', async () => {
  const saved = { ...process.env }
  Object.assign(process.env, { AXIO_MC_PORT: '0', AXIO_MC_TOKEN: 'test-token-only-01234567890123456789', AXIO_MC_REPO: process.cwd(), AXIO_MC_GIT: process.execPath, AXIO_MC_POWERSHELL: process.execPath })
  let dispose
  let base
  await apply({ logger: { info: message => { const match = message.match(/http:\/\/127\.0\.0\.1:\d+$/); if (match) base = match[0] }, warn: () => {} }, effect: factory => { dispose = factory() } })
  try {
    const headers = { Authorization: `Bearer ${process.env.AXIO_MC_TOKEN}` }
    const unauthenticated = await fetch(base + '/api/observe')
    assert.equal(unauthenticated.status, 401)
    assert.equal(unauthenticated.headers.get('cache-control'), 'no-store')
    assert.equal(unauthenticated.headers.get('content-type'), 'application/json')
    assert.equal((await fetch(base + '/api/observe', { headers: { ...headers, Origin: 'http://attacker.invalid' } })).status, 403)
    assert.equal((await fetch(base + '/api/observe', { headers: { ...headers, 'Sec-Fetch-Site': 'cross-site' } })).status, 403)
    assert.equal((await fetch(base + '/api/observe', { method: 'POST', headers })).status, 405)
    const rebound = await new Promise((resolve, reject) => {
      http.get(base + '/api/observe', { headers: { ...headers, Host: 'attacker.invalid' } }, response => { response.resume(); resolve(response.statusCode) }).on('error', reject)
    })
    assert.equal(rebound, 403)
    const page = await (await fetch(base)).text()
    assert.ok(page.includes('AXIOREN Mission Control'))
    assert.ok(!page.includes(process.env.AXIO_MC_TOKEN))
  } finally {
    const disposed = dispose()
    assert.equal(typeof disposed.then, 'function')
    await disposed
    for (const key of ['AXIO_MC_PORT', 'AXIO_MC_TOKEN', 'AXIO_MC_REPO', 'AXIO_MC_GIT', 'AXIO_MC_POWERSHELL']) {
      if (saved[key] === undefined) delete process.env[key]
      else process.env[key] = saved[key]
    }
  }
})
