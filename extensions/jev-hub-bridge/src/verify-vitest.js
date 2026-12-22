// verify-vitest.js — run the Vitest files a worker wrote (opt-in: AXIO_VERIFY_VITEST=1).
//
// Vitest needs native addons and child processes (rollup, esbuild), so this is NOT a security boundary:
// a hostile test can start a process with the rights of the bridge user. The permission model still stops
// plain file access outside the run, and the run works on a copy, so an ordinary test cannot change the
// worktree or the project. Files git ignores (.env) are not copied and the environment is minimal.
import fs from 'node:fs'
import path from 'node:path'
import { stripVTControlCharacters } from 'node:util'
import { withProjectCopy } from './project-copy.js'
import { runTestProcess, testProcessEnv } from './verify-node-tests.js'

const VITEST_FILE = /\.(?:test|spec)\.[cm]?[jt]sx?$/i
const VITEST_IMPORT = /(?:from\s*|import\s*|require\(\s*)['"]vitest['"]/
const CONFIG_FILE = /^vite(?:st)?\.config\.[cm]?[jt]s$/
const MISSING_PACKAGE = /(?:Failed to resolve import|Cannot find (?:package|module)) ["']((?:@[\w.-]+\/)?[\w-][\w.-]*)(?:\/[^"']*)?["']/
const DEFAULT_TIMEOUT_MS = 120_000
const MAX_DETAIL_CHARS = 1200

// Node's own realpath reads every parent folder up to the drive root, which the permission model refuses;
// the native version asks the operating system instead.
const REALPATH_PRELOAD = `--import=data:text/javascript,${encodeURIComponent(`
import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
const { native } = fs.realpath
const nativeSync = fs.realpathSync.native
fs.realpath = Object.assign((...args) => native(...args), { native })
fs.realpathSync = Object.assign((...args) => nativeSync(...args), { native: nativeSync })
syncBuiltinESMExports()
`)}`

const unknown = (detail) => ({ ok: true, conclusive: false, detail })

/** Whether a declared write is a test file this verifier can run. */
export function isVitestFile(fullPath) {
  if (!VITEST_FILE.test(fullPath)) return false
  try { return VITEST_IMPORT.test(fs.readFileSync(fullPath, 'utf8')) } catch { return false }
}

function isDeclaredDependency(root, name) {
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
    return ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'].some((key) => Object.hasOwn(manifest[key] ?? {}, name))
  } catch { return false }
}

function failureDetail(output) {
  const at = output.search(/Failed (?:Tests|Suites) \d|Startup Error|No test files found/)
  return (at >= 0 ? output.slice(at) : output).split('\n').map((line) => line.trimEnd())
    .filter((line) => /[^\s⎯]/.test(line) && !/^\s+at |SecurityWarning/.test(line)).join('\n').trim().slice(0, MAX_DETAIL_CHARS)
}

/**
 * Run one Vitest file with the Vitest installed in the project.
 * @param {object} options
 * @param {string} options.workDir Worktree of the task.
 * @param {string} options.projectDir Project whose `node_modules` is used.
 * @param {string} options.testPath Test file, relative to the worktree.
 * @param {number} [options.timeoutMs] Time after which the run is killed and counts as failed.
 * @param {Record<string, unknown>} [options.env] Explicit task-declared environment for the test.
 * @returns {Promise<{ ok: boolean, conclusive: boolean, detail: string|null }>}
 */
export async function verifyVitest({ workDir, projectDir, testPath, timeoutMs = DEFAULT_TIMEOUT_MS, env }) {
  const installed = path.join(projectDir, 'node_modules')
  if (!fs.existsSync(path.join(installed, 'vitest', 'vitest.mjs'))) return unknown('test not run: vitest is not installed in the project')
  const outcome = await withProjectCopy({ workDir, projectDir }, async ({ scratch, root, temp, modules }) => {
    // Vite looks for a workspace root and a config in every parent folder; these files end the search inside the copy.
    const workspaceFile = path.join(root, 'pnpm-workspace.yaml')
    if (!fs.existsSync(workspaceFile)) fs.writeFileSync(workspaceFile, 'packages: []\n')
    if (!fs.readdirSync(root).some((name) => CONFIG_FILE.test(name))) fs.writeFileSync(path.join(root, 'vitest.config.mjs'), 'export default {}\n')

    // Vitest runs the test in a child process. Only flags in NODE_OPTIONS reach it in full, and a worker
    // thread (Vitest's other mode) would not be restricted at all.
    const permissions = [
      '--permission', '--allow-addons', '--allow-child-process',
      `--allow-fs-read=${scratch}`, `--allow-fs-read=${modules}`, `--allow-fs-write=${scratch}`, REALPATH_PRELOAD,
    ].map((flag) => `"${flag.replaceAll('\\', '\\\\')}"`).join(' ')
    const run = await runTestProcess([
      path.join(modules, 'vitest', 'vitest.mjs'), 'run', '--pool=forks',
      path.relative(workDir, path.resolve(workDir, testPath)).replaceAll('\\', '/'),
    ], { cwd: root, env: { ...testProcessEnv(temp, env), CI: '1', NODE_OPTIONS: permissions }, timeoutMs })

    if (run.spawnError) return unknown(`test not run: ${run.spawnError.message}`)
    if (run.timedOut) return { ok: false, conclusive: true, detail: `the test did not finish within ${timeoutMs} ms` }
    if (run.code === 0) return { ok: true, conclusive: true, detail: null }
    const output = stripVTControlCharacters(run.output)
    if (output.includes('ERR_ACCESS_DENIED')) return unknown('test result unknown in the verification sandbox: ERR_ACCESS_DENIED')
    if (output.includes('Startup Error')) return unknown(`test not run: vitest did not start: ${failureDetail(output)}`)
    // A declared package that is not installed yet says nothing about the code; an undeclared one is a mistake in it.
    const missing = MISSING_PACKAGE.exec(output)?.[1]
    if (missing && isDeclaredDependency(root, missing)) return unknown(`test result unknown: package ${missing} is declared but not installed in the project`)
    return { ok: false, conclusive: true, detail: failureDetail(output) || `vitest exited with code ${run.code}` }
  })
  return outcome.error ? unknown(`test not run: the worktree could not be copied: ${outcome.error.message}`) : outcome.value
}
