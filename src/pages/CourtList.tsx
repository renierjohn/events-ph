import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { CourtCard } from '../components/CourtCard.tsx'
import { haversine, useCourts } from '../data/courts.ts'
import { searchCourts, suggestSubqueries, withCorrectedText, type CourtSort } from '../data/courtQuery.ts'
import { manilaClock } from '../data/hours.ts'
import { cityPath, groupCities } from '../data/cities.ts'
import { Icon } from '../components/Icon.tsx'
import type { Coordinates } from '../types/court.ts'
import { LIST_TITLE } from '../data/seo.ts'
import { suggestCorrection, useMisspellings } from '../data/misspell.ts'

// eslint-disable-next-line react/only-export-components
export const PAGE_SIZE = 40

const DEFAULT_SORT = 'popular'
const NEARBY_KM = 5

type Nearby = null | { status: 'locating' } | { status: 'error'; message: string } | { status: 'ready'; coordinates: Coordinates }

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
  const [nearby, setNearby] = useState<Nearby>(null)
  // Mobile only: filters start collapsed behind a toggle (CSS shows them on wider screens regardless).
  const [filtersOpen, setFiltersOpen] = useState(false)
  const nearbyRequest = useRef(0)
  useEffect(() => () => { nearbyRequest.current++ }, [])
  const origin = nearby?.status === 'ready' ? nearby.coordinates : null
  const listKey = origin ? `${filterKey}|near:${origin.lat},${origin.lng}` : filterKey
  const limit = pagination.key === listKey ? pagination.limit : PAGE_SIZE
  useEffect(() => { document.title = LIST_TITLE }, [])
  const cityPages = useMemo(() => groupCities(courts ?? []), [courts])
  const cities = useMemo(() => [...new Set((courts ?? []).map(c => c.city).filter(Boolean))].sort(), [courts])
  // Fan-out search: the query's intents (open now, best, near me…) run as separate passes over the index.
  const search = useMemo(() => searchCourts(courts ?? [], { q, city, now: manilaClock(), sort: params.has('sort') ? (sort as CourtSort) : null }), [courts, q, city, sort, params])
  const shown = useMemo(() => {
    const { results } = search
    if (origin) {
      return results
        .map(court => ({ court, km: haversine(origin, court.coordinates) }))
        .filter(x => x.km <= NEARBY_KM)
        .sort((a, b) => a.km - b.km)
    }
    return results.map(court => ({ court, km: undefined as number | undefined }))
  }, [search, origin])
  const { query, relaxed } = search
  // "Did you mean": only offered when the corrected search finds more courts than what was typed.
  const correction = useMemo(() => {
    if (!courts || !q.trim() || origin) return null
    // Correct only the place/name words; intent phrases ("open now") are not misspellings.
    const fixed = query.text && suggestCorrection(query.text, courts, misspellings)
    if (!fixed) return null
    const suggestion = withCorrectedText(q, query, fixed)
    const count = searchCourts(courts, { q: suggestion, city, now: manilaClock() }).results.length
    return count > shown.length ? { text: suggestion, count } : null
  }, [courts, q, city, misspellings, shown.length, origin, query])
  // Sub-query ideas for the typed search ("cebu open now · 12"), so people find out what the search understands.
  const tryQueries = useMemo(() => (courts && q.trim() && !origin ? suggestSubqueries(courts, q, manilaClock()) : []), [courts, q, origin])
  const activeFilters = [q, city, sort !== DEFAULT_SORT, origin].filter(Boolean).length
  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    if (value && !(key === 'sort' && value === DEFAULT_SORT)) next.set(key, value); else next.delete(key)
    setParams(next, { replace: true })
    setPagination({ key: next.toString(), limit: PAGE_SIZE })
  }
  const clear = () => { nearbyRequest.current++; setNearby(null); setParams({}, { replace: true }); setPagination({ key: '', limit: PAGE_SIZE }) }
  const toggleNearby = () => {
    const id = ++nearbyRequest.current
    if (nearby) { setNearby(null); return }
    if (!navigator.geolocation) {
      setNearby({ status: 'error', message: 'Your browser doesn’t support location access.' })
      return
    }
    setNearby({ status: 'locating' })
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => { if (nearbyRequest.current === id) setNearby({ status: 'ready', coordinates: { lat: coords.latitude, lng: coords.longitude } }) },
      ({ code }) => {
        if (nearbyRequest.current !== id) return
        setNearby({ status: 'error', message: code === 1
          ? 'Location access was denied. Allow location access in your browser settings, then try again.'
          : code === 3 ? 'Finding your location timed out. Please try again.'
          : 'Your location is unavailable right now. Check that location services are enabled, then try again.' })
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    )
  }
  return (
    <main className="wrap directory">
      <nav className="crumbs" aria-label="Breadcrumb"><Link to="/">Home</Link><span aria-hidden="true">/</span><span aria-current="page">Court directory</span></nav>
      <div className="directory-heading"><div><p className="eyebrow">FIND YOUR PLACE TO PLAY</p><h1>Pickleball Courts in the Philippines</h1><p className="lead">Your next great game is closer than you think. Explore courts by name or city.</p></div><span className="directory-badge" aria-hidden="true">LET’S<br />PLAY ↗</span></div>
      <div className="filters">
        <button type="button" className="btn btn-outline filters-toggle" aria-expanded={filtersOpen} aria-controls="court-filters" onClick={() => setFiltersOpen(o => !o)}>
          <span>Filters{activeFilters > 0 && <span className="filters-count"> ({activeFilters})</span>}</span><span className="filters-chevron" aria-hidden="true">▾</span>
        </button>
        <div className="filters-fields" id="court-filters" data-open={filtersOpen || undefined}>
          <label className="filter-field filter-search"><span>Search courts</span><input type="search" placeholder="Court name, city, or province" value={q} onChange={e => update('q', e.target.value)} /></label>
          <label className="filter-field"><span id="city-filter-label">City</span><select aria-labelledby="city-filter-label" value={city} onChange={e => update('city', e.target.value)}><option value="">All cities</option>{city && !cities.includes(city) && <option value={city}>{city}</option>}{cities.map(c => <option key={c}>{c}</option>)}</select></label>
          <label className="filter-field"><span id="sort-filter-label">Sort by</span><select aria-labelledby="sort-filter-label" value={sort} onChange={e => update('sort', e.target.value)}><option value="popular">Most reviewed</option><option value="rating">Highest rated</option><option value="name">Name: A–Z</option><option value="name-desc">Name: Z–A</option></select></label>
          {(q || city || sort !== DEFAULT_SORT || origin) && shown.length > 0 && <button type="button" className="btn btn-outline filter-clear" onClick={clear}>Clear filters</button>}
        </div>
        <button type="button" className={`btn ${origin ? 'btn-primary' : 'btn-outline'} filter-nearby`} aria-pressed={!!nearby && nearby.status !== 'error'} onClick={toggleNearby} disabled={nearby?.status === 'locating'}><Icon name="pin" />{nearby?.status === 'locating' ? 'Locating…' : 'Nearby Place'}</button>
      </div>
      {nearby?.status === 'error' && <p className="nearby-error" role="alert">{nearby.message}</p>}
      {error && <div className="empty-state" role="alert"><h2>We couldn’t load the courts</h2><p>Please check your connection and try again.</p><button className="btn" onClick={() => window.location.reload()}>Try again</button></div>}
      {!courts && !error && <p className="loading-state" role="status">Finding your next court…</p>}
      {courts && <div className="results-bar"><p className="muted small" role="status" aria-live="polite" aria-atomic="true">{shown.length > limit ? `Showing ${limit} of ${shown.length} courts` : `${shown.length} court${shown.length === 1 ? '' : 's'}`}</p><span className="small muted">{origin ? `Within ${NEARBY_KM} km · nearest first` : 'Discover. Plan. Play.'}</span></div>}
      {courts && q && query.labels.length > 0 && <p className="muted small search-intents" role="status">Searching for: {query.labels.filter(l => !relaxed.includes(l)).join(' · ')}{relaxed.length > 0 && <> · <span>No matches for {relaxed.join(', ').toLowerCase()}, so showing all matching courts</span></>}</p>}

      {tryQueries.length > 0 && <div className="search-try" role="group" aria-label="Refine your search"><span className="muted small">Try:</span>{tryQueries.map(t => <button key={t.q} type="button" className="chip search-try-btn" title={t.label} onClick={() => update('q', t.q)}>{t.q} <span aria-hidden="true">·</span> {t.count}</button>)}</div>}

      {courts && query.near && !nearby && <p className="did-you-mean" role="status">Looking for courts near you? <button type="button" onClick={toggleNearby}>Use my location</button></p>}

      {correction && <p className="did-you-mean" role="status">Did you mean <button type="button" onClick={() => update('q', correction.text)}>{correction.text}</button>? <span className="muted">{correction.count} court{correction.count === 1 ? '' : 's'}</span></p>}
      {courts && !shown.length && <div className="empty-state"><span className="empty-symbol" aria-hidden="true">⌕</span><h2>No courts found</h2><p>{origin ? `No courts within ${NEARBY_KM} km match. Clear your filters to explore all courts.` : 'Try another name or city, or clear your filters to explore all courts.'}</p><button type="button" className="btn btn-primary" onClick={clear}>Clear filters</button></div>}
      {!q && !city && !origin && cityPages.length > 0 && <nav className="search-try city-links" aria-label="Browse by city"><span className="muted small">Browse by city:</span>{cityPages.slice(0, 16).map(c => <Link key={c.slug} className="chip search-try-btn" to={cityPath(c.slug)}>{c.name} · {c.courts.length}</Link>)}</nav>}
      <div className="grid" aria-label="Court results">{shown.slice(0, limit).map(({ court, km }) => <CourtCard key={court.slug} court={court} km={km} />)}</div>
      {shown.length > limit && <div className="load-more"><button type="button" className="btn btn-outline btn-lg" onClick={() => setPagination({ key: listKey, limit: limit + PAGE_SIZE })}>Load More</button><span className="muted small">{Math.min(PAGE_SIZE, shown.length - limit)} more</span></div>}
    </main>
  )
}
