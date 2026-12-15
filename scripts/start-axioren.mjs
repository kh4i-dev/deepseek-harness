#!/usr/bin/env node
/**
 * Unified 2-Mode launcher for AXIOREN without any external Lealia-HUB daemon.
 *
 * Modes:
 *   - orchestrator (default): Mode 1 Direct Agent + Mode 2 Native Orchestrator
 *     (`dsh-agent-loop`, `axio-dispatcher`, Rust sidecar) via `jev` profile.
 *   - direct: Pure Mode 1 DeepSeek Harness baseline (`web` profile, `AXIO_ORCHESTRATOR=0`).
 */

import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import net, { createServer } from 'node:net'
import { execFileSync, spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const cliBin = path.join(repoRoot, 'apps/cli/lib/bin.js')
const bridgePkg = path.join(repoRoot, 'extensions/jev-hub-bridge')
const headlessPatch = path.join(bridgePkg, 'patches/axio-headless.patch.yml')

function parseArgs(argv) {
  const opts = {
    mode: 'orchestrator',
    port: null,
    home: null,
    workdir: null,
    workspaceMode: null,
    maxWorkers: null,
    reviewerMode: null,
    open: false,
  }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--mode' && argv[i + 1]) opts.mode = argv[++i]
    else if (a.startsWith('--mode=')) opts.mode = a.slice('--mode='.length)
    else if (a === '--port' && argv[i + 1]) opts.port = Number(argv[++i])
    else if (a.startsWith('--port=')) opts.port = Number(a.slice('--port='.length))
    else if (a === '--home' && argv[i + 1]) opts.home = path.resolve(argv[++i])
    else if (a.startsWith('--home=')) opts.home = path.resolve(a.slice('--home='.length))
    else if (a === '--workdir' && argv[i + 1]) opts.workdir = path.resolve(argv[++i])
    else if (a.startsWith('--workdir=')) opts.workdir = path.resolve(a.slice('--workdir='.length))
    else if (a === '--workspace-mode' && argv[i + 1]) opts.workspaceMode = argv[++i]
    else if (a.startsWith('--workspace-mode=')) opts.workspaceMode = a.slice('--workspace-mode='.length)
    else if (a === '--max-workers' && argv[i + 1]) opts.maxWorkers = Number(argv[++i])
    else if (a.startsWith('--max-workers=')) opts.maxWorkers = Number(a.slice('--max-workers='.length))
    else if (a === '--reviewer-mode' && argv[i + 1]) opts.reviewerMode = argv[++i]
    else if (a.startsWith('--reviewer-mode=')) opts.reviewerMode = a.slice('--reviewer-mode='.length)
    else if (a === '--open') opts.open = true
  }
  if (!['orchestrator', 'direct'].includes(opts.mode)) {
    throw new Error(`Invalid --mode "${opts.mode}". Expected "orchestrator" or "direct".`)
  }
  if (opts.port !== null && (!Number.isInteger(opts.port) || opts.port <= 0 || opts.port > 65535)) {
    throw new Error(`Invalid --port "${opts.port}".`)
  }
  if (opts.workspaceMode !== null && !['worktree', 'shared'].includes(opts.workspaceMode)) {
    throw new Error(`Invalid --workspace-mode "${opts.workspaceMode}". Expected "worktree" or "shared".`)
  }
  if (opts.maxWorkers !== null && (!Number.isInteger(opts.maxWorkers) || opts.maxWorkers < 1)) {
    throw new Error(`Invalid --max-workers "${opts.maxWorkers}". Expected a positive integer.`)
  }
  if (opts.reviewerMode !== null && !['deterministic', 'deterministic+llm'].includes(opts.reviewerMode)) {
    throw new Error(`Invalid --reviewer-mode "${opts.reviewerMode}". Expected "deterministic" or "deterministic+llm".`)
  }
  return opts
}

function isGitWorkTree(dir) {
  try {
    const out = execFileSync('git', ['-C', dir, 'rev-parse', '--is-inside-work-tree'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    })
    return out.trim() === 'true'
  } catch {
    return false
  }
}

