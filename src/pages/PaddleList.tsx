import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { paddleImageSrc, paddleSourceUrl, usePaddles } from '../data/paddles.ts'
import { FACETS, facetCounts, indexPaddles, matches, type FacetKey, type IndexedPaddle } from '../data/paddleFacets.ts'
import { filterPaddles, PADDLES_DEFAULT_IMAGE, paddleShareMeta, parseSelection, parseSort, SORTS } from '../data/paddleShare.ts'
import { SITE_NAME, SITE_URL } from '../data/seo.ts'
import { suggestFrom, useMisspellings } from '../data/misspell.ts'
import { ShareBar } from '../components/ShareBar.tsx'
import { ImageZoom } from '../components/ImageZoom.tsx'
import '../components/PaddleList.css'

const PAGE_SIZE = 24
const php = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 0 })
const CARD_FACETS: FacetKey[] = ['thickness', 'shape', 'weight', 'feel']

const COLLAPSED = 6
const DEFAULT_TITLE = `Pickleball Paddles: Compare Prices & Specs | ${SITE_NAME}`
const abs = (path: string) => (path.startsWith('http') ? path : SITE_URL + path)

/** Updates a head tag's content, creating it when the prebuilt page didn't ship one. */
function setHeadMeta(attr: 'name' | 'property', key: string, content: string) {
  let tag = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`)
  if (!tag) {
    tag = document.createElement('meta')
    tag.setAttribute(attr, key)
    document.head.appendChild(tag)
  }
  tag.setAttribute('content', content)
}

function FacetGroup({ label, values, selected, onToggle }: { label: string; values: { value: string; count: number }[]; selected: string[]; onToggle: (value: string) => void }) {
  const [expanded, setExpanded] = useState(false)
  // Collapsed by default; a group with active filters (e.g. from a shared link) starts open.
  const [open, setOpen] = useState(selected.length > 0)
  const hidden = values.length - COLLAPSED
  // Selected values always stay visible, even when the list is collapsed.
  const shown = expanded || hidden <= 1 ? values : values.filter((v, i) => i < COLLAPSED || selected.includes(v.value))
  return (
    <details className="paddle-facet" open={open} onToggle={e => setOpen(e.currentTarget.open)}>
      <summary><span>{label}</span>{selected.length > 0 && <span className="paddle-facet-selected">{selected.length}</span>}<span className="paddle-facet-chevron" aria-hidden="true" /></summary>
      <fieldset>
        <legend className="visually-hidden">{label}</legend>
        {shown.map(({ value, count }) => {
          const checked = selected.includes(value)
          const empty = !count && !checked
          return <label key={value} className={`paddle-facet-option${checked ? ' checked' : ''}${empty ? ' empty' : ''}`}>
            <input type="checkbox" checked={checked} disabled={empty} onChange={() => onToggle(value)} />
            <span className="paddle-facet-box" aria-hidden="true" />
            <span className="paddle-facet-label">{value}</span>
            <span className="paddle-facet-count">{count}</span>
          </label>
        })}
        {hidden > 1 && <button type="button" className="paddle-facet-more" aria-expanded={expanded} onClick={() => setExpanded(e => !e)}>{expanded ? 'Show less' : `Show ${hidden} more`}</button>}
      </fieldset>
    </details>
  )
}

function PaddleResult({ entry }: { entry: IndexedPaddle }) {
  const { paddle, facets } = entry
  const [failed, setFailed] = useState(false)
  const [zoomed, setZoomed] = useState(false)
  const src = paddleImageSrc(paddle)
  const source = paddleSourceUrl(paddle.sourceUrl)
  const chips = CARD_FACETS.flatMap(key => facets[key]).slice(0, 6)
  return (
    <article className="paddle-result">
      <div className="paddle-result-visual">{src && !failed
        ? <button type="button" className="paddle-zoom-trigger" aria-haspopup="dialog" aria-label={`Zoom image: ${paddle.brand} ${paddle.model}`} onClick={() => setZoomed(true)}>
            <img src={src} alt={paddle.model} width={240} height={200} loading="lazy" onError={() => setFailed(true)} />
            <span className="paddle-zoom-hint" aria-hidden="true">⤢ Zoom</span>
          </button>
        : <span aria-hidden="true">🏓</span>}</div>
      {zoomed && src && <ImageZoom src={src} alt={paddle.model} caption={`${paddle.brand} · ${paddle.model}`} onClose={() => setZoomed(false)} />}
      <div className="paddle-result-body">
        <p className="paddle-result-brand">{paddle.brand}</p>
        <h2>{paddle.model}</h2>
        <p className="paddle-price">{php.format(paddle.pricePhp)} <span>est.</span></p>
        {chips.length > 0 && <ul className="paddle-result-chips" aria-label="Paddle features">{chips.map(chip => <li key={chip} className="chip">{chip}</li>)}</ul>}
        {paddle.specs && <p className="paddle-result-specs">{paddle.specs}</p>}
        {source ? <a className="paddle-source" href={source} target="_blank" rel="noopener noreferrer" aria-label={`Visit ${paddle.brand} (opens in a new tab)`}>Visit {paddle.brand} <span aria-hidden="true">↗</span></a> : <span className="paddle-source-unavailable">Source unavailable</span>}
      </div>
    </article>
  )
}

export default function PaddleList() {
  const { paddles, error, retry } = usePaddles()
  const misspellings = useMisspellings()
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const sort = parseSort(params)
  const selection = useMemo(() => parseSelection(params), [params])
  const [limit, setLimit] = useState({ key: '', count: PAGE_SIZE })
  const [filtersOpen, setFiltersOpen] = useState(false)

  const entries = useMemo(() => indexPaddles(paddles ?? []), [paddles])
  const counts = useMemo(() => facetCounts(entries, q, selection), [entries, q, selection])
  const results = useMemo(() => filterPaddles(entries, q, selection, sort), [entries, q, selection, sort])

  // Share link + head tags follow the active filters; the worker writes the same tags for crawlers (see worker.ts).
  const share = useMemo(() => {
    const meta = paddles ? paddleShareMeta(results, params) : null
    const url = meta?.query ? `${SITE_URL}/paddles?${meta.query}` : `${SITE_URL}/paddles`
    return {
      url,
      title: meta?.title ?? DEFAULT_TITLE,
      shareTitle: meta ? meta.title.replace(` | ${SITE_NAME}`, '') : 'Compare pickleball paddles in the Philippines',
      description: meta?.description ?? `Compare ${paddles ? `${paddles.length} ` : ''}pickleball paddles sold in the Philippines by brand, core thickness, shape, weight and feel, with estimated prices in PHP.`,
      image: abs(meta?.image ?? PADDLES_DEFAULT_IMAGE),
      imageAlt: meta?.imageAlt ?? DEFAULT_TITLE,
    }
  }, [paddles, results, params])
  useEffect(() => {
    document.title = share.title
    setHeadMeta('name', 'description', share.description)
    setHeadMeta('property', 'og:title', share.title)
    setHeadMeta('property', 'og:description', share.description)
    setHeadMeta('property', 'og:url', share.url)
    setHeadMeta('property', 'og:image', share.image)
    setHeadMeta('property', 'og:image:secure_url', share.image)
    setHeadMeta('property', 'og:image:alt', share.imageAlt)
    setHeadMeta('name', 'twitter:card', 'summary_large_image')
    setHeadMeta('name', 'twitter:title', share.title)
    setHeadMeta('name', 'twitter:description', share.description)
    setHeadMeta('name', 'twitter:image', share.image)
    setHeadMeta('name', 'twitter:image:alt', share.imageAlt)
  }, [share])

  // "Did you mean": only offered when the corrected search finds more paddles than what was typed.
  const texts = useMemo(() => entries.map(e => `${e.paddle.brand} ${e.paddle.model} ${e.text}`), [entries])
  const correction = useMemo(() => {
    if (!q.trim() || !entries.length) return null
    const suggestion = suggestFrom(q, texts, misspellings)
    if (!suggestion) return null
    const count = entries.filter(entry => matches(entry, suggestion, selection)).length
    return count > results.length ? { text: suggestion, count } : null
  }, [entries, texts, q, selection, misspellings, results.length])

  const key = params.toString()
  const shownCount = limit.key === key ? limit.count : PAGE_SIZE
  const active = FACETS.flatMap(({ key: facet, label }) => (selection[facet] ?? []).map(value => ({ facet, label, value })))
  const filtered = !!q || active.length > 0

  const update = (change: (next: URLSearchParams) => void) => {
    const next = new URLSearchParams(params)
    change(next)
    setParams(next, { replace: true })
  }
  const setQuery = (value: string) => update(next => { if (value) next.set('q', value); else next.delete('q') })
  const toggle = (facet: FacetKey, value: string) => update(next => {
    const values = next.getAll(facet)
    next.delete(facet)
    for (const v of values.includes(value) ? values.filter(v => v !== value) : [...values, value]) next.append(facet, v)
  })
  const clear = () => update(next => { next.delete('q'); for (const { key: facet } of FACETS) next.delete(facet) })

  return (
    <main className="wrap directory paddle-directory">
      <nav className="crumbs" aria-label="Breadcrumb"><Link to="/">Home</Link><span aria-hidden="true">/</span><span aria-current="page">Paddles</span></nav>
      <div className="directory-heading"><div><p className="eyebrow">FIND YOUR NEXT PADDLE</p><h1>Pickleball Paddles</h1><p className="lead">Compare {paddles?.length ?? ''} paddles by core thickness, shape, weight and feel. Prices are estimated in PHP.</p></div><span className="directory-badge" aria-hidden="true">PICK<br />YOURS ↗</span></div>

      <div className="filters">
        <label className="filter-field filter-search"><span>Search paddles</span><input type="search" placeholder="Brand, model, or spec (e.g. 16mm carbon)" value={q} onChange={e => setQuery(e.target.value)} /></label>
        <label className="filter-field"><span id="paddle-sort-label">Sort by</span><select aria-labelledby="paddle-sort-label" value={sort} onChange={e => update(next => { if (e.target.value === 'relevance') next.delete('sort'); else next.set('sort', e.target.value) })}>{Object.entries(SORTS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <button type="button" className="btn btn-outline paddle-filter-toggle" aria-expanded={filtersOpen} aria-controls="paddle-facets" onClick={() => setFiltersOpen(open => !open)}>Advanced Search{active.length ? ` (${active.length})` : ''}<span className="paddle-filter-caret" aria-hidden="true" /></button>
      </div>

      {error ? <div className="empty-state" role="alert"><h2>We couldn’t load the paddles</h2><p>Please check your connection and try again.</p><button type="button" className="btn btn-primary" onClick={retry}>Try again</button></div>
        : paddles === null ? <p className="loading-state" role="status">Loading paddles…</p>
        : <div className="paddle-layout">
          <aside id="paddle-facets" className={`paddle-facets${filtersOpen ? ' open' : ''}`} aria-label="Advanced search">
            <div className="paddle-facets-head"><h2>Advanced Search{active.length > 0 && <span className="paddle-facets-badge">{active.length}</span>}</h2>{filtered && <button type="button" className="paddle-clear" onClick={clear}>Clear all</button>}</div>
            {FACETS.map(({ key: facet, label }) => counts[facet].length > 0 && (
              <FacetGroup key={facet} label={label} values={counts[facet]} selected={selection[facet] ?? []} onToggle={value => toggle(facet, value)} />
            ))}
            <p className="paddle-facets-note">Features are read from each brand’s published specs. Paddles without a listed spec don’t appear under that filter.</p>
            <div className="paddle-facets-apply"><button type="button" className="btn btn-primary" onClick={() => setFiltersOpen(false)}>Show {results.length} paddle{results.length === 1 ? '' : 's'}</button></div>
          </aside>
          <section className="paddle-results-col" aria-label="Paddle results">
            <div className="results-bar"><p aria-live="polite" aria-atomic="true">{results.length} paddle{results.length === 1 ? '' : 's'}{filtered ? ' found' : ''}</p><ShareBar className="paddle-results-share" url={share.url} title={share.shareTitle} label={filtered ? 'Share results' : 'Share'} /></div>
            {correction && <p className="did-you-mean" role="status">Did you mean <button type="button" onClick={() => setQuery(correction.text)}>{correction.text}</button>? <span className="muted">{correction.count} paddle{correction.count === 1 ? '' : 's'}</span></p>}
            {active.length > 0 && <ul className="paddle-active" aria-label="Active filters">{active.map(({ facet, label, value }) => <li key={`${facet}-${value}`}><button type="button" onClick={() => toggle(facet, value)} aria-label={`Remove filter ${label}: ${value}`}>{value} <span aria-hidden="true">×</span></button></li>)}</ul>}
            {results.length === 0 ? <div className="empty-state"><span className="empty-symbol" aria-hidden="true">⌕</span><h2>No paddles found</h2><p>Try fewer keywords or remove a filter.</p><button type="button" className="btn btn-primary" onClick={clear}>Clear filters</button></div>
              : <div className="paddle-grid">{results.slice(0, shownCount).map(entry => <PaddleResult key={entry.paddle.id} entry={entry} />)}</div>}
            {results.length > shownCount && <div className="load-more"><button type="button" className="btn btn-outline btn-lg" onClick={() => setLimit({ key, count: shownCount + PAGE_SIZE })}>Load More</button><span className="muted small">Showing {shownCount} of {results.length}</span></div>}
          </section>
        </div>}
    </main>
  )
}
