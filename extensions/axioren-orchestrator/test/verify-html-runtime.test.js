import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { discoverChromiumBinary, verifyHtmlStatic, verifyHtmlRuntime } from '../src/verify-html-runtime.js'
import { BridgeStore } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'
import { DispatcherExecutor } from '../src/axio-dispatcher.js'
import { resolvePolicyConfig } from '../src/policy.js'

const HAS_CHROMIUM = Boolean(discoverChromiumBinary())

function makeWorkDir(prefix = 'axio-html-rt-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix))
}

async function settle(engine) {
  for (let i = 0; i < 120; i += 1) {
    if (engine.operations.size === 0) return
    await Promise.allSettled([...engine.operations])
  }
}

test('verifyHtmlStatic detects classic <script src> ESM export syntax error', () => {
  const workDir = makeWorkDir()
  try {
    fs.writeFileSync(path.join(workDir, 'index.html'), '<!doctype html><html><body><div id="app"></div><script src="app.js"></script></body></html>')
    fs.writeFileSync(path.join(workDir, 'app.js'), 'export function initKanban() { return 1 }\ninitKanban()')
    const res = verifyHtmlStatic({ workDir, htmlPath: 'index.html' })
    assert.equal(res.ok, false)
    assert.match(res.detail ?? '', /Unexpected token 'export'/)
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true })
  }
})

test('verifyHtmlStatic detects missing local script and stylesheet assets', () => {
  const workDir = makeWorkDir()
  try {
    fs.writeFileSync(
      path.join(workDir, 'index.html'),
      '<!doctype html><html><head><link rel="stylesheet" href="styles.css"></head><body><script src="missing.js"></script></body></html>',
    )
    const res = verifyHtmlStatic({ workDir, htmlPath: 'index.html' })
    assert.equal(res.ok, false)
    assert.match(res.detail ?? '', /styles\.css/)
    assert.match(res.detail ?? '', /missing\.js/)
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true })
  }
})

test('verifyHtmlRuntime catches browser ReferenceError even when syntax is valid', { skip: !HAS_CHROMIUM }, async () => {
  const workDir = makeWorkDir()
  try {
    fs.writeFileSync(
      path.join(workDir, 'index.html'),
      '<!doctype html><html><body><div id="root">Loaded</div><script src="app.js"></script></body></html>',
    )
    fs.writeFileSync(
      path.join(workDir, 'app.js'),
      'window.addEventListener("DOMContentLoaded", function () { missingInitializer(); });',
    )
    const res = await verifyHtmlRuntime({ workDir, htmlPath: 'index.html', enableBrowser: true })
    assert.equal(res.mode, 'static+browser')
    assert.equal(res.ok, false)
    assert.match(res.detail ?? '', /missingInitializer|ReferenceError/)
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true })
  }
})

test('verifyHtmlRuntime passes valid interactive HTML+CSS+JS page in headless Chromium', { skip: !HAS_CHROMIUM }, async () => {
  const workDir = makeWorkDir()
  try {
    fs.writeFileSync(
      path.join(workDir, 'index.html'),
      '<!doctype html><html><head><link rel="stylesheet" href="styles.css"></head><body><main id="board"><button id="add">Add</button></main><script src="app.js"></script></body></html>',
    )
    fs.writeFileSync(path.join(workDir, 'styles.css'), 'body { margin: 0; font-family: sans-serif; }')
    fs.writeFileSync(
      path.join(workDir, 'app.js'),
      'document.addEventListener("DOMContentLoaded", function () { var b = document.getElementById("add"); if (b) b.dataset.ready = "true"; });',
    )
    const res = await verifyHtmlRuntime({ workDir, htmlPath: 'index.html', enableBrowser: true })
    assert.equal(res.ok, true, res.detail ?? 'expected static+browser check to pass')
    assert.equal(res.mode, 'static+browser')
    assert.deepEqual(res.checkedAssets.sort(), ['app.js', 'styles.css'])
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true })
  }
})

