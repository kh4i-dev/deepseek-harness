// 08-unload-observe.mjs — unload khi đang observe: phải chờ child process và
// listener đóng, không để process mồ côi.
//
// Hai mức:
//   A. Hợp đồng của seam quan sát (runObservationCommand): abort giữa lúc chạy ⇒
//      promise chỉ kết thúc khi process con đã chết, PID không còn sống.
//   B. Plugin thật (process con mount src/index.js): dispose ĐÚNG lúc một
//      /api/observe đang chạy ⇒ dispose phải chờ child process đóng, listener đóng,
//      và không còn descendant nào sau khi host thoát.

import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { startHost } from '../harness/app-host.mjs'
import { bearer, request } from '../harness/http.mjs'
import { descendantsOf, isAlive, waitFor } from '../harness/scratch.mjs'
import { runObservationCommand } from '../../../src/observe.js'
import { goalAdmittedEvent, receiptFixtures } from '../../fixtures/journal-events.mjs'

export const meta = {
  id: '08-unload-observe',
  title: 'Unload khi đang observe chờ child process và listener đóng, không mồ côi',
  kind: 'runtime',
  covers: ['unload-waits-children', 'no-orphan-process', 'listener-closed'],
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const OBSERVATION_CHILD = /pwsh|git|powershell/i

export async function run(t) {
  const scratch = t.scratch
  await t.check('A. runObservationCommand không kết thúc trước khi child process đóng', async () => {
    const pidFile = path.join(scratch.paths.artifacts, 'observed-child.pid')
    const controller = new AbortController()
    const pending = runObservationCommand(process.execPath, [path.resolve(import.meta.dirname, '../../fixtures/observed-child.mjs'), pidFile], controller.signal)
    const settled = pending.then(value => ({ ok: true, value }), error => ({ ok: false, error }))

    const started = await waitFor(() => existsSync(pidFile), { timeoutMs: 8000, intervalMs: 25 })
    if (!started) throw new Error('fixture không ghi PID — không kiểm chứng được hợp đồng đóng process')
    const childPid = Number((await readFile(pidFile, 'utf8')).trim())
    t.ok('fixture child đang sống trước khi abort', isAlive(childPid), { childPid })

    const abortedAt = Date.now()
    controller.abort()
    const outcome = await settled
    const settledAt = Date.now()
    const aliveAtSettle = isAlive(childPid)

    t.ok('abort làm lời gọi kết thúc bằng lỗi (không treo)', outcome.ok === false, { error: String(outcome.error?.name ?? outcome.error?.message) })
    t.ok('tại thời điểm promise kết thúc, child process đã chết', !aliveAtSettle, { childPid, aliveAtSettle })
    if (aliveAtSettle) await waitFor(() => !isAlive(childPid), { timeoutMs: 2000 })
    t.ok('không để child process mồ côi sau khi đóng', !isAlive(childPid), { childPid })
    t.record('observationCommand', { childPid, abortToSettleMs: settledAt - abortedAt, aliveAtSettle })
  })

  await t.check('B. dispose khi /api/observe đang chạy chờ child process và đóng listener', async () => {
    await scratch.writeJournal(goalAdmittedEvent())
    await scratch.writeReceipts(receiptFixtures())
    const host = await startHost({ scratch })
    const seen = new Map()
    try {
      const bearerHeaders = bearer(host.token)
      // Không mồi trước: cache quan sát 5s sẽ làm request thứ hai trả ngay và không
      // sinh child process, khiến phép đo "dispose chờ child" mất ý nghĩa.
      const inflight = request({ port: host.port, path: '/api/observe', headers: bearerHeaders })
      const sawChild = await waitFor(async () => {
        for (const child of await descendantsOf(host.pid)) if (OBSERVATION_CHILD.test(child.name)) seen.set(child.pid, child)
        return [...seen.keys()].length > 0
      }, { timeoutMs: 8000, intervalMs: 25 })
      t.record('childrenDuringObserve', [...seen.values()])

      const disposePromise = host.dispose()
      let settledWhileChildrenAlive = null
      if (sawChild) {
        const watched = [...seen.keys()].filter(isAlive)
        const deadline = Date.now() + 8000
        while (Date.now() < deadline && watched.some(isAlive)) {
          const race = await Promise.race([disposePromise.then(() => 'settled'), sleep(15).then(() => 'pending')])
          if (race === 'settled' && watched.some(isAlive)) {
            settledWhileChildrenAlive = { aliveChildren: watched.filter(isAlive) }
            break
          }
        }
      }
      t.ok('dispose không kết thúc khi child process quan sát còn sống', settledWhileChildrenAlive === null, settledWhileChildrenAlive ?? undefined)
      if (!sawChild) t.skip('quan sát kết thúc quá nhanh để quan sát child process', 'không bắt được descendant pwsh/git trong cửa sổ 8s; phần A vẫn chứng minh hợp đồng đóng process ở seam')

      const disposeResult = await disposePromise
      t.ok('host thoát sạch (exit code 0) sau dispose', disposeResult.exitCode === 0, disposeResult)

      const response = await inflight
      const acceptable = response.status === 200
        ? typeof response.json?.observedAt === 'string'
        : response.status === null || response.status === 503
      t.ok('request đang bay không nhận dữ liệu live sau khi runtime dừng', acceptable, { status: response.status, error: response.error ?? null, errorBody: response.json?.error ?? null })
      if (response.status === 503) t.eqStrict('503 nêu rõ runtime đang dừng', response.json?.error, 'Observation runtime stopping')

      const stillAlive = [...seen.keys()].filter(isAlive)
      t.eq('không còn child process nào sống sau dispose', stillAlive, [])
      t.eq('không còn descendant nào của host sau khi thoát', await descendantsOf(host.pid), [])

      const afterDispose = await request({ port: host.port, path: '/api/observe', headers: bearerHeaders })
      t.ok('listener đã đóng: không nhận request mới', afterDispose.status === null, { status: afterDispose.status, error: afterDispose.error })

      t.record('dispose', { disposeMs: disposeResult.disposeMs, totalMs: disposeResult.totalMs, exitCode: disposeResult.exitCode })
      t.record('inflightResponse', { status: response.status, elapsedMs: response.elapsedMs, error: response.error ?? null })
    } finally {
      if (!host.hasExited()) await host.kill()
    }
  })
}
