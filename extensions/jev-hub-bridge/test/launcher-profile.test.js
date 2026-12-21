import test from 'node:test'
import assert from 'node:assert/strict'
import { bridgeWorkerPaths, withBridgeBundle } from '../../../scripts/axioren-profile.mjs'
import { buildNimProviderYamlLines, buildWorkerModelPatchYaml, resolveNimKey } from '../../../scripts/nim-provider.mjs'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

test('repeated boots keep one bridge bundle, repair old duplicates and preserve the rest', () => {
  const before = {
    name: 'jev',
    dependencies: { other: '1' },
    dsh: { keep: true, profile: { title: 'x', bundles: ['web', 'jev-hub-bridge', 'jev-hub-bridge', 'mine'] } },
  }
  const once = withBridgeBundle(before, '/pkg')
  assert.deepEqual(once, {
    name: 'jev',
    dependencies: { other: '1', 'jev-hub-bridge': 'file:/pkg' },
    dsh: { keep: true, profile: { title: 'x', bundles: ['web', 'jev-hub-bridge', 'mine'] } },
  })
  assert.deepEqual(withBridgeBundle(once, '/pkg'), once)
  assert.equal(before.dsh.profile.bundles.length, 4)
  assert.deepEqual(withBridgeBundle({}, '/pkg').dsh.profile.bundles, ['jev-hub-bridge'])
})

test('worker home and real model patch belong to the bridge home and never include the faux provider', () => {
  const bridgeHome = path.join('C:', 'tmp', 'axioren-bridge')
  const paths = bridgeWorkerPaths({ bridgeHome })
  assert.equal(paths.workerDshHome, path.join(bridgeHome, 'dsh-worker'))
  assert.equal(paths.workerPatchFile, path.join(bridgeHome, 'dsh-worker.patch.yml'))
  const patch = buildWorkerModelPatchYaml(buildNimProviderYamlLines())
  assert.match(patch, /- id: jev-hub-bridge\n  disabled: true/)
  assert.match(patch, /- id: llm-pi-ai/)
  assert.match(patch, /nvidia-nim:/)
  assert.match(patch, /apiKeyEnv: NENE_KEY_NVIDIA/)
  assert.match(patch, /- id: agent-default-model/)
  assert.match(patch, /- id: tool-workflow\n  disabled: true/)
  assert.match(patch, /- id: workflow-ptc\n  disabled: true/)
  assert.match(patch, /- id: tool-plugin-manager\n  disabled: true/)
  assert.match(patch, /- id: tool-skill\n  config:\n    catalogDescriptionMaxLength: 200/)
  assert.doesNotMatch(patch, /faux-nim|faux-llm|sim\b/)
})

test('resolveNimKey reads only the launching environment and the given repo .env', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-nim-key-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  assert.equal(resolveNimKey({}, root), null)
  fs.writeFileSync(path.join(root, '.env'), 'NENE_KEY_NVIDIA=fixture-key-from-env\n', 'utf8')
  assert.deepEqual(resolveNimKey({}, root), { name: 'NENE_KEY_NVIDIA', value: 'fixture-key-from-env' })
  assert.deepEqual(resolveNimKey({ NENE_KEY_NVIDIA: 'fixture-env-key' }, root), { name: 'NENE_KEY_NVIDIA', value: 'fixture-env-key' })
})
