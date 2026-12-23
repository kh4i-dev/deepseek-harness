#!/usr/bin/env node
/**
 * AXIOREN product launcher — boots the DSH web shell (the `jev` profile: the
 * web-app composition plus the axioren-orchestrator bundle) on a persistent DSH
 * home, so sessions and settings survive restarts. The jev profile is
 * materialized once from the shipped `web` template (bridge junction + patch
 * layer spliced the way the launcher composes them); later boots reuse it.
 *
 * Paths (override with env): DSH home `%USERPROFILE%\.dsh` (sessions, profile
 * state), bridge home `%USERPROFILE%\.axioren-bridge` (journal, sidecar state,
 * work trees), work root `%USERPROFILE%\Documents\deepseek-harness` (the
 * workspace tree tasks run in). Port fixed at 3081 unless `--port`.
 * `--open` (used by `scripts/axioren.cmd`) opens the app in the default browser;
 * when AXIOREN already serves the port, it opens that one and starts nothing.
 *
 * The web frontend dist is a build input: a missing dist fails loud with the
 * build command instead of serving an empty shell.
 */
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import net from 'node:net'
import { execFileSync, spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { openInBrowser, runningAxiorenUrl } from './axioren-open.mjs'
import { removeFormerBridgeLink, withBridgeBundle, bridgeWorkerPaths } from './axioren-profile.mjs'
import { resolveNimKey, buildNimProviderYamlLinesAsync, buildNimProviderYamlLines, buildWorkerModelPatchYaml } from './nim-provider.mjs'

/** One ephemeral loopback port, released before the bridge claims it. */
async function freePort() {
  const { port } = await new Promise((resolve, reject) => {
    const probe = net.createServer()
    probe.once('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address()
      probe.close(() => resolve({ port }))
    })
  })
  return port
}

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dshHome = process.env.AXIO_DSH_HOME ?? path.join(os.homedir(), '.dsh')
const bridgeHome = process.env.AXIO_HOME ?? path.join(os.homedir(), '.axioren-bridge')
const workRoot = process.env.AXIO_WORK_ROOT ?? path.join(os.homedir(), 'Documents', 'deepseek-harness')
const argv = process.argv.slice(2)
const portIndex = argv.indexOf('--port')
const port = portIndex >= 0 && argv[portIndex + 1] !== undefined ? Number(argv[portIndex + 1]) : 3081
const openApp = argv.includes('--open')

if (openApp) {
  const running = await runningAxiorenUrl(port)
  if (running !== null) {
    console.log(`AXIOREN is already running on ${running}`)
    await openInBrowser(running)
    process.exit(0)
  }
}

const jevProfile = path.join(dshHome, 'profiles', 'jev')
const workerPaths = bridgeWorkerPaths({ bridgeHome })
const webDist = path.join(repo, 'apps', 'web', 'dist')
if (!fs.existsSync(webDist)) {
  console.error(`web frontend dist missing (${webDist}); build it first: pnpm run build:web`)
  process.exit(1)
}
for (const dir of [jevProfile, bridgeHome, path.join(bridgeHome, 'work'), workerPaths.workerDshHome]) fs.mkdirSync(dir, { recursive: true })

const cli = path.join(repo, 'apps/cli/lib/bin.js')
const builtCli = fs.existsSync(cli)
const cliArgs = builtCli ? [cli] : ['--import', 'tsx/esm', path.join(repo, 'apps', 'cli', 'src', 'bin.ts')]
const seedEnv = { ...process.env, DSH_HOME: dshHome, DSH_TELEMETRY_DISABLED: '1' }
if (!fs.existsSync(path.join(jevProfile, 'cordis.yml'))) {
  // Materialize the jev profile from the shipped web template once.
  execFileSync(process.execPath, [...cliArgs, '--profile', 'jev', '--from-default-profile', 'web', '--dump-config'],
    { cwd: repo, env: seedEnv, stdio: 'pipe', timeout: 120_000 })
}
if (!fs.existsSync(path.join(jevProfile, 'cordis.yml'))) {
  console.error(`jev profile did not materialize at ${jevProfile}`)
  process.exit(1)
}

