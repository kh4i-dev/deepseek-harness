import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

// v1.0.1 temp teardown hygiene: mọi mkdtemp tự đăng ký và được dọn sau suite
// (rmSync maxRetries:3 retryDelay:50 — chống EBUSY/EPERM khi Windows còn giữ handle).
import {mkdtempSync as mkTempRaw, rmSync } from 'node:fs'
const TEMP_DIRS = []
const mkTempDir = (...args) => { const dir = mkTempRaw(...args); TEMP_DIRS.push(dir); return dir }
after(() => { for (const dir of TEMP_DIRS) { try { rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 }) } catch { /* handle còn mở trên Windows — temp-hygiene gate sẽ đo */ } } })
import os from 'node:os'
import path from 'node:path'
import { BridgeStore, readEventsFile } from '../src/store.js'
const fresh = () => mkTempDir(path.join(os.tmpdir(), 'axio-journal-'))

test('stale and corrupted snapshots rebuild from canonical log', () => {
  const root = fresh(), s = new BridgeStore(root); s.load(); s.append('first')
  const old = fs.readFileSync(s.statePath); s.append('second'); fs.writeFileSync(s.statePath, old)
  const resumed = new BridgeStore(root); resumed.load(); resumed.append('third')
  assert.deepEqual(readEventsFile(s.eventsPath).map(e => e.seq), [1, 2, 3])
  fs.writeFileSync(s.statePath, '{broken')
  const rebuilt = new BridgeStore(root); rebuilt.load(); assert.equal(rebuilt.eventSeq, 3)
})

test('append committed before checkpoint failure survives restart', () => {
  const s = new BridgeStore(fresh()); s.load(); s.append('first')
  s.flush = () => { throw new Error('simulated checkpoint crash') }
  assert.throws(() => s.append('second'), /checkpoint crash/)
  const resumed = new BridgeStore(s.homeDir); resumed.load(); assert.equal(resumed.eventSeq, 2)
  resumed.append('third'); assert.deepEqual(readEventsFile(s.eventsPath).map(e => e.seq), [1, 2, 3])
})

for (const tail of [JSON.stringify({seq:1,type:'conflicting'}), JSON.stringify({seq:3,type:'gap'})]) test(`invalid canonical tail blocks recovery: ${tail}`, () => {
  const s = new BridgeStore(fresh()); s.load(); s.append('first')
  fs.appendFileSync(s.eventsPath, tail+'\n')
  assert.throws(() => new BridgeStore(s.homeDir).load(), e => e.code === 'event-log-invalid')
})

// P0 torn-tail contract (master goal 2026-11-22): một dòng CUỐI hỏng do crash
// giữa write/fsync là "event chưa commit" — recovery giữ prefix, append sau đó
// truncate phần dở. Corruption KHÔNG phải torn tail (duplicate/gap) vẫn chặn.
test('torn tail from a mid-append crash recovers with the committed prefix', () => {
  const s = new BridgeStore(fresh()); s.load(); s.append('first')
  fs.appendFileSync(s.eventsPath, '{"seq":2') // dở — chưa fsync, chưa commit
  const resumed = new BridgeStore(s.homeDir)
  resumed.load()
  assert.equal(resumed.eventSeq, 1, 'chỉ prefix đã commit được nhận')
  assert.ok(resumed.tornTailRecovered, 'diagnostic torn-tail được ghi nhận')
  resumed.append('second')
  assert.deepEqual(readEventsFile(s.eventsPath).map(e => e.seq), [1, 2], 'append sau recovery truncate phần dở, không corrupt middle')
})

test('single writer blocks concurrent owner and releases on close', () => {
  const root = fresh(), a = new BridgeStore(root), b = new BridgeStore(root)
  a.acquireWriter()
  try { assert.throws(() => b.acquireWriter(), e => e.code === 'writer-busy') } finally { a.close() }
  b.acquireWriter(); b.close()
})
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

test('real crashes before append, after fsync and during checkpoint preserve history',()=>{
  const moduleUrl=pathToFileURL(path.resolve(import.meta.dirname,'../src/store.js')).href
  for(const phase of ['before','after','checkpoint']) {
    const root=fresh(), s=new BridgeStore(root);s.load();s.append('first')
    const script=`import(${JSON.stringify(moduleUrl)}).then(({BridgeStore})=>{const s=new BridgeStore(${JSON.stringify(root)});s.load();${phase==='before'?'process.exit(23)':`s.flush=()=>{${phase==='checkpoint'?`require('node:fs').writeFileSync(s.statePath+'.tmp','{broken');`:''}process.exit(23)};s.append('second')`}})`
    const child=spawnSync(process.execPath,['-e',script],{encoding:'utf8',timeout:30000})
    assert.equal(child.status,23,child.stderr)
    const recovered=new BridgeStore(root);recovered.load();assert.equal(recovered.eventSeq,phase==='before'?1:2)
    recovered.append('last');assert.deepEqual(readEventsFile(s.eventsPath).map(e=>e.seq),phase==='before'?[1,2]:[1,2,3])
  }
})

test('a long history is not read again for each append', () => {
  const s = new BridgeStore(fresh()); s.load(); s.append('first')
  const real = fs.readFileSync
  let reads = 0
  fs.readFileSync = (file, ...rest) => { if (file === s.eventsPath) reads++; return real(file, ...rest) }
  try {
    for (let i = 0; i < 20; i++) { s.append('more', { payload: { text: 'tiếng Việt' } }); s.eventsSince(i) }
  } finally { fs.readFileSync = real }
  assert.equal(reads, 0)
  assert.deepEqual(s.eventsSince(0), readEventsFile(s.eventsPath))
  assert.deepEqual(s.eventsSince(19, 1).map((e) => e.seq), [20])
  s.eventsSince(20)[0].payload.text = 'changed by a caller'
  assert.equal(s.eventsSince(20)[0].payload.text, 'tiếng Việt')
})

test('a journal changed by someone else is read and validated again', () => {
  const s = new BridgeStore(fresh()); s.load(); s.append('first'); s.append('second')
  fs.appendFileSync(s.eventsPath, JSON.stringify({ seq: 3, at: null, type: 'foreign', payload: {} }) + '\n')
  assert.deepEqual(s.eventsSince(0).map((e) => e.type), ['first', 'second', 'foreign'])
  assert.throws(() => s.append('third'), /stale/)

  const b = new BridgeStore(fresh()); b.load(); b.append('first'); b.append('second')
  fs.writeFileSync(b.eventsPath, fs.readFileSync(b.eventsPath, 'utf8').replace('"seq":1', '"seq"x1'))
  fs.utimesSync(b.eventsPath, new Date(), new Date(Date.now() + 1000)) // the clock may not have moved since the append
  assert.throws(() => b.eventsSince(0), (e) => e.code === 'event-log-invalid')
  assert.throws(() => b.append('third'), (e) => e.code === 'event-log-invalid')
})
