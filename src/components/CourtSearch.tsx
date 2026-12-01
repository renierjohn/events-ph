import { useId, useMemo, useState, type Ref } from 'react'
import { useNavigate } from 'react-router'
import { suggestCourts } from '../data/courts.ts'
import { suggestSubqueries } from '../data/courtQuery.ts'
import { suggestPaddleSearches } from '../data/paddleQuery.ts'
import { manilaClock } from '../data/hours.ts'
import { paddleImageSrc, suggestPaddles } from '../data/paddles.ts'
import type { CourtIndexItem } from '../types/court.ts'
import type { Paddle } from '../types/paddle.ts'
import { Icon } from './Icon.tsx'

type Option = { key: string; group: 'Searches' | 'Courts' | 'Paddles'; name: string; detail: string; image: string | null; href: string }

/** Search box with court suggestions (name + place on the left, photo on the right); with `paddles`, paddle suggestions follow. */
export function CourtSearch({ courts, paddles, onLocate, locationButtonRef }: { courts: CourtIndexItem[] | null; paddles?: Paddle[] | null; onLocate?: () => void; locationButtonRef?: Ref<HTMLButtonElement> }) {
  const navigate = useNavigate()
  const id = useId()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const withPaddles = paddles !== undefined
  const results = useMemo<Option[]>(() => {
    // Sub-query suggestions ("cebu open now · 12 courts") show people what the search understands.
    const searchOptions = suggestSubqueries(courts ?? [], q, manilaClock()).map((s): Option => ({
      key: `search-${s.q}`, group: 'Searches', name: s.q, detail: `${s.label} · ${s.count} court${s.count === 1 ? '' : 's'}`, image: null, href: `/search?q=${encodeURIComponent(s.q)}`,
    }))
    const courtOptions = suggestCourts(courts ?? [], q, withPaddles ? 5 : 6).map((c): Option => ({
      key: `court-${c.slug}`, group: 'Courts', name: c.name, detail: [c.city, c.province].filter(Boolean).join(', '), image: c.thumbnail, href: `/courts/${c.slug}`,
    }))
    const paddleOptions = suggestPaddles(paddles ?? [], q, 3).map((p): Option => ({
      key: `paddle-${p.id}`, group: 'Paddles', name: p.model, detail: p.brand, image: paddleImageSrc(p), href: `/paddles?q=${encodeURIComponent(p.model)}`,
    }))
    // Spec searches ("soft paddles · 45 paddles") show that paddles can be searched by feel, material and size.
    const specOptions: Option[] = suggestPaddleSearches(paddles ?? [], q).map(s => ({
      key: `paddle-search-${s.q}`, group: 'Searches', name: s.q, detail: `${s.label} · ${s.count} paddle${s.count === 1 ? '' : 's'}`, image: null, href: `/search?q=${encodeURIComponent(s.q)}`,
    }))
    const found: Option[] = [...specOptions, ...searchOptions, ...courtOptions, ...paddleOptions]
    const term = q.trim()
    // Nothing matched as you type: still offer one row that opens the full results page for the typed text.
    if (!found.length && term) found.push({ key: 'search-all', group: 'Searches', name: `Search for “${term}”`, detail: 'See all results', image: null, href: `/search?q=${encodeURIComponent(term)}` })
    return found
  }, [courts, paddles, q, withPaddles])
  const shown = open && results.length > 0
  const grouped = withPaddles || results.some((o) => o.group === 'Searches')
  const optId = (i: number) => `${id}-opt-${i}`

  const go = (option: Option) => navigate(option.href)
  // Submitting the typed text lists every matching court, paddle and guide; an empty search browses all courts.
  const searchAll = () => {
    const term = q.trim()
    navigate(term ? `/search?q=${encodeURIComponent(term)}` : '/courts')
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!results.length) return
      setOpen(true)
      // Cycle through -1 (the typed text) and each suggestion.
      const n = results.length + 1
      const step = e.key === 'ArrowDown' ? 1 : -1
      setActive((i) => ((i + 1 + step + n) % n) - 1)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (shown && active >= 0) go(results[active])
      else searchAll()
    } else if (e.key === 'Escape') {
      setOpen(false)
      setActive(-1)
    }
  }

  return (
    <form
      className="search"
      role="search"
      onSubmit={(e) => {
        e.preventDefault()
        searchAll()
      }}
    >
      <svg className="search-icon" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="m20 20-3.5-3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <input
        type="text"
        role="combobox"
        aria-label={withPaddles ? 'Search pickleball courts and paddles' : 'Search pickleball courts'}
        aria-describedby={`${id}-help`}
        aria-expanded={shown}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={shown && active >= 0 ? optId(active) : undefined}
        autoComplete="off"
        placeholder={withPaddles ? 'Search courts, cities or paddles' : 'Search by court name or city'}
        value={q}
        onChange={(e) => {
          setQ(e.target.value)
          setOpen(true)
          setActive(-1)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
      />
      {onLocate && <button ref={locationButtonRef} type="button" className="search-locate" aria-label="Find courts near me" title="Find courts within 5 km of my location" onClick={onLocate}><Icon name="nav" /></button>}
      <button type="submit" className="btn btn-primary search-btn">
        Search
      </button>
      <span id={`${id}-help`} className="sr-only">Type a court or city, optionally with open now, open late or best{withPaddles ? ', or a paddle brand or model' : ''}. Use up and down arrow keys to choose a suggestion, Enter to open it, or Escape to dismiss.</span>
      <span className="sr-only" role="status" aria-live="polite">{shown ? `${results.length} suggestions available` : ''}</span>
      {shown && (
        <ul className={`search-list${grouped ? ' search-list-grouped' : ''}`} role="listbox" aria-label={withPaddles ? 'Search suggestions' : 'Court suggestions'} id={`${id}-list`}>
          {results.map((c, i) => (
            <li
              key={c.key}
              data-group={grouped && (i === 0 || results[i - 1].group !== c.group) ? c.group : undefined}
              id={optId(i)}
              role="option"
              aria-selected={i === active}
              className={`search-opt${i === active ? ' active' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => go(c)}
              onMouseEnter={() => setActive(i)}
            >
              <span className="search-text">
                <span className="search-name">{c.name}</span>
                <span className="search-place">{c.detail}</span>
              </span>
              {c.group === 'Searches' ? (
                <span className="search-img search-img-empty search-img-query" aria-hidden="true">⌕</span>
              ) : c.image ? (
                <img className={`search-img${c.group === 'Paddles' ? ' search-img-paddle' : ''}`} src={c.image} alt="" width={56} height={42} loading="lazy" />
              ) : (
                <span className="search-img search-img-empty" aria-hidden="true">
                  🏓
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </form>
  )
}
