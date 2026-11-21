import { useId, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { suggestCourts } from '../data/courts.ts'
import type { CourtIndexItem } from '../types/court.ts'

/** Search box with court suggestions (name + place on the left, photo on the right). */
export function CourtSearch({ courts }: { courts: CourtIndexItem[] | null }) {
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
      <button type="submit" className="btn btn-primary search-btn">
        Search
      </button>
      {shown && (
        <ul className="search-list" role="listbox" id={`${id}-list`}>
          {results.map((c, i) => (
            <li
              key={c.slug}
              id={optId(i)}
              role="option"
              aria-selected={i === active}
              className={`search-opt${i === active ? ' active' : ''}`}
              // mousedown, not click: fires before the input's blur closes the list
              onMouseDown={(e) => {
                e.preventDefault()
                go(c)
              }}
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