function probeByoaBinaries() {
  const probeCmd = process.platform === 'win32' ? 'where' : 'which'
  const out = {}
  for (const bin of ['claude', 'codex', 'opencode', 'gemini', 'agy']) {
    try {
      execFileSync(probeCmd, [bin], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
      out[bin] = true
    } catch {
      out[bin] = false
    }
  }
  return out
}

function findFreePort() {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.unref()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address()
      const port = typeof addr === 'object' && addr ? addr.port : 0
      server.close(() => resolve(port))
    })
  })
}

function ensureJunction(target, linkPath) {
  fs.mkdirSync(path.dirname(linkPath), { recursive: true })
  if (fs.existsSync(linkPath)) return
  fs.symlinkSync(target, linkPath, 'junction')
}

function buildNimProviderYamlLines() {
  return [
    '- id: llm-pi-ai',
    '  config:',
    '    providers:',
    '      nvidia-nim:',
    '        displayName: NVIDIA NIM',
    '        api: openai-completions',
    '        apiKeyEnv: NENE_KEY_NVIDIA',
    '        baseURL: https://integrate.api.nvidia.com/v1',
    '        models:',
    '          - id: nvidia/nemotron-3.5-lightning-30b-a3b',
    '            name: Nemotron 3.5 Lightning (30B)',
    '            contextWindow: 131072',
    '            maxTokens: 16384',
    '          - id: z-ai/glm-5.3-flash',
    '            name: GLM 5.3 Flash',
    '            contextWindow: 131072',
    '            maxTokens: 16384',
    '          - id: minimaxai/minimax-m3.1-flash',
    '            name: MiniMax M3.1 Flash',
    '            contextWindow: 131072',
    '            maxTokens: 16384',
    '          - id: mistralai/mistral-large-4-1t-a52b',
    '            name: Mistral Large 4 (1T)',
    '            contextWindow: 131072',
    '            maxTokens: 16384',
    '          - id: moonshotai/kimi-k3.1-pro',
    '            name: Kimi K3.1 Pro',
    '            contextWindow: 131072',
    '            maxTokens: 16384',
    '          - id: stepfun-ai/step-5-preview',
    '            name: Step 5 Preview',
    '            contextWindow: 131072',
    '            maxTokens: 16384',
    '          - id: nvidia/nemotron-3-ultra-550b-a55b',
    '            name: Nemotron 3 Ultra (550B)',
    '            contextWindow: 131072',
    '            maxTokens: 16384',
    '- id: agent-default-model',
    "  name: '@deepseek-ai/dsh-agent-default-model'",
    '  config:',
    '    provider: nvidia-nim',
    '    model: z-ai/glm-5.3-flash',
  ]
}

function buildBrowsePickerPatchLines() {
  return [
    '- id: directory-picker',
    '  disabled: true',
    '- insert:',
    '    - id: directory-picker-browse',
    "      name: '@deepseek-ai/dsh-host-directory-picker-browse'",
    '    - id: ui-directory-picker-browse',
    "      name: '@deepseek-ai/dsh-client-ui-directory-picker-browse'",
  ]
}

