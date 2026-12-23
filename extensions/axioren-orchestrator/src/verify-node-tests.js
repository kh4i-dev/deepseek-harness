// verify-node-tests.js — run the `node:test` files a worker wrote, instead of only checking they exist.
//
// The file is model-written code, so it runs under Node's permission model: it can read its own
// worktree, write only a private temporary directory, and cannot start processes or load addons.
// Network access is not restricted by that model. Secrets are kept out by passing a minimal environment.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { forceKillChild } from './executors/cli-agent-adapter.js'
import { allowedTaskEnv } from './executors/cli-env.js'

const NODE_TEST_FILE = /\.test\.[cm]?js$/i
const NODE_TEST_IMPORT = /(?:from\s*|import\s*|require\(\s*)['"]node:test['"]/
const DEFAULT_TIMEOUT_MS = 30_000
const MAX_OUTPUT_CHARS = 200_000
const MAX_DETAIL_CHARS = 700
// A package that is not installed in the worktree, or an action the sandbox refuses, says nothing
// about the worker's code. A missing relative or absolute file does.
const INCONCLUSIVE = [/ERR_ACCESS_DENIED/, /Cannot find (?:package|module) '(?![./\\]|[a-zA-Z]:|file:)[^']+'/]

/** Whether a declared write is a test file this verifier can run. */
export function isNodeTestFile(fullPath) {
  if (!NODE_TEST_FILE.test(fullPath)) return false
  try { return NODE_TEST_IMPORT.test(fs.readFileSync(fullPath, 'utf8')) } catch { return false }
}

function failureDetail(output) {
  const at = output.lastIndexOf('failing tests:')
  const text = at >= 0 ? output.slice(at + 'failing tests:'.length) : output
  return text.split('\n').map((line) => line.trimEnd()).filter((line) => line.trim() !== '' && !/^\s+at /.test(line)).join('\n').trim().slice(0, MAX_DETAIL_CHARS)
}

/**
 * Environment of a test run: enough to start, the explicitly declared task env,
 * and no secret of the bridge. Task-declared env is the only caller-provided input;
 * parent process variables are never inherited.
 * @param {string} tempDir Temporary directory for TMP variables.
 * @param {Record<string, unknown>} [extraEnv] Explicit task env values (strings only).
 * @returns {Record<string, string>}
 */
export function testProcessEnv(tempDir, extraEnv = {}) {
  const env = {
    PATH: process.env.PATH ?? '', TEMP: tempDir, TMP: tempDir, TMPDIR: tempDir, NO_COLOR: '1',
    ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
  }
  const extra = allowedTaskEnv(extraEnv)
  const protectedKeys = new Set(['PATH', 'TEMP', 'TMP', 'TMPDIR', 'SYSTEMROOT', 'NO_COLOR', 'NODE_OPTIONS'])
  for (const key of Object.keys(extra)) {
    if (protectedKeys.has(key.toUpperCase())) delete extra[key]
  }
  return { ...env, ...extra }
}

/**
 * Run Node with `args` and collect its output, killing the process tree after `timeoutMs`.
 * @returns {Promise<{ code: number|null, output: string, timedOut: boolean, spawnError?: Error }>}
 */
export function runTestProcess(args, { cwd, env, timeoutMs }) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
    let output = ''
    let timedOut = false
    let drainTimer = null
    const collect = (chunk) => { if (output.length < MAX_OUTPUT_CHARS) output += chunk }
    child.stdout.setEncoding('utf8').on('data', collect)
    child.stderr.setEncoding('utf8').on('data', collect)
    const timer = setTimeout(() => { timedOut = true; forceKillChild(child) }, timeoutMs)
    // A process the test leaves behind keeps the pipes open; do not wait for it.
    child.once('exit', () => { drainTimer = setTimeout(() => { child.stdout.destroy(); child.stderr.destroy() }, 1000) })
    const finish = (result) => { clearTimeout(timer); clearTimeout(drainTimer); resolve({ output, timedOut, ...result }) }
    child.once('error', (error) => finish({ code: null, spawnError: error }))
    child.once('close', (code) => finish({ code }))
  })
}

/**
 * Run one test file.
 * @param {object} options
 * @param {string} options.workDir Worktree of the task.
 * @param {string} options.testPath Test file, relative to the worktree.
 * @param {number} [options.timeoutMs] Time after which the run is killed and counts as failed.
 * @param {Record<string, unknown>} [options.env] Explicit task-declared environment for the test.
 * @returns {Promise<{ ok: boolean, conclusive: boolean, detail: string|null }>}
 */
export async function verifyNodeTest({ workDir, testPath, timeoutMs = DEFAULT_TIMEOUT_MS, env }) {
  // The permission model compares real paths; a Windows 8.3 alias would be refused.
  const root = fs.realpathSync.native(workDir)
  const scratch = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'axio-node-test-')))
  try {
    const run = await runTestProcess([
      '--permission', `--allow-fs-read=${root}`, `--allow-fs-read=${scratch}`, `--allow-fs-write=${scratch}`,
      '--test', '--test-isolation=none', '--test-force-exit', '--test-reporter=spec',
      // Node reads this argument as a glob, where a backslash is an escape: pass it relative, with slashes.
      path.relative(root, path.resolve(root, testPath)).replaceAll('\\', '/'),
    ], { cwd: root, env: testProcessEnv(scratch, env), timeoutMs })
    if (run.spawnError) return { ok: true, conclusive: false, detail: `test not run: ${run.spawnError.message}` }
    if (run.timedOut) return { ok: false, conclusive: true, detail: `the test did not finish within ${timeoutMs} ms` }
    if (run.code === 0) return { ok: true, conclusive: true, detail: null }
    const reason = INCONCLUSIVE.map((pattern) => pattern.exec(run.output)?.[0]).find(Boolean)
    if (reason) return { ok: true, conclusive: false, detail: `test result unknown in the verification sandbox: ${reason}` }
    return { ok: false, conclusive: true, detail: failureDetail(run.output) || `node --test exited with code ${run.code}` }
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
  }
}
