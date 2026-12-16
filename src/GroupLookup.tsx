import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'

interface Group { name: string; description: string }
interface Result { user: { name: string; account: string }; groups: Group[] }

export function GroupLookup({ request }: { request?: { userId: string; n: number } }) {
  const [employeeId, setEmployeeId] = useState(request?.userId ?? '')
  const [nested, setNested] = useState(false)
  const [filter, setFilter] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<Result | null>(null)

  const run = useCallback(async (id: string, includeNested: boolean) => {
    setLoading(true)
    setError('')
    setResult(null)
    setFilter('')
    try {
      const response = await fetch(`/api/ad-groups?employeeId=${encodeURIComponent(id)}&nested=${includeNested ? 1 : 0}`)
      const body = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(body.error || 'Lookup failed.')
      if (!body.found) throw new Error(`No user found with ID ${id}.`)
      setResult(body)
    } catch (caught) {
      setError(caught instanceof TypeError
        ? 'Could not reach the app server. Run the app with "npm run dev" (or "npm run preview").'
        : caught instanceof Error ? caught.message : 'Lookup failed.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    // Starting a lookup requested from the Team page is a genuine external sync.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (request?.userId) void run(request.userId, false)
  }, [request, run])

  function lookup(event: FormEvent) {
    event.preventDefault()
    if (employeeId.trim()) void run(employeeId.trim(), nested)
  }

  const needle = filter.trim().toLowerCase()
  const groups = result?.groups.filter(group => !needle || `${group.name} ${group.description}`.toLowerCase().includes(needle)) ?? []

  return (
    <main className="fill-page group-lookup">
      <h1 className="sr-only">AD group lookup</h1>
      <form className="quick-add-form" aria-label="Look up AD groups" onSubmit={lookup}>
        <input aria-label="User ID" placeholder="User ID" value={employeeId} maxLength={32} autoComplete="off" required onChange={event => setEmployeeId(event.target.value)} />
        <label className="nested-option"><input type="checkbox" checked={nested} onChange={event => setNested(event.target.checked)} />Include nested groups</label>
        <button type="submit" className="primary-button" disabled={loading}>{loading ? 'Looking up...' : 'Look up'}</button>
      </form>
      {error && <div className="error-banner" role="alert"><span>{error}</span></div>}
      {result && <section className="group-results fill-results" aria-label="Group results">
        <div className="group-summary"><strong>{result.user.name || result.user.account}</strong><span>{result.user.account} · {result.groups.length} {result.groups.length === 1 ? 'group' : 'groups'}</span></div>
        <input className="search-input group-filter" aria-label="Search groups" placeholder="Search groups or descriptions..." value={filter} onChange={event => setFilter(event.target.value)} />
        <div className="group-table-scroll fill-scroll">
          <table className="group-table">
            <thead><tr><th>Group</th><th>Description</th></tr></thead>
            <tbody>{groups.map(group => <tr key={group.name}><td>{group.name}</td><td>{group.description || '—'}</td></tr>)}</tbody>
          </table>
          {groups.length === 0 && <p className="no-results">No groups match.</p>}
        </div>
      </section>}
    </main>
  )
}
