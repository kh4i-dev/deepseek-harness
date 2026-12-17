/**
 * Deterministic verification runner + failure-log pruning for the
 * verified-loop sandbox. The gate runs a configured command after a write tool
 * succeeds and keeps ONLY actionable lines (file:line hits and error signals)
 * before any log becomes model-visible, so a failing check cannot bloat context.
 * @module verified-hindsight-loop/verification
 */
import { spawn } from 'node:child_process'

const ANSI = /\x1b\[[0-9;]*m/g
const FILE_LINE = /[A-Za-z0-9_\-./\\]+\.[A-Za-z]+:\d+/
const SIGNAL = /(error|fail|✗|×|expected|received|throw|cannot|unable|invalid|missing)/i
const OUTPUT_CAP = 2_000_000

/**
 * Prune a raw verification log down to actionable lines and a character cap.
 * @param {string} output - raw stdout+stderr of the check command.
 * @param {number} [maxChars=4000] - maximum characters of the pruned text.
 * @returns {string} kept lines (file:line hits + error signals), head/tail-capped.
 */
export function pruneFailureLog(output, maxChars = 4000) {
  const lines = String(output).replace(ANSI, '').split('\n')
  const kept = []
  for (const raw of lines) {
    const line = raw.trim()
    if (line === '') continue
    if (line.startsWith('at ')) continue
    if (line.includes('node_modules')) continue
    if (FILE_LINE.test(line) || SIGNAL.test(line)) kept.push(line)
  }
  let text = kept.join('\n')
  if (text.length > maxChars) {
    const headChars = Math.floor(maxChars * 0.7)
    const tailChars = maxChars - headChars
    const dropped = text.length - headChars - tailChars
    text = `${text.slice(0, headChars)}\n...[pruned ${dropped} chars]...\n${text.slice(-tailChars)}`
  }
  return text
}

/**
 * Run one verification command with `{files}` / `{package}` template substitution.
 * @param {{ commandTemplate: string, files: string[], cwd: string, timeoutMs?: number, spawnImpl?: (command: string, options: object) => object }} options - the command, changed files, working directory, timeout, and an injectable spawner for tests.
 * @returns {Promise<{ exitCode: number, output: string }>} the settled exit code (−1 on spawn/process error) and captured output.
 */
export async function runVerification({ commandTemplate, files, cwd, timeoutMs = 120_000, spawnImpl = spawn }) {
  const command = String(commandTemplate)
    .replaceAll('{files}', files.map(file => JSON.stringify(file)).join(' '))
    .replaceAll('{package}', cwd)
  return new Promise((resolve) => {
    let child
    try {
      child = spawnImpl(command, { cwd, shell: true, timeout: timeoutMs, windowsHide: true })
    } catch (error) {
      resolve({ exitCode: -1, output: `spawn failed: ${String(error)}` })
      return
    }
    let output = ''
    child.stdout?.on('data', (chunk) => { if (output.length < OUTPUT_CAP) output += String(chunk) })
    child.stderr?.on('data', (chunk) => { if (output.length < OUTPUT_CAP) output += String(chunk) })
    child.on('error', (error) => resolve({ exitCode: -1, output: `${output}\nprocess error: ${String(error)}` }))
    child.on('close', (code) => resolve({ exitCode: code ?? -1, output }))
  })
}
