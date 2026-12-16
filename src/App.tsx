import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { addDays, dateKey, DEFAULT_WORKING_DAYS, isDateKey, isWorkingDay, linkify, moveSubtask, moveTask, parseDate, rolloverTasks, setSubtaskCompleted, setTaskCompleted, weekStart, workingDateOnOrAfter } from './tasks'
import type { PlannerData, Task } from './tasks'
import { createBackup, LOCKS_UNAVAILABLE, PlannerConflictError, readBackup, readStoredPlanner, savePlanner, STORAGE_KEY } from './storage'
import { GroupLookup } from './GroupLookup'
import { Team } from './Team'
import './App.css'

const longDate = (date: string) => parseDate(date).toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric' })
function LinkedText({ text }: { text: string }) {
  return <>{linkify(text).map((part, index) => part.href
    ? <a key={index} className="task-link" href={part.href} target="_blank" rel="noopener noreferrer" onClick={event => event.stopPropagation()}>{part.text}</a>
    : part.text)}</>
}
const LOAD_STEP = 7
const shortMonth = (date: string) => parseDate(date).toLocaleDateString('en', { month: 'short' })
const workingDayOptions = [
  { day: 1, label: 'Monday' }, { day: 2, label: 'Tuesday' },
  { day: 3, label: 'Wednesday' }, { day: 4, label: 'Thursday' },
  { day: 5, label: 'Friday' }, { day: 6, label: 'Saturday' },
  { day: 0, label: 'Sunday' },
]

function Icon({ name, size = 20 }: { name: string; size?: number }) {
  const paths: Record<string, ReactNode> = {
    plus: <path d="M12 5v14M5 12h14" />,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M7 3v4m10-4v4M3 11h18m-14 4h2m4 0h2m-8 3h2" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    star: <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-2.9-5.6 2.9 1.1-6.2L3 9.6l6.2-.9Z" />,
    circle: <><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></>,
    left: <path d="m14 6-6 6 6 6" />,
    right: <path d="m10 6 6 6-6 6" />,
    down: <path d="m6 9 6 6 6-6" />,
    up: <path d="m6 15 6-6 6 6" />,
    search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4 4" /></>,
    more: <><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>,
    grip: <path d="M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01" />,
    arrow: <><path d="M4 8h11a5 5 0 0 1 0 10h-3M8 4 4 8l4 4" /></>,
    close: <path d="m6 6 12 12M6 18 18 6" />,
    sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1" /></>,
    leaf: <><path d="M19 4C8 2 3 7 6 15c7 5 15 0 13-11ZM5 20 15 9" /></>,
    subtask: <path d="M6 4v11h13m-4-4 4 4-4 4" />,
    trash: <><path d="M4 6h16M9 6V3h6v3m-9 0 1 15h10l1-15M10 10v7m4-7v7" /></>,
    edit: <><path d="m14 5 5 5M4 20l5-1L20 8a3.5 3.5 0 0 0-5-5L4 14Z" /></>,
    settings: <><path d="M4 7h3m6 0h7M4 17h7m6 0h3" /><circle cx="10" cy="7" r="3" /><circle cx="14" cy="17" r="3" /></>,
  }
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}

function initialState() {
  let value: string | null = null
  try {
    value = localStorage.getItem(STORAGE_KEY)
    const data = readStoredPlanner(value)
    return { ...data, value, error: navigator.locks ? '' : LOCKS_UNAVAILABLE, loadFailed: false }
  } catch (error) {
    console.error('Unable to load Dayly tasks', error)
    return { tasks: [] as Task[], workingDays: [...DEFAULT_WORKING_DAYS], value, error: 'Your saved tasks or working-day settings could not be loaded. Existing data has not been overwritten. Restore a backup in Settings or explicitly reset local data.', loadFailed: true }
  }
}

