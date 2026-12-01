import { useEffect, useMemo } from 'react'
import { Link, useSearchParams } from 'react-router'
import { CourtThumb } from '../components/CourtThumb.tsx'
import { searchCourts, suggestSubqueries } from '../data/courtQuery.ts'
import { useCourts } from '../data/courts.ts'
import { useFireLab } from '../data/firelab.ts'
import { manilaClock } from '../data/hours.ts'
import { fold } from '../data/misspell.ts'
import { usePageMeta } from '../data/pageMeta.ts'
import { paddleListHref, paddleTitle, searchPaddles } from '../data/paddleQuery.ts'
import { paddleImageSrc, usePaddles } from '../data/paddles.ts'
import { SITE_NAME, SITE_URL } from '../data/seo.ts'

const COURT_LIMIT = 12
const PADDLE_LIMIT = 8
const php = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 0 })
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

type Row = { key: string; href: string; title: string; description: string; image: string | null; placeholder?: string; contain?: boolean }

/** One search result, the same for courts, paddles and guides: image on the left, linked title and description on the right. */
function ResultRow({ row }: { row: Row }) {
  return (
    <li className="search-row">
      <Link to={row.href} className="search-row-media" tabIndex={-1} aria-hidden="true">
        {row.placeholder ? <span className="search-row-img search-row-placeholder">{row.placeholder}</span> : <CourtThumb className={`search-row-img${row.contain ? ' search-row-contain' : ''}`} src={row.image} width={160} height={120} />}
      </Link>
      <div className="search-row-body">
        <h3 className="search-row-title"><Link to={row.href}>{row.title}</Link></h3>
        <p className="search-row-desc">{row.description}</p>
      </div>
    </li>
  )
}

function ResultSection({ id, title, rows, total, more }: { id: string; title: string; rows: Row[]; total: number; more?: { href: string; label: string } }) {
  return (
    <section className="search-section" aria-labelledby={id}>
      <div className="search-section-head"><h2 id={id}>{title} <span className="muted">({total})</span></h2>{more && <Link to={more.href}>{more.label} ↗</Link>}</div>
      <ul className="search-rows" aria-label={`${title} results`}>{rows.map(row => <ResultRow key={row.key} row={row} />)}</ul>
    </section>
  )
}

const stars = (rating: number | null, reviews: number | null) => (rating == null ? null : `★ ${rating.toFixed(1)}${reviews != null ? ` (${reviews.toLocaleString()} reviews)` : ''}`)

