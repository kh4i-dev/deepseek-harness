// Gate 3.5R close-out: boot a REAL isolated AXIOREN development profile.
// Fresh scratch, fresh ports, no personal profile touched, no model keys.
// Mirrors the audited boot recipe (audit/independent-*/reproduce/*.mjs).
import fs from 'node:fs'
import path from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import os from 'node:os'

// Repo-relative so the harness runs from any checkout, and profiles are
// GENERATED rather than copied from a machine-local scratch directory: the
// suite must not depend on residue from an earlier session.
const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(?=[A-Za-z]:)/u, '')), '../..')
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-gate35-'))
for (const d of ['dsh-home/profiles', 'agents-home', 'bridge-home', 'work/dsh', 'work/hub', 'hub-home', 'tmp']) fs.mkdirSync(path.join(root, d), { recursive: true })

// Optional recorded journal for UI replay evidence. Completed tasks are folded,
// not submitted again; the capture caller deliberately supplies no live key.
if (process.env.AXIO_REPLAY_EVENT_FILE) {
  fs.copyFileSync(process.env.AXIO_REPLAY_EVENT_FILE, path.join(root, 'bridge-home/events.jsonl'))
}

// Materialize the shipped profile templates through the launcher itself: a
// hand-written cordis.yml cannot reproduce the real composed profile, and
// copying a machine-local scratch directory would make the suite depend on
// residue from an earlier session.
const dshHome = path.join(root, 'dsh-home')
const cli = path.join(repo, 'apps/cli/lib/bin.js')
const seedEnv = { ...process.env, DSH_HOME: dshHome, DSH_TELEMETRY_DISABLED: '1' }
// `headless` is itself a shipped profile the launcher resolves by name, so only
// the local `jev` profile is materialized from a template (`web`). Materializing
// the shipped one is rejected: it cannot also be a custom profile target.
try {
  execFileSync(process.execPath, [
    cli, '--profile', 'jev', '--from-default-profile', 'web', '--dump-config',
  ], { cwd: repo, env: seedEnv, stdio: 'pipe', timeout: 60_000 })
} catch (error) {
  const detail = String(error?.stdout ?? error?.stderr ?? error?.message ?? error)
  console.log(`could not materialize profile jev: ${detail.slice(0, 200)}`)
}
if (!fs.existsSync(path.join(dshHome, 'profiles', 'jev', 'cordis.yml'))) {
  console.log('profile jev did not materialize; the harness cannot boot the web host')
}
// A materialized profile starts with an empty patch layer and no bridge
// dependency, so the plugin is installed the way the launcher does it: a
// `file:` dependency in the profile manifest, a junction under its
// node_modules, and the plugin's bundle patch spliced into the patch layer.
const bridgePackage = path.join(repo, 'extensions/jev-hub-bridge')
const jevProfile = path.join(dshHome, 'profiles', 'jev')
const manifestPath = path.join(jevProfile, 'package.json')
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
manifest.dependencies = { ...(manifest.dependencies ?? {}), 'jev-hub-bridge': `file:${bridgePackage}` }
manifest.dsh = {
  ...(manifest.dsh ?? {}),
  profile: { ...(manifest.dsh?.profile ?? {}), bundles: [...(manifest.dsh?.profile?.bundles ?? []), 'jev-hub-bridge'] },
}
fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
fs.mkdirSync(path.join(jevProfile, 'node_modules'), { recursive: true })
const bridgeLink = path.join(jevProfile, 'node_modules', 'jev-hub-bridge')
if (!fs.existsSync(bridgeLink)) fs.symlinkSync(bridgePackage, bridgeLink, 'junction')
fs.writeFileSync(path.join(jevProfile, 'cordis.patch.yml'), [
  '# Installed by audit/gate35-closeout/boot-profile.mjs for the closure suite.',
  '- insert:',
  '    - id: jev-hub-bridge',
  "      name: 'jev-hub-bridge'",
  '',
].join('\n'))

