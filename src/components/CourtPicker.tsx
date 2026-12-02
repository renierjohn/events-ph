import { useId, useMemo, useState } from 'react'
import { suggestCourts } from '../data/courts.ts'
import type { MatchCourt } from '../data/opMatch.ts'
import type { CourtIndexItem } from '../types/court.ts'

type Option = { key: string; court: MatchCourt; detail: string; image: string | null; custom: boolean }

/**
 * Court name field with suggestions from the court list. When nothing matches, the typed name is offered
 * as a new court so any venue can be saved with the match.
 */
export function CourtPicker({ courts, value, onChange }: { courts: CourtIndexItem[] | null; value: MatchCourt | null; onChange: (court: MatchCourt | null) => void }) {
  const id = useId()
  const [q, setQ] = useState(value?.name ?? '')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const options = useMemo<Option[]>(() => {
    const term = q.trim().replace(/\s+/g, ' ').slice(0, 80)
    const found: Option[] = suggestCourts(courts ?? [], term, 6).map(c => ({
      key: c.slug, court: { name: c.name, slug: c.slug }, detail: [c.city, c.province].filter(Boolean).join(', '), image: c.thumbnail, custom: false,
    }))
    if (term && !found.length) found.push({ key: 'custom', court: { name: term }, detail: 'Not listed yet · save this court name', image: null, custom: true })
    return found
  }, [courts, q])
  const shown = open && options.length > 0
  const optId = (i: number) => `${id}-opt-${i}`
  const pick = (option: Option) => { setQ(option.court.name); onChange(option.court); setOpen(false); setActive(-1) }
  const type = (text: string) => {
    setQ(text); setOpen(true); setActive(-1)
    // Typing keeps the court as a custom name until a suggestion is picked.
    const name = text.trim().replace(/\s+/g, ' ').slice(0, 80)
    onChange(name ? { name } : null)
  }
  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!options.length) return
      setOpen(true)
      const n = options.length + 1, step = e.key === 'ArrowDown' ? 1 : -1
      setActive(i => ((i + 1 + step + n) % n) - 1)
    } else if (e.key === 'Enter' && shown && active >= 0) {
      e.preventDefault(); pick(options[active])
    } else if (e.key === 'Escape') { setOpen(false); setActive(-1) }
  }

  return (
    <div className="op-field op-court-pick">
      <label htmlFor={`${id}-input`}>Court name <span className="op-hint">optional</span></label>
      <input
        id={`${id}-input`} role="combobox" autoComplete="off" placeholder="Search a court or type a new one" maxLength={80}
        aria-expanded={shown} aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={shown && active >= 0 ? optId(active) : undefined}
        value={q} onChange={e => type(e.target.value)} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={onKeyDown}
      />
      {shown && <ul className="search-list" role="listbox" aria-label="Court suggestions" id={`${id}-list`}>
        {options.map((o, i) => (
          <li key={o.key} id={optId(i)} role="option" aria-selected={i === active} className={`search-opt${i === active ? ' active' : ''}`}
            onMouseDown={e => e.preventDefault()} onClick={() => pick(o)} onMouseEnter={() => setActive(i)}>
            <span className="search-text">
              <span className="search-name">{o.custom ? `Add “${o.court.name}”` : o.court.name}</span>
              <span className="search-place">{o.detail}</span>
            </span>
            {o.image ? <img className="search-img" src={o.image} alt="" width={56} height={42} loading="lazy" />
              : <span className={`search-img search-img-empty${o.custom ? ' search-img-query' : ''}`} aria-hidden="true">{o.custom ? '+' : '🏓'}</span>}
          </li>
        ))}
      </ul>}
    </div>
  )
}
