import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { verifyTypes } from '../src/verify-types.js'

// The TypeScript of this repository; a partial install (CI) may not have it.
const projectDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const real = { skip: !fs.existsSync(path.join(projectDir, 'node_modules/typescript/bin/tsc')) && 'typescript is not installed' }
const CONFIG = '{"compilerOptions":{"strict":true,"module":"esnext","moduleResolution":"bundler","types":[]},"include":["*.ts"]}'
const BROKEN = "export const n: number = 'text'\n"

function write(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-types-unit-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }))
  execFileSync('git', ['init', '-q', dir], { windowsHide: true })
  for (const [name, body] of Object.entries({ 'tsconfig.json': CONFIG, ...files })) fs.writeFileSync(path.join(dir, name), body)
  return dir
}

test('only a type error in a declared file fails, and the message names it', real, async (t) => {
  const workDir = write(t, { 'good.ts': 'export const n = 1\n', 'bad.ts': BROKEN })
  const before = fs.readdirSync(workDir)
  const [own, other] = await Promise.all([['./bad.ts'], ['good.ts']].map((files) => verifyTypes({ workDir, projectDir, files })))
  assert.deepEqual([own.ok, own.conclusive], [false, true])
  assert.match(own.detail, /^bad\.ts\(1,14\): error TS2322/)
  assert.deepEqual([other.ok, other.conclusive], [true, false])
  assert.match(other.detail, /does not declare: bad\.ts/)
  assert.deepEqual(fs.readdirSync(workDir), before)
})

test('correct types pass', real, async (t) => {
  const workDir = write(t, { 'good.ts': 'export const n: number = 1\n' })
  assert.deepEqual(await verifyTypes({ workDir, projectDir, files: ['good.ts'] }), { ok: true, conclusive: true, detail: null })
})

test('a run that cannot finish, or a project without a compiler, is unknown', real, async (t) => {
  const workDir = write(t, { 'bad.ts': BROKEN })
  const late = await verifyTypes({ workDir, projectDir, files: ['bad.ts'], timeoutMs: 1 })
  assert.deepEqual([late.ok, late.conclusive], [true, false])
  const missing = await verifyTypes({ workDir, projectDir: workDir, files: ['bad.ts'] })
  assert.match(missing.detail, /typescript is not installed/)
})

test('nothing is checked without a declared TypeScript file or a tsconfig.json', async (t) => {
  const workDir = write(t, { 'a.js': '' })
  assert.equal(await verifyTypes({ workDir, projectDir, files: ['a.js'] }), null)
  fs.rmSync(path.join(workDir, 'tsconfig.json'))
  assert.equal(await verifyTypes({ workDir, projectDir, files: ['a.ts'] }), null)
})
