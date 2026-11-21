import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { CourtCard } from '../components/CourtCard.tsx'
import { filterCourts, useCourts } from '../data/courts.ts'
import { LIST_TITLE } from '../data/seo.ts'

export default function CourtList() {
  const { courts, error } = useCourts()
  const [params] = useSearchParams()
  const [q, setQ] = useState(() => params.get('q') ?? '')
  const [city, setCity] = useState('')
  useEffect(() => {
    document.title = LIST_TITLE
  }, [])
  const cities = useMemo(() => [...new Set((courts ?? []).map((c) => c.city))].sort(), [courts])
  const shown = useMemo(() => filterCourts(courts ?? [], q, city), [courts, q, city])

  return (
    <main className="wrap">
      <h1>Pickleball Courts in the Philippines</h1>
      <div className="filters">
        <input
          type="search"
          placeholder="Search courts"
          aria-label="Search courts"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select aria-label="City" value={city} onChange={(e) => setCity(e.target.value)}>
          <option value="">All cities</option>
          {cities.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>
      {error && <p className="muted">Couldn't load courts. Please try again.</p>}
      {!courts && !error && <p className="muted">Loading…</p>}
      {courts && (
        <p className="muted small">
          {shown.length} court{shown.length === 1 ? '' : 's'}
        </p>
      )}
      <div className="grid">
        {shown.map((c) => (
          <CourtCard key={c.slug} court={c} />
        ))}
      </div>
    </main>
  )
}
