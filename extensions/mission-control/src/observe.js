/** Read-only observations; no worker commands or task persistence are owned here. */
import { promisify } from 'node:util'
import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import { buildOrchestrationProjection } from '../../jev-hub-bridge/src/projection.js'

const exec = promisify(execFile)

/** Settle only after an owned observation subprocess has closed, including cancellation.
 * @param {string} binary Absolute executable path.
 * @param {string[]} args Arguments without a shell.
 * @param {AbortSignal} [signal] Observation owner lifetime.
 * @returns {Promise<object>} Captured output after process closure.
 */
export async function runObservationCommand(binary, args, signal) {
  const operation = exec(binary, args, { windowsHide: true, timeout: 15000, maxBuffer: 1024 * 1024, signal })
  const closed = new Promise(resolve => operation.child.once('close', resolve))
  try { return await operation } finally { await closed }
}

/** Reject ambiguous journal data instead of displaying a guessed task state.
 * @param {string} text Canonical bridge JSONL.
 * @returns {object[]} Ordered events.
 */
export function parseJournal(text) {
  const lines = text.split('\n')
  if (lines.at(-1) !== '') throw new Error('Journal append is incomplete; retry observation')
  let previous = 0
  return lines.slice(0, -1).filter(Boolean).map(line => {
    const event = JSON.parse(line)
    if (!Number.isSafeInteger(event.seq) || event.seq !== previous + 1) throw new Error('Journal sequence is ambiguous')
    previous = event.seq
    return event
  })
}

/** Observe installed worker processes without exposing command lines or environments.
 * @param {string} powershellBinary Absolute PowerShell executable path.
 * @returns {Promise<object[]>} Process observations, not agent heartbeats.
 */
export async function observeFleet(powershellBinary, signal) {
  const script = "Get-CimInstance Win32_Process | Where-Object { $_.Name -in @('Antigravity.exe','DeepSeek Harness.exe','AutoClaw2.exe','Codex.exe') } | Select-Object ProcessId,ParentProcessId,Name | ConvertTo-Json -Compress"
  const { stdout } = await runObservationCommand(powershellBinary, ['-NoProfile', '-Command', script], signal)
  const parsed = stdout.trim() ? JSON.parse(stdout) : []
  const processes = Array.isArray(parsed) ? parsed : [parsed]
  return fleetFromProcesses(processes)
}

/** Match Windows executable names without treating filename case as worker absence.
 * @param {object[]} processes Windows process-name and PID records.
 * @returns {object[]} Availability observations with unknown runtime fields.
 */
export function fleetFromProcesses(processes) {
  return [['Codex', 'Codex.exe'], ['Antigravity', 'Antigravity.exe'], ['DSH', 'DeepSeek Harness.exe'], ['AutoClaw', 'AutoClaw2.exe']].map(([worker, executable]) => ({
    worker, processes: processes.filter(p => p.Name.toLowerCase() === executable.toLowerCase()).map(p => p.ProcessId),
    availability: processes.some(p => p.Name.toLowerCase() === executable.toLowerCase()) ? 'Process observed' : 'Process not observed',
    status: 'UNKNOWN', model: 'UNKNOWN', quota: 'UNKNOWN', heartbeat: null,
  }))
}

/** Read integration status from Git without changing the index or worktree.
 * @param {string} repo Integration checkout.
 * @param {string} gitBinary Absolute Git executable path.
 * @returns {Promise<object>} Commits, dirty files and unresolved conflicts.
 */
export async function observeGit(repo, gitBinary, signal) {
  const run = async args => (await runObservationCommand(gitBinary, ['-C', repo, ...args], signal)).stdout.trim()
  const results = await Promise.allSettled([
    run(['worktree', 'list', '--porcelain']),
    run(['log', '-5', '--format=%h %s']),
    run(['status', '--short']),
    run(['diff', '--name-only', '--diff-filter=U']),
  ])
  for (const result of results) if (result.status === 'rejected') throw result.reason
  const [worktrees, commits, changedFiles, conflicts] = results.map(result => result.value)
  return { worktrees, integration: { checkout: repo, commits, changedFiles, conflicts, readiness: 'Review required; current changes have not all been verified' } }
}

/** Keep valid receipts visible while reporting each unreadable receipt by filename.
 * @param {string} directory Trusted sanitized receipt directory.
 * @returns {Promise<object>} Independent receipt results and read errors.
 */
export async function readEvidence(directory) {
  const names = (await fs.readdir(directory)).filter(name => /^[a-z0-9-]+\.json$/.test(name)).sort()
  const results = await Promise.allSettled(names.map(async name => ({ name, data: JSON.parse(await fs.readFile(path.join(directory, name), 'utf8')) })))
  const receipts = [], errors = []
  for (let i = 0; i < results.length; i++) {
    if (results[i].status === 'fulfilled') receipts.push(results[i].value)
    else errors.push({ source: `evidence/${names[i]}`, message: results[i].reason.message })
  }
  return { receipts, errors }
}

/** Read the configured registry and Git worktrees without mutating either.
 * @param {object} config Explicit observation roots.
 * @returns {Promise<object>} Timestamped evidence with errors kept per source.
 */
export async function observe({ repo, journal, evidenceDir, gitBinary, powershellBinary, signal }) {
  const result = { observedAt: new Date().toISOString(), readOnly: true, fleet: [], registry: null, worktrees: '', integration: null, evidence: [], errors: [] }
  const outcomes = await Promise.allSettled([
    observeFleet(powershellBinary, signal),
    observeGit(repo, gitBinary, signal),
    journal ? fs.readFile(journal, 'utf8').then(text => ({ source: journal, projection: buildOrchestrationProjection(parseJournal(text)) })) : Promise.reject(new Error('No active canonical bridge journal configured; no replacement registry created')),
    evidenceDir ? readEvidence(evidenceDir) : Promise.resolve({ receipts: [], errors: [] }),
  ])
  for (let i = 0; i < outcomes.length; i++) {
    const outcome = outcomes[i]
    if (outcome.status === 'rejected') result.errors.push({ source: ['fleet', 'git', 'registry', 'evidence'][i], message: outcome.reason.message })
    else if (i === 0) result.fleet = outcome.value
    else if (i === 1) { result.worktrees = outcome.value.worktrees; result.integration = outcome.value.integration }
    else if (i === 2) result.registry = outcome.value
    else { result.evidence = outcome.value.receipts; result.errors.push(...outcome.value.errors) }
  }
  return result
}
