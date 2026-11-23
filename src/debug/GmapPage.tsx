import { useState } from 'react'
import { Link } from 'react-router'
import { api, useJobLog } from './api.ts'
import { groupCandidates, parseCandidates, saveOutcomes, type Candidate, type SaveOutcome } from './gmapCandidates.ts'
import { JobLog } from './JobLog.tsx'

type ActiveJob = { id: string; mode: 'scrape' | 'list' } | { id: string; mode: 'save'; urls: string[] }

export default function GmapPage() {
  const [place, setPlace] = useState('')
  const [searchIn, setSearchIn] = useState('')
  const [max, setMax] = useState(20)
  const [images, setImages] = useState(6)
  const [keepAll, setKeepAll] = useState(false)
  const [onlyNew, setOnlyNew] = useState(false)
  const [job, setJob] = useState<ActiveJob | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [deleted, setDeleted] = useState<string[]>([])
  // Results of the last "Find courts" run and of finished saves, kept while later jobs replace the log.
  const [candidates, setCandidates] = useState<Candidate[]>([])
  const [outcomes, setOutcomes] = useState<Record<string, SaveOutcome>>({})
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const { lines, status } = useJobLog(job?.id ?? null)
  const running = status === 'running' || status === 'reconnecting'
  const added =
    job?.mode === 'scrape' ? lines.map((l) => l.match(/^\+ ([a-z0-9-]+) /)?.[1]).filter((s): s is string => !!s) : []

  const shown = job?.mode === 'list' ? parseCandidates(lines) : candidates
  const live = job?.mode === 'save' ? saveOutcomes(lines, job.urls, status) : {}
  const outcomeOf = (url: string): SaveOutcome | undefined => live[url] ?? outcomes[url]
  /** A place that can still be saved: new, and not saved or skipped by an earlier save. */
  const savable = (c: Candidate) => c.status === 'new' && !['saved', 'saving', 'skipped'].includes(outcomeOf(c.url)?.state ?? '')
  const visible = onlyNew ? shown.filter(savable) : shown
  const groups = groupCandidates(visible)
  const picked = shown.filter((c) => selected.has(c.url) && savable(c))

  /** Keep the current job's results before a new job replaces its log. */
  const snapshot = () => {
    if (job?.mode === 'list') setCandidates(parseCandidates(lines))
    if (job?.mode === 'save') setOutcomes((o) => ({ ...o, ...saveOutcomes(lines, job.urls, status) }))
  }

  const start = async (req: Record<string, unknown>, next: (id: string) => ActiveJob) => {
    setError(null)
    try {
      const created = await api.startJob({ kind: 'scrape', place, in: searchIn || undefined, images, ...req })
      snapshot()
      setJob(next(created.id))
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const scrape = () => {
    setDeleted([])
    void start({ max, keepAll }, (id) => ({ id, mode: 'scrape' }))
  }

  const find = () => {
    setCandidates([])
    setOutcomes({})
    setSelected(new Set())
    setDeleted([])
    void start({ max, list: true }, (id) => ({ id, mode: 'list' }))
  }

  const save = (list: Candidate[]) => {
    const urls = list.map((c) => c.url)
    if (!urls.length) return
    void start({ urls }, (id) => ({ id, mode: 'save', urls })).then(() =>
      setSelected((s) => new Set([...s].filter((u) => !urls.includes(u)))),
    )
  }

  const toggle = (urls: string[], on: boolean) =>
    setSelected((s) => {
      const next = new Set(s)
      for (const u of urls) {
        if (on) next.add(u)
        else next.delete(u)
      }
      return next
    })

  const row = (c: Candidate) => {
    const o = outcomeOf(c.url)
    const slug = o?.slug ?? c.slug
    const saved = c.status === 'saved' || o?.state === 'saved'
    return (
      <li key={c.url}>
        <span className="dbg-candidate">
          <input type="checkbox" aria-label={`Select ${c.name}`} disabled={running || !savable(c)} checked={savable(c) && selected.has(c.url)} onChange={(e) => toggle([c.url], e.target.checked)} />
          <span>
            <a href={c.url} target="_blank" rel="noreferrer" className={slug && deleted.includes(slug) ? 'dbg-strike' : ''}>
              {c.name}
            </a>{' '}
            <CandidateBadge c={c} o={o} />
            <br />
            <span className="muted small">
              {[c.category, c.address, c.rating != null ? `★ ${c.rating}${c.reviews != null ? ` (${c.reviews})` : ''}` : null, c.error, o?.msg]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </span>
        </span>
        <span className="dbg-actions">
          {saved && slug ? (
            courtLinks(slug)
          ) : savable(c) ? (
            <button className="btn" disabled={running} onClick={() => save([c])}>
              Save
            </button>
          ) : null}
        </span>
      </li>
    )
  }

  const group = (title: string, list: Candidate[], note: string) => {
    const open = list.filter(savable).map((c) => c.url)
    const all = open.length > 0 && open.every((u) => selected.has(u))
    return (
      <div className="dbg-group">
        <div className="dbg-row">
          <label className="dbg-check">
            <input type="checkbox" disabled={running || !open.length} checked={all} onChange={(e) => toggle(open, e.target.checked)} />
            <h3>
              {title} <span className="muted small">({open.length} unsaved of {list.length})</span>
            </h3>
          </label>
        </div>
        <p className="muted small">{note}</p>
        {list.length ? <ul className="dbg-list">{list.map(row)}</ul> : <p className="muted small">None.</p>}
      </div>
    )
  }

  const remove = async (slug: string) => {
    try {
      await api.startJob({ kind: 'delete', slug, localOnly: true })
      setDeleted((d) => [...d, slug])
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const courtLinks = (slug: string) => (
    <>
      <Link to={`/courts/${slug}`} target="_blank">
        Open
      </Link>
      <Link to={`/debug/images?slug=${slug}`}>Photos</Link>
      <button className="dbg-link dbg-danger" disabled={running || deleted.includes(slug)} onClick={() => void remove(slug)}>
        Delete
      </button>
    </>
  )

  return (
    <section>
      <h1>Scrape courts from Google Maps</h1>
      <form
        className="dbg-form"
        onSubmit={(e) => {
          e.preventDefault()
          find()
        }}
      >
        <label>
          <span>
            Place <span className="muted small">(City, Province)</span>
          </span>
          <input required value={place} onChange={(e) => setPlace(e.target.value)} placeholder="Taguig, Metro Manila" />
        </label>
        <label>
          <span>
            Search in <span className="muted small">(optional nearby town)</span>
          </span>
          <input value={searchIn} onChange={(e) => setSearchIn(e.target.value)} placeholder="Mandaue, Cebu" />
        </label>
        <div className="dbg-row">
          <label>
            Max courts
            <input type="number" min={1} max={200} value={max} onChange={(e) => setMax(Number(e.target.value))} />
          </label>
          <label>
            Max images each
            <input type="number" min={0} max={20} value={images} onChange={(e) => setImages(Number(e.target.value))} />
          </label>
        </div>
        <label className="dbg-check">
          <input type="checkbox" checked={keepAll} onChange={(e) => setKeepAll(e.target.checked)} />
          Keep places that don't mention pickleball <span className="muted small">(Scrape all only)</span>
        </label>
        <div className="dbg-row">
          <button className="btn btn-primary" type="submit" disabled={running} title="List the results without saving; then save each valid court">
            Find courts
          </button>
          <button className="btn" type="button" disabled={running || !place.trim()} title="Save every pickleball result automatically" onClick={scrape}>
            Scrape all
          </button>
          <button className="btn" type="button" disabled={!running} onClick={() => job && void api.stopJob(job.id)}>
            Stop
          </button>
        </div>
      </form>
      {error && <p className="dbg-error">{error}</p>}
      <JobLog lines={lines} status={status} />

      {shown.length > 0 && (
        <div className="dbg-panel">
          <div className="dbg-row">
            <h2>
              Results <span className="muted small">({shown.filter((c) => c.status === 'new').length} new of {shown.length})</span>
            </h2>
            <label className="dbg-check">
              <input type="checkbox" checked={onlyNew} onChange={(e) => setOnlyNew(e.target.checked)} />
              Only unsaved
            </label>
          </div>
          <p className="muted small">Check each place on Google Maps, tick the valid courts, then save them. Saved and deleted places are skipped.</p>
          <div className="dbg-row">
            <button className="btn btn-primary" disabled={running || !picked.length} onClick={() => save(picked)}>
              Save selected ({picked.length})
            </button>
            <button className="btn" disabled={running || !selected.size} onClick={() => setSelected(new Set())}>
              Clear selection
            </button>
          </div>
          {group('Pickleball', groups.pickleball, 'Name or category mentions pickleball.')}
          {group('Not pickleball', groups.other, "No pickleball in the name or category: multi-sport venues, gyms, or wrong matches. Check before saving.")}
          <p className="dbg-note">Upload photos to R2 before deploying (Images → "Batch upload to R2").</p>
        </div>
      )}

      {added.length > 0 && (
        <div className="dbg-panel">
          <h2>New courts</h2>
          <ul className="dbg-list">
            {added.map((slug) => (
              <li key={slug}>
                <span className={deleted.includes(slug) ? 'dbg-strike' : ''}>{slug}</span>
                <span className="dbg-actions">{courtLinks(slug)}</span>
              </li>
            ))}
          </ul>
          <p className="dbg-note">Upload photos to R2 before deploying (Images → "Batch upload to R2").</p>
        </div>
      )}
    </section>
  )
}

function CandidateBadge({ c, o }: { c: Candidate; o?: SaveOutcome }) {
  if (o?.state === 'saving') return <span className="dbg-badge dbg-badge-info">saving…</span>
  if (o?.state === 'failed') return <span className="dbg-badge dbg-badge-error">failed</span>
  if (o?.state === 'skipped') return <span className="dbg-badge dbg-badge-warn">skipped</span>
  if (c.status === 'saved' || o?.state === 'saved') return <span className="dbg-badge dbg-badge-ok">saved</span>
  if (c.status === 'deleted') return <span className="dbg-badge dbg-badge-warn">deleted</span>
  if (c.status === 'error') return <span className="dbg-badge dbg-badge-error">error</span>
  return c.pickleball ? (
    <span className="dbg-badge dbg-badge-info">pickleball</span>
  ) : (
    <span className="dbg-badge dbg-badge-warn">not pickleball?</span>
  )
}
