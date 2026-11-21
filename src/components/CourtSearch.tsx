import { useId, useMemo, useState, type Ref } from 'react'
import { useNavigate } from 'react-router'
import { suggestCourts } from '../data/courts.ts'
import type { CourtIndexItem } from '../types/court.ts'
import { Icon } from './Icon.tsx'

/** Search box with court suggestions (name + place on the left, photo on the right). */
export function CourtSearch({ courts, onLocate, locationButtonRef }: { courts: CourtIndexItem[] | null; onLocate?: () => void; locationButtonRef?: Ref<HTMLButtonElement> }) {
  const navigate = useNavigate()
  const id = useId()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const results = useMemo(() => suggestCourts(courts ?? [], q), [courts, q])
  const shown = open && results.length > 0
  const optId = (i: number) => `${id}-opt-${i}`

  const go = (c: CourtIndexItem) => navigate(`/courts/${c.slug}`)
  const searchAll = () => navigate(q.trim() ? `/courts?q=${encodeURIComponent(q.trim())}` : '/courts')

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
        aria-label="Search pickleball courts"
        aria-describedby={`${id}-help`}
        aria-expanded={shown}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={shown && active >= 0 ? optId(active) : undefined}
        autoComplete="off"
        placeholder="Search by court name or city"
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
      <span id={`${id}-help`} className="sr-only">Type a court or city. Use up and down arrow keys to choose a suggestion, Enter to open it, or Escape to dismiss.</span>
      <span className="sr-only" role="status" aria-live="polite">{shown ? `${results.length} suggestions available` : ''}</span>
      {shown && (
        <ul className="search-list" role="listbox" aria-label="Court suggestions" id={`${id}-list`}>
          {results.map((c, i) => (
            <li
              key={c.slug}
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
                <span className="search-place">{[c.city, c.province].filter(Boolean).join(', ')}</span>
              </span>
              {c.thumbnail ? (
                <img className="search-img" src={c.thumbnail} alt="" width={56} height={42} loading="lazy" />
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
