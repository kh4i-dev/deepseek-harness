import test from 'node:test'
import assert from 'node:assert/strict'
import { parseJournal, fleetFromProcesses } from '../src/observe.js'

test('canonical journal rejects incomplete appends and ambiguous sequence ownership', () => {
  assert.deepEqual(parseJournal(''), [])
  assert.deepEqual(parseJournal('{"seq":1}\n{"seq":2}\n').map(e => e.seq), [1, 2])
  for (const text of ['{"seq":1}', '{"seq":2}\n', '{"seq":1}\n{"seq":1}\n', '{broken}\n']) {
    assert.throws(() => parseJournal(text))
  }
})

test('Windows executable filename case does not hide an existing worker', () => {
  const fleet = fleetFromProcesses([{ Name: 'codex.exe', ProcessId: 42 }, { Name: 'AUTOCLAW2.EXE', ProcessId: 43 }])
  assert.deepEqual(fleet.find(w => w.worker === 'Codex').processes, [42])
  assert.equal(fleet.find(w => w.worker === 'Codex').status, 'UNKNOWN')
  assert.equal(fleet.find(w => w.worker === 'AutoClaw').availability, 'Process observed')
  assert.equal(fleet.find(w => w.worker === 'DSH').availability, 'Process not observed')
})
