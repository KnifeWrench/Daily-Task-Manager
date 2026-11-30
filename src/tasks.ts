export interface Subtask {
  id: string
  title: string
  completed: boolean
}

export interface Task {
  id: string
  title: string
  date: string
  completed: boolean
  subtasks: Subtask[]
}

export function dateKey(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function parseDate(value: string): Date {
  return new Date(`${value}T12:00:00`)
}

export function addDays(value: string, count: number): string {
  const date = parseDate(value)
  date.setDate(date.getDate() + count)
  return dateKey(date)
}

export function weekStart(value: string): string {
  return addDays(value, -((parseDate(value).getDay() + 6) % 7))
}

export function isDateKey(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(parseDate(value).getTime()) && dateKey(parseDate(value)) === value
}

export function readTasks(value: string): Task[] {
  const data: unknown = JSON.parse(value)
  if (!Array.isArray(data)) throw new Error('Saved tasks are not a list.')
  const ids = new Set<string>()
  for (const task of data) {
    if (!task || typeof task !== 'object' ||
      typeof task.id !== 'string' || !task.id || ids.has(task.id) ||
      typeof task.title !== 'string' || !task.title.trim() ||
      typeof task.completed !== 'boolean' || !isDateKey(task.date) ||
      !Array.isArray(task.subtasks)) {
      throw new Error('Saved task data is invalid.')
    }
    ids.add(task.id)
    for (const subtask of task.subtasks) {
      if (!subtask || typeof subtask !== 'object' ||
        typeof subtask.id !== 'string' || !subtask.id || ids.has(subtask.id) ||
        typeof subtask.title !== 'string' || !subtask.title.trim() ||
        typeof subtask.completed !== 'boolean' || (task.completed && !subtask.completed)) {
        throw new Error('Saved subtask data is invalid.')
      }
      ids.add(subtask.id)
    }
  }
  return data
}

export function rolloverTasks(tasks: Task[], today: string): Task[] {
  const overdue = tasks.filter(task => task.date < today && !task.completed)
  if (!overdue.length) return tasks
  // Later days come first, just as if each missed midnight had been processed.
  overdue.sort((a, b) => b.date.localeCompare(a.date))
  return [
    ...tasks.filter(task => task.date >= today || task.completed),
    ...overdue.map(task => ({ ...task, date: today })),
  ]
}

export function moveTask(tasks: Task[], id: string, date: string, beforeId?: string): Task[] {
  const task = tasks.find(item => item.id === id)
  if (!task || beforeId === id) return tasks
  const remaining = tasks.filter(item => item.id !== id)
  const before = remaining.findIndex(item => item.id === beforeId && item.date === date)
  const moved = { ...task, date }
  if (before < 0) return [...remaining, moved]
  return [...remaining.slice(0, before), moved, ...remaining.slice(before)]
}

export function setTaskCompleted(task: Task, completed: boolean): Task {
  return { ...task, completed, subtasks: task.subtasks.map(subtask => ({ ...subtask, completed })) }
}

export function setSubtaskCompleted(task: Task, id: string, completed: boolean): Task {
  return {
    ...task,
    completed: completed ? task.completed : false,
    subtasks: task.subtasks.map(subtask => subtask.id === id ? { ...subtask, completed } : subtask),
  }
}
