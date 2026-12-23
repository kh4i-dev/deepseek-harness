import test from 'node:test'
import assert from 'node:assert/strict'
import { bridgeWorkerPaths, removeFormerBridgeLink, withBridgeBundle } from '../../../scripts/axioren-profile.mjs'
import { buildNimProviderYamlLines, buildWorkerModelPatchYaml, resolveNimKey } from '../../../scripts/nim-provider.mjs'
import { runningAxiorenUrl } from '../../../scripts/axioren-open.mjs'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'

test('repeated boots keep one bridge bundle, repair old duplicates and preserve the rest', () => {
  const before = {
    name: 'jev',
    dependencies: { other: '1' },
    dsh: { keep: true, profile: { title: 'x', bundles: ['web', 'axioren-orchestrator', 'axioren-orchestrator', 'mine'] } },
  }
  const once = withBridgeBundle(before, '/pkg')
  assert.deepEqual(once, {
    name: 'jev',
    dependencies: { other: '1', 'axioren-orchestrator': 'file:/pkg' },
    dsh: { keep: true, profile: { title: 'x', bundles: ['web', 'axioren-orchestrator', 'mine'] } },
  })
  assert.deepEqual(withBridgeBundle(once, '/pkg'), once)
  assert.equal(before.dsh.profile.bundles.length, 4)
  assert.deepEqual(withBridgeBundle({}, '/pkg').dsh.profile.bundles, ['axioren-orchestrator'])
})

test('a profile from before the rename moves to the current package name', (t) => {
  const old = {
    dependencies: { 'jev-hub-bridge': 'file:/old', other: '1' },
    dsh: { profile: { bundles: ['web', 'jev-hub-bridge', 'jev-hub-bridge', 'mine'] } },
  }
  const moved = withBridgeBundle(old, '/pkg')
  assert.deepEqual(moved.dependencies, { other: '1', 'axioren-orchestrator': 'file:/pkg' })
  assert.deepEqual(moved.dsh.profile.bundles, ['web', 'axioren-orchestrator', 'mine'])

  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-former-link-'))
  t.after(() => fs.rmSync(profile, { recursive: true, force: true }))
  const target = path.join(profile, 'old-package')
  const link = path.join(profile, 'node_modules', 'jev-hub-bridge')
  fs.mkdirSync(target)
  fs.mkdirSync(path.dirname(link))
  fs.writeFileSync(path.join(target, 'keep.txt'), 'x')
  fs.symlinkSync(target, link, 'junction')
  removeFormerBridgeLink(profile)
  assert.equal(fs.lstatSync(link, { throwIfNoEntry: false }), undefined)
  assert.equal(fs.existsSync(path.join(target, 'keep.txt')), true, 'only the link goes, not what it points at')

  fs.symlinkSync(target, link, 'junction')
  fs.rmSync(target, { recursive: true })
  removeFormerBridgeLink(profile)
  assert.equal(fs.lstatSync(link, { throwIfNoEntry: false }), undefined, 'a dangling link goes too')
  removeFormerBridgeLink(profile)
})

test('worker home and real model patch belong to the bridge home and never include the faux provider', () => {
  const bridgeHome = path.join('C:', 'tmp', 'axioren-bridge')
  const paths = bridgeWorkerPaths({ bridgeHome })
  assert.equal(paths.workerDshHome, path.join(bridgeHome, 'dsh-worker'))
  assert.equal(paths.workerPatchFile, path.join(bridgeHome, 'dsh-worker.patch.yml'))
  const patch = buildWorkerModelPatchYaml(buildNimProviderYamlLines())
  assert.match(patch, /- id: axioren-orchestrator\n  disabled: true/)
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

test('a second launch recognises only a running AXIOREN on the port', async (t) => {
  let body = JSON.stringify({ name: 'Axioren' })
  const server = http.createServer((request, response) => {
    response.statusCode = request.url === '/manifest.webmanifest' ? 200 : 404
    response.end(body)
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const { port } = server.address()
  assert.equal(await runningAxiorenUrl(port), `http://127.0.0.1:${port}/`)
  body = JSON.stringify({ name: 'Another app' })
  assert.equal(await runningAxiorenUrl(port), null)
  body = '<html></html>'
  assert.equal(await runningAxiorenUrl(port), null)
  server.closeAllConnections()
  await new Promise((resolve) => server.close(resolve))
  assert.equal(await runningAxiorenUrl(port), null)
})