// P4 E02 (master goal 2026-11-22): opt-in Observability plugin mounting — the
// plugin ships its own cordis.patch.yml (enabled: true) which the launcher
// applies once the bundle is in the profile. Gated by
// AXIO_HARNESS_OBSERVABILITY=1 so the default harness stays unchanged.
const observabilityEnabled = process.env.AXIO_HARNESS_OBSERVABILITY === '1'
const observabilityPackage = path.join(repo, 'packages/experimental/axioren-observability')
if (observabilityEnabled && fs.existsSync(observabilityPackage)) {
  const obsName = '@deepseek-ai/dsh-axioren-observability'
  manifest.dependencies = { ...manifest.dependencies, [obsName]: `file:${observabilityPackage}` }
  // Bundle row BẮT BUỘC: composition = bundle patches (launcher áp plugin's
  // own dsh.bundle.patch → enabled: true) + cordis.patch.yml. Không có bundle
  // row thì plugin không load (ctor không chạy — verified bằng diag).
  manifest.dsh.profile.bundles.push(obsName)
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
  const obsScopeDir = path.join(jevProfile, 'node_modules', '@deepseek-ai')
  fs.mkdirSync(obsScopeDir, { recursive: true })
  const obsLink = path.join(obsScopeDir, 'dsh-axioren-observability')
  if (!fs.existsSync(obsLink)) fs.symlinkSync(observabilityPackage, obsLink, 'junction')
  // E02-B generic fix: the plugin's cordis row ids the entry by its short id
  // (`axioren-observability`), but the client-modules publisher resolves the
  // entry name as a package specifier — give the short id the same junction so
  // locatePkgJson finds the manifest and publishes the client row.
  const obsShortLink = path.join(jevProfile, 'node_modules', 'axioren-observability')
  if (!fs.existsSync(obsShortLink)) fs.symlinkSync(observabilityPackage, obsShortLink, 'junction')
  // E02 enablement: the plugin's shipped cordis.patch.yml is not applied by the
  // launcher for bundle rows in this profile, so the service boots with
  // DEFAULTS.enabled=false — the rpc mounts but the span listeners never do.
  // Insert the row into the SAME `- insert:` block as the bridge row (multiple
  // insert blocks in one patch file are not stacked — verified by diag).
  const jevPatch = path.join(jevProfile, 'cordis.patch.yml')
  let patchText = fs.existsSync(jevPatch) ? fs.readFileSync(jevPatch, 'utf8') : ''
  if (!patchText.includes('axioren-observability')) {
    patchText = patchText.replace(
      /- insert:\n(\s+- id: jev-hub-bridge\n\s+name: 'jev-hub-bridge'\n)/,
      `- insert:\n$1    - id: axioren-observability\n      name: '@deepseek-ai/dsh-axioren-observability'\n      config:\n        enabled: true\n`,
    )
    fs.writeFileSync(jevPatch, patchText)
  }
  console.log('observability plugin mounted (AXIO_HARNESS_OBSERVABILITY=1)')
}

// The headless profile the workers boot only needs the plugin resolvable.
const headlessProfile = path.join(dshHome, 'profiles', 'headless')
fs.mkdirSync(path.join(headlessProfile, 'node_modules'), { recursive: true })
const headlessLink = path.join(headlessProfile, 'node_modules', 'jev-hub-bridge')
if (!fs.existsSync(headlessLink)) fs.symlinkSync(bridgePackage, headlessLink, 'junction')

// Allocate free ports instead of fixed ones: a leftover host from an earlier
// run would otherwise make this harness fail to bind and look like an
// application failure. Each port is released before the harness claims it.
import { createServer } from 'node:net'
const freePort = () => new Promise((resolve, reject) => {
  const probe = createServer()
  probe.unref()
  probe.on('error', reject)
  probe.listen(0, '127.0.0.1', () => {
    const { port } = probe.address()
    probe.close(() => resolve(port))
  })
})
// The bridge loopback port gets its own probe: deriving it as web+1 raced the
// hub daemon, which the OS hands the next sequential ephemeral port — the
// bridge then died with EADDRINUSE and only the same-origin route survived.
const PORTS = { web: await freePort(), bridge: await freePort(), hub: await freePort(), mock: await freePort() }
const baseEnv = { ...process.env, TEMP: path.join(root, 'tmp'), TMP: path.join(root, 'tmp') }
for (const k of Object.keys(baseEnv)) if (/API_KEY|NENE_KEY|NVIDIA_KEY|NIM_KEY/i.test(k)) delete baseEnv[k]

// --- Hub daemon (Lealia-HUB, isolated home, mock provider) ---
// Lealia-HUB is an external service this repository does not vendor. When it is
// absent the harness still boots the web host and the bridge, and hub-routed
// tasks fail with an honest verdict — the hub is a prerequisite for the hub
// cases only, never a reason to hide an application failure.
const hub = process.env.AXIO_HUB_ENTRY ?? 'E:/Tools/Lealia-HUB/hub/bin/hub.js'
const hubAvailable = fs.existsSync(hub)
const hubCwd = path.join(root, 'work/hub')
const hubEnv = { ...baseEnv, LEALIA_HOME: path.join(root, 'hub-home'), HUB_MCP_CONFIG: path.join(root, 'mcp-empty.json'), AXIO_MOCK_KEY: 'dummy-gate35-only' }
fs.writeFileSync(hubEnv.HUB_MCP_CONFIG, '{"mcpServers":{}}')
if (hubAvailable) {
  for (const args of [
    ['init'],
    ['config', 'set', 'providerBaseURLs', `{"axio-mock":"http://127.0.0.1:${PORTS.mock}"}`],
    ['config', 'set', 'providerKeys', '{"axio-mock":"dummy-gate35-only"}'],
    ['config', 'set', 'model', 'axio-mock/planner'],
    ['config', 'set', 'mode', 'proceed'],
    ['projects', 'add', '--name', 'gate35-closeout', '--root', hubCwd, '--model', 'axio-mock/planner', '--key-env', 'AXIO_MOCK_KEY'],
  ]) {
    execFileSync(process.execPath, [hub, ...args], { cwd: hubCwd, env: hubEnv, stdio: 'pipe', timeout: 30000 })
  }
} else {
  console.log(`hub entry not found at ${hub}; booting without a hub daemon`)
}
execFileSync('git', ['init'], { cwd: hubCwd, stdio: 'pipe' })
execFileSync('git', ['-c', 'user.name=Gate35', '-c', 'user.email=gate35@local.invalid', 'commit', '--allow-empty', '-m', 'scratch baseline'], { cwd: hubCwd, stdio: 'pipe' })

