// What a BYOA CLI worker can see and touch: its environment and, for OpenCode, its tools.
import test from 'node:test'
import assert from 'node:assert/strict'
import { ClaudeCodeAdapter } from '../src/executors/adapters/claude-code.js'
import { OpenCodeAdapter, openCodeWorkerConfig } from '../src/executors/adapters/opencode.js'
import { cliWorkerEnv } from '../src/executors/cli-env.js'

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
  assert.ok(new OpenCodeAdapter().buildArgs({ prompt: 'x' }).includes('--standalone'))
})