function App() {
  const [initial] = useState(initialState)
  const [tasks, setTasks] = useState(initial.tasks)
  const tasksRef = useRef(tasks)
  const [workingDays, setWorkingDays] = useState(initial.workingDays)
  const workingDaysRef = useRef(workingDays)
  const storageValueRef = useRef(initial.value)
  const loadFailedRef = useRef(initial.loadFailed)
  const savingRef = useRef(false)
  const [saving, setSaving] = useState(false)
  const [today, setToday] = useState(dateKey)
  const dateRef = useRef(today)
  const [start, setStart] = useState(() => weekStart(dateKey()))
  const [selected, setSelected] = useState(dateKey)
  const [range, setRange] = useState(() => ({ from: dateKey(), to: addDays(dateKey(), LOAD_STEP - 1) }))
  const [month, setMonth] = useState(() => `${dateKey().slice(0, 7)}-01`)
  const [lookup, setLookup] = useState<{ userId: string; n: number }>()
  const [view, setView] = useState<'planner' | 'completed' | 'groups' | 'team'>('planner')
  const [query, setQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [hideCompleted, setHideCompleted] = useState(false)
  const [error, setError] = useState(initial.error)
  const [loadFailed, setLoadFailed] = useState(initial.loadFailed)
  const [notice, setNotice] = useState('')
  const [editor, setEditor] = useState<{ date: string; task: Task } | null>(null)
  const [addingDate, setAddingDate] = useState<string | null>(null)
  const [menu, setMenu] = useState<string | null>(null)
  const [subtaskFor, setSubtaskFor] = useState<string | null>(null)
  const [dragging, setDragging] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const [draggingSub, setDraggingSub] = useState<{ task: string; id: string } | null>(null)
  const [subDropTarget, setSubDropTarget] = useState<string | null>(null)
  const [helpOpen, setHelpOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const newTaskRef = useRef<HTMLInputElement>(null)
  const entryFocusRef = useRef<HTMLInputElement | null>(null)
  const [entryFocusRequest, setEntryFocusRequest] = useState(0)

  const applySnapshot = useCallback((data: PlannerData, value: string | null) => {
    tasksRef.current = data.tasks
    workingDaysRef.current = data.workingDays
    storageValueRef.current = value
    loadFailedRef.current = false
    setTasks(data.tasks)
    setWorkingDays(data.workingDays)
    setLoadFailed(false)
  }, [])

  const synchronize = useCallback((announce = false): boolean => {
    try {
      const value = localStorage.getItem(STORAGE_KEY)
      if (value === storageValueRef.current && !loadFailedRef.current) return true
      storageValueRef.current = value
      const recovering = loadFailedRef.current
      applySnapshot(readStoredPlanner(value), value)
      if (recovering) setError(navigator.locks ? '' : LOCKS_UNAVAILABLE)
      if (announce) setNotice(value === null ? 'Planner data was cleared in another tab.' : 'Planner updated from another tab.')
      return true
    } catch (cause) {
      console.error('Unable to synchronize Dayly tasks', cause)
      loadFailedRef.current = true
      setLoadFailed(true)
      setError('Saved data could not be read. Editing is paused to protect it. Restore a backup in Settings or resolve the storage error.')
      return false
    }
  }, [applySnapshot])

  const persist = useCallback(async (data: PlannerData, options: { expectedValue?: string | null; background?: boolean; replace?: boolean } = {}): Promise<boolean> => {
    if (savingRef.current) {
      if (!options.background) setError('A save is already in progress. Please keep your draft and try again.')
      return false
    }
    if (loadFailedRef.current && !options.replace) {
      setError('Editing is paused to protect unreadable saved data. Restore a backup in Settings or reset local data.')
      return false
    }
    const expectedValue = options.expectedValue === undefined ? storageValueRef.current : options.expectedValue
    savingRef.current = true
    setSaving(true)
    try {
      await savePlanner(data, expectedValue)
      const value = localStorage.getItem(STORAGE_KEY)
      applySnapshot(readStoredPlanner(value), value)
      setError('')
      return true
    } catch (cause) {
      if (cause instanceof PlannerConflictError) {
        if (synchronize(true)) {
          if (options.background) setNotice('Planner updated from another tab.')
          else setError(options.replace ? 'Another tab changed the planner. Nothing was replaced. Review the latest data. To restore, select the backup again and confirm.' : cause.message)
        }
      } else {
        console.error('Unable to save Dayly tasks', cause)
        setError(navigator.locks ? 'Changes could not be saved. Your action has not been applied. Keep your draft and try again after checking browser storage.' : LOCKS_UNAVAILABLE)
      }
      return false
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }, [applySnapshot, synchronize])

  function updateTasks(change: (current: Task[]) => Task[]): Promise<boolean> {
    const pattern = workingDaysRef.current
    return persist({ tasks: rolloverTasks(change(tasksRef.current), dateKey(), pattern), workingDays: pattern })
  }

  useEffect(() => {
    let firstCheck = true
    function checkDate() {
      const currentDate = dateKey()
      const previousDate = dateRef.current
      if (currentDate !== previousDate) {
        dateRef.current = currentDate
        setToday(currentDate)
        setStart(previous => previous === weekStart(previousDate) ? weekStart(currentDate) : previous)
        setSelected(previous => previous === previousDate ? currentDate : previous)
        setRange(previous => previous.from === previousDate ? { from: currentDate, to: addDays(currentDate, LOAD_STEP - 1) } : previous)
        setMonth(previous => previous.slice(0, 7) === previousDate.slice(0, 7) ? `${currentDate.slice(0, 7)}-01` : previous)
      }
      if (loadFailedRef.current || !synchronize(true) || savingRef.current || !navigator.locks) return
      const pattern = workingDaysRef.current
      const next = rolloverTasks(tasksRef.current, currentDate, pattern)
      const rolledOver = next !== tasksRef.current
      if (firstCheck || rolledOver) {
        firstCheck = false
        void persist({ tasks: next, workingDays: pattern }, { background: true }).then(saved => {
          if (saved && rolledOver) setNotice('A fresh day. Your unfinished tasks have moved to the next working day.')
        })
      }
    }
    function refresh() { synchronize(true); checkDate() }
    function storageChanged(event: StorageEvent) {
      if (event.storageArea === localStorage && (event.key === STORAGE_KEY || event.key === null)) refresh()
    }
    checkDate()
    const interval = window.setInterval(checkDate, 1000)
    window.addEventListener('storage', storageChanged)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('storage', storageChanged)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [persist, synchronize])

  useEffect(() => {
    if (editor) dialogRef.current?.showModal()
    else dialogRef.current?.close()
  }, [editor])

  useEffect(() => {
    if (searchOpen) searchRef.current?.focus()
  }, [searchOpen])

  useEffect(() => {
    const input = entryFocusRef.current
    if (input?.isConnected && !input.disabled) input.focus()
    entryFocusRef.current = null
  }, [entryFocusRequest])

  useEffect(() => {
    if (addingDate) {
      newTaskRef.current?.focus()
      newTaskRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }, [addingDate, start, view])

  const weekDays = Array.from({ length: 7 }, (_, index) => addDays(start, index))
  const dayCount = Math.round((parseDate(range.to).getTime() - parseDate(range.from).getTime()) / 86400000) + 1
  const needle = query.trim().toLowerCase()
  const matches = (task: Task) => !needle || `${task.title} ${task.subtasks.map(subtask => subtask.title).join(' ')}`.toLowerCase().includes(needle)
  // While searching, list every day with a match instead of only the loaded range.
  const days = needle
    ? [...new Set(tasks.filter(task => matches(task) && (view !== 'completed' || task.completed) && (!hideCompleted || view === 'completed' || !task.completed)).map(task => task.date))].sort()
    : Array.from({ length: dayCount }, (_, index) => addDays(range.from, index))
  const todayTasks = tasks.filter(task => task.date === today)
  const completed = todayTasks.filter(task => task.completed).length
  const percent = todayTasks.length ? Math.round(completed / todayTasks.length * 100) : 0
  const tomorrowCount = tasks.filter(task => (task.date === addDays(today, 1) || task.date === today) && !task.completed).length
  const monthDate = parseDate(month)
  const monthGridStart = weekStart(month)
  const monthDays = Array.from({ length: 42 }, (_, index) => addDays(monthGridStart, index))
  const weekLabel = `${shortMonth(start)} ${parseDate(start).getDate()} - ${shortMonth(weekDays[6]) !== shortMonth(start) ? `${shortMonth(weekDays[6])} ` : ''}${parseDate(weekDays[6]).getDate()}, ${parseDate(weekDays[6]).getFullYear()}`
  const editDisabled = saving || loadFailed || !navigator.locks

  function goToDate(date: string) {
    setStart(weekStart(date))
    setRange({ from: date, to: addDays(date, LOAD_STEP - 1) })
    setSelected(date)
    setMonth(`${date.slice(0, 7)}-01`)
  }

  function shiftWeek(amount: number) {
    const next = addDays(start, amount * 7)
    setStart(next)
    setRange({ from: next, to: addDays(next, LOAD_STEP - 1) })
    setSelected(next)
    setMonth(`${next.slice(0, 7)}-01`)
  }

  function taskDate(date: string, completed = false): string {
    const currentDate = dateKey()
    return date < currentDate && !completed ? workingDateOnOrAfter(currentDate, workingDaysRef.current) : date
  }

  async function dropTask(date: string, beforeId?: string) {
    if (dragging) {
      const destination = taskDate(date, tasksRef.current.find(task => task.id === dragging)?.completed)
      if (await updateTasks(current => moveTask(current, dragging, date, beforeId))) setNotice(`Task moved to ${longDate(destination)}.`)
    }
    setDragging(null)
    setDropTarget(null)
  }

  function beginAdding(date: string) {
    setView('planner')
    setQuery('')
    setMenu(null)
    goToDate(date)
    setAddingDate(date)
    if (addingDate === date) newTaskRef.current?.focus()
  }

  async function addTask(event: FormEvent<HTMLFormElement>, date: string) {
    event.preventDefault()
    const form = event.currentTarget
    const title = String(new FormData(form).get('title') ?? '').trim()
    if (!title) return
    const saved = await updateTasks(current => [...current, {
      id: crypto.randomUUID(), title, date, completed: false, important: false, subtasks: [],
    }])
    entryFocusRef.current = form.querySelector('input')
    setEntryFocusRequest(current => current + 1)
    if (!saved) return
    form.reset()
    setView('planner')
    setQuery('')
    setMenu(null)
    setAddingDate(null)
    goToDate(taskDate(date))
    setNotice('Task added. One thing at a time.')
  }

  async function saveTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const title = String(form.get('title') ?? '').trim()
    const date = String(form.get('date') ?? '')
    if (!title || !isDateKey(date) || !editor) return
    const id = editor.task.id
    const latest = tasksRef.current.find(task => task.id === id)
    if (JSON.stringify(latest) !== JSON.stringify(editor.task)) {
      setError('This task changed or was deleted in another tab. Your draft has not been saved. Close the editor and reopen the latest task before editing it.')
      return
    }
    if (!await updateTasks(current => {
      const updated = current.map(task => task.id === id ? { ...task, title } : task)
      return editor.task.date === date ? updated : moveTask(updated, id, date)
    })) return
    goToDate(taskDate(date, editor.task.completed))
    setNotice('Task updated.')
    setEditor(null)
  }

  async function resetStorage() {
    const expectedValue = storageValueRef.current
    if (!window.confirm('Reset saved Dayly tasks and working-day settings? This removes the unreadable data in this browser.')) return
    if (await persist({ tasks: [], workingDays: [...DEFAULT_WORKING_DAYS] }, { expectedValue, replace: true })) setNotice('Local planner reset.')
  }

  async function saveWorkingDays(pattern: number[], expectedPattern: number[]): Promise<boolean> {
    const currentPattern = workingDaysRef.current
    if (currentPattern.length !== expectedPattern.length || !expectedPattern.every(day => currentPattern.includes(day))) {
      setError('The working-day pattern changed in another tab. Close Settings and reopen it to edit the latest pattern.')
      return false
    }
    const next = rolloverTasks(tasksRef.current, dateKey(), pattern)
    if (!await persist({ tasks: next, workingDays: pattern })) return false
    setSettingsOpen(false)
    setNotice('Working-day pattern saved.')
    return true
  }

  function downloadBackup() {
    try {
      const backup = createBackup(readStoredPlanner(localStorage.getItem(STORAGE_KEY)))
      const url = URL.createObjectURL(new Blob([backup], { type: 'application/json' }))
      try {
        const link = document.createElement('a')
        link.href = url
        link.download = `dayly-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.json`
        document.body.append(link)
        link.click()
        link.remove()
        setNotice('Backup download requested. Keep the file somewhere safe.')
      } finally {
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      }
    } catch (cause) {
      console.error('Unable to download Dayly backup', cause)
      setError('A backup could not be created from saved data. Check browser storage and resolve any saved-data errors before trying again.')
    }
  }

  async function restoreBackup(data: PlannerData, expectedValue: string | null): Promise<boolean> {
    if (!window.confirm(`Replace all current tasks and working-day settings with this backup (${data.tasks.length} tasks)? Download a current backup first if you may need it. This cannot be undone.`)) return false
    const tasks = rolloverTasks(data.tasks, dateKey(), data.workingDays)
    if (!await persist({ ...data, tasks }, { expectedValue, replace: true })) return false
    setSettingsOpen(false)
    setEditor(null)
    setMenu(null)
    setAddingDate(null)
    setSubtaskFor(null)
    setView('planner')
    setQuery('')
    goToDate(dateKey())
    setNotice(`Backup restored. ${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'} loaded.`)
    return true
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#" onClick={event => { event.preventDefault(); goToDate(today); setView('planner') }}>
          <span className="brand-mark"><Icon name="check" size={23} /></span>dayly<span className="brand-dot">.</span>
        </a>
        <div className="workspace-label">YOUR PERSONAL SPACE</div>
        <nav className="main-nav" aria-label="Main navigation">
          <button className={view === 'planner' ? 'nav-item active' : 'nav-item'} onClick={() => setView('planner')}><Icon name="calendar" />Daily planner<span className="nav-indicator" /></button>
          <button className={view === 'completed' ? 'nav-item active' : 'nav-item'} onClick={() => setView('completed')}><Icon name="circle" />Completed<span className="nav-count">{tasks.filter(task => task.completed).length}</span></button>
          <button className={view === 'groups' ? 'nav-item active' : 'nav-item'} onClick={() => setView('groups')}><Icon name="search" />My Groups</button>
          <button className={view === 'team' ? 'nav-item active' : 'nav-item'} onClick={() => setView('team')}><Icon name="subtask" />Team</button>
        </nav>
        <div className="mini-calendar">
          <div className="mini-calendar-title">
            <span>{monthDate.toLocaleDateString('en', { month: 'long', year: 'numeric' })}</span>
            <div className="button-pair">
              <button className="icon-button" aria-label="Previous month" onClick={() => { const date = parseDate(month); date.setMonth(date.getMonth() - 1); setMonth(dateKey(date)) }}><Icon name="left" size={15} /></button>
              <button className="icon-button" aria-label="Next month" onClick={() => { const date = parseDate(month); date.setMonth(date.getMonth() + 1); setMonth(dateKey(date)) }}><Icon name="right" size={15} /></button>
            </div>
          </div>
          <div className="month-grid">
            {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, index) => <span className="weekday-initial" key={index}>{day}</span>)}
            {monthDays.map(date => <button key={date} aria-label={longDate(date)} aria-current={date === today ? 'date' : undefined} className={`month-day ${!isWorkingDay(date, workingDays) ? 'non-working' : ''} ${date.slice(0, 7) !== month.slice(0, 7) ? 'other-month' : ''} ${date >= start && date <= weekDays[6] ? 'in-week' : ''} ${date === selected ? 'selected' : ''} ${date === today ? 'is-today' : ''}`} onClick={() => goToDate(date)}>{parseDate(date).getDate()}{tasks.some(task => task.date === date && !task.completed) && <i />}</button>)}
          </div>
        </div>
        <div className="sidebar-note">
          <span className="note-icon"><Icon name="leaf" size={23} /></span>
          <h3>A little, every day.</h3>
          <p>You don't have to do it all.<br />Just the next right thing.</p>
          <span className="note-line" />
        </div>
        <button className="how-it-works" onClick={() => setHelpOpen(true)}><span className="question-mark">?</span>How Dayly works<Icon name="right" size={15} /></button>
        <div className="profile"><span className="avatar">Y</span><div><strong>Your workspace</strong><span>Made for your everyday</span></div><span className="local-dot" title="Stored on this device" /></div>
      </aside>

      <div className="main-shell">
        <header className="topbar"><div className="breadcrumb"><Icon name="calendar" size={17} /><span>Your workspace</span><span className="breadcrumb-divider">/</span><strong>{view === 'planner' ? 'Daily planner' : view === 'groups' ? 'My Groups' : view === 'team' ? 'Team' : 'Completed'}</strong></div><div className="topbar-actions"><span className="local-label"><span />Local workspace</span><button className="icon-button" aria-label="Settings" title="Settings" onClick={() => setSettingsOpen(true)}><Icon name="settings" size={18} /></button></div></header>
        {view === 'groups' ? <GroupLookup request={lookup} /> : view === 'team' ? <Team onSelect={userId => { setLookup(previous => ({ userId, n: (previous?.n ?? 0) + 1 })); setView('groups') }} /> : <main aria-busy={saving}>
          <h1 className="sr-only">{view === 'planner' ? 'Daily planner' : 'Completed tasks'}</h1>
          {error && <div className="error-banner" role="alert"><span>{error}</span>{loadFailed ? <><button disabled={saving || !navigator.locks} onClick={resetStorage}>Reset local data</button><button onClick={() => setSettingsOpen(true)}>Backups</button></> : <button onClick={() => setError('')}>Dismiss</button>}</div>}

          <section className="week-overview" aria-label="Daily overview">
            <div className="overview-copy"><span className="overview-icon"><Icon name="sun" size={24} /></span><div><h2>A little progress, every day</h2><p>{tomorrowCount ? `${tomorrowCount} ${tomorrowCount === 1 ? 'thing' : 'things'} to look forward to tomorrow. You’ve got this.` : 'Nothing planned for tomorrow yet. A fresh day, full of possibilities.'}</p></div></div>
            <div className="week-progress"><div><span><strong>{completed}</strong> / {todayTasks.length} completed</span><strong>{percent}%</strong></div><div className="progress-track" role="progressbar" aria-label="Today's completion" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${percent}%` }} /></div></div>
          </section>

          <form className="quick-add-form" aria-label="Add task for today" onSubmit={event => addTask(event, dateKey())}>
            <input name="title" aria-label="Task for today" placeholder="Add a task for today..." required maxLength={300} autoComplete="off" disabled={editDisabled} onInput={event => event.currentTarget.setCustomValidity(event.currentTarget.value.trim() ? '' : 'Please enter a task name.')} />
            <button type="submit" className="primary-button" disabled={editDisabled}><Icon name="plus" size={16} />{saving ? 'Saving...' : 'Add task'}</button>
          </form>

          <section className="planner" aria-label="Weekly planner">
            <div className="planner-toolbar">
              <div className="week-navigation"><h2>{weekLabel}</h2><div className="button-pair"><button className="icon-button" aria-label="Previous week" onClick={() => shiftWeek(-1)}><Icon name="left" size={17} /></button><button className="icon-button" aria-label="Next week" onClick={() => shiftWeek(1)}><Icon name="right" size={17} /></button></div><button className="today-button" onClick={() => goToDate(today)}>Today</button></div>
              <div className="view-controls">{searchOpen && <input ref={searchRef} className="search-input" aria-label="Search tasks" placeholder="Find a task..." value={query} onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === 'Escape') { setSearchOpen(false); setQuery('') } }} />}<button className={`icon-button ${searchOpen ? 'selected-control' : ''}`} aria-label={searchOpen ? 'Close search' : 'Search tasks'} onClick={() => { setSearchOpen(!searchOpen); setQuery('') }}><Icon name={searchOpen ? 'close' : 'search'} size={18} /></button>{view === 'planner' && <><span className="control-divider" /><button className="completed-toggle" aria-label={hideCompleted ? 'Show completed' : 'Hide completed'} aria-pressed={hideCompleted} onClick={() => setHideCompleted(!hideCompleted)}><Icon name="circle" size={16} /><span>{hideCompleted ? 'Show completed' : 'Hide completed'}</span></button></>}</div>
            </div>
            <div className="week-strip">
              {weekDays.map(date => {
                const count = tasks.filter(task => task.date === date && !task.completed).length
                return <button key={date} title={!isWorkingDay(date, workingDays) ? 'Non-working day' : undefined} className={`week-day ${!isWorkingDay(date, workingDays) ? 'non-working' : ''} ${date === selected ? 'selected' : ''} ${date === today ? 'today' : ''}`} onClick={() => { setSelected(date); if (date < range.from || date > range.to) setRange({ from: date, to: addDays(date, LOAD_STEP - 1) }); window.setTimeout(() => document.getElementById(`day-${date}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 0) }}><span>{parseDate(date).toLocaleDateString('en', { weekday: 'short' })}</span><strong>{parseDate(date).getDate()}</strong><span className="day-dot-row">{count > 0 ? <><i /><span>{count} {count === 1 ? 'task' : 'tasks'}</span></> : <span className="no-tasks-dash">-</span>}</span>{date === today && <span className="today-marker" />}</button>
              })}
            </div>
            <div className="list-caption"><span>{view === 'completed' ? 'YOUR FINISHED TASKS' : 'YOUR WEEK, AT A GLANCE'}</span><span><Icon name="grip" size={13} />Drag tasks to make room</span></div>
            <div className="days-scroll">
            {needle && days.length === 0 && <p className="no-results">No tasks match “{query.trim()}”.</p>}
            {!needle && <button className="load-more-button" onClick={() => setRange(previous => ({ ...previous, from: addDays(previous.from, -LOAD_STEP) }))}><Icon name="up" size={15} />Load earlier days</button>}
            <fieldset className="days" disabled={editDisabled} aria-label="Daily tasks">
              {days.map(date => {
                const dayTasks = tasks.filter(task => task.date === date)
                const visible = dayTasks.filter(task => (view !== 'completed' || task.completed) && (!hideCompleted || view === 'completed' || !task.completed) && matches(task))
                const done = dayTasks.filter(task => task.completed).length
                return (
                  <section key={date} id={`day-${date}`} className={`day-card ${!isWorkingDay(date, workingDays) ? 'non-working' : ''} ${date === today ? 'today-card' : ''} ${dropTarget === date ? 'drop-active' : ''}`}
                    onDragOver={event => { if (dragging) { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; setDropTarget(date) } }}
                    onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropTarget(null) }}
                    onDrop={event => { event.preventDefault(); dropTask(date) }}>
                    <div className="day-header">
                      <div className="day-heading"><span className="day-number">{parseDate(date).getDate().toString().padStart(2, '0')}</span><h3>{parseDate(date).toLocaleDateString('en', needle ? { weekday: 'long', month: 'short', year: 'numeric' } : { weekday: 'long' })}</h3>{date === today && <span className="today-badge">Today</span>}{date === addDays(today, 1) && <span className="tomorrow-label">Tomorrow</span>}{!isWorkingDay(date, workingDays) && <span className="day-off-label">Day off</span>}</div>
                      <div className="day-meta">{dayTasks.length > 0 && <span>{done}/{dayTasks.length}<span className="done-label"> done</span></span>}<button className="icon-button add-day-button" aria-label={`Add task for ${longDate(date)}`} onClick={() => beginAdding(date)}><Icon name="plus" size={18} /></button></div>
                    </div>
                    {visible.length > 0 && <div className="task-list">{visible.map(task => (
                      <article key={task.id} className={`task ${task.completed ? 'is-completed' : ''} ${task.important ? 'is-important' : ''} ${dragging === task.id ? 'dragging' : ''} ${dropTarget === task.id ? 'drop-before' : ''}`}
                        onDragOver={event => { if (dragging && dragging !== task.id) { event.preventDefault(); event.stopPropagation(); setDropTarget(task.id) } }}
                        onDrop={event => { event.preventDefault(); event.stopPropagation(); dropTask(date, task.id) }}>
                        <div className="task-main">
                          <span className="drag-handle" draggable={!editDisabled} onDragStart={event => { event.dataTransfer.setData('text/plain', task.id); event.dataTransfer.effectAllowed = 'move'; setDragging(task.id); setMenu(null) }} onDragEnd={() => { setDragging(null); setDropTarget(null) }} title="Drag to reorder or move to another day"><Icon name="grip" size={16} /></span>
                          <input className="task-checkbox" type="checkbox" checked={task.completed} aria-label={`Complete ${task.title}`} onChange={event => updateTasks(current => current.map(item => item.id === task.id ? setTaskCompleted(item, event.target.checked) : item))} />
                          <div className="task-title" onClick={() => setEditor({ date, task })}><LinkedText text={task.title} /></div>
                          {task.subtasks.length > 0 && <span className="subtask-count"><Icon name="subtask" size={13} />{task.subtasks.filter(subtask => subtask.completed).length}/{task.subtasks.length}</span>}
                          <div className="task-actions">
                            <button className="icon-button importance-toggle" title={task.important ? 'Remove importance' : 'Mark as important'} aria-label={`Important: ${task.title}`} aria-pressed={task.important} onClick={() => updateTasks(current => current.map(item => item.id === task.id ? { ...item, important: !item.important } : item))}><Icon name="star" size={16} /></button>
                            <button className="icon-button" title="Add subtask" aria-label={`Add subtask to ${task.title}`} onClick={() => setSubtaskFor(subtaskFor === task.id ? null : task.id)}><Icon name="subtask" size={16} /></button><button className="icon-button" aria-label={`Actions for ${task.title}`} aria-expanded={menu === task.id} onClick={() => setMenu(menu === task.id ? null : task.id)}><Icon name="more" size={18} /></button>
                          </div>
                        </div>
                        {menu === task.id && <div className="task-menu">
                          <button onClick={() => { setEditor({ date, task }); setMenu(null) }}><Icon name="edit" size={15} />Edit task</button>
                          <button disabled={dayTasks[0]?.id === task.id} onClick={async () => { const index = dayTasks.findIndex(item => item.id === task.id); if (await updateTasks(current => moveTask(current, task.id, date, dayTasks[index - 1]?.id))) setMenu(null) }}><Icon name="up" size={15} />Move up</button>
                          <button disabled={dayTasks.at(-1)?.id === task.id} onClick={async () => { const index = dayTasks.findIndex(item => item.id === task.id); if (await updateTasks(current => moveTask(current, task.id, date, dayTasks[index + 2]?.id))) setMenu(null) }}><Icon name="down" size={15} />Move down</button>
                          <label><Icon name="calendar" size={15} />Move to day<input type="date" aria-label={`Move ${task.title} to date`} value={date} onChange={async event => { const target = event.target.value; if (isDateKey(target) && await updateTasks(current => moveTask(current, task.id, target))) setMenu(null) }} /></label>
                          <button className="delete-action" onClick={async () => { if (window.confirm(`Delete "${task.title}" and its subtasks?`) && await updateTasks(current => current.filter(item => item.id !== task.id))) setMenu(null) }}><Icon name="trash" size={15} />Delete task</button>
                          <button className="close-menu" onClick={() => setMenu(null)}>Close</button>
                        </div>}
                        {task.subtasks.length > 0 && <div className="subtasks" onDragOver={event => { if (draggingSub?.task === task.id) { event.preventDefault(); event.stopPropagation() } }} onDrop={async event => { event.preventDefault(); event.stopPropagation(); const moving = draggingSub; setDraggingSub(null); setSubDropTarget(null); if (moving?.task === task.id) await updateTasks(current => current.map(item => item.id === task.id ? moveSubtask(item, moving.id) : item)) }}>{task.subtasks.map(subtask => <div className={`subtask ${subtask.completed ? 'is-completed' : ''} ${draggingSub?.id === subtask.id ? 'dragging' : ''} ${subDropTarget === subtask.id ? 'drop-before' : ''}`} key={subtask.id}
                          onDragOver={event => { if (draggingSub?.task === task.id && draggingSub.id !== subtask.id) { event.preventDefault(); event.stopPropagation(); setSubDropTarget(subtask.id) } }}
                          onDrop={async event => { event.preventDefault(); event.stopPropagation(); const moving = draggingSub; setDraggingSub(null); setSubDropTarget(null); if (moving?.task === task.id) await updateTasks(current => current.map(item => item.id === task.id ? moveSubtask(item, moving.id, subtask.id) : item)) }}><span className="drag-handle subtask-handle" draggable={!editDisabled} title="Drag to reorder subtasks" onDragStart={event => { event.dataTransfer.setData('text/plain', subtask.id); event.dataTransfer.effectAllowed = 'move'; setDraggingSub({ task: task.id, id: subtask.id }) }} onDragEnd={() => { setDraggingSub(null); setSubDropTarget(null) }}><Icon name="grip" size={13} /></span><input className="task-checkbox" type="checkbox" checked={subtask.completed} aria-label={`Complete ${subtask.title}`} onChange={event => updateTasks(current => current.map(item => item.id === task.id ? setSubtaskCompleted(item, subtask.id, event.target.checked) : item))} /><span><LinkedText text={subtask.title} /></span><button className="icon-button remove-subtask" aria-label={`Delete subtask ${subtask.title}`} onClick={() => updateTasks(current => current.map(item => item.id === task.id ? { ...item, subtasks: item.subtasks.filter(child => child.id !== subtask.id) } : item))}><Icon name="close" size={13} /></button></div>)}</div>}
                        {subtaskFor === task.id && <form className="subtask-form" onSubmit={async event => { event.preventDefault(); const form = event.currentTarget; const title = String(new FormData(form).get('subtask') ?? '').trim(); if (!title) return; if (await updateTasks(current => current.map(item => item.id === task.id ? { ...item, completed: false, subtasks: [...item.subtasks, { id: crypto.randomUUID(), title, completed: false }] } : item))) { form.reset(); setSubtaskFor(null) } }}><Icon name="subtask" size={16} /><input name="subtask" aria-label="Subtask title" placeholder="A small step..." required autoFocus maxLength={300} onInput={event => event.currentTarget.setCustomValidity(event.currentTarget.value.trim() ? '' : 'Please enter a subtask name.')} /><button type="submit">Add</button><button type="button" className="icon-button" aria-label="Cancel subtask" onClick={() => setSubtaskFor(null)}><Icon name="close" size={15} /></button></form>}
                      </article>
                    ))}</div>}
                    {addingDate === date && view === 'planner' && <form className="new-task-form" aria-label={`New task for ${longDate(date)}`} onSubmit={event => addTask(event, date)} onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); setAddingDate(null) } }}>
                      <Icon name="plus" size={17} />
                      <input ref={newTaskRef} name="title" aria-label="New task title" placeholder="What would you like to do?" required maxLength={300} onInput={event => event.currentTarget.setCustomValidity(event.currentTarget.value.trim() ? '' : 'Please enter a task name.')} />
                      <button type="submit" className="primary-button">Add task</button>
                      <button type="button" className="icon-button" aria-label="Cancel new task" onClick={() => setAddingDate(null)}><Icon name="close" size={17} /></button>
                    </form>}
                    {visible.length > 0 && view === 'planner' && addingDate !== date && <button className="add-task-row" onClick={() => beginAdding(date)}><Icon name="plus" size={15} />Add a task</button>}
                  </section>
                )
              })}
            </fieldset>
            {!needle && <button className="load-more-button" onClick={() => setRange(previous => ({ ...previous, to: addDays(previous.to, LOAD_STEP) }))}><Icon name="down" size={15} />Load later days</button>}
            </div>
          </section>
          <footer className="planner-footer"><span><Icon name="arrow" size={16} />Unfinished tasks roll to the next working day. Completed ones stay put.</span><span>A little more present.</span></footer>
        </main>}
      </div>
      <div className="sr-only" role="status" aria-live="polite">{notice}</div>
      <dialog ref={dialogRef} className="task-dialog" aria-labelledby="task-dialog-title" onCancel={event => { if (saving) event.preventDefault(); else setEditor(null) }} onClick={event => { if (!saving && event.target === event.currentTarget) setEditor(null) }}>
        {editor && <form key={editor.task.id} onSubmit={saveTask}>
          <div className="dialog-heading"><span className="dialog-icon"><Icon name="plus" size={22} /></span><button type="button" className="icon-button" aria-label="Close task editor" disabled={saving} onClick={() => setEditor(null)}><Icon name="close" /></button></div>
          <h2 id="task-dialog-title">A little adjustment.</h2><p>Keep your day feeling like you.</p>
          <label htmlFor="task-title">What would you like to do?</label><input id="task-title" name="title" placeholder="Give your task a name" defaultValue={editor.task.title} required maxLength={300} autoFocus disabled={editDisabled} onInput={event => event.currentTarget.setCustomValidity(event.currentTarget.value.trim() ? '' : 'Please enter a task name.')} />
          <label htmlFor="task-date">Make room for it on</label><input id="task-date" name="date" type="date" required defaultValue={editor.date} disabled={editDisabled} />
          {editor.date < today && !editor.task.completed && <p className="form-hint">Unfinished tasks on past days automatically move to the next working day.</p>}
          {error && <p className="settings-error" role="alert">{error}</p>}
          <div className="dialog-footer"><button type="button" className="secondary-button" disabled={saving} onClick={() => setEditor(null)}>Cancel</button><button type="submit" className="primary-button" disabled={editDisabled}><Icon name="check" size={17} />Save changes</button></div>
        </form>}
      </dialog>
      {helpOpen && <HelpDialog onClose={() => setHelpOpen(false)} />}
      {settingsOpen && <SettingsDialog workingDays={workingDays} saveDisabled={editDisabled} busy={saving} storageError={error} onSave={saveWorkingDays} onDownload={downloadBackup} onPrepareRestore={() => localStorage.getItem(STORAGE_KEY)} onRestore={restoreBackup} onClose={() => setSettingsOpen(false)} />}
    </div>
  )
}

