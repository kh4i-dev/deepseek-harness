// What a BYOA CLI worker can see and touch: its environment and, for OpenCode, its tools.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ClaudeCodeAdapter } from '../src/executors/adapters/claude-code.js'
import { OpenCodeAdapter, ensureOpenCodeWorkerConfigDir, openCodeWorkerConfig } from '../src/executors/adapters/opencode.js'
import { cliWorkerEnv, workerEnv } from '../src/executors/cli-env.js'

test('a CLI worker inherits ordinary variables but no bridge setting or unrelated secret', () => {
  const env = {
    Path: '/bin', HOME: '/home/u', NODE_OPTIONS: '--max-old-space-size=1', MAX_TOKENS: '5', KEYBOARD: 'us',
    HTTPS_PROXY: 'http://user:pw@proxy:1', API_URL: 'https://api.example.com/v1',
    AXIO_HOME: '/bridge', AXIO_BRIDGE_TOKEN: 't', NENE_KEY_NVIDIA: 'k', EXA_API_KEY: 'k', router_token: 'k',
    DB_PASSWORD: 'k', GOOGLE_OAUTH_CLIENT_SECRET: 'k', DATABASE_URL: 'postgres://u:pw@db/x', OPENAI_API_KEY: 'k',
  }
  assert.deepEqual(Object.keys(cliWorkerEnv(env)), ['Path', 'HOME', 'NODE_OPTIONS', 'MAX_TOKENS', 'KEYBOARD', 'HTTPS_PROXY', 'API_URL'])
  const chosen = cliWorkerEnv({ ...env, AXIO_BYOA_ENV_ALLOW: 'EXA_API_KEY, AXIO_BRIDGE_TOKEN' }, ['OPENAI_API_KEY'])
  assert.equal(chosen.OPENAI_API_KEY, 'k')
  assert.equal(chosen.EXA_API_KEY, 'k')
  assert.equal('AXIO_BRIDGE_TOKEN' in chosen, false, 'the bridge token is never handed over')
})

test('a task environment cannot replace worker policy, bridge settings or the executable path', () => {
  const adapter = new OpenCodeAdapter({ binary: 'opencode', env: { OPENCODE_CONFIG_DIR: '' } })
  const merged = workerEnv(process.env, adapter.env, {
    OPENCODE_CONFIG_CONTENT: '{"policies":[]}', OPENCODE_DISABLE_PROJECT_CONFIG: '0',
    AXIO_BRIDGE_TOKEN: 'injected', NODE_OPTIONS: '--require evil.js', PATH: '/evil',
  }, adapter.credentialEnv)
  assert.equal(merged.OPENCODE_CONFIG_CONTENT, adapter.env.OPENCODE_CONFIG_CONTENT)
  assert.equal(merged.OPENCODE_DISABLE_PROJECT_CONFIG, '1')
  assert.equal(merged.OPENCODE_CONFIG_DIR, '')
  assert.equal(merged.AXIO_BRIDGE_TOKEN, undefined)
  assert.notEqual(merged.PATH, '/evil')
  assert.notEqual(merged.NODE_OPTIONS, '--require evil.js')
  const withTaskVar = workerEnv(process.env, adapter.env, { DATABASE_URL: 'postgres://test:test@localhost/test', PATH: '/evil' }, adapter.credentialEnv)
  assert.equal(withTaskVar.DATABASE_URL, 'postgres://test:test@localhost/test')
  assert.notEqual(withTaskVar.PATH, '/evil')
})

test('an OpenCode worker uses its own config directory instead of the user config', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-opencode-config-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }))
  const dir = ensureOpenCodeWorkerConfigDir(path.join(root, 'worker'))
  assert.equal(fs.readFileSync(path.join(dir, 'opencode.json'), 'utf8'), '{}\n')
  const adapter = new OpenCodeAdapter({ configDir: dir })
  assert.equal(adapter.env.OPENCODE_CONFIG_DIR, dir)
  assert.equal(adapter.env.OPENCODE_DISABLE_PROJECT_CONFIG, '1')
  fs.writeFileSync(path.join(dir, 'opencode.json'), '{"theme":"dark"}\n')
  ensureOpenCodeWorkerConfigDir(dir)
  assert.equal(fs.readFileSync(path.join(dir, 'opencode.json'), 'utf8'), '{"theme":"dark"}\n', 'operator settings stay')
  assert.equal(new OpenCodeAdapter({ configDir: '' }).env.OPENCODE_CONFIG_DIR, undefined)
})

test('each CLI keeps only its own sign-in key', () => {
  assert.ok(new ClaudeCodeAdapter().credentialEnv.includes('ANTHROPIC_API_KEY'))
  assert.deepEqual(new OpenCodeAdapter().credentialEnv, ['OPENCODE_API_KEY'])
})

test('an OpenCode worker gets file tools for its directory only, and a shell only on request', () => {
  /** OpenCode's rule: the last matching statement wins. */
  const decide = (config, action, resource) => {
    const matches = (pattern) => new RegExp(`^${pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*')}$`).test(resource)
    return config.policies.filter((p) => p.action === action && matches(p.resource)).at(-1)?.effect
  }
  const strict = openCodeWorkerConfig({ shell: false })
  for (const tool of ['read', 'edit', 'glob', 'grep']) assert.equal(decide(strict, 'tool.use', `${tool}:src/a.js`), 'allow')
  for (const check of ['shell:ls', 'external_directory:C:/Users/*', 'webfetch:http://127.0.0.1:1', 'execute:*', 'automation_create:*', 'new_tool:*']) {
    assert.equal(decide(strict, 'tool.use', check), 'deny', check)
  }
  assert.equal(decide(strict, 'mcp.use', 'browse'), 'deny')

  const open = openCodeWorkerConfig({ shell: true })
  assert.equal(decide(open, 'tool.use', 'shell:npm test'), 'allow')
  assert.equal(decide(open, 'tool.use', 'external_directory:C:/Users/*'), 'deny')

  const saved = process.env.AXIO_OPENCODE_SHELL
  try {
    delete process.env.AXIO_OPENCODE_SHELL
    const { env } = new OpenCodeAdapter()
    assert.deepEqual(JSON.parse(env.OPENCODE_CONFIG_CONTENT), strict)
    assert.equal(env.OPENCODE_DISABLE_PROJECT_CONFIG, '1', 'a project file outranks these policies')
    process.env.AXIO_OPENCODE_SHELL = '1'
    assert.deepEqual(JSON.parse(new OpenCodeAdapter().env.OPENCODE_CONFIG_CONTENT), open)
  } finally {
    if (saved === undefined) delete process.env.AXIO_OPENCODE_SHELL
    else process.env.AXIO_OPENCODE_SHELL = saved
  }
  const claudeDiscuss = new ClaudeCodeAdapter().buildArgs({ prompt: 'x', mode: 'discuss' })
  assert.ok(claudeDiscuss.includes('--permission-mode') && claudeDiscuss.includes('plan'))
  assert.ok(claudeDiscuss.includes('--disallowedTools') && claudeDiscuss.includes('*'))
  const openDiscuss = openCodeWorkerConfig({ shell: false, mode: 'discuss' })
  assert.equal(decide(openDiscuss, 'tool.use', 'edit:src/a.js'), 'deny')
  assert.equal(decide(openDiscuss, 'tool.use', 'read:src/a.js'), 'deny')
  assert.equal(decide(openDiscuss, 'mcp.use', 'browse'), 'deny')
  assert.ok(new OpenCodeAdapter().buildArgs({ prompt: 'x' }).includes('--standalone'))
})
