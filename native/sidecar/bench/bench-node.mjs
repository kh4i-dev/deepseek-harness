// Node baseline benchmark against the REAL BridgeStore from git HEAD.
// Usage: node bench-node.mjs <path-to-store.js> <homeDir> <n> <mode: real|jsonl>
//   real  = full BridgeStore.append() (re-read log + fsync + fold + atomic state.json flush)
//   jsonl = only the canonical append (read log for head + open/append/fsync), no flush
// Prints one JSON line with the same stat keys as the Rust bench.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const { BridgeStore, readEventsFile } = await import(pathToFileURL(path.resolve(process.argv[2])).href);
const home = process.argv[3];
const n = Number(process.argv[4] || 2000);
const mode = process.argv[5] || 'real';

const eventsPath = path.join(home, 'events.jsonl');
const statePath = path.join(home, 'state.json');

function pct(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.ceil((sorted.length * p) / 100) - 1;
  return sorted[Math.min(idx, sorted.length - 1)];
}

const payload = (i) => ({
  taskId: `task-${String(i).padStart(6, '0')}`,
  executor: 'dsh',
  attempt: 1,
  note: 'x'.repeat(200),
  spec: { writes: [`src/file-${i}.ts`], complexity: 'low' },
});

fs.mkdirSync(home, { recursive: true });

let lat = [];
const t0 = performance.now();
if (mode === 'real') {
  const store = new BridgeStore(home);
  store.load();
  for (let i = 0; i < n; i++) {
    const t = performance.now();
    store.append('axio.task.dispatched', { taskId: `task-${String(i).padStart(6, '0')}`, payload: payload(i) });
    lat.push(performance.now() - t);
  }
} else {
  // raw canonical append, mirroring store.js lines 465-477 (read head + append + fsync)
  let head = 0;
  for (let i = 0; i < n; i++) {
    const t = performance.now();
    const raw = fs.existsSync(eventsPath) ? fs.readFileSync(eventsPath, 'utf8') : '';
    const lines = raw.split('\n').filter((l) => l.trim() !== '');
    head = lines.length ? JSON.parse(lines[lines.length - 1]).seq : 0;
    const event = { seq: head + 1, at: new Date().toISOString(), type: 'axio.task.dispatched', goalId: null, taskId: `task-${String(i).padStart(6, '0')}`, payload: payload(i) };
    const fd = fs.openSync(eventsPath, 'a');
    try { fs.writeFileSync(fd, `${JSON.stringify(event)}\n`, 'utf8'); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    lat.push(performance.now() - t);
  }
}
const totalMs = performance.now() - t0;

lat.sort((a, b) => a - b);
const readT = performance.now();
const events = readEventsFile(eventsPath);
const readMs = performance.now() - readT;

console.log(JSON.stringify({
  impl: 'node',
  mode,
  n,
  total_ms: totalMs,
  throughput_ev_per_s: n / (totalMs / 1000),
  append_p50_ms: pct(lat, 50),
  append_p95_ms: pct(lat, 95),
  append_p99_ms: pct(lat, 99),
  append_max_ms: lat[lat.length - 1] || 0,
  replay_read_ms: readMs,
  events_read_back: events.length,
  torn_tail: false,
  rss_mb: process.memoryUsage().rss / (1024 * 1024),
}));