function ensureOrchestratorProfile(dshHome, seedEnv) {
  const jevProfile = path.join(dshHome, 'profiles', 'jev')
  if (!fs.existsSync(path.join(jevProfile, 'cordis.yml'))) {
    execFileSync(process.execPath, [
      cliBin, '--profile', 'jev', '--from-default-profile', 'web', '--dump-config',
    ], { cwd: repoRoot, env: seedEnv, stdio: 'pipe', timeout: 60_000 })
  }
  const manifestPath = path.join(jevProfile, 'package.json')
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  const deps = { ...(manifest.dependencies ?? {}) }
  if (!deps['jev-hub-bridge']) deps['jev-hub-bridge'] = `file:${bridgePkg}`
  if (!deps['@deepseek-ai/dsh-host-directory-picker-browse']) deps['@deepseek-ai/dsh-host-directory-picker-browse'] = 'workspace:*'
  if (!deps['@deepseek-ai/dsh-client-ui-directory-picker-browse']) deps['@deepseek-ai/dsh-client-ui-directory-picker-browse'] = 'workspace:*'
  const bundles = [...new Set([...(manifest.dsh?.profile?.bundles ?? []), 'jev-hub-bridge'])]
  manifest.dependencies = deps
  manifest.dsh = { ...(manifest.dsh ?? {}), profile: { ...(manifest.dsh?.profile ?? {}), bundles } }
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
  ensureJunction(bridgePkg, path.join(jevProfile, 'node_modules', 'jev-hub-bridge'))
  ensureJunction(bridgePkg, path.join(dshHome, 'profiles', 'headless', 'node_modules', 'jev-hub-bridge'))
  const hasNimKey = Boolean(seedEnv?.NENE_KEY_NVIDIA || seedEnv?.NVIDIA_API_KEY)
  const patchLines = [
    ...buildBrowsePickerPatchLines(),
    '- insert:',
    '    - id: jev-hub-bridge',
    "      name: 'jev-hub-bridge'",
    ...(hasNimKey ? buildNimProviderYamlLines() : []),
    '',
  ]
  fs.writeFileSync(path.join(jevProfile, 'cordis.patch.yml'), patchLines.join('\n'))
}

