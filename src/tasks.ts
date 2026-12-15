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
  important: boolean
  subtasks: Subtask[]
}

export const DEFAULT_WORKING_DAYS: readonly number[] = [1, 2, 3, 4, 5]

export interface PlannerData {
  tasks: Task[]
  workingDays: number[]
}

function isWorkingPattern(value: unknown): value is number[] {
  return Array.isArray(value) && value.length > 0 && value.length <= 7 &&
    value.every(day => Number.isInteger(day) && day >= 0 && day <= 6) &&
    new Set(value).size === value.length
}

export function isWorkingDay(date: string, workingDays: readonly number[]): boolean {
  return workingDays.includes(parseDate(date).getDay())
}

export function workingDateOnOrAfter(date: string, workingDays: readonly number[]): string {
  for (let offset = 0; offset < 7; offset++) {
    const candidate = addDays(date, offset)
    if (isWorkingDay(candidate, workingDays)) return candidate
  }
  throw new Error('Choose at least one valid working day.')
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
      ('important' in task && typeof task.important !== 'boolean') ||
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
  return data.map(task => ({ ...task, important: task.important ?? false }))
}

export function readPlannerData(value: string): PlannerData {
  const data: unknown = JSON.parse(value)
  if (Array.isArray(data)) {
    return { tasks: readTasks(value), workingDays: [...DEFAULT_WORKING_DAYS] }
  }
  if (!data || typeof data !== 'object' || !('tasks' in data) ||
    !('workingDays' in data) || !isWorkingPattern(data.workingDays)) {
    throw new Error('Saved working-day settings are invalid.')
  }
  return { tasks: readTasks(JSON.stringify(data.tasks)), workingDays: data.workingDays }
}

export function rolloverTasks(tasks: Task[], today: string, workingDays: readonly number[] = DEFAULT_WORKING_DAYS): Task[] {
  if (!isWorkingPattern(workingDays)) throw new Error('Choose at least one valid working day.')
  const overdue = tasks.filter(task => task.date < today && !task.completed)
  if (!overdue.length) return tasks
  const pending = new Map<string, Task[]>()
  for (const task of overdue) {
    const group = pending.get(task.date)
    if (group) group.push(task)
    else pending.set(task.date, [task])
  }
  const result = tasks.filter(task => task.date >= today || task.completed)
  while (pending.size) {
    const [source, nextScheduled = today] = [...pending.keys()].sort()
    const moving = pending.get(source)
    if (!moving) throw new Error('Missing tasks during rollover.')
    pending.delete(source)
    const tomorrow = addDays(source, 1)
    // Skip empty dates, but merge behind existing plans before carrying forward again.
    const destination = workingDateOnOrAfter(tomorrow > nextScheduled ? tomorrow : nextScheduled, workingDays)
    if (destination < today) {
      pending.set(destination, [...(pending.get(destination) ?? []), ...moving])
    } else {
      result.push(...moving.map(task => ({ ...task, date: destination })))
    }
  }
  return result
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

export interface TextPart {
  text: string
  href?: string
}

const LINK_PATTERN = /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(?:https?:\/\/|www\.)[^\s<>"]+/gi

// Turns typed or pasted URLs (and [label](url) links) into parts that can be rendered as hyperlinks.
export function linkify(value: string): TextPart[] {
  const parts: TextPart[] = []
  let last = 0
  for (const match of value.matchAll(LINK_PATTERN)) {
    let text = match[1]
    let href = match[2]
    let consumed = match[0]
    if (!href) {
      let url = match[0].replace(/[.,;:!?'"]+$/, '')
      while (/[)\]}]$/.test(url) && (url.match(/[([{]/g)?.length ?? 0) < (url.match(/[)\]}]/g)?.length ?? 0)) url = url.slice(0, -1)
      const www = /^www\./i.test(url)
      if (url.length <= (www ? 4 : 8)) continue
      consumed = url
      text = url
      href = www ? `https://${url}` : url
    }
    if (match.index > last) parts.push({ text: value.slice(last, match.index) })
    parts.push({ text, href })
    last = match.index + consumed.length
  }
  if (last < value.length) parts.push({ text: value.slice(last) })
  return parts
}

export function moveSubtask(task: Task, id: string, beforeId?: string): Task {
  const subtask = task.subtasks.find(item => item.id === id)
  if (!subtask || beforeId === id) return task
  const remaining = task.subtasks.filter(item => item.id !== id)
  const before = remaining.findIndex(item => item.id === beforeId)
  const subtasks = before < 0 ? [...remaining, subtask] : [...remaining.slice(0, before), subtask, ...remaining.slice(before)]
  return { ...task, subtasks }
}
