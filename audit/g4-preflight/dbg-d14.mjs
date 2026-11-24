import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
const require = createRequire('E:/Workspace/Projects/Axioren/packages/subprocess/worker-host/package.json')
const wh = require('E:/Workspace/Projects/Axioren/packages/subprocess/worker-host/lib/index.js')
const brand = require('E:/Workspace/Projects/Axioren/packages/util/brand/lib/index.js')

const dir = mkdtempSync(join(tmpdir(), 'dbg-d14-'))
const journal = new wh.WorkerJournal(join(dir, 'events.jsonl'))
const host = new wh.Win32ProcessWorkerHost({
  hostInstanceId: brand.brandString('dbg'),
  runtimeAdapterId: brand.brandString('win32-job'),
  cwd: process.cwd(),
  stdioMode: 'pipe',
  lifecycleSink: journal,
  stdioOptions: { maxFrameBytes: 2048 },
})
const CHILD = `process.stdout.write('a'.repeat(50000)); setTimeout(() => process.exit(0), 300)`
const record = await host.spawnWorker({
  workerId: brand.brandString('w-dbg'),
  attemptId: brand.brandString('a1'),
  leaseGeneration: brand.brandNumber(1),
  taskId: brand.brandString('t1'),
  commandLine: process.execPath,
  args: ['-e', CHILD],
})
const cmd = { workerId: record.workerId, attemptId: record.attemptId, leaseGeneration: record.identity.leaseGeneration }
const adapter = host.stdioAdapter(cmd)
adapter.on('frame.invalid', e => console.log('EVENT frame.invalid', JSON.stringify(e)))
adapter.on('frame', f => console.log('EVENT frame', f.type, f.error?.code))
for (let i = 0; i < 20; i++) {
  await new Promise(r => setTimeout(r, 250))
  if (host.getStatus(cmd).state === 'exited') break
}
console.log('stats', JSON.stringify(host.readWorkerOutput(cmd).stats ?? 'n/a'))
console.log('journal types', journal.readWorkerEvents().map(e => e.type))
await host.dispose()
process.exit(0)