/** Global search results (/search?q=…): courts, paddles and FireLab guides in one page, each linking to its full list. */
export default function SearchResults() {
  const [params] = useSearchParams()
  const q = (params.get('q') ?? '').trim()
  usePageMeta(q ? `Search: ${q} | ${SITE_NAME}` : `Search | ${SITE_NAME}`, 'Search pickleball courts, paddles and guides in the Philippines.', `${SITE_URL}/search`)
  useNoIndex()

  const { courts, error: courtsError } = useCourts()
  const { paddles, error: paddlesError } = usePaddles()
  const { articles } = useFireLab()

  // Fan-out across content types: "popular paddles" is a paddle search, "courts in cebu" a court search, "cebu" both.
  const paddleSearch = useMemo(() => (paddles && q ? searchPaddles(paddles, q) : null), [paddles, q])
  const paddlesOnly = paddleSearch?.query.scope === 'paddles'
  const courtSearch = useMemo(() => (courts && q && !paddlesOnly ? searchCourts(courts, { q, city: '', now: manilaClock() }) : null), [courts, q, paddlesOnly])
  const tryQueries = useMemo(() => (courts && q && !paddlesOnly ? suggestSubqueries(courts, q, manilaClock()) : []), [courts, q, paddlesOnly])
  const paddleResults = useMemo(() => paddleSearch?.results ?? [], [paddleSearch])
  const guides = useMemo(() => {
    const words = fold(q).split(/\s+/).filter(Boolean)
    if (!articles || !words.length) return []
    return articles.filter(a => { const text = fold(`${a.title} ${a.description} ${a.category}`); return words.every(w => text.includes(w)) })
  }, [articles, q])

  const courtResults = courtSearch?.results ?? []
  const loading = !!q && ((!courts && !courtsError) || (!paddles && !paddlesError))
  const total = courtResults.length + paddleResults.length + guides.length
  const courtsHref = `/courts?q=${encodeURIComponent(q)}`
  // The paddle list takes keywords, facet filters and sort, not intent words: translate the parsed query.
  const paddlesHref = paddleSearch ? paddleListHref(paddleSearch.query) : '/paddles'
  const courtRows: Row[] = courtResults.slice(0, COURT_LIMIT).map(c => ({
    key: c.slug, href: `/courts/${c.slug}`, title: c.name, image: c.thumbnail,
    description: [stars(c.rating, c.reviews), c.address ?? [c.city, c.province].filter(Boolean).join(', ')].filter(Boolean).join(' · '),
  }))
  const paddleRows: Row[] = paddleResults.slice(0, PADDLE_LIMIT).map(p => ({
    key: p.id, href: `/paddles?q=${encodeURIComponent(p.model)}`, title: paddleTitle(p), image: paddleImageSrc(p), contain: true,
    description: [`${php.format(p.pricePhp)} est.`, p.specs].filter(Boolean).join(' · '),
  }))
  const guideRows: Row[] = guides.map(a => ({
    key: a.slug, href: `/firelab/${a.slug}`, title: a.title, image: null, placeholder: '📘',
    description: `${a.category} · ${a.readMinutes} min read · ${a.description}`,
  }))

  return (
    <main className="wrap directory search-page">
      <nav className="crumbs" aria-label="Breadcrumb"><Link to="/">Home</Link><span aria-hidden="true">/</span><span aria-current="page">Search</span></nav>
      <div className="directory-heading"><div><p className="eyebrow">SEARCH</p><h1>{q ? <>Results for “{q}”</> : 'Search'}</h1>
        {q && !loading && <p className="lead" role="status">{total ? `${plural(courtResults.length, 'court')}, ${plural(paddleResults.length, 'paddle')}, ${plural(guides.length, 'guide')}` : 'No results'}</p>}
      </div></div>

      {!q && <p className="muted">Type a court, city or paddle in the search bar above.</p>}
      {loading && <p className="loading-state" role="status">Searching…</p>}

      {q && !loading && courtSearch && courtSearch.query.labels.length > 0 && <p className="muted small search-intents">Searching for: {courtSearch.query.labels.filter(l => !courtSearch.relaxed.includes(l)).join(' · ')}{courtSearch.relaxed.length > 0 && <> · No matches for {courtSearch.relaxed.join(', ').toLowerCase()}, so showing all matching courts</>}</p>}
      {q && !loading && paddlesOnly && paddleSearch.query.labels.length > 0 && <p className="muted small search-intents">Searching paddles for: {paddleSearch.query.labels.join(' · ')}</p>}
      {tryQueries.length > 0 && <div className="search-try" role="group" aria-label="Refine your search"><span className="muted small">Try:</span>{tryQueries.map(t => <Link key={t.q} className="chip search-try-btn" title={t.label} to={`/search?q=${encodeURIComponent(t.q)}`}>{t.q} <span aria-hidden="true">·</span> {t.count}</Link>)}</div>}

      {paddlesOnly && q && !loading && paddleRows.length > 0 && <ResultSection id="search-paddles" title="Paddles" rows={paddleRows} total={paddleResults.length} more={paddleResults.length > PADDLE_LIMIT ? { href: paddlesHref, label: `See all ${paddleResults.length} paddles` } : undefined} />}
      {q && !loading && courtRows.length > 0 && <ResultSection id="search-courts" title="Courts" rows={courtRows} total={courtResults.length} more={courtResults.length > COURT_LIMIT ? { href: courtsHref, label: `See all ${courtResults.length} courts` } : undefined} />}
      {!paddlesOnly && q && !loading && paddleRows.length > 0 && <ResultSection id="search-paddles" title="Paddles" rows={paddleRows} total={paddleResults.length} more={paddleResults.length > PADDLE_LIMIT ? { href: paddlesHref, label: `See all ${paddleResults.length} paddles` } : undefined} />}
      {q && !loading && guideRows.length > 0 && <ResultSection id="search-guides" title="FireLab guides" rows={guideRows} total={guides.length} />}

      {q && !loading && !total && (
        <div className="empty-state"><span className="empty-symbol" aria-hidden="true">⌕</span><h2>Nothing found for “{q}”</h2><p>Try a city, a court name, or a paddle brand.</p>
          <p><Link className="btn btn-outline" to="/courts">Browse all courts</Link> <Link className="btn btn-outline" to="/paddles">Browse all paddles</Link></p></div>
      )}
    </main>
  )
}

/** Search result pages shouldn't be indexed; restores the previous robots tag on leave. */
function useNoIndex() {
  useEffect(() => {
    let tag = document.head.querySelector<HTMLMetaElement>('meta[name="robots"]')
    const previous = tag?.getAttribute('content') ?? null
    if (!tag) { tag = document.createElement('meta'); tag.name = 'robots'; document.head.appendChild(tag) }
    tag.content = 'noindex, follow'
    return () => { if (previous === null) tag.remove(); else tag.setAttribute('content', previous) }
  }, [])
}
