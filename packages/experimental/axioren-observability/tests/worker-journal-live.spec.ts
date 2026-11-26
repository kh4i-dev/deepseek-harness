/**
 * G1.4 STEP 2 (live half): the REAL production delivery path — the service
 * polls $AXIO_HOME/events.jsonl with BridgeJournalPoller and turns worker.*
 * canonical lines into stored spans. The journal file here is written with the
 * exact envelope the worker-host journal owner produces (worker-host's own
 * suite proves real processes emit it); this test proves the observability
 * side of the chain reads the real file, not a synthetic ctx.emit.
 */
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import Loader from '@deepseek-ai/cordis-plugin-loader'
import Include from '@deepseek-ai/cordis-plugin-include'
import AxiorenService from '../src/index.ts'
import { requireService } from './require-service.ts'

const PLUGIN = '@deepseek-ai/dsh-axioren-observability'
const FLUSH_MS = 100
const POLL_MS = 50

interface CanonicalLine {
  eventId: string
  seq: number
  at: string
  type: string
  schemaVersion: number
  goalId?: string
  taskId?: string
  causationId: string
  payload: Record<string, unknown>
}

const workerLine = (seq: number, type: string, payload: Record<string, unknown>): CanonicalLine => ({
  eventId: `evt-${seq}`,
  seq,
  at: new Date().toISOString(),
  type,
  schemaVersion: 1,
  goalId: 'axio-goal-live',
  taskId: 'axio-goal-live-t1',
  causationId: 'att-live',
  payload: { workerId: 'w-live-1', attemptId: 'att-live', leaseGeneration: 1, hostInstanceId: 'host-live', ...payload },
})

describe('AXIOREN observability — live journal poller (worker.*)', () => {
  const roots: string[] = []
  afterAll(async () => {
    for (const root of roots) await rm(root, { recursive: true, force: true })
  })

  it('polls $AXIO_HOME/events.jsonl and stores worker lifecycle spans from the real file', async () => {
    const root = await mkdtemp(join(tmpdir(), 'axioren-live-'))
    roots.push(root)
    const storagePath = join(root, 'telemetry.db')
    const previousHome = process.env.AXIO_HOME
    process.env.AXIO_HOME = root
    try {
      await writeFile(join(root, 'cordis.yml'), [
        `- name: 'cordis:${PLUGIN}'`,
        '  config:',
        '    enabled: true',
        `    storagePath: ${JSON.stringify(storagePath)}`,
        `    dedupeFlushIntervalMs: ${FLUSH_MS}`,
        `    journalPollMs: ${POLL_MS}`,
      ].join('\n') + '\n')

      const ctx = new Context()
      ctx.baseUrl = pathToFileURL(root).href + '/'
      await ctx.plugin(Loader)
      ctx.loader.builtins.include = Include
      ctx.loader.builtins[PLUGIN] = AxiorenService
      await ctx.loader.create({ name: 'cordis:include', config: { path: pathToFileURL(join(root, 'cordis.yml')).href } })
      await ctx.loader.await()
      for (const entry of ctx.loader.entries()) await entry.fiber?.await()
      const service = requireService(ctx)
      expect(service.isActive).toBe(true)
      expect(existsSync(join(root, 'events.jsonl'))).toBe(false)

      // Real worker lifecycle arrives through the canonical journal file.
      appendFileSync(join(root, 'events.jsonl'), `${JSON.stringify(workerLine(1, 'worker.spawn-requested', { reason: 'spawn-intent' }))}\n`)
      appendFileSync(join(root, 'events.jsonl'), `${JSON.stringify(workerLine(2, 'worker.running', { pid: 5150 }))}\n`)
      appendFileSync(join(root, 'events.jsonl'), `${JSON.stringify(workerLine(3, 'worker.exited', { pid: 5150, exitCode: 1 }))}\n`)
      appendFileSync(join(root, 'events.jsonl'), `${JSON.stringify(workerLine(4, 'worker.lost', { reason: 'spawn-failed' }))}\n`)

      const deadline = Date.now() + 10_000
      while (Date.now() < deadline && service.queryCountSpans() < 4) {
        await new Promise(resolve => setTimeout(resolve, POLL_MS))
      }
      expect(service.queryCountSpans()).toBe(4)
      const spans = service.querySpans('bridge-axio-goal-live') as Array<{
        status: string
        data: { eventType: string; fields?: Record<string, unknown> }
      }>
      const byType = new Map(spans.map(span => [span.data.eventType, span]))
      expect(byType.get('worker.spawn-requested')?.data.fields?.workerId).toBe('w-live-1')
      expect(byType.get('worker.running')?.data.fields?.pid).toBe(5150)
      expect(byType.get('worker.exited')?.data.fields?.exitCode).toBe(1)
      expect(byType.get('worker.lost')?.status).toBe('error')

      // Re-polling the same file must not duplicate spans (seq watermark).
      await new Promise(resolve => setTimeout(resolve, POLL_MS * 6))
      expect(service.queryCountSpans()).toBe(4)

      for (const entry of ctx.loader.entries()) await entry.fiber?.dispose()
    } finally {
      if (previousHome === undefined) delete process.env.AXIO_HOME
      else process.env.AXIO_HOME = previousHome
    }
    expect(readFileSync(join(root, 'events.jsonl'), 'utf8').trim().split('\n')).toHaveLength(4)
  }, 30_000)
})
