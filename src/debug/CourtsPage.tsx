import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import type { Court } from '../types/court.ts'
import { api, useCourtList, useJobLog, type CourtSummary } from './api.ts'
import { buildTree } from './courtTree.ts'
import { addressMismatch } from './addressMatch.ts'
import { JobLog } from './JobLog.tsx'
import { CityBoundaryMap } from './CityBoundaryMap.tsx'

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
  const [mismatchOnly, setMismatchOnly] = useState(false)
  const [q, setQ] = useState('')
  const [slug, setSlug] = useState<string | null>(null)
  const [jobId, setJobId] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [done, setDone] = useState<string | null>(null)
  const { lines, status } = useJobLog(jobId, () => {
    reload()
    setSlug(null)
  })
  const tree = useMemo(() => buildTree((courts ?? []).filter((c) => (!pendingOnly || !c.complete) && (!mismatchOnly || addressMismatch(c.city, c.address))), q), [courts, pendingOnly, mismatchOnly, q])
  const pending = (courts ?? []).filter((c) => !c.complete).length
  const mismatched = (courts ?? []).filter((c) => addressMismatch(c.city, c.address)).length
  const cities = useMemo(() => [...new Set((courts ?? []).map((c) => c.city).filter(Boolean))].sort(), [courts])
  const provinces = useMemo(() => [...new Set((courts ?? []).map((c) => c.province).filter(Boolean))].sort(), [courts])
  const toggle = (slugs: string[], on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev)
      for (const s of slugs) if (on) next.add(s); else next.delete(s)
      return next
    })

  const upload = async (slugs: string[]) => {
    setMsg(null)
    try {
      setJobId((await api.startJob({ kind: 'upload', slugs })).id)
    } catch (e) {
      setMsg((e as Error).message)
    }
  }

  const del = async (s: string) => {
    setConfirmDelete(null)
    try {
      setJobId((await api.startJob({ kind: 'delete', slug: s })).id)
    } catch (e) {
      setMsg((e as Error).message)
    }
  }

  const rows = (list: CourtSummary[]) =>
    list.map((c) => (
              <Fragment key={c.slug}>
              {c.slug === slug && (
                <tr className="dbg-edit-row">
                  <td colSpan={9}>
                    <EditForm key={slug} slug={slug} onSaved={() => { reload(); setSlug(null); setDone(`Saved ${slug}. The court is now pending upload.`) }} onClose={() => setSlug(null)} />
                  </td>
                </tr>
              )}
              <tr className={c.slug === slug ? 'active' : ''}>
                <td className="dbg-select">
                  <input type="checkbox" aria-label={`Select ${c.name}`} checked={selected.has(c.slug)} onChange={(e) => toggle([c.slug], e.target.checked)} />
                </td>
                <td>
                  <button className="dbg-link" onClick={() => setSlug(c.slug)}>
                    {c.name}
                  </button>
                  <div className="muted small">{c.slug}</div>
                </td>
                <td>
                  {c.city}
                  {addressMismatch(c.city, c.address) && (
                    <div className="dbg-mismatch" title={`Address: ${c.address}`}>
                      ⚠ City not in address
                      <div className="muted small">{c.address}</div>
                    </div>
                  )}
                </td>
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
                    <>
                    {!c.complete && (
                      <button className="dbg-link" disabled={status === 'running'} onClick={() => void upload([c.slug])}>
                        Upload
                      </button>
                    )}
                    <button
                      className="dbg-link dbg-danger"
                      disabled={status === 'running'}
                      onClick={() => setConfirmDelete(c.slug)}
                    >
                      Delete
                    </button>
                    </>
                  )}
                </td>
              </tr>
              </Fragment>
            ))

  return (
    <section>
      <div className="dbg-head">
        <h1>Courts</h1>
        <span className="dbg-row">
          <span className="muted small">
            {courts?.length ?? 0} local · {pending} pending upload
          </span>
          {/* Empty slug list = every pending court, same as the Photos page batch upload. */}
          <button className="btn" disabled={!pending || status === 'running'} onClick={() => void upload([])}>
            Batch upload to R2 ({pending})
          </button>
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
        <label className="dbg-check">
          <input type="checkbox" checked={mismatchOnly} onChange={(e) => setMismatchOnly(e.target.checked)} />
          Address doesn’t match city ({mismatched})
        </label>
      </div>
      <JobLog lines={lines} status={status} />
      {selected.size > 0 && (
        <BulkEdit
          slugs={[...selected]}
          provinces={provinces}
          cities={cities}
          onDone={(n, fields) => {
            setSelected(new Set())
            setMsg(null)
            reload()
            setDone(`Updated the ${fields} of ${n} court${n === 1 ? '' : 's'}. They are now pending upload.`)
          }}
          onClear={() => setSelected(new Set())}
        />
      )}
      {done && <p className="dbg-ok">{done}</p>}
      <div className="dbg-groups">
        {[...tree].map(([prov, cities]) => (
          <details key={prov} className="dbg-group" open>
            <summary>
              {prov} <span className="muted small">({[...cities.values()].reduce((n, list) => n + list.length, 0)})</span>
            </summary>
            {[...cities].map(([city, list]) => (
              <details key={city} className="dbg-group dbg-subgroup" open>
                <summary>
                  {city} <span className="muted small">({list.length}{list.some((c) => !c.complete) ? ` · ${list.filter((c) => !c.complete).length} pending` : ''}{list.some((c) => addressMismatch(c.city, c.address)) ? ` · ${list.filter((c) => addressMismatch(c.city, c.address)).length} address mismatch` : ''})</span>
                </summary>
                <CityBoundaryMap
                  city={city}
                  province={prov === 'Other' ? '' : prov}
                  courts={list}
                  onSelect={(slugs) => {
                    toggle(slugs, true)
                    setDone(null)
                    window.scrollTo({ top: 0, behavior: 'smooth' })
                  }}
                />
                <div className="dbg-table-wrap">
                  <table className="dbg-table">
                    <thead>
                      <tr>
                        <th className="dbg-select">
                          <input
                            type="checkbox"
                            aria-label={`Select all courts in ${city}`}
                            checked={list.every((c) => selected.has(c.slug))}
                            onChange={(e) => toggle(list.map((c) => c.slug), e.target.checked)}
                          />
                        </th>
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
                    <tbody>{rows(list)}</tbody>
                  </table>
                </div>
              </details>
            ))}
          </details>
        ))}
        {courts && !tree.size && <p className="muted small">No courts match.</p>}
      </div>
    </section>
  )
}