async function main() {
  if (!fs.existsSync(cliBin)) {
    throw new Error(`Built CLI missing at ${cliBin}. Run "pnpm run build" first.`)
  }
  const opts = parseArgs(process.argv.slice(2))
  const root = opts.home ?? path.join(os.tmpdir(), 'axio-2mode-preview')
  const dshHome = path.join(root, 'dsh-home')
  const agentsHome = path.join(root, 'agents-home')
  const bridgeHome = path.join(root, 'bridge-home')
  const workRoot = opts.workdir ? opts.workdir : path.join(root, 'work')
  const dshWork = opts.workdir ? opts.workdir : path.join(root, 'work/dsh')
  const tmpDir = path.join(root, 'tmp')
  for (const dir of [dshHome, path.join(dshHome, 'profiles'), agentsHome, bridgeHome, workRoot, dshWork, tmpDir]) {
    fs.mkdirSync(dir, { recursive: true })
  }

  const webPort = opts.port ?? await findFreePort()
  const bridgePort = opts.mode === 'orchestrator' ? await findFreePort() : 0
  const env = {
    ...process.env,
    DSH_HOME: dshHome,
    DSH_AGENTS_HOME: agentsHome,
    DSH_TELEMETRY_DISABLED: '1',
    DSH_CLIENT_TITLE: process.env.DSH_CLIENT_TITLE ?? 'AXIOREN',
  }

  let cliArgs
  const byoaAgents = opts.mode === 'orchestrator' ? probeByoaBinaries() : null
  if (opts.mode === 'direct') {
    env.AXIO_ORCHESTRATOR = '0'
    const directPatchPath = path.join(tmpDir, 'direct-nim.patch.yml')
    const hasNimKey = Boolean(process.env.NENE_KEY_NVIDIA || process.env.NVIDIA_API_KEY)
    const directLines = [
      ...buildBrowsePickerPatchLines(),
      ...(hasNimKey ? buildNimProviderYamlLines() : []),
      '',
    ]
    fs.writeFileSync(directPatchPath, directLines.join('\n'))
    cliArgs = [cliBin, 'web', '--patch', directPatchPath, '--host', '127.0.0.1', '--port', String(webPort)]
  } else {
    const workspaceMode = opts.workspaceMode
      ?? process.env.AXIO_WORKSPACE_MODE
      ?? (isGitWorkTree(dshWork) ? 'worktree' : 'shared')
    const maxWorkers = opts.maxWorkers
      ?? (process.env.AXIO_MAX_WORKERS ? Number(process.env.AXIO_MAX_WORKERS) : (workspaceMode === 'worktree' ? 4 : 2))
    const reviewerMode = opts.reviewerMode
      ?? process.env.AXIO_REVIEWER_MODE
      ?? 'deterministic'

    Object.assign(env, {
      AXIO_HOME: bridgeHome,
      AXIO_WORK_ROOT: workRoot,
      AXIO_DSH_WORK: dshWork,
      AXIO_SCRATCH_ROOT: root,
      AXIO_DSH_HOME: dshHome,
      AXIO_AGENTS_HOME: agentsHome,
      AXIO_CLI_ENTRY: cliBin,
      AXIO_PATCH_FILE: headlessPatch,
      AXIO_BRIDGE_PORT: String(bridgePort),
      AXIO_SIDECAR: process.env.AXIO_SIDECAR ?? '1',
      ...(process.env.AXIO_DISPATCHER_MODEL ? { AXIO_DISPATCHER_MODEL: process.env.AXIO_DISPATCHER_MODEL } : {}),
      AXIO_WORKSPACE_MODE: workspaceMode,
      AXIO_MAX_WORKERS: String(maxWorkers),
      AXIO_REVIEWER_MODE: reviewerMode,
    })
    ensureOrchestratorProfile(dshHome, env)
    cliArgs = [cliBin, '--profile', 'jev', '--host', '127.0.0.1', '--port', String(webPort)]
  }
  if (!opts.open) cliArgs.push('--no-open')

  console.log(JSON.stringify({
    event: 'axioren.launch',
    mode: opts.mode,
    webPort,
    bridgePort: opts.mode === 'orchestrator' ? bridgePort : null,
    sidecar: opts.mode === 'orchestrator' ? env.AXIO_SIDECAR : null,
    workspaceMode: opts.mode === 'orchestrator' ? env.AXIO_WORKSPACE_MODE : null,
    maxWorkers: opts.mode === 'orchestrator' ? Number(env.AXIO_MAX_WORKERS) : null,
    reviewerMode: opts.mode === 'orchestrator' ? env.AXIO_REVIEWER_MODE : null,
    dispatcherModel: opts.mode === 'orchestrator' ? env.AXIO_DISPATCHER_MODEL : null,
    byoaAgents,
    nimKeyConfigured: Boolean(env.NENE_KEY_NVIDIA),
    dshHome,
    workDir: dshWork,
  }))

  const child = spawn(process.execPath, cliArgs, {
    cwd: repoRoot,
    env,
    stdio: 'inherit',
  })

  const forwardSignal = (sig) => {
    if (child.exitCode !== null || child.signalCode !== null) return
    if (process.platform === 'win32' && child.pid) {
      try {
        execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
        void verifyPortsClosed()
        return
      } catch { /* fall back to signal */ }
    }
    if (!child.killed) child.kill(sig)
    void verifyPortsClosed()
  }

  // P2 phase-2: taskkill /T /F đã để lại zombie bridge (không diệt cháu sâu)
  // giữ port + nhận dispatch với env mặc định. Verify các port này thực sự
  // đóng sau kill; còn mở → cảnh báo rõ để operator xử lý thủ công.
  const verifyPortsClosed = async () => {
    const ports = [webPort, ...(opts.mode === 'orchestrator' && bridgePort ? [bridgePort] : [])]
    for (let attempt = 0; attempt < 20; attempt++) {
      const open = await Promise.all(ports.map((port) => new Promise((resolve) => {
        const socket = net.connect({ port, host: '127.0.0.1', timeout: 500 })
        socket.once('connect', () => { socket.destroy(); resolve(true) })
        socket.once('timeout', () => { socket.destroy(); resolve(false) })
        socket.once('error', () => resolve(false))
      })))
      if (!open.some(Boolean)) return
      await new Promise((resolve) => setTimeout(resolve, 250))
    }
    console.error(JSON.stringify({ event: 'axioren.ports-still-open', ports, hint: 'zombie bridge process — kill by port owner trước khi boot lại cùng --home' }))
  }
  process.on('SIGINT', () => forwardSignal('SIGINT'))
  process.on('SIGTERM', () => forwardSignal('SIGTERM'))

  child.on('exit', (code, signal) => {
    process.exit(code ?? (signal ? 1 : 0))
  })
}

main().catch((err) => {
  console.error(err?.stack ?? String(err))
  process.exit(1)
})