test('BridgeEngine verifyTask rejects broken HTML on attempt 1, injects repair feedback, and approves fix on attempt 2', async () => {
  const root = makeWorkDir('axio-rt-engine-')
  const observedPrompts = []
  try {
    const store = new BridgeStore(root)
    store.load()
    const dirs = { workRoot: path.join(root, 'work'), dshWork: path.join(root, 'work'), hubWork: root }
    fs.mkdirSync(dirs.dshWork, { recursive: true })
    const policy = resolvePolicyConfig({ dirs, scratchRoot: root })
    const dsh = { cliEntry: 'controlled', spawn() { throw new Error('unexpected') }, isAlive: () => false, dispose() {} }

    let attempt = 0
    const callModel = async ({ messages }) => {
      const userMsg = messages.find((m) => m.role === 'user')?.content ?? ''
      if (messages.some((m) => m.role === 'tool')) {
        return { httpStatus: 200, id: `done-${attempt}`, message: { content: 'written' }, usage: { total_tokens: 15 }, elapsedMs: 1 }
      }
      attempt += 1
      observedPrompts.push(userMsg)
      const jsContent = attempt === 1
        ? 'export function bootApp() { return 42 }\nbootApp()'
        : 'function bootApp() { return 42 }\ndocument.addEventListener("DOMContentLoaded", function () { bootApp() })'
      return {
        httpStatus: 200,
        id: `write-${attempt}`,
        usage: { total_tokens: 40 },
        elapsedMs: 1,
        message: {
          content: null,
          tool_calls: [
            {
              id: `tc_html_${attempt}`,
              type: 'function',
              function: {
                name: 'fs_write',
                arguments: JSON.stringify({
                  file_path: 'index.html',
                  content: '<!doctype html><html><body><main id="app">Kanban</main><script src="app.js"></script></body></html>',
                }),
              },
            },
            {
              id: `tc_js_${attempt}`,
              type: 'function',
              function: {
                name: 'fs_write',
                arguments: JSON.stringify({
                  file_path: 'app.js',
                  content: jsContent,
                }),
              },
            },
          ],
        },
      }
    }

    const dispatcherExecutor = new DispatcherExecutor({ policy, workDir: dirs.dshWork, callModel })
    const engine = new BridgeEngine({
      store,
      hubExecutor: {},
      dshExecutor: dsh,
      dispatcherExecutor,
      dirs,
      isolation: { ok: true, scratchRoot: root, dshHome: root, agentsHome: root },
      scratchRoot: root,
      maxWorkers: 1,
    })

    const accepted = engine.acceptGoal({
      goalId: 'rt-repair-goal',
      text: 'build web app',
      parts: [{
        name: 'web-app',
        kind: 'model-task',
        complexity: 'focused',
        maxAttempts: 3,
        spec: {
          description: 'Build interactive web app',
          dispatcher: true,
          maxReviewerRepairs: 2,
          writes: [
            { path: 'index.html', content: '<main id="app">', unpinned: true },
            { path: 'app.js', content: 'bootApp', unpinned: true },
          ],
          verifyChecks: [
            { type: 'file-exists', path: 'index.html' },
            { type: 'html-runtime-smoke', path: 'index.html' },
          ],
        },
      }],
    })

    await settle(engine)
    const task = accepted.tasks[0]
    assert.equal(attempt, 2, 'expected bounded repair attempt after html-runtime-smoke failure')
    assert.equal(task.status, 'done')
    assert.equal(task.verdict, 'verified')
    assert.equal(task.review.repairs, 1)
    assert.match(observedPrompts[1], /REPAIR FEEDBACK/)
    assert.match(observedPrompts[1], /html-runtime-smoke/)
    assert.match(observedPrompts[1], /Unexpected token 'export'/)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('DispatcherExecutor failover does not poison usageKnown when primary model errors before fallback succeeds', async () => {
  const root = makeWorkDir('axio-failover-usage-')
  try {
    const workDir = path.join(root, 'work')
    fs.mkdirSync(workDir, { recursive: true })
    const policy = resolvePolicyConfig({ dirs: { workRoot: workDir, dshWork: workDir, hubWork: root }, scratchRoot: root })
    const calls = []
    const callModel = async ({ model, messages }) => {
      calls.push({ model, turn: messages.filter((m) => m.role === 'tool').length })
      if (model === 'slow-primary') {
        return { httpStatus: 0, id: null, message: null, usage: null, elapsedMs: 90000, error: 'timeout 90000ms' }
      }
      if (!messages.some((m) => m.role === 'tool')) {
        return {
          httpStatus: 200,
          id: 'fb-1',
          model: 'fast-fallback',
          usage: { total_tokens: 100 },
          elapsedMs: 5,
          message: {
            content: null,
            tool_calls: [{
              id: 'tc_write',
              type: 'function',
              function: { name: 'fs_write', arguments: JSON.stringify({ file_path: 'note.txt', content: 'ok' }) },
            }],
          },
        }
      }
      return {
        httpStatus: 200,
        id: 'fb-2',
        model: 'fast-fallback',
        usage: { total_tokens: 50 },
        elapsedMs: 5,
        message: { content: 'done' },
      }
    }

    const exec = new DispatcherExecutor({ policy, workDir, callModel })
    const res = await exec.execute(
      {
        taskId: 'failover-task',
        attempts: 1,
        title: 'failover test',
        budget: { tokenBudget: 5000 },
        spec: {
          description: 'Write note.txt',
          dispatcher: { model: 'slow-primary', fallbackModels: ['fast-fallback'], maxTurns: 5 },
          writes: [{ path: 'note.txt', content: 'ok' }],
        },
      },
      { runId: 'failover-run-1', cwd: workDir, policy },
    )
    assert.equal(res.ok, true, res.error ?? 'expected failover run to finish cleanly without tokensUnknown abort')
    assert.equal(res.model, 'fast-fallback')
    assert.equal(res.usedTokens, 150)
    assert.equal(fs.readFileSync(path.join(workDir, 'note.txt'), 'utf8'), 'ok')
    assert.deepEqual(calls, [
      { model: 'slow-primary', turn: 0 },
      { model: 'fast-fallback', turn: 0 },
      { model: 'fast-fallback', turn: 1 },
    ])
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})
