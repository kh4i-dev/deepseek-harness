import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { BridgeStore, readEventsFile } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'
import { resolveDshIsolation, isolationEvidence } from '../src/isolation.js'

function tmpHome(prefix = 'axio-p5-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix))
}

async function waitUntil(fn, { timeoutMs = 6000, step = 20 } = {}) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (fn()) return true
    await new Promise((r) => setTimeout(r, step))
  }
  return fn()
}

function makeFixture({ reviewerMode = 'deterministic+llm', llmReviewer = null, onSpawn = null } = {}) {
  const home = tmpHome()
  const dshWork = path.join(home, 'dsh-work')
  const workRoot = path.join(home, 'work')
  const hubWork = path.join(home, 'hub-work')
  fs.mkdirSync(dshWork, { recursive: true })
  fs.mkdirSync(workRoot, { recursive: true })
  fs.mkdirSync(hubWork, { recursive: true })

  const store = new BridgeStore(home)
  store.load()
  store.state.instanceId = 'bridge-p5-test'

  const dsh = {
    cliEntry: 'controlled',
    calls: [],
    spawn(opts) {
      this.calls.push(opts)
      const attempt = this.calls.length
      if (onSpawn) {
        onSpawn({ ...opts, attempt })
      } else if (opts.fauxWrite?.path) {
        const target = path.resolve(opts.cwd, opts.fauxWrite.path)
        fs.mkdirSync(path.dirname(target), { recursive: true })
        fs.writeFileSync(target, opts.fauxWrite.content, 'utf8')
      }
      return {
        pid: 620000 + attempt,
        exitPromise: Promise.resolve({
          code: 0,
          killed: false,
          stdoutTail: JSON.stringify({ type: 'final', text: 'WORKER CLAIM: ALL DONE 100%', reason: 'stop' }),
          stderrTail: '',
        }),
        outPath: 'out',
        errPath: 'err',
      }
    },
    isAlive: () => false,
    kill: () => true,
    dispose: async () => {},
  }

  const engine = new BridgeEngine({
    store,
    hubExecutor: {},
    dshExecutor: dsh,
    dirs: { workRoot, dshWork, hubWork },
    isolation: isolationEvidence(resolveDshIsolation({
      env: { AXIO_DSH_HOME: path.join(home, 'dsh-home'), AXIO_AGENTS_HOME: path.join(home, 'agents-home') },
      scratchRoot: home,
      ensureDir: true,
    })),
    scratchRoot: home,
    reviewerMode,
    llmReviewer,
  })
  return { home, dshWork, store, engine, dsh }
}

test('P5: deterministic reject short-circuits layer-2 LLM reviewer (0 LLM calls)', async () => {
  let llmCalls = 0
  const { dshWork, store, engine } = makeFixture({
    reviewerMode: 'deterministic+llm',
    llmReviewer: {
      model: 'judge-model',
      async review() {
        llmCalls += 1
        return JSON.stringify({ verdict: 'APPROVE', reasons: ['ok'], out_of_scope_changes: [], missing_evidence: [] })
      },
    },
    onSpawn: ({ cwd }) => {
      // Write WRONG content so deterministic verify/review fails.
      fs.writeFileSync(path.join(cwd, 'note.md'), 'wrong content', 'utf8')
    },
  })

  const { goal, tasks } = engine.acceptGoal({
    goalId: 'p5-det-reject',
    text: 'det reject short-circuit',
    parts: [{
      preferredAgent: 'dsh-agent-loop',
      name: 'note',
      kind: 'single-file-write',
      complexity: 'focused',
      spec: {
        writes: [{ path: 'note.md', content: 'expected content' }],
        verifyChecks: [{ type: 'contains', path: 'note.md', text: 'expected content' }],
        maxReviewerRepairs: 0,
      },
    }],
  })
  const task = tasks[0]
  assert.equal(await waitUntil(() => task.status === 'failed'), true)
  assert.equal(llmCalls, 0, 'LLM reviewer MUST NOT be called when deterministic review rejects')
  assert.equal(task.review.verdict, 'rejected')
  assert.equal(store.getGoal(goal.goalId)?.verdict, 'rejected')
  void dshWork
})

