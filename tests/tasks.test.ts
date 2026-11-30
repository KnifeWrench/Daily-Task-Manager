import test from 'node:test'
import assert from 'node:assert/strict'
import { addDays, dateKey, moveTask, readTasks, rolloverTasks, setSubtaskCompleted, setTaskCompleted, weekStart } from '../src/tasks.ts'
import type { Task } from '../src/tasks.ts'

function task(id: string, date: string, completed = false): Task {
  return { id, title: id, date, completed, subtasks: [] }
}

test('rollover appends unfinished tasks after existing tasks and leaves completed tasks in place', () => {
  const child = { id: 'step', title: 'A small step', completed: true }
  const yesterday = { ...task('unfinished', '2026-11-29'), subtasks: [child] }
  const tasks = [yesterday, task('finished', '2026-11-29', true), task('planned', '2026-11-30'), task('future', '2026-12-01')]
  const rolled = rolloverTasks(tasks, '2026-11-30')
  assert.deepEqual(rolled.filter(item => item.date === '2026-11-30').map(item => item.id), ['planned', 'unfinished'])
  assert.equal(rolled.find(item => item.id === 'finished')?.date, '2026-11-29')
  assert.equal(rolled.find(item => item.id === 'future')?.date, '2026-12-01')
  assert.deepEqual(rolled.find(item => item.id === 'unfinished')?.subtasks, [child])
  assert.equal(yesterday.date, '2026-11-29')
  assert.equal(rolloverTasks(rolled, '2026-11-30'), rolled)
})

test('missed days produce the same ordering as successive daily rollovers', () => {
  const tasks = [task('old-1', '2026-11-27'), task('old-2', '2026-11-27'), task('middle', '2026-11-28'), task('recent', '2026-11-29'), task('today', '2026-11-30'), task('done', '2026-11-27', true)]
  const daily = ['2026-11-28', '2026-11-29', '2026-11-30'].reduce(rolloverTasks, tasks)
  assert.deepEqual(rolloverTasks(tasks, '2026-11-30'), daily)
  assert.deepEqual(daily.filter(item => !item.completed).map(item => item.id), ['today', 'recent', 'middle', 'old-1', 'old-2'])
})

test('moving tasks preserves other tasks, supports reorder and appends to another day', () => {
  const tasks = [task('a', '2026-11-30'), task('b', '2026-11-30'), task('c', '2026-11-30'), task('d', '2026-12-01')]
  assert.deepEqual(moveTask(tasks, 'c', '2026-11-30', 'a').map(item => item.id), ['c', 'a', 'b', 'd'])
  assert.deepEqual(moveTask(tasks, 'a', '2026-11-30', 'c').filter(item => item.date === '2026-11-30').map(item => item.id), ['b', 'a', 'c'])
  const moved = moveTask(tasks, 'a', '2026-12-01')
  assert.deepEqual(moved.filter(item => item.date === '2026-12-01').map(item => item.id), ['d', 'a'])
  assert.equal(moveTask(tasks, 'a', '2026-11-30', 'a'), tasks)
})

test('parent completion checks subtasks; reopening a child reopens its parent', () => {
  const parent = { ...task('parent', '2026-11-30'), subtasks: [{ id: 'step', title: 'Step', completed: false }] }
  const completed = setTaskCompleted(parent, true)
  assert.equal(completed.completed, true)
  assert.equal(completed.subtasks[0].completed, true)
  assert.equal(setSubtaskCompleted(completed, 'step', false).completed, false)
  assert.equal(setSubtaskCompleted(parent, 'step', true).completed, false)
})

test('date arithmetic uses local calendar dates across DST, week, month and year boundaries', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01')
  assert.equal(addDays('2026-03-08', 1), '2026-03-09')
  assert.equal(addDays('2026-11-01', -1), '2026-10-31')
  assert.equal(weekStart('2027-01-03'), '2026-12-28')
  assert.equal(dateKey(new Date(2026, 10, 30, 0, 1)), '2026-11-30')
})

test('saved tasks roundtrip and invalid storage is rejected rather than silently discarded', () => {
  const tasks = [task('a', '2026-11-30')]
  assert.deepEqual(readTasks(JSON.stringify(tasks)), tasks)
  for (const value of ['not json', '{}', '[{}]', JSON.stringify([task('a', '2026-02-30')]), JSON.stringify([...tasks, ...tasks])]) {
    assert.throws(() => readTasks(value))
  }
})
