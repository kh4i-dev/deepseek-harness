import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { isVitestFile, verifyVitest } from '../src/verify-vitest.js'

// The Vitest of this repository; a partial install (CI) may not have it.
const projectDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const real = { skip: !fs.existsSync(path.join(projectDir, 'node_modules/vitest/vitest.mjs')) && 'vitest is not installed' }
const HEAD = "import { expect, test } from 'vitest'\n"

function write(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-vitest-unit-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }))
  execFileSync('git', ['init', '-q', dir], { windowsHide: true })
  for (const [name, body] of Object.entries({ 'package.json': '{"type":"module"}', ...files })) fs.writeFileSync(path.join(dir, name), body)
  return dir
}
const run = (workDir, options) => verifyVitest({ workDir, projectDir, testPath: 'a.test.ts', ...options })

test('a passing TypeScript test runs with the project config and leaves the worktree alone', real, async (t) => {
  const dir = write(t, {
    'a.ts': 'export const two: number = 2\n',
    'vitest.config.mjs': "export default { resolve: { alias: { '@': import.meta.dirname } } }\n",
    'a.test.ts': `${HEAD}import fs from 'node:fs'\nimport { two } from '@/a'\ntest('two', () => { fs.writeFileSync('changed.txt', 'x'); expect(two).toBe(2) })\n`,
  })
  const before = fs.readdirSync(dir)
  assert.equal(isVitestFile(path.join(dir, 'a.test.ts')), true)
  assert.equal(isVitestFile(path.join(dir, 'a.ts')), false)
  assert.deepEqual(await run(dir), { ok: true, conclusive: true, detail: null })
  assert.deepEqual(fs.readdirSync(dir), before)
  assert.equal(fs.existsSync(path.join(projectDir, 'node_modules/vitest/vitest.mjs')), true, 'the project packages survive the cleanup')
})

test('a failing assertion and an invented package are failures that name the cause', real, async (t) => {
  const [failing, invented] = await Promise.all([
    run(write(t, { 'a.test.ts': `${HEAD}test('adds up', () => { expect(1 + 1).toBe(3) })\n` })),
    run(write(t, { 'a.test.ts': `${HEAD}import 'some-invented-package'\ntest('x', () => {})\n` })),
  ])
  assert.equal(failing.ok, false)
  assert.match(failing.detail, /adds up/)
  assert.match(failing.detail, /expected 2 to be 3/)
  assert.equal(invented.ok, false)
  assert.match(invented.detail, /some-invented-package/)
})

test('a declared package that is not installed yet is reported as unknown', real, async (t) => {
  const out = await run(write(t, {
    'package.json': '{"type":"module","dependencies":{"some-new-package":"1.0.0"}}',
    'a.test.ts': `${HEAD}import 'some-new-package'\ntest('x', () => {})\n`,
  }))
  assert.deepEqual([out.ok, out.conclusive], [true, false])
  assert.match(out.detail, /some-new-package/)
})

test('a test that never ends is killed and fails', real, async (t) => {
  const out = await run(write(t, { 'a.test.ts': `${HEAD}test('hangs', () => { while (true); })\n` }), { timeoutMs: 6000 })
  assert.equal(out.ok, false)
  assert.match(out.detail, /did not finish within 6000 ms/)
})

test('a test gets no secret of the bridge, no ignored file and no plain read outside the run', real, async (t) => {
  const outside = path.join(write(t, { 'secret.txt': 'hidden' }), 'secret.txt')
  process.env.AXIO_TEST_SECRET_KEY = 'hidden'
  t.after(() => { delete process.env.AXIO_TEST_SECRET_KEY })
  const out = await run(write(t, {
    '.gitignore': '.env\n',
    '.env': 'KEY=hidden\n',
    'a.test.ts': `${HEAD}import fs from 'node:fs'\ntest('isolated', () => {\n  expect(process.env.AXIO_TEST_SECRET_KEY).toBeUndefined()\n  expect(fs.existsSync('.env')).toBe(false)\n  expect(() => fs.readFileSync(${JSON.stringify(outside)})).toThrow()\n})\n`,
  }))
  assert.deepEqual(out, { ok: true, conclusive: true, detail: null })
})

test('a project without vitest is reported as unknown', async (t) => {
  const dir = write(t, { 'a.test.ts': HEAD })
  const out = await run(dir, { projectDir: dir })
  assert.deepEqual([out.ok, out.conclusive], [true, false])
  assert.match(out.detail, /vitest is not installed/)
})

test('an explicitly declared task env reaches the Vitest file', real, async (t) => {
  const dummyUrl = 'postgres://test:test@localhost:5432/testdb'
  const dir = write(t, {
    'a.test.ts': `${HEAD}test('uses env', () => { expect(process.env.DATABASE_URL).toBe(${JSON.stringify(dummyUrl)}) })\n`,
  })
  assert.deepEqual(await run(dir, { env: { DATABASE_URL: dummyUrl } }), { ok: true, conclusive: true, detail: null })
})
