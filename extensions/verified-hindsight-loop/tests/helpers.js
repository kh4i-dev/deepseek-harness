/**
 * Shared test doubles for the verified-loop sandbox suite: a stub Hindsight
 * HTTP server (records every request), fake agents/executions/results, and an
 * injectable spawner. Nothing here talks to a real daemon or a real check.
 */
import { createServer } from 'node:http'
import { EventEmitter } from 'node:events'

export function startStubHindsight({ recallItems = [], retainStatus = 200 } = {}) {
  const requests = []
  const retainPayloads = []
  const recallPayloads = []
  const server = createServer((req, res) => {
    let body = ''
    req.on('data', (chunk) => { body += chunk })
    req.on('end', () => {
      const record = { method: req.method, url: req.url, body: body === '' ? null : JSON.parse(body) }
      requests.push(record)
      const send = (status, payload) => {
        res.writeHead(status, { 'content-type': 'application/json' })
        res.end(JSON.stringify(payload))
      }
      if (req.url.endsWith('/memories/recall')) {
        recallPayloads.push(record.body)
        send(200, { observations: recallItems })
      } else if (req.url.endsWith('/memories')) {
        retainPayloads.push(record.body)
        send(retainStatus, { operation_id: 'op-stub-1' })
      } else {
        send(404, { error: 'not found' })
      }
    })
  })
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      resolve({
        url: `http://127.0.0.1:${port}`,
        requests,
        retainPayloads,
        recallPayloads,
        retainCalls: () => requests.filter(record => record.method === 'POST' && record.url.endsWith('/memories')),
        recallCalls: () => requests.filter(record => record.method === 'POST' && record.url.endsWith('/memories/recall')),
        close: () => new Promise((done) => server.close(done)),
      })
    })
  })
}

export function fakeAgent(sessionId = 'session-1') {
  return { id: sessionId, session: { header: { id: sessionId } } }
}

export function execCall({ callId = 'call-1', name = 'tool', args = {}, agent = fakeAgent(), signal = new AbortController().signal } = {}) {
  return { callId, name, arguments: JSON.stringify(args), agent, signal }
}

export function failResult(text, { error } = {}) {
  return { isError: true, error: error ?? { name: 'ToolError', code: 'TEST_FAIL', reason: text }, content: [{ type: 'text', text }] }
}

export function okResult(text = 'done') {
  return { isError: false, value: text, content: [{ type: 'text', text }] }
}

export function userMessages(text) {
  return [{ content: [{ type: 'text', text }], source: { kind: 'user' } }]
}

export function fakeSpawn(exitCode, output) {
  const commands = []
  const impl = (command, options) => {
    commands.push({ command, options })
    const child = new EventEmitter()
    child.stdout = new EventEmitter()
    child.stderr = new EventEmitter()
    setImmediate(() => {
      child.stdout.emit('data', output)
      child.emit('close', exitCode)
    })
    return child
  }
  return { impl, commands }
}

export function baseConfig(overrides = {}) {
  return {
    traceDir: overrides.traceDir,
    retentionDays: 7,
    verifyMode: 'off',
    verifyCommand: 'noop',
    verifyTimeoutMs: 5000,
    maxFeedbackChars: 4000,
    breakerThreshold: 3,
    breakerScope: 'signature',
    recallEnabled: false,
    recallLimit: 3,
    recallMaxChars: 2000,
    injectQueryMaxChars: 500,
    repoRoot: overrides.repoRoot ?? overrides.traceDir,
    now: Date.now,
    hindsight: { apiUrl: overrides.apiUrl ?? 'http://127.0.0.1:1', bank: 'coding-agent::sandbox-test' },
    ...overrides,
  }
}
