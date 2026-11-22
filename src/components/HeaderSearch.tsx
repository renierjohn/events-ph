import { useId, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { suggestCourts, useCourts } from '../data/courts.ts'
import { paddleImageSrc, suggestPaddles, usePaddles } from '../data/paddles.ts'

type Option = { key: string; group: 'Courts' | 'Paddles'; name: string; detail: string; image: string | null; href: string }

/** Header search for /courts and /paddles: court suggestions everywhere, paddle suggestions on the paddles page. */
export function HeaderSearch() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const onPaddles = pathname.startsWith('/paddles')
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
    const paddleOptions: Option[] = (onPaddles ? suggestPaddles(paddles ?? [], q) : []).map(p => ({
      key: `paddle-${p.id}`, group: 'Paddles', name: p.model, detail: p.brand, image: paddleImageSrc(p), href: `/paddles?q=${encodeURIComponent(p.model)}`,
    }))
    return onPaddles ? [...paddleOptions, ...courtOptions] : courtOptions
  }, [courts, paddles, q, onPaddles])

  const shown = open && options.length > 0
  const optId = (i: number) => `${id}-opt-${i}`
  const reset = () => { setQ(''); setOpen(false); setActive(-1) }
  const go = (option: Option) => { navigate(option.href); reset() }
  const searchAll = () => {
    const term = q.trim()
    const base = onPaddles ? '/paddles' : '/courts'
    navigate(term ? `${base}?q=${encodeURIComponent(term)}` : base)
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
          data-group={onPaddles && (i === 0 || options[i - 1].group !== option.group) ? option.group : undefined}
          onMouseDown={e => e.preventDefault()} onClick={() => go(option)} onMouseEnter={() => setActive(i)}>
          <span className="search-text"><span className="search-name">{option.name}</span><span className="search-place">{option.detail}</span></span>
          {option.image ? <img className={`search-img${option.group === 'Paddles' ? ' search-img-paddle' : ''}`} src={option.image} alt="" width={56} height={42} loading="lazy" /> : <span className="search-img search-img-empty" aria-hidden="true">🏓</span>}
        </li>)}
      </ul>}
    </form>
  )
}