function SettingsDialog({ workingDays, saveDisabled, busy, storageError, onSave, onDownload, onPrepareRestore, onRestore, onClose }: {
  workingDays: number[]
  saveDisabled: boolean
  busy: boolean
  storageError: string
  onSave: (pattern: number[], expectedPattern: number[]) => Promise<boolean>
  onDownload: () => void
  onPrepareRestore: () => string | null
  onRestore: (data: PlannerData, expectedValue: string | null) => Promise<boolean>
  onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [originalPattern] = useState([...workingDays])
  const [pattern, setPattern] = useState([...workingDays])
  const [backupError, setBackupError] = useState('')
  const [reading, setReading] = useState(false)
  const [preview, setPreview] = useState<{ data: PlannerData; exportedAt: string; expectedValue: string | null; fileName: string } | null>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} className="task-dialog settings-dialog" aria-labelledby="settings-title" onCancel={event => { if (busy) event.preventDefault(); else onClose() }} onClick={event => { if (!busy && event.target === event.currentTarget) onClose() }}>
      <form onSubmit={async event => { event.preventDefault(); await onSave(pattern, originalPattern) }}>
        <div className="dialog-heading"><span className="dialog-icon"><Icon name="settings" size={23} /></span><button type="button" className="icon-button" aria-label="Close settings" disabled={busy} onClick={onClose}><Icon name="close" /></button></div>
        <h2 id="settings-title">Your working week.</h2>
        <p>Make Dayly fit your rhythm. Unfinished tasks skip your days off.</p>
        <fieldset className="working-pattern" disabled={saveDisabled}>
          <legend>Working day pattern</legend>
          <div className="working-day-options">
            {workingDayOptions.map(({ day, label }) => <label key={day} className={pattern.includes(day) ? 'working-day-option checked' : 'working-day-option'}>
              <input type="checkbox" aria-label={label} checked={pattern.includes(day)} onChange={event => setPattern(current => event.target.checked ? [...current, day] : current.filter(value => value !== day))} />
              <span>{label.slice(0, 3)}</span>
            </label>)}
          </div>
          {!pattern.length && <p className="settings-error" role="alert">Choose at least one working day.</p>}
        </fieldset>
        <p className="settings-explanation">When a day ends, unfinished tasks move after existing tasks on the next working day. With Monday–Friday selected, Friday’s tasks move straight to Monday.</p>
        <p className="settings-explanation">You can still add tasks to any day, including days off. Changing the pattern won’t reschedule tasks already planned for today or the future.</p>
        {storageError && <p className="settings-error" role="alert">{storageError}</p>}
        <div className="dialog-footer"><button type="button" className="secondary-button" disabled={busy} onClick={onClose}>Cancel</button><button type="submit" className="primary-button" disabled={!pattern.length || saveDisabled}><Icon name="check" size={17} />Save pattern</button></div>
      </form>
      <section className="backup-settings" aria-labelledby="backups-title">
        <h3 id="backups-title">Backups &amp; restore</h3>
        <p>Download all tasks, subtasks, importance, ordering, and your saved working-day pattern as a JSON file. Keep it somewhere safe: clearing browser data also clears this planner.</p>
        <button type="button" className="primary-button" disabled={busy} onClick={onDownload}><Icon name="down" size={16} />Download backup</button>
        <label htmlFor="backup-file">Restore from a backup</label>
        <input id="backup-file" type="file" accept=".json,application/json" disabled={busy || reading} onChange={async event => {
          const input = event.currentTarget
          const file = input.files?.[0]
          input.value = ''
          if (!file) return
          setReading(true)
          setPreview(null)
          setBackupError('')
          try {
            const backup = readBackup(await file.text())
            setPreview({ ...backup, expectedValue: onPrepareRestore(), fileName: file.name })
          } catch (cause) {
            console.error('Unable to read Dayly backup', cause)
            setBackupError(`Backup not loaded. ${cause instanceof Error ? cause.message : 'The file could not be read.'} No tasks were changed.`)
          } finally {
            setReading(false)
          }
        }} />
        {reading && <p role="status">Reading backup...</p>}
        {backupError && <p className="settings-error" role="alert">{backupError}</p>}
        {preview && <div className="backup-preview">
          <h4>Review your backup</h4>
          <dl>
            <dt>File</dt><dd>{preview.fileName}</dd>
            <dt>Created</dt><dd>{new Date(preview.exportedAt).toLocaleString()}</dd>
            <dt>Tasks</dt><dd>{preview.data.tasks.length} ({preview.data.tasks.filter(task => task.completed).length} completed)</dd>
            <dt>Subtasks</dt><dd>{preview.data.tasks.reduce((total, task) => total + task.subtasks.length, 0)}</dd>
            <dt>Working days</dt><dd>{workingDayOptions.filter(option => preview.data.workingDays.includes(option.day)).map(option => option.label.slice(0, 3)).join(', ')}</dd>
          </dl>
          <p>This replaces all current tasks and working-day settings. Download a current backup first. Unfinished tasks on past days will roll forward using the restored working-day pattern.</p>
          <div className="backup-actions"><button type="button" className="secondary-button" disabled={busy} onClick={() => setPreview(null)}>Cancel restore</button><button type="button" className="primary-button" disabled={busy || !navigator.locks} onClick={() => onRestore(preview.data, preview.expectedValue)}>Replace planner with backup</button></div>
        </div>}
      </section>
    </dialog>
  )
}

function HelpDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return <dialog ref={ref} className="task-dialog help-dialog" onCancel={onClose} onClick={event => { if (event.target === event.currentTarget) onClose() }}><div className="dialog-heading"><span className="dialog-icon"><Icon name="leaf" size={24} /></span><button className="icon-button" aria-label="Close help" onClick={onClose}><Icon name="close" /></button></div><h2>A softer way to get things done.</h2><p>Dayly keeps your plans simple, so you can focus on the day in front of you.</p><ul><li><strong>Give each task a day.</strong> Type in the top text box and press Enter or Add task to add to today. Use the + on a specific day to add there instead. Days grow only as your list does.</li><li><strong>Keep what matters in sight.</strong> Toggle a task’s star to mark it important with a golden accent. Your task order stays yours.</li><li><strong>Make it your own.</strong> Drag the dotted handle to reorder tasks or move between days. Task actions also offer move up, move down, and a date picker.</li><li><strong>Start small.</strong> Add subtasks with the branching arrow beside a task. Completing a task checks off its subtasks. Reopening a subtask reopens its parent.</li><li><strong>Your next working day is a fresh start.</strong> At local midnight, unfinished tasks move after existing plans on the next working day. Friday rolls straight to Monday with the default pattern. Finished tasks stay on their original day. This also happens when you reopen Dayly.</li><li><strong>Set your rhythm.</strong> Open Settings in the top bar to choose your weekly working days. Days off are muted. Tasks explicitly planned for a day off stay there until that day ends.</li><li><strong>Your plans stay here.</strong> Tasks and settings are saved automatically in this browser, on this device. No account or cloud sync. Clearing browser data removes them.</li></ul><button className="primary-button" onClick={onClose}>Sounds like a plan<Icon name="check" size={17} /></button></dialog>
}

export default App
