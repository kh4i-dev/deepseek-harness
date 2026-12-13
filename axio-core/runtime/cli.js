// axio-core/runtime/cli.js — Pha 3b: CLI mỏng (chỉ node builtins + axio-core/index.js).
// KHÔNG khai 'bin' trong package.json (AGENTS.md:13) — chạy: node axio-core/runtime/cli.js <cmd>.
// Lệnh: run | serve | status. Exit code: 0 khi done/sạch, 1 khi blocked/lỗi, 2 khi usage sai.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHttpProvider, runLoop, ContextFs } from '../index.js'
import { startAxioCoreServer, resolveApiKey } from './server.js'

function usage() {
  console.error(JSON.stringify({
    error: 'usage sai',
    usage: [
      'node axio-core/runtime/cli.js run --mode direct|orchestrated --cwd <dir> [--memo-key <k>] [--prompt <text>] [--max-turns <n>]',
      'node axio-core/runtime/cli.js serve [--port 0] [--token <t>]',
      'node axio-core/runtime/cli.js ui [--port 0] [--token <t>] [--cwd <dir>]  # daemon + Web Console',
      'node axio-core/runtime/cli.js status --run-dir <dir>',
    ],
  }))
  process.exit(2)
}

function parseArgs(argv) {
  const out = { _: [] }
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) { out._.push(argv[i]); continue }
    const name = argv[i].slice(2)
    const next = argv[i + 1]
    if (next === undefined || next.startsWith('--')) out[name] = true // flag boolean (kể cả flag cuối)
    else { out[name] = next; i += 1 }
  }
  return out
}

function providerFromEnv() {
  return createHttpProvider({
    baseUrl: process.env.AXIO_CORE_BASE_URL ?? 'https://integrate.api.nvidia.com/v1',
    apiKey: resolveApiKey(),
    model: process.env.AXIO_CORE_MODEL ?? 'z-ai/glm-5.3-flash',
    ...(process.env.AXIO_PROVIDER_TIMEOUT_MS ? { requestTimeoutMs: Number(process.env.AXIO_PROVIDER_TIMEOUT_MS) } : {}),
  })
}

async function cmdRun(args) {
  const mode = args.mode ?? 'direct'
  if (mode !== 'direct' && mode !== 'orchestrated') usage()
  const cwd = args.cwd
  if (typeof cwd !== 'string' || !existsSync(cwd)) usage()
  const prompt = args.prompt
  if (typeof prompt !== 'string' || prompt.length === 0) usage()
  const maxTurns = Number.isInteger(Number(args['max-turns'])) && Number(args['max-turns']) > 0 ? Number(args['max-turns']) : 25
  const res = await runLoop({
    provider: providerFromEnv(), prompt, cwd, ctxFs: ContextFs.forRun(cwd, `cli-${Date.now()}`), runId: `cli-${Date.now()}`, runRoot: cwd,
    requireExecution: mode === 'orchestrated', maxTurns,
    ...(args['memo-key'] ? { memoKey: String(args['memo-key']) } : {}),
    emit: (type, payload) => { if (payload?.usage) console.error(JSON.stringify({ event: type, turn: payload.turn, usage: payload.usage })) },
  })
  console.log(JSON.stringify({ status: res.status, reason: res.reason ?? null, output: res.output ?? null, stats: res.stats, refs: res.refs }))
  process.exitCode = res.status === 'done' ? 0 : 1
}

async function cmdServe(args) {
  const port = Number.isInteger(Number(args.port)) ? Number(args.port) : 0
  const handle = await startAxioCoreServer({ ...(args.token ? { token: String(args.token) } : {}), port })
  console.log(JSON.stringify({ url: `http://127.0.0.1:${handle.port}`, port: handle.port, token: handle.token }))
  const shutdown = async () => { await handle.close(); process.exit(0) }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}

/** ui (v1.1): daemon + Web Console — in URL + token (và defaultCwd nếu truyền) ra stdout. */
async function cmdUi(args) {
  const port = Number.isInteger(Number(args.port)) ? Number(args.port) : 0
  const cwdArg = typeof args.cwd === 'string' && args.cwd ? args.cwd : undefined
  const handle = await startAxioCoreServer({
    ...(args.token ? { token: String(args.token) } : {}),
    port,
    ...(cwdArg ? { cwd: cwdArg } : {}),
    ...(process.env.AXIO_PROVIDER_TIMEOUT_MS ? { requestTimeoutMs: Number(process.env.AXIO_PROVIDER_TIMEOUT_MS) } : {}),
  })
  console.log(JSON.stringify({ url: `http://127.0.0.1:${handle.port}/`, port: handle.port, token: handle.token, ...(cwdArg ? { defaultCwd: cwdArg } : {}) }))
  const shutdown = async () => { await handle.close(); process.exit(0) }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
  // Opt-in `--stdin-shutdown` (daemon child-managed): parent đóng stdin ⇒ dừng sạch exit 0.
  // Không bật mặc định vì stdin `ignore`/TTY sẽ bắn 'end' ngay làm daemon chết oan.
  if (args['stdin-shutdown'] === true || process.env.AXIO_UI_STDIN_SHUTDOWN === '1') {
    process.stdin.resume()
    process.stdin.on('end', shutdown)
  }
}

function cmdStatus(args) {
  const runDir = args['run-dir']
  if (typeof runDir !== 'string' || !existsSync(runDir)) usage()
  const runsRoot = join(runDir, '.axio', 'runs')
  const plansRoot = join(runDir, '.axio', 'plans')
  const runs = existsSync(runsRoot) ? readdirSync(runsRoot).filter((d) => existsSync(join(runsRoot, d, 'state.json'))).map((d) => {
    const state = JSON.parse(readFileSync(join(runsRoot, d, 'state.json'), 'utf8'))
    return { runId: d, status: state.status ?? null, reason: state.reason ?? null, stats: state.stats ?? null, planId: state.planId ?? null }
  }) : []
  const plans = existsSync(plansRoot) ? readdirSync(plansRoot).filter((f) => f.endsWith('.json')).map((f) => {
    const p = JSON.parse(readFileSync(join(plansRoot, f), 'utf8'))
    return { memoKey: f.replace(/\.json$/, ''), planId: p.planId ?? null, status: p.status ?? null, steps: Array.isArray(p.steps) ? p.steps.length : null }
  }) : []
  console.log(JSON.stringify({ runDir, runs, savedPlans: plans }))
}

const [cmd, ...rest] = process.argv.slice(2)
if (cmd === 'run') await cmdRun(parseArgs(rest))
else if (cmd === 'serve') await cmdServe(parseArgs(rest))
else if (cmd === 'ui') await cmdUi(parseArgs(rest))
else if (cmd === 'status') cmdStatus(parseArgs(rest))
else usage()
