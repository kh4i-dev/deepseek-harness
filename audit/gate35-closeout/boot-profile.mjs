// Gate 3.5R close-out: boot a REAL isolated AXIOREN development profile.
// Fresh scratch, fresh ports, no personal profile touched, no model keys.
// Mirrors the audited boot recipe (audit/independent-*/reproduce/*.mjs).
import fs from 'node:fs'
import path from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import os from 'node:os'

const repo = 'E:/Workspace/Projects/Axioren'
const seedProfiles = 'C:/Users/My PC/AppData/Local/Temp/lealia-hub-scratch/axioren-gate3/dsh-home/profiles'
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-gate35-'))
for (const d of ['dsh-home/profiles', 'agents-home', 'bridge-home', 'work/dsh', 'work/hub', 'hub-home', 'tmp']) fs.mkdirSync(path.join(root, d), { recursive: true })

// Seed the jev + headless profiles and junction the bridge plugin.
for (const profile of ['jev', 'headless']) {
  const dest = path.join(root, 'dsh-home/profiles', profile)
  fs.mkdirSync(path.join(dest, 'node_modules'), { recursive: true })
  for (const f of ['package.json', 'cordis.yml', 'cordis.patch.yml']) {
    const src = path.join(seedProfiles, profile, f)
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(dest, f))
  }
  if (!fs.existsSync(path.join(dest, 'node_modules/jev-hub-bridge'))) {
    fs.symlinkSync(path.join(repo, 'extensions/jev-hub-bridge'), path.join(dest, 'node_modules/jev-hub-bridge'), 'junction')
  }
}

const PORTS = { web: 31811, hub: 19791, mock: 19792 }
const baseEnv = { ...process.env, TEMP: path.join(root, 'tmp'), TMP: path.join(root, 'tmp') }
for (const k of Object.keys(baseEnv)) if (/API_KEY|NENE_KEY|NVIDIA_KEY|NIM_KEY/i.test(k)) delete baseEnv[k]

// --- Hub daemon (Lealia-HUB, isolated home, mock provider) ---
const hub = 'E:/Tools/Lealia-HUB/hub/bin/hub.js'
const hubCwd = path.join(root, 'work/hub')
const hubEnv = { ...baseEnv, LEALIA_HOME: path.join(root, 'hub-home'), HUB_MCP_CONFIG: path.join(root, 'mcp-empty.json'), AXIO_MOCK_KEY: 'dummy-gate35-only' }
fs.writeFileSync(hubEnv.HUB_MCP_CONFIG, '{"mcpServers":{}}')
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
  AXIO_BRIDGE_PORT: String(PORTS.web + 1),
  AXIO_HUB_URL: `http://127.0.0.1:${PORTS.hub}`,
  // Deployment-controlled worker hold: the stop test needs a worker that is
  // still alive when the operator clicks Stop. Unset means the worker finishes
  // as fast as the faux model allows.
  ...(process.env.AXIO_FAUX_SLOW_FINISH_MS ? { AXIO_FAUX_SLOW_FINISH_MS: process.env.AXIO_FAUX_SLOW_FINISH_MS } : {}),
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
