import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import type { Court } from '../types/court.ts'
import { api, useCourtList, useJobLog } from './api.ts'
import { JobLog } from './JobLog.tsx'

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
type Form = {
  name: string
  category: string
  phone: string
  website: string
  address: string
  city: string
  province: string
  hours: Record<string, string>
}

const toForm = (c: Court): Form => ({
  name: c.name,
  category: c.category ?? '',
  phone: c.phone ?? '',
  website: c.website ?? '',
  address: c.address ?? '',
  city: c.city,
  province: c.province,
  hours: Object.fromEntries(DAYS.map((d) => [d, c.hours?.[d] ?? ''])),
})

export default function CourtsPage() {
  const { courts, error, reload } = useCourtList()
  const [pendingOnly, setPendingOnly] = useState(false)
  const [q, setQ] = useState('')
  const [slug, setSlug] = useState<string | null>(null)
  const [jobId, setJobId] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const { lines, status } = useJobLog(jobId, () => {
    reload()
    setSlug(null)
  })
  const needle = q.trim().toLowerCase()
  const shown = (courts ?? []).filter(
    (c) => (!pendingOnly || !c.complete) && (!needle || `${c.name} ${c.city} ${c.slug}`.toLowerCase().includes(needle)),
  )
  const pending = (courts ?? []).filter((c) => !c.complete).length

  const del = async (s: string) => {
    setConfirmDelete(null)
    try {
      setJobId((await api.startJob({ kind: 'delete', slug: s })).id)
    } catch (e) {
      setMsg((e as Error).message)
    }
  }

  return (
    <section>
      <div className="dbg-head">
        <h1>Courts</h1>
        <span className="muted small">
          {courts?.length ?? 0} local · {pending} pending upload
        </span>
      </div>
      {error && <p className="dbg-error">{error}</p>}
      {msg && <p className="dbg-error">{msg}</p>}
      <div className="filters">
        <input type="search" placeholder="Filter" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="dbg-check">
          <input type="checkbox" checked={pendingOnly} onChange={(e) => setPendingOnly(e.target.checked)} />
          Pending only
        </label>
      </div>
      <JobLog lines={lines} status={status} />
      <div className="dbg-table-wrap">
        <table className="dbg-table">
          <thead>
            <tr>
              <th>Court</th>
              <th>City</th>
              <th>Photos</th>
              <th>Phone</th>
              <th>Web</th>
              <th>Hours</th>
              <th>R2</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {shown.map((c) => (
              <tr key={c.slug} className={c.slug === slug ? 'active' : ''}>
                <td>
                  <button className="dbg-link" onClick={() => setSlug(c.slug)}>
                    {c.name}
                  </button>
                  <div className="muted small">{c.slug}</div>
                </td>
                <td>{c.city}</td>
                <td>{c.images}</td>
                <td>{c.hasPhone ? '✓' : '—'}</td>
                <td>{c.hasWebsite ? '✓' : '—'}</td>
                <td>{c.hasHours ? '✓' : '—'}</td>
                <td className={c.complete ? 'dbg-ok' : 'dbg-warn'}>{c.complete ? 'published' : 'pending'}</td>
                <td className="dbg-actions">
                  {confirmDelete === c.slug ? (
                    <>
                      <button className="dbg-link dbg-danger" onClick={() => void del(c.slug)}>
                        Confirm delete
                      </button>
                      <button className="dbg-link" onClick={() => setConfirmDelete(null)}>
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      className="dbg-link dbg-danger"
                      disabled={status === 'running'}
                      onClick={() => setConfirmDelete(c.slug)}
                    >
                      Delete
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {slug && <EditForm key={slug} slug={slug} onSaved={reload} onClose={() => setSlug(null)} />}
    </section>
  )
}

function EditForm({ slug, onSaved, onClose }: { slug: string; onSaved: () => void; onClose: () => void }) {
  const [form, setForm] = useState<Form | null>(null)
  const [state, setState] = useState<{ busy: boolean; error: string | null; saved: boolean }>({
    busy: false,
    error: null,
    saved: false,
  })
  useEffect(() => {
    api
      .court(slug)
      .then((c) => setForm(toForm(c)))
      .catch((e: Error) => setState((s) => ({ ...s, error: e.message })))
  }, [slug])
  if (!form) return state.error ? <p className="dbg-error">{state.error}</p> : null

  const set = (k: keyof Omit<Form, 'hours'>) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm({ ...form, [k]: e.target.value })
  const save = async () => {
    setState({ busy: true, error: null, saved: false })
    try {
      const c = await api.patch(slug, form)
      setForm(toForm(c))
      setState({ busy: false, error: null, saved: true })
      onSaved()
    } catch (e) {
      setState({ busy: false, error: (e as Error).message, saved: false })
    }
  }

  return (
    <form
      className="dbg-panel dbg-form"
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <div className="dbg-head">
        <h2>Edit {slug}</h2>
        <span className="dbg-row">
          <Link to={`/courts/${slug}`} target="_blank">
            Open page
          </Link>
          <Link to={`/debug/images?slug=${slug}`}>Photos</Link>
          <button type="button" className="dbg-link" onClick={onClose}>
            Close
          </button>
        </span>
      </div>
      <div className="dbg-grid">
        <label>
          Name
          <input required value={form.name} onChange={set('name')} />
        </label>
        <label>
          Category
          <input value={form.category} onChange={set('category')} />
        </label>
        <label>
          Phone
          <input value={form.phone} onChange={set('phone')} />
        </label>
        <label>
          Website / Facebook
          <input type="url" value={form.website} onChange={set('website')} />
        </label>
        <label className="dbg-span">
          Address
          <input value={form.address} onChange={set('address')} />
        </label>
        <label>
          City
          <input required value={form.city} onChange={set('city')} />
        </label>
        <label>
          Province
          <input value={form.province} onChange={set('province')} />
        </label>
      </div>
      <fieldset className="dbg-hours">
        <legend>Opening hours</legend>
        {DAYS.map((d) => (
          <label key={d}>
            {d}
            <input
              value={form.hours[d]}
              placeholder="e.g. 6 AM–10 PM"
              onChange={(e) => setForm({ ...form, hours: { ...form.hours, [d]: e.target.value } })}
            />
          </label>
        ))}
      </fieldset>
      {state.error && <p className="dbg-error">{state.error}</p>}
      <div className="dbg-row">
        <button className="btn btn-primary" disabled={state.busy}>
          Save
        </button>
        {state.saved && <span className="dbg-ok">Saved. The court is now pending upload.</span>}
      </div>
    </form>
  )
}
