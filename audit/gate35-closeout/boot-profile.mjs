// Gate 3.5R close-out: boot a REAL isolated AXIOREN development profile.
// Fresh scratch, fresh ports, no personal profile touched, no model keys.
// Mirrors the audited boot recipe (audit/independent-*/reproduce/*.mjs).
import fs from 'node:fs'
import path from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import os from 'node:os'
import { buildNimProviderYamlLines, buildNimProviderYamlLinesAsync, resolveNimKey } from '../../scripts/nim-provider.mjs'

// Repo-relative so the harness runs from any checkout, and profiles are
// GENERATED rather than copied from a machine-local scratch directory: the
// suite must not depend on residue from an earlier session.
const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(?=[A-Za-z]:)/u, '')), '../..')
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-gate35-'))
for (const d of ['dsh-home/profiles', 'agents-home', 'bridge-home', 'work/dsh', 'tmp']) fs.mkdirSync(path.join(root, d), { recursive: true })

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
// The NIM key resolves from the launching env (AXIO_NIM_KEY is mapped below)
// or the repository `.env`; when present, the composer model seat and the CLI
// offer the same per-model picker instead of "No models available".
const bootEnv = {
  ...process.env,
  ...(process.env.AXIO_NIM_KEY !== undefined && process.env.AXIO_NIM_KEY !== '' && process.env.NENE_KEY_NVIDIA === undefined
    ? { NENE_KEY_NVIDIA: process.env.AXIO_NIM_KEY }
    : {}),
}
const nim = resolveNimKey(bootEnv, repo)

let nimLines = []
if (nim !== null) {
  try {
    nimLines = await buildNimProviderYamlLinesAsync(nim.value)
  } catch (error) {
    console.warn('NIM live catalog fetch failed (audit harness), using static list:', error?.message ?? error)
    nimLines = buildNimProviderYamlLines()
  }
}
fs.writeFileSync(path.join(jevProfile, 'cordis.patch.yml'), [
  '# Installed by audit/gate35-closeout/boot-profile.mjs for the closure suite.',
  '- insert:',
  '    - id: jev-hub-bridge',
  "      name: 'jev-hub-bridge'",
  '# Phase 1 (AXIOREN product landing): acknowledge the Preview Notice on this',
  '# fresh profile — same value the real web profile carries — so the product',
  '# surface opens straight into the workspace without the notice mask.',
  '- id: ui-settings-general',
  '  config:',
  '    welcomeNoticeVersion: 2026-09-28.1',
  '# Phase 2 increment (AXIOREN nav shell): the DSH navigation config seam',
  '# (ui-sidebar Config.navigation: {panelId, label, order, hidden}) hides the',
  '# developer-facing launchers; per its contract the panels and backend services',
  '# stay loaded — Plugins remains reachable from Settings, Schedules from the',
  '# command palette. Pure config: reversible by deleting these rows.',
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
  // E02 enablement (ROOT CAUSE SOLVED): an `- insert:` patch row creates a
  // NAMELESS loader entry that silently fails to resolve (reproduced offline:
  // ENTRIES shows [undefined]); the direct composition row loads the service
  // through the junction (junction-composition replica: SERVICE LOADED
  // isActive=true). The launcher REGENERATES cordis.yml every boot, so the
  // direct row lives in cordis.patch.yml (a composition layer — direct rows
  // compose the same way as in the base cordis.yml).
  const jevPatch = path.join(jevProfile, 'cordis.patch.yml')
  let patchText = fs.existsSync(jevPatch) ? fs.readFileSync(jevPatch, 'utf8') : ''
  if (!patchText.includes('axioren-observability')) {
    patchText += `- name: '${obsName}'\n  config:\n    enabled: true\n`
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
const PORTS = { web: await freePort(), bridge: await freePort() }
const baseEnv = { ...process.env, TEMP: path.join(root, 'tmp'), TMP: path.join(root, 'tmp') }
for (const k of Object.keys(baseEnv)) if (/API_KEY|NENE_KEY|NVIDIA_KEY|NIM_KEY/i.test(k)) delete baseEnv[k]

const children = []
const launch = (label, args, env, cwd) => {
  const out = fs.openSync(path.join(root, `${label}.log`), 'a')
  const c = spawn(process.execPath, args, { cwd, env, stdio: ['ignore', out, out], windowsHide: true })
  fs.closeSync(out)
  children.push({ label, pid: c.pid })
  c.on('exit', (code) => console.log(label, 'EXIT', code))
  return c
}

// --- AXIOREN web host (jev profile, native orchestrator, source launch) ---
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
  AXIO_SCRATCH_ROOT: root,
  AXIO_DSH_HOME: path.join(root, 'dsh-home'),
  AXIO_AGENTS_HOME: path.join(root, 'agents-home'),
  AXIO_CLI_ENTRY: path.join(repo, 'apps/cli/lib/bin.js'),
  AXIO_PATCH_FILE: path.join(repo, 'extensions/jev-hub-bridge/patches/axio-headless.patch.yml'),
  AXIO_BRIDGE_PORT: String(PORTS.bridge),
  ...(process.env.AXIO_SIDECAR ? { AXIO_SIDECAR: process.env.AXIO_SIDECAR } : {}),
  ...(process.env.AXIO_DISPATCHER_MODEL ? { AXIO_DISPATCHER_MODEL: process.env.AXIO_DISPATCHER_MODEL } : {}),
  ...(process.env.AXIO_FAUX_SLOW_FINISH_MS ? { AXIO_FAUX_SLOW_FINISH_MS: process.env.AXIO_FAUX_SLOW_FINISH_MS } : {}),
  ...(nim !== null ? { NENE_KEY_NVIDIA: nim.value } : {}),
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
