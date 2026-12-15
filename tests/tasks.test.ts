import test from 'node:test'
import assert from 'node:assert/strict'
import { addDays, dateKey, DEFAULT_WORKING_DAYS, linkify, moveSubtask, moveTask, readPlannerData, readTasks, rolloverTasks, setSubtaskCompleted, setTaskCompleted, weekStart, workingDateOnOrAfter } from '../src/tasks.ts'
import type { Task } from '../src/tasks.ts'

function task(id: string, date: string, completed = false): Task {
  return { id, title: id, date, completed, important: false, subtasks: [] }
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
  const daily = ['2026-11-28', '2026-11-29', '2026-11-30'].reduce((current, day) => rolloverTasks(current, day), tasks)
  assert.deepEqual(rolloverTasks(tasks, '2026-11-30'), daily)
  assert.deepEqual(daily.filter(item => !item.completed).map(item => item.id), ['today', 'old-1', 'old-2', 'middle', 'recent'])
})

test('Friday tasks go straight to Monday at Saturday midnight after existing Monday plans', () => {
  const tasks = [task('friday-1', '2026-11-27'), task('friday-2', '2026-11-27'), task('done', '2026-11-27', true), task('saturday', '2026-11-28'), task('monday', '2026-11-30')]
  const rolled = rolloverTasks(tasks, '2026-11-28')
  assert.deepEqual(rolled.filter(item => item.date === '2026-11-30').map(item => item.id), ['monday', 'friday-1', 'friday-2'])
  assert.equal(rolled.find(item => item.id === 'done')?.date, '2026-11-27')
  assert.equal(rolled.find(item => item.id === 'saturday')?.date, '2026-11-28')
  assert.equal(rolloverTasks(rolled, '2026-11-28'), rolled)
  const sunday = rolloverTasks(rolled, '2026-11-29')
  assert.deepEqual(sunday.filter(item => item.date === '2026-11-30').map(item => item.id), ['monday', 'friday-1', 'friday-2', 'saturday'])
})

test('custom working weeks skip days off, including sparse weeks and year boundaries', () => {
  const tuesdayToSaturday = [2, 3, 4, 5, 6]
  assert.equal(rolloverTasks([task('saturday', '2026-11-28')], '2026-11-29', tuesdayToSaturday)[0].date, '2026-12-01')
  assert.equal(rolloverTasks([task('friday', '2026-11-27')], '2026-11-28', [0, 1, 2, 3, 4, 5, 6])[0].date, '2026-11-28')
  assert.equal(rolloverTasks([task('last-year', '2026-12-31')], '2027-01-01', [3])[0].date, '2027-01-06')
  assert.equal(workingDateOnOrAfter('2026-03-07', DEFAULT_WORKING_DAYS), '2026-03-09')
  assert.throws(() => rolloverTasks([], '2026-11-30', []))
})

test('catch-up matches daily processing through multiple weeks and custom days off', () => {
  const start = '2026-10-23'
  const tasks = Array.from({ length: 18 }, (_, index) => task(`task-${index}`, addDays(start, index), index === 4))
  for (const pattern of [DEFAULT_WORKING_DAYS, [2, 3, 4, 5, 6], [3], [0, 1, 2, 3, 4, 5, 6]]) {
    let daily = tasks
    for (let offset = 1; offset <= 21; offset++) {
      daily = rolloverTasks(daily, addDays(start, offset), pattern)
      assert.deepEqual(rolloverTasks(tasks, addDays(start, offset), pattern), daily)
    }
  }
})

test('saved planner data migrates legacy tasks and validates working-day settings', () => {
  const tasks = [task('a', '2026-11-30')]
  assert.deepEqual(readPlannerData(JSON.stringify(tasks)), { tasks, workingDays: DEFAULT_WORKING_DAYS })
  const data = { tasks, workingDays: [0, 2, 4] }
  assert.deepEqual(readPlannerData(JSON.stringify(data)), data)
  for (const workingDays of [[], [7], [-1], [1, 1], ['1'], [1.5], null]) {
    assert.throws(() => readPlannerData(JSON.stringify({ tasks, workingDays })))
  }
  assert.throws(() => readPlannerData(JSON.stringify({ tasks: [{}], workingDays: [1] })))
})

test('importance migrates in both saved formats and rejects malformed flags', () => {
  const legacy = { id: 'legacy', title: 'Existing task', date: '2026-11-30', completed: false, subtasks: [] }
  const important = { ...task('important', '2026-11-30'), important: true }
  const normal = task('normal', '2026-11-30')
  const tasks = [legacy, important, normal]
  const expected = [{ ...legacy, important: false }, important, normal]
  assert.deepEqual(readPlannerData(JSON.stringify(tasks)), { tasks: expected, workingDays: DEFAULT_WORKING_DAYS })
  const data = { tasks, workingDays: [0, 2, 4] }
  assert.deepEqual(readPlannerData(JSON.stringify(data)), { ...data, tasks: expected })
  for (const important of [null, 'true', 'false', 0, 1, [], {}]) {
    assert.throws(() => readTasks(JSON.stringify([{ ...legacy, important }])))
  }
})

test('important tasks retain their flag without overtaking existing plans on rollover or moves', () => {
  const important = { ...task('important', '2026-11-27'), important: true }
  const rolled = rolloverTasks([important, task('planned', '2026-11-30')], '2026-11-28')
  assert.deepEqual(rolled, [task('planned', '2026-11-30'), { ...important, date: '2026-11-30' }])
  const moved = moveTask(rolled, 'important', '2026-12-01')
  assert.deepEqual(moved[1], { ...important, date: '2026-12-01' })
  assert.equal(setTaskCompleted(moved[1], true).important, true)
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

test('linkify links typed urls, www hosts and markdown links without trailing punctuation', () => {
  assert.deepEqual(linkify('See https://example.com/a(b), and www.test.org. [Docs](https://d.io)'), [
    { text: 'See ' }, { text: 'https://example.com/a(b)', href: 'https://example.com/a(b)' },
    { text: ', and ' }, { text: 'www.test.org', href: 'https://www.test.org' },
    { text: '. ' }, { text: 'Docs', href: 'https://d.io' },
  ])
})

test('moveSubtask reorders within a task and moves to the end without a target', () => {
  const sub = (id: string) => ({ id, title: id, completed: false })
  const task: Task = { id: 't', title: 't', date: '2026-01-05', completed: false, important: false, subtasks: [sub('a'), sub('b'), sub('c')] }
  assert.deepEqual(moveSubtask(task, 'c', 'a').subtasks.map(item => item.id), ['c', 'a', 'b'])
  assert.deepEqual(moveSubtask(task, 'a').subtasks.map(item => item.id), ['b', 'c', 'a'])
  assert.equal(moveSubtask(task, 'a', 'a'), task)
})