test('P5: deterministic approve triggers layer-2 LLM review with disk-only evidence and approves on APPROVE', async () => {
  const received = []
  const { store, engine } = makeFixture({
    reviewerMode: 'deterministic+llm',
    llmReviewer: {
      model: 'independent-judge-v2',
      async review(evidence, meta) {
        received.push({ evidence, meta })
        return JSON.stringify({
          verdict: 'APPROVE',
          reasons: ['disk diff matches acceptance criteria'],
          out_of_scope_changes: [],
          missing_evidence: [],
        })
      },
    },
  })

  const { goal, tasks } = engine.acceptGoal({
    goalId: 'p5-llm-approve',
    text: 'llm approve',
    parts: [{
      preferredAgent: 'dsh-agent-loop',
      name: 'note',
      kind: 'single-file-write',
      complexity: 'focused',
      spec: {
        model: 'coder-model-v1',
        writes: [{ path: 'out.md', content: 'verified body' }],
        verifyChecks: [{ type: 'contains', path: 'out.md', text: 'verified body' }],
      },
    }],
  })
  const task = tasks[0]
  assert.equal(await waitUntil(() => task.status === 'done'), true)
  assert.equal(task.verdict, 'verified')
  assert.equal(task.review.verdict, 'approved')
  assert.equal(task.review.checks.modelIndependent, true)
  assert.equal(received.length, 1)
  assert.equal(received[0].evidence.workerClaimIncluded, false)
  assert.equal(JSON.stringify(received[0].evidence).includes('WORKER CLAIM'), false)
  assert.equal(store.getGoal(goal.goalId)?.verdict, 'verified')
})

test('P5: layer-2 LLM REJECT triggers bounded repair and approves on repair pass', async () => {
  let calls = 0
  const { store, engine } = makeFixture({
    reviewerMode: 'deterministic+llm',
    llmReviewer: {
      model: 'judge-model',
      async review() {
        calls += 1
        if (calls === 1) {
          return JSON.stringify({
            verdict: 'REJECT',
            reasons: ['attempt 1 semantic issue'],
            out_of_scope_changes: [],
            missing_evidence: [],
          })
        }
        return JSON.stringify({
          verdict: 'APPROVE',
          reasons: ['attempt 2 looks good'],
          out_of_scope_changes: [],
          missing_evidence: [],
        })
      },
    },
  })

  const { goal, tasks } = engine.acceptGoal({
    goalId: 'p5-llm-repair',
    text: 'llm reject then repair',
    parts: [{
      preferredAgent: 'dsh-agent-loop',
      name: 'note',
      kind: 'single-file-write',
      complexity: 'focused',
      spec: {
        writes: [{ path: 'repair.md', content: 'clean output' }],
        verifyChecks: [{ type: 'contains', path: 'repair.md', text: 'clean output' }],
        maxReviewerRepairs: 1,
      },
    }],
  })
  const task = tasks[0]
  assert.equal(await waitUntil(() => task.status === 'done'), true)
  assert.equal(calls, 2)
  assert.equal(task.review.repairs, 1)
  assert.equal(task.review.history.length, 2)
  assert.equal(store.getGoal(goal.goalId)?.verdict, 'verified')
})

