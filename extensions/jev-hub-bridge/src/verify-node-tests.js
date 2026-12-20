// verify-node-tests.js — run the `node:test` files a worker wrote, instead of only checking they exist.
//
// The file is model-written code, so it runs under Node's permission model: it can read its own
// worktree, write only a private temporary directory, and cannot start processes or load addons.
// Network access is not restricted by that model. Secrets are kept out by passing a minimal environment.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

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
 * Run one test file.
 * @param {object} options
 * @param {string} options.workDir Worktree of the task.
 * @param {string} options.testPath Test file, relative to the worktree.
 * @param {number} [options.timeoutMs] Time after which the run is killed and counts as failed.
 * @returns {Promise<{ ok: boolean, conclusive: boolean, detail: string|null }>}
 */
export async function verifyNodeTest({ workDir, testPath, timeoutMs = DEFAULT_TIMEOUT_MS }) {
  // The permission model compares real paths; a Windows 8.3 alias would be refused.
  const root = fs.realpathSync.native(workDir)
  const scratch = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'axio-node-test-')))
  const env = { PATH: process.env.PATH ?? '', TEMP: scratch, TMP: scratch, TMPDIR: scratch, NO_COLOR: '1' }
  if (process.env.SystemRoot) env.SystemRoot = process.env.SystemRoot
  try {
    const run = await new Promise((resolve) => {
      const child = spawn(process.execPath, [
        '--permission', `--allow-fs-read=${root}`, `--allow-fs-read=${scratch}`, `--allow-fs-write=${scratch}`,
        '--test', '--test-isolation=none', '--test-force-exit', '--test-reporter=spec',
        // Node reads this argument as a glob, where a backslash is an escape: pass it relative, with slashes.
        path.relative(root, path.resolve(root, testPath)).replaceAll('\\', '/'),
      ], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
      let output = ''
      let timedOut = false
      const collect = (chunk) => { if (output.length < MAX_OUTPUT_CHARS) output += chunk.toString('utf8') }
      child.stdout.on('data', collect)
      child.stderr.on('data', collect)
      const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL') }, timeoutMs)
      child.once('error', (error) => { clearTimeout(timer); resolve({ code: null, spawnError: error, output, timedOut }) })
      child.once('close', (code) => { clearTimeout(timer); resolve({ code, output, timedOut }) })
    })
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