const children = []
const launch = (label, args, env, cwd) => {
  const out = fs.openSync(path.join(root, `${label}.log`), 'a')
  const c = spawn(process.execPath, args, { cwd, env, stdio: ['ignore', out, out], windowsHide: true })
  fs.closeSync(out)
  children.push({ label, pid: c.pid })
  c.on('exit', (code) => console.log(label, 'EXIT', code))
  return c
}

// Mock model provider + Hub serve.
const mockPath = path.join(repo, 'audit/independent-2026-11-15-161205/reproduce/mock/mock.mjs')
if (fs.existsSync(mockPath)) launch('mock', [mockPath], { ...hubEnv, AXIO_MOCK_PORT: String(PORTS.mock) }, repo)
launch('hub', [hub, 'serve', '--port', String(PORTS.hub)], hubEnv, hubCwd)

// --- AXIOREN web host (jev profile, bridge plugin, source launch) ---
const webEnv = {
  ...baseEnv,
  DSH_HOME: path.join(root, 'dsh-home'),
  DSH_AGENTS_HOME: path.join(root, 'agents-home'),
  DSH_TELEMETRY_DISABLED: '1',
  // The client frame reads this at runtime for the browser title; the built
  // index.html default names the DSH build, which is the runtime, not AXIOREN.
  DSH_CLIENT_TITLE: process.env.DSH_CLIENT_TITLE ?? 'AXIOREN',
  AXIO_HOME: path.join(root, 'bridge-home'),
  AXIO_WORK_ROOT: path.join(root, 'work'),
  AXIO_DSH_WORK: path.join(root, 'work/dsh'),
  AXIO_HUB_WORK: path.join(root, 'work/hub'),
  AXIO_SCRATCH_ROOT: root,
  AXIO_DSH_HOME: path.join(root, 'dsh-home'),
  AXIO_AGENTS_HOME: path.join(root, 'agents-home'),
  // Built artifact plane: the child process has no tsconfig `paths`, so a source
  // entry resolves @deepseek-ai/cordis to built lib/index.js where FiberState is a
  // const enum with no runtime export, and the worker dies at boot. The audited
  // recipe always used the built bin.js for the same reason.
  AXIO_CLI_ENTRY: path.join(repo, 'apps/cli/lib/bin.js'),
  AXIO_PATCH_FILE: path.join(repo, 'extensions/jev-hub-bridge/patches/axio-headless.patch.yml'),
  AXIO_BRIDGE_PORT: String(PORTS.bridge),
  AXIO_HUB_URL: `http://127.0.0.1:${PORTS.hub}`,
  // Deployment-controlled worker hold: the stop test needs a worker that is
  // still alive when the operator clicks Stop. Unset means the worker finishes
  // as fast as the faux model allows.
  ...(process.env.AXIO_FAUX_SLOW_FINISH_MS ? { AXIO_FAUX_SLOW_FINISH_MS: process.env.AXIO_FAUX_SLOW_FINISH_MS } : {}),
  // Live-model opt-in (REVIEW-11 P2): the generic strip above removes every
  // key-shaped variable, so the live dispatcher test passes the key under this
  // explicit name and it is forwarded under the name the bridge reads. Never
  // printed, never written into any log.
  ...(process.env.AXIO_NIM_KEY ? { NENE_KEY_NVIDIA: process.env.AXIO_NIM_KEY } : {}),
}
const webOut = fs.openSync(path.join(root, 'web.log'), 'a')
const web = spawn(process.execPath, ['--import', 'tsx/esm', 'apps/cli/src/bin.ts', '--profile', 'jev', '--host', '127.0.0.1', '--port', String(PORTS.web), '--no-open'], { cwd: repo, env: webEnv, stdio: ['ignore', webOut, webOut], windowsHide: true })
fs.closeSync(webOut)
children.push({ label: 'web', pid: web.pid })
web.on('exit', (code) => console.log('web EXIT', code))

fs.writeFileSync(path.join(root, 'owned.json'), JSON.stringify({ root, children, ports: PORTS, startedAt: new Date().toISOString() }, null, 2))
console.log('ROOT', root)
console.log('OWNED', JSON.stringify(children))
console.log('PORTS', JSON.stringify(PORTS))
