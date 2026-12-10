// G4 visual acceptance harness: the gate35 boot recipe plus the AXIOREN
// observability plugin mounted in the jev profile (test-only scratch — this is
// NOT a shipped-default registration). The plugin observes the host session
// journal and serves its dashboard in the browser like any mounted plugin.
import fs from 'node:fs'
import path from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import os from 'node:os'

const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(?=[A-Za-z]:)/u, '')), '../..')
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-g4-obs-'))
for (const d of ['dsh-home/profiles', 'agents-home', 'work/dsh', 'work/hub', 'tmp']) fs.mkdirSync(path.join(root, d), { recursive: true })

const dshHome = path.join(root, 'dsh-home')
const cli = path.join(repo, 'apps/cli/lib/bin.js')
const seedEnv = { ...process.env, DSH_HOME: dshHome, DSH_TELEMETRY_DISABLED: '1' }
try {
  execFileSync(process.execPath, [cli, '--profile', 'jev', '--from-default-profile', 'web', '--dump-config'], { cwd: repo, env: seedEnv, stdio: 'pipe', timeout: 60_000 })
} catch (error) {
  console.log(`could not materialize profile jev: ${String(error?.message ?? error).slice(0, 200)}`)
}
const bridgePackage = path.join(repo, 'extensions/jev-hub-bridge')
const obsPackage = path.join(repo, 'packages/experimental/axioren-observability')
const jevProfile = path.join(dshHome, 'profiles', 'jev')
const manifestPath = path.join(jevProfile, 'package.json')
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
manifest.dependencies = { ...(manifest.dependencies ?? {}), 'jev-hub-bridge': `file:${bridgePackage}`, '@deepseek-ai/dsh-axioren-observability': `file:${obsPackage}` }
// NOTE: the observability package is deliberately NOT added to dsh.profile.bundles —
// its own cordis.patch.yml would splice a second row and the duplicate insert
// fails the plugin. The manual patch row below carries the storagePath config.
manifest.dsh = { ...(manifest.dsh ?? {}), profile: { ...(manifest.dsh?.profile ?? {}), bundles: [...(manifest.dsh?.profile?.bundles ?? []), 'jev-hub-bridge'] } }
fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
fs.mkdirSync(path.join(jevProfile, 'node_modules', '@deepseek-ai'), { recursive: true })
for (const [linkName, target] of [['jev-hub-bridge', bridgePackage], ['@deepseek-ai/dsh-axioren-observability', obsPackage]]) {
  const link = path.join(jevProfile, 'node_modules', linkName)
  if (!fs.existsSync(link)) fs.symlinkSync(target, link, 'junction')
}
const OBS_ENABLED = process.env.AXIO_OBS_ENABLED !== '0'
const storagePath = path.join(root, 'axioren-telemetry.db')
fs.writeFileSync(path.join(jevProfile, 'cordis.patch.yml'), [
  '# Installed by audit/g4-acceptance/boot-observability.mjs for the visual run.',
  '- insert:',
  '    - id: jev-hub-bridge',
  "      name: 'jev-hub-bridge'",
  '    - id: axioren-observability',
  "      name: '@deepseek-ai/dsh-axioren-observability'",
      ...(OBS_ENABLED ? ['      config:', '        enabled: true', `        storagePath: ${JSON.stringify(storagePath)}`, '        dedupeFlushIntervalMs: 200'] : []),
  '',
].join('\n'))

import { createServer } from 'node:net'
const freePort = () => new Promise((resolve, reject) => {
  const probe = createServer()
  probe.unref()
  probe.on('error', reject)
  probe.listen(0, '127.0.0.1', () => { const { port } = probe.address(); probe.close(() => resolve(port)) })
})
const PORTS = { web: await freePort(), bridge: await freePort(), hub: await freePort(), mock: await freePort() }
const baseEnv = { ...process.env, TEMP: path.join(root, 'tmp'), TMP: path.join(root, 'tmp') }
for (const k of Object.keys(baseEnv)) if (/API_KEY|NENE_KEY|NVIDIA_KEY|NIM_KEY/i.test(k)) delete baseEnv[k]

const children = []
const launch = (label, args, env, cwd) => {
  const out = fs.openSync(path.join(root, `${label}.log`), 'a')
  const c = spawn(process.execPath, args, { cwd, env, stdio: ['ignore', out, out], windowsHide: true })
  fs.closeSync(out)
  children.push({ label, pid: c.pid })
  c.on('exit', (code) => console.log(label, 'EXIT', code))
}
const mockPath = path.join(repo, 'audit/independent-2026-11-15-161205/reproduce/mock/mock.mjs')
if (fs.existsSync(mockPath)) launch('mock', [mockPath], { ...baseEnv, AXIO_MOCK_PORT: String(PORTS.mock) }, repo)

const webEnv = {
  ...baseEnv,
  DSH_HOME: path.join(root, 'dsh-home'),
  DSH_AGENTS_HOME: path.join(root, 'agents-home'),
  DSH_TELEMETRY_DISABLED: '1',
  DSH_CLIENT_TITLE: process.env.DSH_CLIENT_TITLE ?? 'AXIOREN',
  AXIO_HOME: path.join(root, 'bridge-home'),
  AXIO_WORK_ROOT: path.join(root, 'work'),
  AXIO_DSH_WORK: path.join(root, 'work/dsh'),
  AXIO_HUB_WORK: path.join(root, 'work/hub'),
  AXIO_SCRATCH_ROOT: root,
  AXIO_DSH_HOME: path.join(root, 'dsh-home'),
  AXIO_AGENTS_HOME: path.join(root, 'agents-home'),
  AXIO_CLI_ENTRY: path.join(repo, 'apps/cli/lib/bin.js'),
  AXIO_PATCH_FILE: path.join(repo, 'extensions/jev-hub-bridge/patches/axio-headless.patch.yml'),
  AXIO_BRIDGE_PORT: String(PORTS.bridge),
  AXIO_HUB_URL: `http://127.0.0.1:${PORTS.hub}`,
}
const webOut = fs.openSync(path.join(root, 'web.log'), 'a')
const web = spawn(process.execPath, ['--import', 'tsx/esm', 'apps/cli/src/bin.ts', '--profile', 'jev', '--host', '127.0.0.1', '--port', String(PORTS.web), '--no-open'], { cwd: repo, env: webEnv, stdio: ['ignore', webOut, webOut], windowsHide: true })
fs.closeSync(webOut)
children.push({ label: 'web', pid: web.pid })
web.on('exit', (code) => console.log('web EXIT', code))

fs.writeFileSync(path.join(root, 'owned.json'), JSON.stringify({ root, children, ports: PORTS, obsEnabled: OBS_ENABLED, storagePath, startedAt: new Date().toISOString() }, null, 2))
console.log('ROOT', root)
console.log('PORTS', JSON.stringify(PORTS))
console.log('OBS_ENABLED', OBS_ENABLED)
console.log('STORAGE', storagePath)
