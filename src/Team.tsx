import { useState } from 'react'
import type { FormEvent } from 'react'

interface Member { id: string; name: string; userId: string; checked: boolean }
type SortKey = 'name' | 'userId' | 'checked'

const TEAM_KEY = 'dayly.team.v1'

function loadTeam(): Member[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(TEAM_KEY) ?? '[]')
    return Array.isArray(data) ? data.filter((item): item is Member => item && typeof item.id === 'string' && typeof item.name === 'string' && typeof item.userId === 'string') .map(item => ({ ...item, checked: item.checked === true })) : []
  } catch { return [] }
}

export function Team({ onSelect }: { onSelect: (userId: string) => void }) {
  const [members, setMembers] = useState(loadTeam)
  const [sortKey, setSortKey] = useState<SortKey>('name')
  const [ascending, setAscending] = useState(true)
  const [error, setError] = useState('')

  function update(next: Member[]) {
    setMembers(next)
    localStorage.setItem(TEAM_KEY, JSON.stringify(next))
  }

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const name = String(data.get('name') ?? '').trim()
    const userId = String(data.get('userId') ?? '').trim()
    if (!name || !userId) return
    if (members.some(member => member.userId.toLowerCase() === userId.toLowerCase())) return setError(`${userId} is already on the team.`)
    setError('')
    update([...members, { id: crypto.randomUUID(), name, userId, checked: false }])
    form.reset()
  }

  function sortBy(key: SortKey) {
    if (key === sortKey) setAscending(!ascending)
    else { setSortKey(key); setAscending(true) }
  }

  const sorted = [...members].sort((a, b) => {
    const result = sortKey === 'checked' ? Number(a.checked) - Number(b.checked) : a[sortKey].localeCompare(b[sortKey], undefined, { sensitivity: 'base' })
    return (ascending ? result : -result) || a.name.localeCompare(b.name)
  })
  const header = (key: SortKey, label: string) => <th aria-sort={sortKey === key ? (ascending ? 'ascending' : 'descending') : 'none'}><button className="sort-button" onClick={() => sortBy(key)}>{label}{sortKey === key ? (ascending ? ' ▲' : ' ▼') : ''}</button></th>

  return (
    <main className="fill-page team-page">
      <h1 className="sr-only">Team</h1>
      <form className="quick-add-form" aria-label="Add team member" onSubmit={add}>
        <input name="name" aria-label="Name" placeholder="Name" required maxLength={100} autoComplete="off" />
        <input name="userId" aria-label="User ID" placeholder="User ID" required maxLength={32} pattern="[A-Za-z0-9._\-]+" title="Letters, numbers, dots, dashes and underscores" autoComplete="off" />
        <button type="submit" className="primary-button">Add member</button>
      </form>
      {error && <div className="error-banner" role="alert"><span>{error}</span><button onClick={() => setError('')}>Dismiss</button></div>}
      <div className="group-table-scroll fill-scroll">
        <table className="group-table">
          <thead><tr>{header('checked', '✓')}{header('name', 'Name')}{header('userId', 'User ID')}<th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{sorted.map(member => <tr key={member.id}>
            <td><input type="checkbox" aria-label={`Tick ${member.name}`} checked={member.checked} onChange={event => update(members.map(item => item.id === member.id ? { ...item, checked: event.target.checked } : item))} /></td>
            <td><button className="member-link" title={`Show AD groups for ${member.userId}`} onClick={() => onSelect(member.userId)}>{member.name}</button></td>
            <td>{member.userId}</td>
            <td><button className="icon-button" aria-label={`Remove ${member.name}`} onClick={() => { if (window.confirm(`Remove ${member.name} from the team?`)) update(members.filter(item => item.id !== member.id)) }}>✕</button></td>
          </tr>)}</tbody>
        </table>
        {members.length === 0 && <p className="no-results">No team members yet. Add one above.</p>}
      </div>
    </main>
  )
}
