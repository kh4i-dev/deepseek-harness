import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { isNodeTestFile, verifyNodeTest } from '../src/verify-node-tests.js'

const HEAD = "import test from 'node:test'\nimport assert from 'node:assert/strict'\n"

function write(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-node-test-unit-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }))
  for (const [name, body] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), body)
  return dir
}
const run = (workDir, options) => verifyNodeTest({ workDir, testPath: 'a.test.mjs', ...options })

test('a passing test file that uses the code next to it and a temporary directory is accepted', async (t) => {
  const dir = write(t, {
    'a.mjs': 'export const two = 2\n',
    'a.test.mjs': `${HEAD}import fs from 'node:fs'\nimport os from 'node:os'\nimport { two } from './a.mjs'\ntest('two', () => { fs.mkdtempSync(os.tmpdir() + '/x-'); assert.equal(two, 2) })\n`,
  })
  assert.equal(isNodeTestFile(path.join(dir, 'a.test.mjs')), true)
  assert.equal(isNodeTestFile(path.join(dir, 'a.mjs')), false)
  assert.deepEqual(await run(dir), { ok: true, conclusive: true, detail: null })
})

test('a failing assertion and a missing local module are failures that name the cause', async (t) => {
  const failing = await run(write(t, { 'a.test.mjs': `${HEAD}test('adds up', () => { assert.equal(1 + 1, 3) })\n` }))
  assert.equal(failing.ok, false)
  assert.match(failing.detail, /adds up/)
  assert.match(failing.detail, /2 !== 3/)

  const missing = await run(write(t, { 'a.test.mjs': `${HEAD}import './absent.mjs'\n` }))
  assert.equal(missing.ok, false)
  assert.match(missing.detail, /absent\.mjs/)
})

test('a test that never ends is killed and fails', async (t) => {
  const out = await run(write(t, { 'a.test.mjs': `${HEAD}test('hangs', () => { while (true); })\n` }), { timeoutMs: 1500 })
  assert.equal(out.ok, false)
  assert.match(out.detail, /did not finish within 1500 ms/)
})

test('an uninstalled package or an action the sandbox refuses is reported as unknown, not as a failure', async (t) => {
  const missing = await run(write(t, { 'a.test.mjs': `${HEAD}import 'some-uninstalled-package'\n` }))
  assert.deepEqual([missing.ok, missing.conclusive], [true, false])
  assert.match(missing.detail, /some-uninstalled-package/)

  const spawning = await run(write(t, { 'a.test.mjs': `${HEAD}import cp from 'node:child_process'\ntest('spawns', () => { cp.execFileSync(process.execPath, ['-v']) })\n` }))
  assert.deepEqual([spawning.ok, spawning.conclusive], [true, false])
})

test('worker code cannot read outside its worktree or see secrets of the bridge', async (t) => {
  const outside = path.join(write(t, { 'secret.txt': 'hidden' }), 'secret.txt')
  process.env.AXIO_TEST_SECRET_KEY = 'hidden'
  t.after(() => { delete process.env.AXIO_TEST_SECRET_KEY })
  const dir = write(t, {
    'a.test.mjs': `${HEAD}import fs from 'node:fs'\ntest('isolated', () => {\n  assert.equal(process.env.AXIO_TEST_SECRET_KEY, undefined)\n  assert.throws(() => fs.readFileSync(${JSON.stringify(outside)}))\n  assert.throws(() => fs.writeFileSync('changed.txt', 'x'))\n})\n`,
  })
  assert.deepEqual(await run(dir), { ok: true, conclusive: true, detail: null })
  assert.equal(fs.existsSync(path.join(dir, 'changed.txt')), false)
})

test('an explicitly declared task env reaches the test without parent secrets or protected overrides', async (t) => {
  process.env.AXIO_TEST_SECRET_KEY = 'hidden'
  t.after(() => { delete process.env.AXIO_TEST_SECRET_KEY })
  const dummyUrl = 'postgres://test:test@localhost:5432/testdb'
  const dir = write(t, {
    'a.test.mjs': `${HEAD}test('explicit env', () => {\n  assert.equal(process.env.DATABASE_URL, ${JSON.stringify(dummyUrl)})\n  assert.equal(process.env.AXIO_TEST_SECRET_KEY, undefined)\n  assert.equal(process.env.OPENCODE_CONFIG_CONTENT, undefined)\n  assert.equal(process.env.NODE_OPTIONS, undefined)\n  assert.notEqual(process.env.PATH, 'fake-path')\n})\n`,
  })
  assert.deepEqual(await run(dir, { env: { DATABASE_URL: dummyUrl, PATH: 'fake-path', OPENCODE_CONFIG_CONTENT: '{}', NODE_OPTIONS: '--require x' } }), { ok: true, conclusive: true, detail: null })
})
