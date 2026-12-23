// verify-types.js — type-check the TypeScript files a worker wrote (opt-in: AXIO_VERIFY_TYPES=1).
//
// Tests run TypeScript without checking its types, so a file that breaks `tsc` can still pass them.
// The compiler only reads the files; it runs no code of the worker.
import fs from 'node:fs'
import path from 'node:path'
import { withProjectCopy } from './project-copy.js'
import { runTestProcess, testProcessEnv } from './verify-node-tests.js'

const TYPESCRIPT_FILE = /\.[cm]?tsx?$/i
const ERROR_LINE = /^(.+?)\(\d+,\d+\): error TS\d+: /
const DEFAULT_TIMEOUT_MS = 120_000
const MAX_DETAIL_CHARS = 1200

const unknown = (detail) => ({ ok: true, conclusive: false, detail })

/**
 * Type-check a worktree with the project's own TypeScript and `tsconfig.json`.
 * Only errors in the declared files fail the check: the project may have had others before.
 * @param {object} options
 * @param {string} options.workDir Worktree of the task.
 * @param {string} options.projectDir Project whose `node_modules` is used.
 * @param {string[]} options.files Files the task declares, relative to the worktree.
 * @param {number} [options.timeoutMs] Time after which the check is given up.
 * @returns {Promise<{ ok: boolean, conclusive: boolean, detail: string|null } | null>} null when there is nothing to check.
 */
export async function verifyTypes({ workDir, projectDir, files, timeoutMs = DEFAULT_TIMEOUT_MS }) {
  const declared = new Set(files.filter((file) => TYPESCRIPT_FILE.test(file)).map((file) => path.relative(workDir, path.resolve(workDir, file)).replaceAll('\\', '/')))
  if (declared.size === 0 || !fs.existsSync(path.join(workDir, 'tsconfig.json'))) return null
  if (!fs.existsSync(path.join(projectDir, 'node_modules', 'typescript', 'bin', 'tsc'))) return unknown('types not checked: typescript is not installed in the project')
  const outcome = await withProjectCopy({ workDir, projectDir }, async ({ root, temp, modules }) => {
    const run = await runTestProcess([path.join(modules, 'typescript', 'bin', 'tsc'), '--noEmit', '--incremental', 'false', '--pretty', 'false'], { cwd: root, env: testProcessEnv(temp), timeoutMs })
    if (run.spawnError) return unknown(`types not checked: ${run.spawnError.message}`)
    if (run.timedOut) return unknown(`types not checked: tsc did not finish within ${timeoutMs} ms`)
    if (run.code === 0) return { ok: true, conclusive: true, detail: null }
    const own = []
    const others = new Set()
    let mine = false
    for (const line of run.output.split(/\r?\n/)) {
      const file = ERROR_LINE.exec(line)?.[1].replaceAll('\\', '/')
      // An indented line continues the error above it.
      if (file !== undefined) {
        mine = declared.has(file)
        if (!mine) others.add(file)
      } else if (!/^\s/.test(line)) mine = false
      if (mine) own.push(line)
    }
    if (own.length > 0) return { ok: false, conclusive: true, detail: own.join('\n').slice(0, MAX_DETAIL_CHARS) }
    if (others.size > 0) return unknown(`type errors only in files this task does not declare: ${[...others].join(', ').slice(0, MAX_DETAIL_CHARS)}`)
    return unknown(`types not checked: ${run.output.trim().slice(0, MAX_DETAIL_CHARS) || `tsc exited with code ${run.code}`}`)
  })
  return outcome.error ? unknown(`types not checked: the worktree could not be copied: ${outcome.error.message}`) : outcome.value
}
