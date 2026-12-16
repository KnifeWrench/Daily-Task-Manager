import { useState } from 'react'
import type { FormEvent } from 'react'

interface Member { id: string; firstName: string; surname: string; userId: string; checked: boolean }
type SortKey = 'firstName' | 'surname' | 'userId'

const TEAM_KEY = 'dayly.team.v1'

function loadTeam(): Member[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(TEAM_KEY) ?? '[]')
    if (!Array.isArray(data)) return []
    return data.flatMap((item): Member[] => {
      if (!item || typeof item.id !== 'string' || typeof item.userId !== 'string') return []
      // Earlier versions stored a single "name"; split it into first name and surname.
      const legacy = typeof item.name === 'string' ? item.name.trim() : ''
      const space = legacy.indexOf(' ')
      const firstName = typeof item.firstName === 'string' ? item.firstName : space < 0 ? legacy : legacy.slice(0, space)
      const surname = typeof item.surname === 'string' ? item.surname : space < 0 ? '' : legacy.slice(space + 1).trim()
      return [{ id: item.id, firstName, surname, userId: item.userId, checked: item.checked === true }]
    })
  } catch { return [] }
}

export function Team({ onSelect }: { onSelect: (userId: string) => void }) {
  const [members, setMembers] = useState(loadTeam)
  const [sort, setSort] = useState<{ key: SortKey; ascending: boolean } | null>(null)
  const [adding, setAdding] = useState(false)
  const [menu, setMenu] = useState<string | null>(null)
  const [dragging, setDragging] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const [error, setError] = useState('')

  function update(next: Member[]) {
    setMembers(next)
    localStorage.setItem(TEAM_KEY, JSON.stringify(next))
  }

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const firstName = String(data.get('firstName') ?? '').trim()
    const surname = String(data.get('surname') ?? '').trim()
    const userId = String(data.get('userId') ?? '').trim()
    if (!firstName || !userId) return
    if (members.some(member => member.userId.toLowerCase() === userId.toLowerCase())) return setError(`${userId} is already on the team.`)
    setError('')
    update([...members, { id: crypto.randomUUID(), firstName, surname, userId, checked: false }])
    form.reset()
    form.querySelector('input')?.focus()
  }

  function sortBy(key: SortKey) {
    const ascending = sort?.key === key ? !sort.ascending : true
    setSort({ key, ascending })
    update([...members].sort((a, b) => a[key].localeCompare(b[key], undefined, { sensitivity: 'base' }) * (ascending ? 1 : -1)))
  }

  function shuffle() {
    const next = [...members]
    for (let index = next.length - 1; index > 0; index--) {
      const other = Math.floor(Math.random() * (index + 1))
      ;[next[index], next[other]] = [next[other], next[index]]
    }
    setSort(null)
    update(next)
  }

  function move(id: string, beforeId?: string) {
    const member = members.find(item => item.id === id)
    if (!member || id === beforeId) return
    const remaining = members.filter(item => item.id !== id)
    const before = remaining.findIndex(item => item.id === beforeId)
    setSort(null)
    update(before < 0 ? [...remaining, member] : [...remaining.slice(0, before), member, ...remaining.slice(before)])
  }

  const header = (key: SortKey, label: string) => <th aria-sort={sort?.key === key ? (sort.ascending ? 'ascending' : 'descending') : 'none'}><button className="sort-button" onClick={() => sortBy(key)}>{label}{sort?.key === key ? (sort.ascending ? ' ▲' : ' ▼') : ''}</button></th>

  return (
    <main className="fill-page team-page">
      <h1 className="sr-only">Team</h1>
      <div className="team-toolbar">
        <button className="primary-button" aria-expanded={adding} onClick={() => setAdding(!adding)}>{adding ? 'Close' : 'Add member'}</button>
        <button className="today-button" onClick={shuffle} disabled={members.length < 2}>Shuffle</button>
      </div>
      {adding && <form className="quick-add-form" aria-label="Add team member" onSubmit={add} onKeyDown={event => { if (event.key === 'Escape') setAdding(false) }}>
        <input name="firstName" aria-label="First name" placeholder="First name" required maxLength={60} autoComplete="off" autoFocus />
        <input name="surname" aria-label="Surname" placeholder="Surname" maxLength={60} autoComplete="off" />
        <input name="userId" aria-label="User ID" placeholder="User ID" required maxLength={32} pattern="[A-Za-z0-9._\-]+" title="Letters, numbers, dots, dashes and underscores" autoComplete="off" />
        <button type="submit" className="primary-button">Add</button>
      </form>}
      {error && <div className="error-banner" role="alert"><span>{error}</span><button onClick={() => setError('')}>Dismiss</button></div>}
      <div className="group-table-scroll fill-scroll">
        <table className="group-table team-table">
          <thead><tr><th className="handle-cell"><span className="sr-only">Reorder</span></th><th className="check-cell"><span className="sr-only">Ticked</span></th>{header('firstName', 'First name')}{header('surname', 'Surname')}{header('userId', 'User ID')}<th className="spacer-cell" aria-hidden="true" /><th className="menu-cell"><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{members.map((member, index) => <tr key={member.id} className={`${dragging === member.id ? 'dragging' : ''} ${dropTarget === member.id ? 'drop-before' : ''}`}
            onDragOver={event => { if (dragging && dragging !== member.id) { event.preventDefault(); setDropTarget(member.id) } }}
            onDrop={event => { event.preventDefault(); if (dragging) move(dragging, member.id); setDragging(null); setDropTarget(null) }}>
            <td className="handle-cell"><span className="drag-handle" draggable title="Drag to reorder" onDragStart={event => { event.dataTransfer.setData('text/plain', member.id); event.dataTransfer.effectAllowed = 'move'; setDragging(member.id); setMenu(null) }} onDragEnd={() => { setDragging(null); setDropTarget(null) }}>⋮⋮</span></td>
            <td className="check-cell"><input type="checkbox" aria-label={`Tick ${member.firstName} ${member.surname}`.trim()} checked={member.checked} onChange={event => update(members.map(item => item.id === member.id ? { ...item, checked: event.target.checked } : item))} /></td>
            <td>{member.firstName}</td>
            <td>{member.surname}</td>
            <td>{member.userId}</td>
            <td className="spacer-cell" />
            <td className="menu-cell">
              <div className="row-actions">
              <button className="icon-button" title={`Show AD groups for ${member.userId}`} aria-label={`Look up AD groups for ${member.firstName} ${member.surname}`.trim()} onClick={() => onSelect(member.userId)}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4 4" /></svg></button>
              <button className="icon-button" aria-label={`Actions for ${member.firstName} ${member.surname}`.trim()} aria-expanded={menu === member.id} onClick={() => setMenu(menu === member.id ? null : member.id)}>⋯</button>
              </div>
              {menu === member.id && <div className="row-menu">
                <button disabled={index === 0} onClick={() => { move(member.id, members[index - 1].id); setMenu(null) }}>Move up</button>
                <button disabled={index === members.length - 1} onClick={() => { move(member.id, members[index + 2]?.id); setMenu(null) }}>Move down</button>
                <button className="delete-action" onClick={() => { if (window.confirm(`Remove ${member.firstName} ${member.surname} from the team?`)) update(members.filter(item => item.id !== member.id)); setMenu(null) }}>Delete</button>
              </div>}
            </td>
          </tr>)}</tbody>
        </table>
        {members.length === 0 && <p className="no-results">No team members yet. Use “Add member”.</p>}
      </div>
    </main>
  )
}
