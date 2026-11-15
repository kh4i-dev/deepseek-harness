import { execFileSync } from 'node:child_process'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { inventoryWorkspace, reviewWorkspace } from '../src/workspace-inventory.js'
import { reviewTaskBDiff } from '../src/reviewer.js'
const fresh = () => fs.mkdtempSync(path.join(os.tmpdir(), 'axio-inventory-'))
const verify = { source: 'bridge-node', passed: true, results: [{ ok: true }] }
function judge(workspace) { return reviewTaskBDiff({ spec: { writes: [{ path: 'allowed.txt' }] }, verify, artifact: { files: [{ path: 'allowed.txt', diff: { source: 'git', text: '+OK' } }], workspace } }) }
for (const mutation of ['created', 'modified', 'deleted', 'renamed']) test(`undeclared ${mutation} file rejects despite valid declared artifact`, () => {
  const root = fresh(); fs.writeFileSync(path.join(root, 'existing.txt'), 'BEFORE')
  execFileSync('git', ['init', '--quiet'], { cwd: root })
  execFileSync('git', ['add', 'existing.txt'], { cwd: root })
  assert.equal(execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).trim(), 'existing.txt')
  const before = inventoryWorkspace(root); fs.writeFileSync(path.join(root, 'allowed.txt'), 'OK')
  if (mutation === 'created') fs.writeFileSync(path.join(root, 'extra.txt'), 'extra')
  if (mutation === 'modified') fs.writeFileSync(path.join(root, 'existing.txt'), 'changed')
  if (mutation === 'deleted') fs.unlinkSync(path.join(root, 'existing.txt'))
  if (mutation === 'renamed') fs.renameSync(path.join(root, 'existing.txt'), path.join(root, 'renamed.txt'))
  const workspace = reviewWorkspace(before, inventoryWorkspace(root), [{ path: 'allowed.txt' }])
  assert.ok(workspace.outOfScope.length); assert.equal(judge(workspace).verdict, 'rejected')
})
test('declared only approves; missing inventory never approves', () => {
  const root = fresh(), before = inventoryWorkspace(root); fs.writeFileSync(path.join(root, 'allowed.txt'), 'OK')
  assert.equal(judge(reviewWorkspace(before, inventoryWorkspace(root), [{ path: 'allowed.txt' }])).verdict, 'approved')
  assert.equal(judge(undefined).verdict, 'rejected')
})
test('junction or link makes observation incomplete without following target', () => {
  const root = fresh(), outside = fresh(); fs.writeFileSync(path.join(outside, 'secret'), 'audit')
  fs.symlinkSync(outside, path.join(root, 'link'), 'junction')
  const snapshot = inventoryWorkspace(root); assert.equal(snapshot.complete, false); assert.equal(snapshot.files['link/secret'], undefined)
})