function EditForm({ slug, onSaved, onClose }: { slug: string; onSaved: () => void; onClose: () => void }) {
  const [form, setForm] = useState<Form | null>(null)
  const panel = useRef<HTMLFormElement>(null)
  const loaded = form !== null
  // Inserted above the clicked row: bring it into view once the court has loaded.
  useEffect(() => {
    if (loaded) panel.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
  }, [loaded])
  const [state, setState] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null })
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
    setState({ busy: true, error: null })
    try {
      await api.patch(slug, form)
      // The parent closes the form and shows the confirmation.
      onSaved()
    } catch (e) {
      setState({ busy: false, error: (e as Error).message })
    }
  }

  return (
    <form
      ref={panel}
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
        <button type="button" className="btn" disabled={state.busy} onClick={onClose}>
          Cancel
        </button>
      </div>
    </form>
  )
}

/** Sets the same province and/or city on every selected court, one PATCH at a time. Blank fields are left unchanged. */
function BulkEdit({ slugs, provinces, cities, onDone, onClear }: { slugs: string[]; provinces: string[]; cities: string[]; onDone: (n: number, fields: string) => void; onClear: () => void }) {
  const [province, setProvince] = useState('')
  const [city, setCity] = useState('')
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const patch: { province?: string; city?: string } = {}
  if (province.trim()) patch.province = province.trim()
  if (city.trim()) patch.city = city.trim()
  const fields = Object.keys(patch).join(' and ')
  const apply = async () => {
    setError(null)
    let n = 0
    const failed: string[] = []
    for (const slug of slugs) {
      setProgress(n + failed.length)
      try {
        await api.patch(slug, patch)
        n++
      } catch (e) {
        failed.push(`${slug}: ${(e as Error).message}`)
      }
    }
    setProgress(null)
    if (failed.length) setError(`Updated ${n}, failed ${failed.length}: ${failed.join('; ')}`)
    else onDone(n, fields)
  }
  const busy = progress !== null
  return (
    <form
      className="dbg-panel dbg-bulk"
      onSubmit={(e) => {
        e.preventDefault()
        void apply()
      }}
    >
      <strong>{slugs.length} selected</strong>
      <label>
        Province
        <input list="dbg-provinces" value={province} placeholder="Leave blank to keep" disabled={busy} onChange={(e) => setProvince(e.target.value)} />
        <datalist id="dbg-provinces">{provinces.map((p) => <option key={p} value={p} />)}</datalist>
      </label>
      <label>
        City
        <input list="dbg-cities" value={city} placeholder="Leave blank to keep" disabled={busy} onChange={(e) => setCity(e.target.value)} />
        <datalist id="dbg-cities">{cities.map((c) => <option key={c} value={c} />)}</datalist>
      </label>
      <button className="btn btn-primary" disabled={busy || !fields}>
        {busy ? `Updating ${progress}/${slugs.length}…` : fields ? `Set ${fields}` : 'Set'}
      </button>
      <button type="button" className="dbg-link" disabled={busy} onClick={onClear}>
        Clear selection
      </button>
      {error && <p className="dbg-error">{error}</p>}
    </form>
  )
}
