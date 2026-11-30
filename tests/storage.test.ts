import test from 'node:test'
import assert from 'node:assert/strict'
import { commitPlanner, createBackup, PlannerConflictError, readBackup, readStoredPlanner, STORAGE_KEY } from '../src/storage.ts'
import type { PlannerData } from '../src/tasks.ts'

const planner: PlannerData = {
  workingDays: [0, 2, 4],
  tasks: [
    { id: 'later', title: 'Second in the day', date: '2026-12-01', completed: false, important: true, subtasks: [{ id: 'step', title: 'Small step', completed: false }] },
    { id: 'earlier', title: 'First in the day', date: '2026-12-01', completed: true, important: false, subtasks: [{ id: 'done-step', title: 'Done step', completed: true }] },
  ],
}

function memoryStorage(value: string | null = null) {
  const entries = new Map<string, string>()
  if (value !== null) entries.set(STORAGE_KEY, value)
  return {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => { entries.set(key, value) },
    clear: () => entries.clear(),
  }
}

test('downloaded backups roundtrip all planner details without changing order or dates', () => {
  const before = JSON.stringify(planner)
  const backup = readBackup(createBackup(planner))
  assert.deepEqual(backup.data, planner)
  assert.equal(Number.isNaN(Date.parse(backup.exportedAt)), false)
  assert.equal(JSON.stringify(planner), before)
})

test('restore rejects malformed, unrelated, unsupported and invalid planner backups', () => {
  const backup = JSON.parse(createBackup(planner))
  for (const value of [
    'not json',
    JSON.stringify(planner),
    JSON.stringify({ ...backup, format: 'another-app' }),
    JSON.stringify({ ...backup, version: 2 }),
    JSON.stringify({ ...backup, exportedAt: 'not a date' }),
    JSON.stringify({ ...backup, data: { ...planner, workingDays: [] } }),
    JSON.stringify({ ...backup, data: { ...planner, tasks: [{ ...planner.tasks[0], title: '' }] } }),
  ]) {
    assert.throws(() => readBackup(value))
  }
})

test('stale tab saves are refused and can be retried against the latest snapshot', () => {
  const storage = memoryStorage(JSON.stringify(planner))
  const sharedSnapshot = storage.getItem(STORAGE_KEY)
  const first = { ...planner, tasks: planner.tasks.map(task => ({ ...task, important: true })) }
  const second = { ...planner, tasks: planner.tasks.slice(1) }
  const saved = commitPlanner(storage, first, sharedSnapshot)
  assert.throws(() => commitPlanner(storage, second, sharedSnapshot), PlannerConflictError)
  assert.deepEqual(readStoredPlanner(storage.getItem(STORAGE_KEY)), first)
  const latest = readStoredPlanner(saved.value)
  const retried = commitPlanner(storage, { ...latest, tasks: latest.tasks.slice(1) }, saved.value)
  assert.deepEqual(retried.data.tasks, [first.tasks[1]])
})

test('a restore preview cannot overwrite later edits or resurrect cleared data', () => {
  const storage = memoryStorage(JSON.stringify(planner))
  const previewSnapshot = storage.getItem(STORAGE_KEY)
  const newer = { ...planner, workingDays: [1, 2, 3, 4, 5] }
  commitPlanner(storage, newer, previewSnapshot)
  assert.throws(() => commitPlanner(storage, planner, previewSnapshot), PlannerConflictError)
  assert.deepEqual(readStoredPlanner(storage.getItem(STORAGE_KEY)), newer)
  storage.clear()
  assert.throws(() => commitPlanner(storage, planner, previewSnapshot), PlannerConflictError)
  assert.equal(storage.getItem(STORAGE_KEY), null)
})

test('a confirmed restore can replace corrupt data only with its matching snapshot', () => {
  const storage = memoryStorage('unreadable saved data')
  assert.throws(() => readStoredPlanner(storage.getItem(STORAGE_KEY)))
  const restored = commitPlanner(storage, readBackup(createBackup(planner)).data, 'unreadable saved data')
  assert.deepEqual(readStoredPlanner(restored.value), planner)
})

test('failed writes propagate without discarding the previous saved planner', () => {
  const storage = memoryStorage(JSON.stringify(planner))
  const before = storage.getItem(STORAGE_KEY)
  const failing = { getItem: storage.getItem, setItem: () => { throw new Error('Storage quota exceeded') } }
  assert.throws(() => commitPlanner(failing, { ...planner, tasks: [] }, before), /quota exceeded/)
  assert.equal(storage.getItem(STORAGE_KEY), before)
})
