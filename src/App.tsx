import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { addDays, dateKey, isDateKey, moveTask, parseDate, readTasks, rolloverTasks, setSubtaskCompleted, setTaskCompleted, weekStart } from './tasks'
import type { Task } from './tasks'
import './App.css'

const STORAGE_KEY = 'dayly.tasks.v1'
const longDate = (date: string) => parseDate(date).toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric' })
const shortMonth = (date: string) => parseDate(date).toLocaleDateString('en', { month: 'short' })

function Icon({ name, size = 20 }: { name: string; size?: number }) {
  const paths: Record<string, ReactNode> = {
    plus: <path d="M12 5v14M5 12h14" />,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M7 3v4m10-4v4M3 11h18m-14 4h2m4 0h2m-8 3h2" /></>,
    check: <path d="m5 12 4 4L19 6" />,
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
  }
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}

function initialState() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return { tasks: rolloverTasks(saved ? readTasks(saved) : [], dateKey()), error: '', loadFailed: false }
  } catch (error) {
    console.error('Unable to load Dayly tasks', error)
    return { tasks: [] as Task[], error: 'Your saved tasks could not be loaded. Existing data has not been overwritten.', loadFailed: true }
  }
}

function App() {
  const [initial] = useState(initialState)
  const [tasks, setTasks] = useState(initial.tasks)
  const tasksRef = useRef(tasks)
  const [today, setToday] = useState(dateKey)
  const dateRef = useRef(today)
  const [start, setStart] = useState(() => weekStart(dateKey()))
  const [selected, setSelected] = useState(dateKey)
  const [month, setMonth] = useState(() => `${dateKey().slice(0, 7)}-01`)
  const [view, setView] = useState<'planner' | 'completed'>('planner')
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
  const [helpOpen, setHelpOpen] = useState(false)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const newTaskRef = useRef<HTMLInputElement>(null)

  function persist(next: Task[]) {
    if (loadFailed) return
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      setError('')
    } catch (cause) {
      console.error('Unable to save Dayly tasks', cause)
      setError('Changes could not be saved in this browser. Keep this tab open and retry saving.')
    }
  }

  function updateTasks(change: (current: Task[]) => Task[]) {
    const next = rolloverTasks(change(tasksRef.current), dateKey())
    tasksRef.current = next
    setTasks(next)
    persist(next)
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
        setMonth(previous => previous.slice(0, 7) === previousDate.slice(0, 7) ? `${currentDate.slice(0, 7)}-01` : previous)
      }
      const next = rolloverTasks(tasksRef.current, currentDate)
      const rolledOver = next !== tasksRef.current
      if (rolledOver) {
        tasksRef.current = next
        setTasks(next)
        setNotice('A fresh day. Your unfinished tasks have moved to today.')
      }
      if (!loadFailed && (firstCheck || rolledOver)) {
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(tasksRef.current))
          setError('')
        } catch (cause) {
          console.error('Unable to save Dayly tasks', cause)
          setError('Changes could not be saved in this browser. Keep this tab open and retry saving.')
        }
      }
      firstCheck = false
    }
    checkDate()
    const interval = window.setInterval(checkDate, 1000)
    window.addEventListener('focus', checkDate)
    document.addEventListener('visibilitychange', checkDate)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', checkDate)
      document.removeEventListener('visibilitychange', checkDate)
    }
  }, [loadFailed])

  useEffect(() => {
    if (editor) dialogRef.current?.showModal()
    else dialogRef.current?.close()
  }, [editor])

  useEffect(() => {
    if (searchOpen) searchRef.current?.focus()
  }, [searchOpen])

  useEffect(() => {
    if (addingDate) {
      newTaskRef.current?.focus()
      newTaskRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }, [addingDate, start, view])

  const days = Array.from({ length: 7 }, (_, index) => addDays(start, index))
  const weekTasks = tasks.filter(task => task.date >= start && task.date <= days[6])
  const completed = weekTasks.filter(task => task.completed).length
  const percent = weekTasks.length ? Math.round(completed / weekTasks.length * 100) : 0
  const monthDate = parseDate(month)
  const monthGridStart = weekStart(month)
  const monthDays = Array.from({ length: 42 }, (_, index) => addDays(monthGridStart, index))
  const weekLabel = `${shortMonth(start)} ${parseDate(start).getDate()} - ${shortMonth(days[6]) !== shortMonth(start) ? `${shortMonth(days[6])} ` : ''}${parseDate(days[6]).getDate()}, ${parseDate(days[6]).getFullYear()}`

  function goToDate(date: string) {
    setStart(weekStart(date))
    setSelected(date)
    setMonth(`${date.slice(0, 7)}-01`)
  }

  function shiftWeek(amount: number) {
    const next = addDays(start, amount * 7)
    setStart(next)
    setSelected(next)
    setMonth(`${next.slice(0, 7)}-01`)
  }

  function dropTask(date: string, beforeId?: string) {
    if (dragging) {
      updateTasks(current => moveTask(current, dragging, date, beforeId))
      setNotice(`Task moved to ${longDate(date < today ? today : date)}.`)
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

  function addTask(event: FormEvent<HTMLFormElement>, date: string) {
    event.preventDefault()
    const title = String(new FormData(event.currentTarget).get('title') ?? '').trim()
    if (!title) return
    updateTasks(current => [...current, {
      id: crypto.randomUUID(), title, date, completed: false, subtasks: [],
    }])
    setAddingDate(null)
    goToDate(date < dateKey() ? dateKey() : date)
    setNotice('Task added. One thing at a time.')
  }

  function saveTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const title = String(form.get('title') ?? '').trim()
    const date = String(form.get('date') ?? '')
    if (!title || !isDateKey(date) || !editor) return
    const id = editor.task.id
    updateTasks(current => {
      const updated = current.map(task => task.id === id ? { ...task, title } : task)
      return editor.task.date === date ? updated : moveTask(updated, id, date)
    })
    goToDate(date < today && !editor.task.completed ? today : date)
    setNotice('Task updated.')
    setEditor(null)
  }

  function resetStorage() {
    if (!window.confirm('Reset saved Dayly data? This removes the unreadable data in this browser.')) return
    try {
      localStorage.removeItem(STORAGE_KEY)
      setLoadFailed(false)
      setError('')
    } catch (cause) {
      console.error('Unable to reset Dayly storage', cause)
      setError('Browser storage is unavailable. Your tasks cannot be saved until storage access is restored.')
    }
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
            {monthDays.map(date => <button key={date} aria-label={longDate(date)} aria-current={date === today ? 'date' : undefined} className={`month-day ${date.slice(0, 7) !== month.slice(0, 7) ? 'other-month' : ''} ${date >= start && date <= days[6] ? 'in-week' : ''} ${date === selected ? 'selected' : ''} ${date === today ? 'is-today' : ''}`} onClick={() => goToDate(date)}>{parseDate(date).getDate()}{tasks.some(task => task.date === date && !task.completed) && <i />}</button>)}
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
        <header className="topbar"><div className="breadcrumb"><Icon name="calendar" size={17} /><span>Your workspace</span><span className="breadcrumb-divider">/</span><strong>{view === 'planner' ? 'Daily planner' : 'Completed'}</strong></div><span className="local-label"><span />Local workspace</span></header>
        <main>
          <div className="page-heading">
            <div><div className="eyebrow"><span />MAKE ROOM FOR WHAT MATTERS</div><h1>{view === 'planner' ? 'One day at a time.' : 'Look how far you’ve come.'}</h1><p>{view === 'planner' ? 'A clear mind starts with a little plan. Let’s make yours.' : 'The little things add up. Here’s what you’ve accomplished.'}</p></div>
            <button className="primary-button" onClick={() => beginAdding(dateKey())}><Icon name="plus" size={18} />New task<span className="button-key">+</span></button>
          </div>

          {error && <div className="error-banner" role="alert"><span>{error}</span>{loadFailed ? <button onClick={resetStorage}>Reset local data</button> : <button onClick={() => persist(tasksRef.current)}>Retry saving</button>}</div>}

          <section className="week-overview" aria-label="Weekly overview">
            <div className="overview-copy"><span className="overview-icon"><Icon name="sun" size={24} /></span><div><h2>A little progress, every day</h2><p>{weekTasks.length ? `${weekTasks.length - completed} ${weekTasks.length - completed === 1 ? 'thing' : 'things'} to look forward to this week. You’ve got this.` : 'A fresh week, full of possibilities. Start with one small task.'}</p></div></div>
            <div className="week-progress"><div><span><strong>{completed}</strong> / {weekTasks.length} completed</span><strong>{percent}%</strong></div><div className="progress-track" role="progressbar" aria-label="Weekly completion" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${percent}%` }} /></div></div>
          </section>

          <section className="planner" aria-label="Weekly planner">
            <div className="planner-toolbar">
              <div className="week-navigation"><h2>{weekLabel}</h2><div className="button-pair"><button className="icon-button" aria-label="Previous week" onClick={() => shiftWeek(-1)}><Icon name="left" size={17} /></button><button className="icon-button" aria-label="Next week" onClick={() => shiftWeek(1)}><Icon name="right" size={17} /></button></div><button className="today-button" onClick={() => goToDate(today)}>Today</button></div>
              <div className="view-controls">{searchOpen && <input ref={searchRef} className="search-input" aria-label="Search tasks" placeholder="Find a task..." value={query} onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === 'Escape') { setSearchOpen(false); setQuery('') } }} />}<button className={`icon-button ${searchOpen ? 'selected-control' : ''}`} aria-label={searchOpen ? 'Close search' : 'Search tasks'} onClick={() => { setSearchOpen(!searchOpen); setQuery('') }}><Icon name={searchOpen ? 'close' : 'search'} size={18} /></button>{view === 'planner' && <><span className="control-divider" /><button className="completed-toggle" aria-label={hideCompleted ? 'Show completed' : 'Hide completed'} aria-pressed={hideCompleted} onClick={() => setHideCompleted(!hideCompleted)}><Icon name="circle" size={16} /><span>{hideCompleted ? 'Show completed' : 'Hide completed'}</span></button></>}</div>
            </div>
            <div className="week-strip">
              {days.map(date => {
                const count = tasks.filter(task => task.date === date && !task.completed).length
                return <button key={date} className={`week-day ${date === selected ? 'selected' : ''} ${date === today ? 'today' : ''}`} onClick={() => { setSelected(date); document.getElementById(`day-${date}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }}><span>{parseDate(date).toLocaleDateString('en', { weekday: 'short' })}</span><strong>{parseDate(date).getDate()}</strong><span className="day-dot-row">{count > 0 ? <><i /><span>{count} {count === 1 ? 'task' : 'tasks'}</span></> : <span className="no-tasks-dash">-</span>}</span>{date === today && <span className="today-marker" />}</button>
              })}
            </div>
            <div className="list-caption"><span>{view === 'completed' ? 'YOUR FINISHED TASKS' : 'YOUR WEEK, AT A GLANCE'}</span><span><Icon name="grip" size={13} />Drag tasks to make room</span></div>
            <div className="days">
              {days.map(date => {
                const dayTasks = tasks.filter(task => task.date === date)
                const visible = dayTasks.filter(task => (view !== 'completed' || task.completed) && (!hideCompleted || view === 'completed' || !task.completed) && (!query || `${task.title} ${task.subtasks.map(subtask => subtask.title).join(' ')}`.toLowerCase().includes(query.toLowerCase())))
                const done = dayTasks.filter(task => task.completed).length
                return (
                  <section key={date} id={`day-${date}`} className={`day-card ${date === today ? 'today-card' : ''} ${dropTarget === date ? 'drop-active' : ''}`}
                    onDragOver={event => { if (dragging) { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; setDropTarget(date) } }}
                    onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropTarget(null) }}
                    onDrop={event => { event.preventDefault(); dropTask(date) }}>
                    <div className="day-header">
                      <div className="day-heading"><span className="day-number">{parseDate(date).getDate().toString().padStart(2, '0')}</span><h3>{parseDate(date).toLocaleDateString('en', { weekday: 'long' })}</h3>{date === today && <span className="today-badge">Today</span>}{date === addDays(today, 1) && <span className="tomorrow-label">Tomorrow</span>}</div>
                      <div className="day-meta">{dayTasks.length > 0 && <span>{done}/{dayTasks.length}<span className="done-label"> done</span></span>}<button className="icon-button add-day-button" aria-label={`Add task for ${longDate(date)}`} onClick={() => beginAdding(date)}><Icon name="plus" size={18} /></button></div>
                    </div>
                    {visible.length > 0 && <div className="task-list">{visible.map(task => (
                      <article key={task.id} className={`task ${task.completed ? 'is-completed' : ''} ${dragging === task.id ? 'dragging' : ''} ${dropTarget === task.id ? 'drop-before' : ''}`}
                        onDragOver={event => { if (dragging && dragging !== task.id) { event.preventDefault(); event.stopPropagation(); setDropTarget(task.id) } }}
                        onDrop={event => { event.preventDefault(); event.stopPropagation(); dropTask(date, task.id) }}>
                        <div className="task-main">
                          <span className="drag-handle" draggable onDragStart={event => { event.dataTransfer.setData('text/plain', task.id); event.dataTransfer.effectAllowed = 'move'; setDragging(task.id); setMenu(null) }} onDragEnd={() => { setDragging(null); setDropTarget(null) }} title="Drag to reorder or move to another day"><Icon name="grip" size={16} /></span>
                          <input className="task-checkbox" type="checkbox" checked={task.completed} aria-label={`Complete ${task.title}`} onChange={event => updateTasks(current => current.map(item => item.id === task.id ? setTaskCompleted(item, event.target.checked) : item))} />
                          <button className="task-title" onClick={() => setEditor({ date, task })}>{task.title}</button>
                          {task.subtasks.length > 0 && <span className="subtask-count"><Icon name="subtask" size={13} />{task.subtasks.filter(subtask => subtask.completed).length}/{task.subtasks.length}</span>}
                          <div className="task-actions"><button className="icon-button" title="Add subtask" aria-label={`Add subtask to ${task.title}`} onClick={() => setSubtaskFor(subtaskFor === task.id ? null : task.id)}><Icon name="subtask" size={16} /></button><button className="icon-button" aria-label={`Actions for ${task.title}`} aria-expanded={menu === task.id} onClick={() => setMenu(menu === task.id ? null : task.id)}><Icon name="more" size={18} /></button></div>
                        </div>
                        {menu === task.id && <div className="task-menu">
                          <button onClick={() => { setEditor({ date, task }); setMenu(null) }}><Icon name="edit" size={15} />Edit task</button>
                          <button disabled={dayTasks[0]?.id === task.id} onClick={() => { const index = dayTasks.findIndex(item => item.id === task.id); updateTasks(current => moveTask(current, task.id, date, dayTasks[index - 1]?.id)); setMenu(null) }}><Icon name="up" size={15} />Move up</button>
                          <button disabled={dayTasks.at(-1)?.id === task.id} onClick={() => { const index = dayTasks.findIndex(item => item.id === task.id); updateTasks(current => moveTask(current, task.id, date, dayTasks[index + 2]?.id)); setMenu(null) }}><Icon name="down" size={15} />Move down</button>
                          <label><Icon name="calendar" size={15} />Move to day<input type="date" aria-label={`Move ${task.title} to date`} value={date} onChange={event => { const target = event.target.value; if (isDateKey(target)) { updateTasks(current => moveTask(current, task.id, target)); setMenu(null) } }} /></label>
                          <button className="delete-action" onClick={() => { if (window.confirm(`Delete "${task.title}" and its subtasks?`)) { updateTasks(current => current.filter(item => item.id !== task.id)); setMenu(null) } }}><Icon name="trash" size={15} />Delete task</button>
                          <button className="close-menu" onClick={() => setMenu(null)}>Close</button>
                        </div>}
                        {task.subtasks.length > 0 && <div className="subtasks">{task.subtasks.map(subtask => <div className={`subtask ${subtask.completed ? 'is-completed' : ''}`} key={subtask.id}><input className="task-checkbox" type="checkbox" checked={subtask.completed} aria-label={`Complete ${subtask.title}`} onChange={event => updateTasks(current => current.map(item => item.id === task.id ? setSubtaskCompleted(item, subtask.id, event.target.checked) : item))} /><span>{subtask.title}</span><button className="icon-button remove-subtask" aria-label={`Delete subtask ${subtask.title}`} onClick={() => updateTasks(current => current.map(item => item.id === task.id ? { ...item, subtasks: item.subtasks.filter(child => child.id !== subtask.id) } : item))}><Icon name="close" size={13} /></button></div>)}</div>}
                        {subtaskFor === task.id && <form className="subtask-form" onSubmit={event => { event.preventDefault(); const title = String(new FormData(event.currentTarget).get('subtask') ?? '').trim(); if (!title) return; updateTasks(current => current.map(item => item.id === task.id ? { ...item, completed: false, subtasks: [...item.subtasks, { id: crypto.randomUUID(), title, completed: false }] } : item)); event.currentTarget.reset(); setSubtaskFor(null) }}><Icon name="subtask" size={16} /><input name="subtask" aria-label="Subtask title" placeholder="A small step..." required autoFocus maxLength={300} onInput={event => event.currentTarget.setCustomValidity(event.currentTarget.value.trim() ? '' : 'Please enter a subtask name.')} /><button type="submit">Add</button><button type="button" className="icon-button" aria-label="Cancel subtask" onClick={() => setSubtaskFor(null)}><Icon name="close" size={15} /></button></form>}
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
            </div>
          </section>
          <footer className="planner-footer"><span><Icon name="arrow" size={16} />Unfinished tasks find their way to tomorrow. Completed ones stay put.</span><span>A little more present.</span></footer>
        </main>
      </div>
      <div className="sr-only" role="status" aria-live="polite">{notice}</div>
      <dialog ref={dialogRef} className="task-dialog" aria-labelledby="task-dialog-title" onCancel={() => setEditor(null)} onClick={event => { if (event.target === event.currentTarget) setEditor(null) }}>
        {editor && <form key={editor.task.id} onSubmit={saveTask}>
          <div className="dialog-heading"><span className="dialog-icon"><Icon name="plus" size={22} /></span><button type="button" className="icon-button" aria-label="Close task editor" onClick={() => setEditor(null)}><Icon name="close" /></button></div>
          <h2 id="task-dialog-title">A little adjustment.</h2><p>Keep your day feeling like you.</p>
          <label htmlFor="task-title">What would you like to do?</label><input id="task-title" name="title" placeholder="Give your task a name" defaultValue={editor.task.title} required maxLength={300} autoFocus onInput={event => event.currentTarget.setCustomValidity(event.currentTarget.value.trim() ? '' : 'Please enter a task name.')} />
          <label htmlFor="task-date">Make room for it on</label><input id="task-date" name="date" type="date" required defaultValue={editor.date} />
          {editor.date < today && !editor.task.completed && <p className="form-hint">Unfinished tasks on past days automatically move to today.</p>}
          <div className="dialog-footer"><button type="button" className="secondary-button" onClick={() => setEditor(null)}>Cancel</button><button type="submit" className="primary-button"><Icon name="check" size={17} />Save changes</button></div>
        </form>}
      </dialog>
      {helpOpen && <HelpDialog onClose={() => setHelpOpen(false)} />}
    </div>
  )
}

function HelpDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return <dialog ref={ref} className="task-dialog help-dialog" onCancel={onClose} onClick={event => { if (event.target === event.currentTarget) onClose() }}><div className="dialog-heading"><span className="dialog-icon"><Icon name="leaf" size={24} /></span><button className="icon-button" aria-label="Close help" onClick={onClose}><Icon name="close" /></button></div><h2>A softer way to get things done.</h2><p>Dayly keeps your plans simple, so you can focus on the day in front of you.</p><ul><li><strong>Give each task a day.</strong> Use the + on any day, or New task. Days grow only as your list does.</li><li><strong>Make it your own.</strong> Drag the dotted handle to reorder tasks or move between days. Task actions also offer move up, move down, and a date picker.</li><li><strong>Start small.</strong> Add subtasks with the branching arrow beside a task. Completing a task checks off its subtasks. Reopening a subtask reopens its parent.</li><li><strong>Tomorrow is a fresh start.</strong> At local midnight, unfinished tasks move after tasks already planned for the new day. Finished tasks stay on their original day. This also happens when you reopen Dayly.</li><li><strong>Your plans stay here.</strong> Saved automatically in this browser, on this device. No account or cloud sync. Clearing browser data removes your tasks.</li></ul><button className="primary-button" onClick={onClose}>Sounds like a plan<Icon name="check" size={17} /></button></dialog>
}

export default App
