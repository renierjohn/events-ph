import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { paddleImageSrc, paddleSourceUrl, usePaddles } from '../data/paddles.ts'
import { FACETS, facetCounts, indexPaddles, matches, type FacetKey, type IndexedPaddle } from '../data/paddleFacets.ts'
import { filterPaddles, PADDLES_DEFAULT_IMAGE, paddleShareMeta, parseSelection, parseSort, SORTS, DEFAULT_SORT } from '../data/paddleShare.ts'
import { SITE_NAME, SITE_URL } from '../data/seo.ts'
import { suggestFrom, useMisspellings } from '../data/misspell.ts'
import { ShareBar } from '../components/ShareBar.tsx'
import { ImageZoom } from '../components/ImageZoom.tsx'
import { PaddleCompare } from '../components/PaddleCompare.tsx'
import { COMPARE_COLORS, COMPARE_MAX, COMPARE_MIN, COMPARE_PARAM, comparePaddles, compareShareMeta, parseCompare, paddleName } from '../data/paddleCompare.ts'
import type { Paddle } from '../types/paddle.ts'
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

type Selectable = { selected: boolean; disabled: boolean; onToggle: () => void }

function PaddleResult({ entry, select }: { entry: IndexedPaddle; select?: Selectable }) {
  const { paddle, facets } = entry
  const [failed, setFailed] = useState(false)
  const [zoomed, setZoomed] = useState(false)
  const src = paddleImageSrc(paddle)
  const source = paddleSourceUrl(paddle.sourceUrl)
  const chips = CARD_FACETS.flatMap(key => facets[key]).slice(0, 6)
  return (
    <article className={`paddle-result${select ? ' selectable' : ''}${select?.selected ? ' selected' : ''}`}>
      {select && <button type="button" className="paddle-select" aria-pressed={select.selected} disabled={select.disabled} onClick={select.onToggle} aria-label={`${select.selected ? 'Remove' : 'Add'} ${paddle.brand} ${paddle.model} ${select.selected ? 'from' : 'to'} comparison`}>
        <span className="paddle-select-box" aria-hidden="true" />{select.selected ? 'Selected' : select.disabled ? `Max ${COMPARE_MAX} paddles` : 'Select to compare'}
      </button>}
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
  // Compare: pick 2–3 paddles in selection mode, Confirm writes ?compare=a,b,c and shows the result above the grid.
  const [selecting, setSelecting] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  const scrollToCompare = useRef(false)
  // Mobile: once the filter row scrolls under the header, the Compare button pins just below it.
  const actionsRef = useRef<HTMLDivElement>(null)
  const [compareStuck, setCompareStuck] = useState(false)
  const compareIds = useMemo(() => parseCompare(params), [params])
  const comparison = useMemo(() => (paddles && compareIds.length ? comparePaddles(paddles, compareIds) : null), [paddles, compareIds])

  const entries = useMemo(() => indexPaddles(paddles ?? []), [paddles])
  const counts = useMemo(() => facetCounts(entries, q, selection), [entries, q, selection])
  const results = useMemo(() => filterPaddles(entries, q, selection, sort), [entries, q, selection, sort])

  useEffect(() => {
    const mobile = window.matchMedia?.('(max-width: 860px)')
    let frame = 0
    const check = () => {
      frame = 0
      const el = actionsRef.current
      if (!el || !mobile?.matches) { setCompareStuck(false); return }
      const topbar = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--topbar-h')) || 0
      setCompareStuck(el.getBoundingClientRect().top < topbar)
    }
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(check) }
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); cancelAnimationFrame(frame) }
  }, [])

  // Mobile bottom sheet: keep the page behind it from scrolling; Escape closes it.
  useEffect(() => {
    if (!filtersOpen || !window.matchMedia?.('(max-width: 860px)').matches) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setFiltersOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey) }
  }, [filtersOpen])

  // Share link + head tags follow the active filters (or the comparison); the worker writes the same tags for crawlers (see worker.ts).
  const compareShare = useMemo(() => {
    if (!comparison) return null
    const meta = compareShareMeta(comparison, SITE_NAME)
    return { url: `${SITE_URL}/paddles?${meta.query}`, title: meta.title, shareTitle: meta.shareTitle, description: meta.description, image: abs(meta.image), imageAlt: meta.imageAlt }
  }, [comparison])
  const share = useMemo(() => {
    if (compareShare) return compareShare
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
  }, [paddles, results, params, compareShare])
  useEffect(() => {
    document.title = share.title
    setHeadMeta('name', 'description', share.description)
    setHeadMeta('property', 'og:title', share.title)
    setHeadMeta('property', 'og:description', share.description)
    setHeadMeta('property', 'og:url', share.url)
    setHeadMeta('property', 'og:image', share.image)
    setHeadMeta('property', 'og:image:secure_url', share.image)
    setHeadMeta('property', 'og:image:alt', share.imageAlt)
    if (compareShare) {
      setHeadMeta('property', 'og:image:type', 'image/png')
      setHeadMeta('property', 'og:image:width', '1200')
      setHeadMeta('property', 'og:image:height', '630')
    }
    setHeadMeta('name', 'twitter:card', 'summary_large_image')
    setHeadMeta('name', 'twitter:title', share.title)
    setHeadMeta('name', 'twitter:description', share.description)
    setHeadMeta('name', 'twitter:image', share.image)
    setHeadMeta('name', 'twitter:image:alt', share.imageAlt)
  }, [share, compareShare])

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

  const byId = useMemo(() => new Map((paddles ?? []).map(p => [p.id, p])), [paddles])
  const pickedPaddles = picked.map(id => byId.get(id)).filter((p): p is Paddle => !!p)
  const startCompare = () => {
    if (selecting) { setSelecting(false); return }
    setPicked(comparison ? comparison.items.map(p => p.id) : [])
    setSelecting(true)
  }
  const togglePick = (id: string) => setPicked(list => (list.includes(id) ? list.filter(x => x !== id) : list.length >= COMPARE_MAX ? list : [...list, id]))
  const confirmCompare = () => {
    if (pickedPaddles.length < COMPARE_MIN) return
    update(next => next.set(COMPARE_PARAM, pickedPaddles.map(p => p.id).join(',')))
    setSelecting(false)
    scrollToCompare.current = true
  }
  const closeCompare = () => update(next => next.delete(COMPARE_PARAM))

  return (
    <main className={`wrap directory paddle-directory${selecting ? ' selecting' : ''}`}>
      <nav className="crumbs" aria-label="Breadcrumb"><Link to="/">Home</Link><span aria-hidden="true">/</span><span aria-current="page">Paddles</span></nav>
      <div className="directory-heading"><div><p className="eyebrow">FIND YOUR NEXT PADDLE</p><h1>Pickleball Paddles</h1><p className="lead">Compare {paddles?.length ?? ''} paddles by core thickness, shape, weight and feel. Prices are estimated in PHP.</p></div><span className="directory-badge" aria-hidden="true">PICK<br />YOURS ↗</span></div>

      <div className="filters">
        <label className="filter-field filter-search"><span>Search paddles</span><input type="search" placeholder="Brand, model, or spec (e.g. 16mm carbon)" value={q} onChange={e => setQuery(e.target.value)} /></label>
        <label className="filter-field"><span id="paddle-sort-label">Sort by</span><select aria-labelledby="paddle-sort-label" value={sort} onChange={e => update(next => { if (e.target.value === DEFAULT_SORT) next.delete('sort'); else next.set('sort', e.target.value) })}>{Object.entries(SORTS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <div className="paddle-filter-actions" ref={actionsRef}>
        <button type="button" className={`btn btn-outline paddle-compare-toggle${compareStuck ? ' stuck' : ''}`} aria-pressed={selecting} disabled={!paddles?.length} onClick={startCompare}>{selecting ? 'Cancel compare' : 'Compare'}</button>
        <button type="button" className="btn btn-outline paddle-filter-toggle" aria-expanded={filtersOpen} aria-controls="paddle-facets" onClick={() => setFiltersOpen(open => !open)}>Advanced Search{active.length ? ` (${active.length})` : ''}<span className="paddle-filter-caret" aria-hidden="true" /></button>
        </div>
      </div>

      {error ? <div className="empty-state" role="alert"><h2>We couldn’t load the paddles</h2><p>Please check your connection and try again.</p><button type="button" className="btn btn-primary" onClick={retry}>Try again</button></div>
        : paddles === null ? <p className="loading-state" role="status">Loading paddles…</p>
        : <div className="paddle-layout">
          {filtersOpen && <button type="button" className="paddle-facets-backdrop" aria-label="Close advanced search" onClick={() => setFiltersOpen(false)} />}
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
            {comparison && !selecting && <div ref={el => { if (el && scrollToCompare.current) { scrollToCompare.current = false; el.scrollIntoView?.({ behavior: 'smooth', block: 'start' }) } }}><PaddleCompare result={comparison} shareUrl={share.url} shareTitle={share.shareTitle} onEdit={startCompare} onClose={closeCompare} /></div>}
            {selecting && <p className="did-you-mean" role="status">Select {COMPARE_MIN}–{COMPARE_MAX} paddles to compare, then press <strong>Confirm</strong>. Your picks stay selected while you search and filter.</p>}
            {correction && <p className="did-you-mean" role="status">Did you mean <button type="button" onClick={() => setQuery(correction.text)}>{correction.text}</button>? <span className="muted">{correction.count} paddle{correction.count === 1 ? '' : 's'}</span></p>}
            {active.length > 0 && <ul className="paddle-active" aria-label="Active filters">{active.map(({ facet, label, value }) => <li key={`${facet}-${value}`}><button type="button" onClick={() => toggle(facet, value)} aria-label={`Remove filter ${label}: ${value}`}>{value} <span aria-hidden="true">×</span></button></li>)}</ul>}
            {results.length === 0 ? <div className="empty-state"><span className="empty-symbol" aria-hidden="true">⌕</span><h2>No paddles found</h2><p>Try fewer keywords or remove a filter.</p><button type="button" className="btn btn-primary" onClick={clear}>Clear filters</button></div>
              : <div className="paddle-grid">{results.slice(0, shownCount).map(entry => <PaddleResult key={entry.paddle.id} entry={entry} select={selecting ? { selected: picked.includes(entry.paddle.id), disabled: !picked.includes(entry.paddle.id) && picked.length >= COMPARE_MAX, onToggle: () => togglePick(entry.paddle.id) } : undefined} />)}</div>}
            {selecting && <div className="compare-tray" role="region" aria-label="Paddles to compare">
              <p className="compare-tray-count">{pickedPaddles.length} of {COMPARE_MAX} selected<span>{pickedPaddles.length < COMPARE_MIN ? `Pick at least ${COMPARE_MIN - pickedPaddles.length} more` : 'Ready to compare'}</span></p>
              {pickedPaddles.length > 0 && <ul className="compare-tray-picks">{pickedPaddles.map((p, i) => <li key={p.id}><button type="button" onClick={() => togglePick(p.id)} aria-label={`Remove ${paddleName(p)} from comparison`}><span>{paddleName(p)}</span><i style={{ background: COMPARE_COLORS[i] }} aria-hidden="true" /><span aria-hidden="true">×</span></button></li>)}</ul>}
              <div className="compare-tray-actions">
                <button type="button" className="btn" onClick={() => setSelecting(false)}>Cancel</button>
                <button type="button" className="btn btn-primary" disabled={pickedPaddles.length < COMPARE_MIN} onClick={confirmCompare}>Confirm ({pickedPaddles.length})</button>
              </div>
            </div>}
            {results.length > shownCount && <div className="load-more"><button type="button" className="btn btn-outline btn-lg" onClick={() => setLimit({ key, count: shownCount + PAGE_SIZE })}>Load More</button><span className="muted small">Showing {shownCount} of {results.length}</span></div>}
          </section>
        </div>}
    </main>
  )
}
