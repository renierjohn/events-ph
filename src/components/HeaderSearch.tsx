import { useId, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { suggestCourts, useCourts } from '../data/courts.ts'
import { paddleImageSrc, suggestPaddles, usePaddles } from '../data/paddles.ts'
import { suggestSubqueries } from '../data/courtQuery.ts'
import { suggestPaddleSearches } from '../data/paddleQuery.ts'
import { manilaClock } from '../data/hours.ts'

type Option = { key: string; group: 'Searches' | 'Courts' | 'Paddles'; name: string; detail: string; image: string | null; href: string }

/**
 * Global header search. Picking a suggestion opens that court (or paddle) directly; submitting the typed text
 * opens /search with every matching court, paddle and guide. Paddle suggestions show on /paddles and /search.
 */
export function HeaderSearch() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const onPaddles = pathname.startsWith('/paddles')
  const withPaddles = onPaddles || pathname.startsWith('/search')
  const { courts } = useCourts()
  const { paddles } = usePaddles()
  const id = useId()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)

  const options = useMemo<Option[]>(() => {
    const courtOptions: Option[] = suggestCourts(courts ?? [], q, onPaddles ? 3 : 6).map(c => ({
      key: `court-${c.slug}`, group: 'Courts', name: c.name, detail: [c.city, c.province].filter(Boolean).join(', '), image: c.thumbnail, href: `/courts/${c.slug}`,
    }))
    const paddleOptions: Option[] = (withPaddles ? suggestPaddles(paddles ?? [], q, onPaddles ? 4 : 3) : []).map(p => ({
      key: `paddle-${p.id}`, group: 'Paddles', name: p.model, detail: p.brand, image: paddleImageSrc(p), href: `/paddles?q=${encodeURIComponent(p.model)}`,
    }))
    // Sub-query suggestions ("cebu open now · 12 courts") show people what the court search understands.
    const searchOptions: Option[] = suggestSubqueries(courts ?? [], q, manilaClock()).map(s => ({
      key: `search-${s.q}`, group: 'Searches', name: s.q, detail: `${s.label} · ${s.count} court${s.count === 1 ? '' : 's'}`, image: null, href: `/search?q=${encodeURIComponent(s.q)}`,
    }))
    // Spec searches ("soft paddles · 45 paddles") show that paddles can be searched by feel, material and size.
    const specOptions: Option[] = suggestPaddleSearches(paddles ?? [], q).map(s => ({
      key: `paddle-search-${s.q}`, group: 'Searches', name: s.q, detail: `${s.label} · ${s.count} paddle${s.count === 1 ? '' : 's'}`, image: null, href: `/search?q=${encodeURIComponent(s.q)}`,
    }))
    const found: Option[] = [...specOptions, ...(onPaddles ? [] : searchOptions), ...(onPaddles ? [...paddleOptions, ...courtOptions] : [...courtOptions, ...paddleOptions])]
    const term = q.trim()
    // Nothing matched as you type: still offer one row that opens the full results page for the typed text.
    if (!found.length && term) found.push({ key: 'search-all', group: 'Searches', name: `Search for “${term}”`, detail: 'See all results', image: null, href: `/search?q=${encodeURIComponent(term)}` })
    return found
  }, [courts, paddles, q, onPaddles, withPaddles])

  const shown = open && options.length > 0
  const grouped = withPaddles || options.some(o => o.group === 'Searches')
  const optId = (i: number) => `${id}-opt-${i}`
  const reset = () => { setQ(''); setOpen(false); setActive(-1) }
  const go = (option: Option) => { navigate(option.href); reset() }
  const searchAll = () => {
    const term = q.trim()
    if (!term) return
    navigate(`/search?q=${encodeURIComponent(term)}`)
    reset()
  }
  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!options.length) return
      setOpen(true)
      const n = options.length + 1
      setActive(i => ((i + 1 + (e.key === 'ArrowDown' ? 1 : -1) + n) % n) - 1)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (shown && active >= 0) go(options[active]); else searchAll()
    } else if (e.key === 'Escape') { setOpen(false); setActive(-1) }
  }

  return (
    <form className="header-search" role="search" onSubmit={e => { e.preventDefault(); searchAll() }}>
      <svg className="header-search-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" /><path d="m20 20-3.5-3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
      <input type="search" role="combobox" value={q} placeholder={onPaddles ? 'Search paddles or courts' : 'Search courts or cities'}
        aria-label={onPaddles ? 'Search paddles and courts' : 'Search courts'} aria-expanded={shown} aria-controls={`${id}-list`} aria-autocomplete="list"
        aria-activedescendant={shown && active >= 0 ? optId(active) : undefined}
        onChange={e => { setQ(e.target.value); setOpen(true); setActive(-1) }} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={onKeyDown} />
      <span className="sr-only" aria-live="polite">{shown ? `${options.length} suggestions` : ''}</span>
      {shown && <ul className="search-list header-search-list" role="listbox" id={`${id}-list`} aria-label="Search suggestions">
        {options.map((option, i) => <li key={option.key} id={optId(i)} role="option" aria-selected={i === active}
          className={`search-opt${i === active ? ' active' : ''}${i === 0 || options[i - 1].group !== option.group ? ' group-start' : ''}`}
          data-group={grouped && (i === 0 || options[i - 1].group !== option.group) ? option.group : undefined}
          onMouseDown={e => e.preventDefault()} onClick={() => go(option)} onMouseEnter={() => setActive(i)}>
          <span className="search-text"><span className="search-name">{option.name}</span><span className="search-place">{option.detail}</span></span>
          {option.group === 'Searches' ? <span className="search-img search-img-empty search-img-query" aria-hidden="true">⌕</span> : option.image ? <img className={`search-img${option.group === 'Paddles' ? ' search-img-paddle' : ''}`} src={option.image} alt="" width={56} height={42} loading="lazy" /> : <span className="search-img search-img-empty" aria-hidden="true">🏓</span>}
        </li>)}
      </ul>}
    </form>
  )
}
