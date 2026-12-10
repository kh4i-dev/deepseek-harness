// Diag: fold the newest gate35 harness journal and inspect the worker field.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ext = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../extensions/jev-hub-bridge')
const tmp = os.tmpdir()
const roots = fs.readdirSync(tmp).filter(n => n.startsWith('axio-gate35-')).map(n => path.join(tmp, n))
roots.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
const j = path.join(roots[0], 'bridge-home', 'events.jsonl')
console.log('journal:', j)
const { foldEvents } = await import(`file:///${path.join(ext, 'src/store.js').replace(/\\/g, '/')}`)
const { buildOrchestrationViews } = await import(`file:///${path.join(ext, 'src/orchestration-views.js').replace(/\\/g, '/')}`)
const { buildOrchestrationProjection } = await import(`file:///${path.join(ext, 'src/projection.js').replace(/\\/g, '/')}`)
const events = fs.readFileSync(j, 'utf8').split('\n').filter(l => l.trim().startsWith('{')).map(l => JSON.parse(l))
const state = foldEvents(events)
const t = state.tasks[state.tasks.length - 1]
console.log('task', t.taskId, 'dsh=', JSON.stringify(t.dsh))
const projection = buildOrchestrationProjection(events)
const views = buildOrchestrationViews(projection, events)
const bt = views.board.goals.flatMap(g => g.tasks).find(x => x.taskId === t.taskId)
console.log('board worker=', JSON.stringify(bt?.worker))
