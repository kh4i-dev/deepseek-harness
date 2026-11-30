// Interop proof between the Node BridgeStore (HEAD) and the Rust sidecar binary.
// Usage: node interop.mjs <path-to-store.js> <path-to-axio-sidecar.exe> <workDir>
// Steps:
//  1. Node writes N events via real BridgeStore.append() -> rust `read` must validate 100%.
//  2. Rust `append-one` M more -> Node readEventsFile must see contiguous seqs + fold works.
//  3. Writer lock: while Node holds BEGIN IMMEDIATE, rust lock-test must fail writer-busy;
//     while rust holds it (spawned `serve`), Node acquireWriter() must throw writer-busy.
// Prints one JSON line with all check results.
const { BridgeStore, readEventsFile, foldEvents } = await import(
  (await import('node:url')).pathToFileURL(path.resolve(process.argv[2])).href
);
import { DatabaseSync } from 'node:sqlite';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const sidecar = process.argv[3];
const work = process.argv[4];
const home = path.join(work, 'home');
const N = 300;
const M = 25;
fs.rmSync(work, { recursive: true, force: true });
fs.mkdirSync(home, { recursive: true });

const results = {};
const run = (args) => JSON.parse(execFileSync(sidecar, args, { encoding: 'utf8' }).trim().split('\n').pop());

// 1. Node -> Rust
const store = new BridgeStore(home);
store.load();
store.acquireWriter();
for (let i = 0; i < N; i++) {
  store.append('axio.task.dispatched', { taskId: `t-${i}`, payload: { i, note: 'y'.repeat(150) } });
}
store.close();
results.node_writes = N;
const r1 = run(['read', '--home', home]);
results.rust_reads_node_log = { ok: r1.ok, events: r1.events, head: r1.head, expect_head: N };

// 2. Rust -> Node
for (let i = 0; i < M; i++) {
  const r = run(['append-one', '--home', home, '--type', 'axio.poc.rust', '--task-id', `r-${i}`, '--payload', JSON.stringify({ i })]);
  if (!r.ok) throw new Error('rust append failed: ' + JSON.stringify(r));
}
const events = readEventsFile(path.join(home, 'events.jsonl'));
const contiguous = events.every((e, idx) => e.seq === idx + 1);
const folded = foldEvents(events);
results.rust_appends = M;
results.node_reads_rust_log = { ok: contiguous && events.length === N + M, events: events.length, contiguous, fold_eventSeq: folded.eventSeq };

// 3a. Node holds lock -> rust must be refused
const db = new DatabaseSync(path.join(home, 'writer.sqlite'));
db.exec('PRAGMA busy_timeout=0; BEGIN IMMEDIATE');
let rust_refused = false;
try {
  run(['lock-test', '--home', home]);
} catch (e) {
  rust_refused = e.status === 3; // lock-test exits 3 when the writer lock is held elsewhere
}
db.exec('ROLLBACK');
db.close();
results.rust_refused_while_node_holds_lock = rust_refused;

// 3b. Rust holds lock (serve) -> Node acquireWriter must throw writer-busy
const port = 39871;
const srv = spawn(sidecar, ['serve', '--home', home, '--port', String(port)], { stdio: ['ignore', 'pipe', 'pipe'] });
await new Promise((res) => setTimeout(res, 800));
let node_refused = false;
try {
  const s2 = new BridgeStore(home);
  s2.acquireWriter();
} catch (e) {
  node_refused = e.code === 'writer-busy';
}
srv.kill();
results.node_refused_while_rust_holds_lock = node_refused;

// 4. rust serve append via TCP + node eventsSince sees it
const srv2 = spawn(sidecar, ['serve', '--home', home, '--port', String(port)], { stdio: ['ignore', 'pipe', 'pipe'] });
await new Promise((res) => setTimeout(res, 800));
import net from 'node:net';
const sock = net.createConnection(port, '127.0.0.1');
await new Promise((res) => sock.on('connect', res));
const send = (obj) => new Promise((res) => {
  let buf = '';
  const onData = (d) => { buf += d.toString(); if (buf.includes('\n')) { sock.off('data', onData); res(JSON.parse(buf.trim())); } };
  sock.on('data', onData);
  sock.write(JSON.stringify(obj) + '\n');
});
const appResp = await send({ op: 'append', type: 'axio.poc.tcp', taskId: 'tcp-1', payload: { via: 'tcp' } });
sock.end();
srv2.kill();
const tail = new BridgeStore(home).eventsSince(N + M);
results.tcp_append = { ok: appResp.ok, seq: appResp.event?.seq };
results.node_events_since_sees_tcp_event = tail.some((e) => e.type === 'axio.poc.tcp' && e.seq === N + M + 1);

results.all_ok = !!(r1.ok && results.rust_reads_node_log.head === N && contiguous && results.node_reads_rust_log.ok && rust_refused && node_refused && appResp.ok && results.node_events_since_sees_tcp_event);
console.log(JSON.stringify(results, null, 2));
process.exit(results.all_ok ? 0 : 1);
