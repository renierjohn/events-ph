import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { CourtCard } from '../components/CourtCard.tsx'
import { filterCourts, useCourts } from '../data/courts.ts'
import { LIST_TITLE } from '../data/seo.ts'
import { suggestCorrection, useMisspellings } from '../data/misspell.ts'

// eslint-disable-next-line react/only-export-components
export const PAGE_SIZE = 40

const DEFAULT_SORT = 'popular'

export default function CourtList() {
  const { courts, error } = useCourts()
  const misspellings = useMisspellings()
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const city = params.get('city') ?? ''
  // Default: most-reviewed first, then highest rated. Kept out of the URL so /courts stays the canonical link.
  const sort = params.get('sort') ?? DEFAULT_SORT
  const filterKey = params.toString()
  const [pagination, setPagination] = useState({ key: filterKey, limit: PAGE_SIZE })
  const limit = pagination.key === filterKey ? pagination.limit : PAGE_SIZE
  useEffect(() => { document.title = LIST_TITLE }, [])
  const cities = useMemo(() => [...new Set((courts ?? []).map(c => c.city).filter(Boolean))].sort(), [courts])
  const shown = useMemo(() => {
    const results = filterCourts(courts ?? [], q, city)
    return [...results].sort((a, b) => sort === 'popular'
      ? (b.reviews ?? 0) - (a.reviews ?? 0) || (b.rating ?? -1) - (a.rating ?? -1) || a.name.localeCompare(b.name)
      : sort === 'rating'
      ? (b.rating ?? -1) - (a.rating ?? -1) || (b.reviews ?? 0) - (a.reviews ?? 0)
      : sort === 'name-desc' ? b.name.localeCompare(a.name) : a.name.localeCompare(b.name))
  }, [courts, q, city, sort])
  // "Did you mean": only offered when the corrected search finds more courts than what was typed.
  const correction = useMemo(() => {
    if (!courts || !q.trim()) return null
    const suggestion = suggestCorrection(q, courts, misspellings)
    if (!suggestion) return null
    const count = filterCourts(courts, suggestion, city).length
    return count > shown.length ? { text: suggestion, count } : null
  }, [courts, q, city, misspellings, shown.length])
  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    if (value && !(key === 'sort' && value === DEFAULT_SORT)) next.set(key, value); else next.delete(key)
    setParams(next, { replace: true })
    setPagination({ key: next.toString(), limit: PAGE_SIZE })
  }
  const clear = () => { setParams({}, { replace: true }); setPagination({ key: '', limit: PAGE_SIZE }) }
  return (
    <main className="wrap directory">
      <nav className="crumbs" aria-label="Breadcrumb"><Link to="/">Home</Link><span aria-hidden="true">/</span><span aria-current="page">Court directory</span></nav>
      <div className="directory-heading"><div><p className="eyebrow">FIND YOUR PLACE TO PLAY</p><h1>Pickleball Courts in the Philippines</h1><p className="lead">Your next great game is closer than you think. Explore courts by name or city.</p></div><span className="directory-badge" aria-hidden="true">LET’S<br />PLAY ↗</span></div>
      <div className="filters">
        <label className="filter-field filter-search"><span>Search courts</span><input type="search" placeholder="Court name, city, or province" value={q} onChange={e => update('q', e.target.value)} /></label>
        <label className="filter-field"><span id="city-filter-label">City</span><select aria-labelledby="city-filter-label" value={city} onChange={e => update('city', e.target.value)}><option value="">All cities</option>{city && !cities.includes(city) && <option value={city}>{city}</option>}{cities.map(c => <option key={c}>{c}</option>)}</select></label>
        <label className="filter-field"><span id="sort-filter-label">Sort by</span><select aria-labelledby="sort-filter-label" value={sort} onChange={e => update('sort', e.target.value)}><option value="popular">Most reviewed</option><option value="rating">Highest rated</option><option value="name">Name: A–Z</option><option value="name-desc">Name: Z–A</option></select></label>
        {(q || city || sort !== DEFAULT_SORT) && shown.length > 0 && <button type="button" className="btn btn-outline filter-clear" onClick={clear}>Clear filters</button>}
      </div>
      {error && <div className="empty-state" role="alert"><h2>We couldn’t load the courts</h2><p>Please check your connection and try again.</p><button className="btn" onClick={() => window.location.reload()}>Try again</button></div>}
      {!courts && !error && <p className="loading-state" role="status">Finding your next court…</p>}
      {courts && <div className="results-bar"><p className="muted small" role="status" aria-live="polite" aria-atomic="true">{shown.length > limit ? `Showing ${limit} of ${shown.length} courts` : `${shown.length} court${shown.length === 1 ? '' : 's'}`}</p><span className="small muted">Discover. Plan. Play.</span></div>}
      {correction && <p className="did-you-mean" role="status">Did you mean <button type="button" onClick={() => update('q', correction.text)}>{correction.text}</button>? <span className="muted">{correction.count} court{correction.count === 1 ? '' : 's'}</span></p>}
      {courts && !shown.length && <div className="empty-state"><span className="empty-symbol" aria-hidden="true">⌕</span><h2>No courts found</h2><p>Try another name or city, or clear your filters to explore all courts.</p><button type="button" className="btn btn-primary" onClick={clear}>Clear filters</button></div>}
      <div className="grid" aria-label="Court results">{shown.slice(0, limit).map(c => <CourtCard key={c.slug} court={c} />)}</div>
      {shown.length > limit && <div className="load-more"><button type="button" className="btn btn-outline btn-lg" onClick={() => setPagination({ key: filterKey, limit: limit + PAGE_SIZE })}>Load More</button><span className="muted small">{Math.min(PAGE_SIZE, shown.length - limit)} more</span></div>}
    </main>
  )
}