test('P5: fail-closed on LLM error, timeout, unparseable output, missing reviewer, and model independence violation', async () => {
  // 1. LLM error -> rejected with llm-review-error
  {
    const { engine } = makeFixture({
      reviewerMode: 'deterministic+llm',
      llmReviewer: {
        model: 'judge-a',
        async review() { throw new Error('NIM 503 unavailable') },
      },
    })
    const { tasks } = engine.acceptGoal({
      goalId: 'p5-err',
      text: 'llm error',
      parts: [{
      preferredAgent: 'dsh-agent-loop',
        name: 'n',
        kind: 'single-file-write',
        complexity: 'focused',
        spec: { writes: [{ path: 'a.md', content: 'a' }], verifyChecks: [{ type: 'file-exists', path: 'a.md' }], maxReviewerRepairs: 0 },
      }],
    })
    assert.equal(await waitUntil(() => tasks[0].status === 'failed'), true)
    assert.equal(tasks[0].review.verdict, 'rejected')
    assert.ok(tasks[0].review.blockers.some((b) => b.code === 'llm-review-error'))
  }

  // 2. LLM timeout -> rejected with llm-review-error
  {
    const { engine } = makeFixture({
      reviewerMode: 'deterministic+llm',
      llmReviewer: {
        model: 'judge-timeout',
        timeoutMs: 30,
        review() { return new Promise(() => {}) },
      },
    })
    const { tasks } = engine.acceptGoal({
      goalId: 'p5-timeout',
      text: 'llm timeout',
      parts: [{
      preferredAgent: 'dsh-agent-loop',
        name: 'n',
        kind: 'single-file-write',
        complexity: 'focused',
        spec: { writes: [{ path: 'a.md', content: 'a' }], verifyChecks: [{ type: 'file-exists', path: 'a.md' }], maxReviewerRepairs: 0 },
      }],
    })
    assert.equal(await waitUntil(() => tasks[0].status === 'failed'), true)
    assert.equal(tasks[0].review.verdict, 'rejected')
    assert.ok(tasks[0].review.blockers.some((b) => b.code === 'llm-review-error'))
  }

  // 3. Unparseable output -> rejected with verdict-unparseable
  {
    const { engine } = makeFixture({
      reviewerMode: 'deterministic+llm',
      llmReviewer: {
        model: 'judge-garbage',
        async review() { return 'Looks completely fine! APPROVE' },
      },
    })
    const { tasks } = engine.acceptGoal({
      goalId: 'p5-unparseable',
      text: 'llm garbage',
      parts: [{
      preferredAgent: 'dsh-agent-loop',
        name: 'n',
        kind: 'single-file-write',
        complexity: 'focused',
        spec: { writes: [{ path: 'a.md', content: 'a' }], verifyChecks: [{ type: 'file-exists', path: 'a.md' }], maxReviewerRepairs: 0 },
      }],
    })
    assert.equal(await waitUntil(() => tasks[0].status === 'failed'), true)
    assert.equal(tasks[0].review.verdict, 'rejected')
    assert.ok(tasks[0].review.blockers.some((b) => b.code === 'verdict-unparseable'))
  }

  // 4. Model independence violation (task model == reviewer model) -> fail-closed without calling LLM
  {
    let invoked = 0
    const { store, engine } = makeFixture({
      reviewerMode: 'deterministic+llm',
      llmReviewer: {
        model: 'shared-model-x',
        async review() { invoked += 1; return '{"verdict":"APPROVE","reasons":["ok"],"out_of_scope_changes":[],"missing_evidence":[]}' },
      },
    })
    const { tasks } = engine.acceptGoal({
      goalId: 'p5-independence',
      text: 'same model violation',
      parts: [{
      preferredAgent: 'dsh-agent-loop',
        name: 'n',
        kind: 'single-file-write',
        complexity: 'focused',
        spec: {
          model: 'shared-model-x',
          writes: [{ path: 'a.md', content: 'a' }],
          verifyChecks: [{ type: 'file-exists', path: 'a.md' }],
          maxReviewerRepairs: 0,
        },
      }],
    })
    assert.equal(await waitUntil(() => tasks[0].status === 'failed'), true)
    assert.equal(invoked, 0)
    assert.equal(tasks[0].review.verdict, 'rejected')
    assert.equal(tasks[0].review.checks.modelIndependent, false)
    assert.ok(tasks[0].review.blockers.some((b) => b.code === 'model-independence-violation'))
    assert.equal(readEventsFile(store.eventsPath).some((e) => e.type === 'axio.task.review' && e.payload?.verdict === 'rejected'), true)
  }
})
