// run-acceptance.mjs — runner acceptance của Mission Control.
//
//   node extensions/mission-control/test/acceptance/run-acceptance.mjs
//   node .../run-acceptance.mjs --only=01-auth-fences,10-gui-panel
//   node .../run-acceptance.mjs --out <dir>        (mặc định .artifacts/run-<ts>)
//
// Mỗi case nhận một scratch riêng (temp dir + repo Git + journal + receipt), tự cấp
// port, và luôn cleanup — kể cả khi case ném lỗi. Kết quả ghi một file evidence JSON
// có cấu trúc; runner exit 1 khi có bất kỳ check FAIL.

import { execFile } from 'node:child_process'
import { copyFile, mkdir, readdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import os from 'node:os'
import path from 'node:path'

import { createCase } from './harness/evidence.mjs'
import { createScratch, descendantsOf } from './harness/scratch.mjs'

const exec = promisify(execFile)
const HERE = path.dirname(fileURLToPath(import.meta.url))

function parseArgs(argv) {
  const options = { only: null, out: null, quiet: false }
  for (const arg of argv) {
    if (arg.startsWith('--only=')) options.only = arg.slice('--only='.length).split(',').map(value => value.trim()).filter(Boolean)
    else if (arg.startsWith('--out=')) options.out = arg.slice('--out='.length)
    else if (arg === '--quiet') options.quiet = true
  }
  return options
}

async function gitValue(args) {
  try {
    const { stdout } = await exec('git', args, { cwd: HERE, windowsHide: true })
    return stdout.trim()
  } catch {
    return null
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  const stamp = new Date().toISOString().replaceAll(':', '-').replace(/\..+$/, '')
  const outDir = path.resolve(options.out ?? path.join(HERE, '.artifacts', `run-${stamp}`))
  await mkdir(path.join(outDir, 'artifacts'), { recursive: true })

  const files = (await readdir(path.join(HERE, 'cases'))).filter(name => name.endsWith('.mjs')).sort()
  const modules = []
  for (const file of files) {
    const loaded = await import(new URL(`./cases/${file}`, import.meta.url))
    if (!loaded.meta || typeof loaded.run !== 'function') throw new Error(`case ${file} thiếu meta/run`)
    if (options.only && !options.only.includes(loaded.meta.id)) continue
    modules.push({ file, ...loaded })
  }
  if (modules.length === 0) throw new Error(`không có case nào khớp --only=${options.only?.join(',')}`)

  const run = {
    schema: 'axioren.mission-control.acceptance/v1',
    startedAt: new Date().toISOString(),
    finishedAt: null,
    runner: { file: 'extensions/mission-control/test/acceptance/run-acceptance.mjs', argv: process.argv.slice(2) },
    environment: {
      node: process.version,
      platform: `${process.platform}-${process.arch}`,
      osRelease: os.release(),
      hostname: os.hostname(),
      cpuCount: os.cpus().length,
    },
    target: {
      extension: 'extensions/mission-control',
      branch: await gitValue(['rev-parse', '--abbrev-ref', 'HEAD']),
      baseCommit: await gitValue(['rev-parse', 'HEAD']),
      worktree: await gitValue(['rev-parse', '--show-toplevel']),
    },
    limitations: [
      'Mission Control được mount qua đúng seam sản phẩm (Cordis apply(ctx) trong src/index.js) trong process con riêng; chưa boot toàn bộ DSH host vì worktree này không có node_modules/build artifacts.',
      'Command plane (dispatch theo requestId, owner contention, fencing token, handoff theo heartbeat) chưa tồn tại trong backend — các mục đó ghi BLOCKED, không dùng mock để lấy PASS.',
      'API.md do Integrator cung cấp chưa có trong worktree tại thời điểm viết; hợp đồng được đọc từ src/index.js, src/observe.js và src/panel.html.',
    ],
    cases: [],
  }

  const say = line => { if (!options.quiet) process.stdout.write(`${line}\n`) }

  for (const module of modules) {
    say(`\n▶ ${module.meta.id} — ${module.meta.title}`)
    const context = createCase({ id: module.meta.id, title: module.meta.title, kind: module.meta.kind, covers: module.meta.covers ?? [] })
    let scratch = null
    let error = null
    try {
      scratch = await createScratch(module.meta.id.slice(0, 12))
      context.scratch = scratch
      context.leftovers = pid => descendantsOf(pid)
      await module.run(context)
    } catch (thrown) {
      error = thrown
    } finally {
      const result = context.finish(error)
      if (scratch) {
        for (const artifact of result.artifacts) {
          try {
            const target = path.join(outDir, 'artifacts', `${result.id}-${artifact.name}${path.extname(artifact.path)}`)
            await copyFile(artifact.path, target)
            artifact.copiedTo = target
          } catch (copyError) {
            artifact.copyError = copyError.message
          }
        }
        try {
          await scratch.cleanup()
          result.scratch = { root: scratch.root, cleaned: true }
        } catch (cleanupError) {
          result.scratch = { root: scratch.root, cleaned: false, error: cleanupError.message }
        }
      }
      run.cases.push(result)
      const counts = result.counts
      say(`  ${result.status}  pass=${counts.pass} fail=${counts.fail} blocked=${counts.blocked} skip=${counts.skip}  (${result.elapsedMs}ms)`)
      for (const check of result.checks) {
        if (check.status === 'pass') continue
        say(`    - [${check.status}] ${check.name}${check.detail ? `: ${typeof check.detail === 'string' ? check.detail : JSON.stringify(check.detail)}` : ''}`)
      }
    }
  }

  const totals = { pass: 0, fail: 0, blocked: 0, skip: 0, cases: run.cases.length }
  for (const result of run.cases) for (const key of ['pass', 'fail', 'blocked', 'skip']) totals[key] += result.counts[key]
  run.finishedAt = new Date().toISOString()
  run.summary = {
    ...totals,
    caseStatus: run.cases.reduce((accumulator, result) => { accumulator[result.status] = (accumulator[result.status] ?? 0) + 1; return accumulator }, {}),
    verdict: totals.fail > 0 ? 'FAIL' : totals.blocked > 0 ? 'BLOCKED' : 'PASS',
  }

  const evidencePath = path.join(outDir, 'evidence.json')
  await writeFile(evidencePath, `${JSON.stringify(run, null, 2)}\n`, 'utf8')

  say('')
  for (const result of run.cases) say(`${result.status.padEnd(8)} ${result.id}  ${result.title}`)
  say('')
  say(`Tổng: case=${totals.cases} pass=${totals.pass} fail=${totals.fail} blocked=${totals.blocked} skip=${totals.skip} ⇒ ${run.summary.verdict}`)
  say(`Evidence: ${evidencePath}`)
  process.exitCode = totals.fail > 0 ? 1 : 0
}

await main()