// The bridge joins the profile the way the launcher installs a bundle: a
// `file:` dependency, a junction under the profile node_modules, and the
// bundle patch spliced into the patch layer.
const bridgePackage = path.join(repo, 'extensions', 'axioren-orchestrator')
const manifestPath = path.join(jevProfile, 'package.json')
const manifest = withBridgeBundle(JSON.parse(fs.readFileSync(manifestPath, 'utf8')), bridgePackage)
fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
removeFormerBridgeLink(jevProfile)
const bridgeLink = path.join(jevProfile, 'node_modules', 'axioren-orchestrator')
if (!fs.existsSync(bridgeLink)) {
  fs.mkdirSync(path.join(jevProfile, 'node_modules'), { recursive: true })
  fs.symlinkSync(bridgePackage, bridgeLink, 'junction')
}

const nim = resolveNimKey({ ...process.env }, repo)
let nimLines = []
if (nim !== null) {
  try {
    nimLines = await buildNimProviderYamlLinesAsync(nim.value)
  } catch {
    nimLines = buildNimProviderYamlLines()
  }
  fs.writeFileSync(workerPaths.workerPatchFile, buildWorkerModelPatchYaml(nimLines))
} else {
  fs.rmSync(workerPaths.workerPatchFile, { force: true })
}
fs.writeFileSync(path.join(jevProfile, 'cordis.patch.yml'), [
  '# Installed by scripts/start-axioren.mjs (product launcher).',
  '- insert:',
  "    - id: axioren-orchestrator",
  "      name: 'axioren-orchestrator'",
  '- id: ui-settings-general',
  '  config:',
  '    welcomeNoticeVersion: 2026-09-28.1',
  '- id: ui-sidebar',
  '  config:',
  '    navigation:',
  '      - panelId: schedules',
  '        hidden: true',
  '      - panelId: plugins',
  '        hidden: true',
  ...nimLines,
  '',
].join('\n'))

const env = {
  ...process.env,
  DSH_HOME: dshHome,
  DSH_AGENTS_HOME: path.join(bridgeHome, 'agents'),
  DSH_TELEMETRY_DISABLED: '1',
  DSH_CLIENT_TITLE: process.env.DSH_CLIENT_TITLE ?? 'AXIOREN',
  AXIO_HOME: bridgeHome,
  AXIO_WORK_ROOT: workRoot,
  AXIO_DSH_WORK: path.join(bridgeHome, 'work'),
  AXIO_SCRATCH_ROOT: bridgeHome,
  AXIO_DSH_HOME: workerPaths.workerDshHome,
  AXIO_AGENTS_HOME: path.join(bridgeHome, 'agents'),
  AXIO_CLI_ENTRY: builtCli ? cli : path.join(repo, 'apps', 'cli', 'src', 'bin.ts'),
  AXIO_PATCH_FILE: nim !== null ? workerPaths.workerPatchFile : '',
  AXIO_BRIDGE_PORT: String(await freePort()),
  ...(process.env.AXIO_NIM_KEY !== undefined && process.env.AXIO_NIM_KEY !== '' && process.env.NENE_KEY_NVIDIA === undefined
    ? { NENE_KEY_NVIDIA: process.env.AXIO_NIM_KEY }
    : {}),
  ...(nim !== null ? { NENE_KEY_NVIDIA: nim.value } : {}),
}
const webArgs = ['--import', 'tsx/esm', path.join(repo, 'apps', 'cli', 'src', 'bin.ts'),
  '--profile', 'jev', '--host', '127.0.0.1', '--port', String(port), ...(openApp ? [] : ['--no-open'])]
console.log(`axioren product launcher: DSH web shell (jev) on http://127.0.0.1:${port}, home ${dshHome}`)
if (openApp) console.log('Keep this window open while you use AXIOREN. Close it to stop the app.')
const child = spawn(process.execPath, webArgs, { cwd: repo, env, stdio: 'inherit', windowsHide: true })
child.on('exit', (code) => process.exit(code ?? 0))