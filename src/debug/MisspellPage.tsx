import { useEffect, useMemo, useRef, useState } from 'react'
import type { Misspelling } from '../types/misspell.ts'
import { filterCourts, useCourts } from '../data/courts.ts'
import { fold, suggestCorrection } from '../data/misspell.ts'
import { api, useJobLog } from './api.ts'
import { JobLog } from './JobLog.tsx'

const empty: Misspelling = { misspelling: '', correction: '' }

export default function MisspellPage() {
  const { courts } = useCourts()
  const [entries, setEntries] = useState<Misspelling[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [query, setQuery] = useState('')
  const [form, setForm] = useState<Misspelling>(empty)
  const [editing, setEditing] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [jobId, setJobId] = useState<string | null>(null)
  const [test, setTest] = useState('')
  const firstField = useRef<HTMLInputElement>(null)
  const { lines, status } = useJobLog(jobId, (result) => {
    setUploading(false)
    if (result === 'done') setMessage('Misspellings uploaded to R2.')
    else { setMessage(''); setError(`Misspelling upload ${result}. See the log for details.`) }
  })
  useEffect(() => {
    let active = true
    api.misspellings().then(data => { if (active) setEntries(data) }).catch((e: Error) => { if (active) setError(e.message) })
    return () => { active = false }
  }, [])

  const locked = busy || uploading
  const needle = fold(query)
  const shown = (entries ?? []).filter(e => !needle || fold(`${e.misspelling} ${e.correction}`).includes(needle))
  const preview = useMemo(() => {
    if (!test.trim() || !courts) return null
    const before = filterCourts(courts, test, '').length
    const suggestion = suggestCorrection(test, courts, entries ?? [])
    return { before, suggestion, after: suggestion ? filterCourts(courts, suggestion, '').length : 0 }
  }, [test, courts, entries])
  const missing = useMemo(() => {
    // Corrections that match no court are probably typos themselves (or courts not scraped yet).
    if (!courts) return new Set<string>()
    return new Set((entries ?? []).filter(e => filterCourts(courts, e.correction, '').length === 0).map(e => e.misspelling))
  }, [courts, entries])

  const startEdit = (entry?: Misspelling) => {
    setEditing(entry?.misspelling ?? null)
    setForm(entry ? { ...entry } : empty)
    setConfirmDelete(null); setError(null); setMessage('')
    firstField.current?.focus()
  }
  const save = async () => {
    if (locked) return
    setBusy(true); setError(null)
    try {
      const saved = editing ? await api.updateMisspelling(editing, form) : await api.createMisspelling(form)
      setEntries(await api.misspellings())
      setMessage(`Saved “${saved.misspelling}” → “${saved.correction}” locally. Upload to R2 to publish.`)
      setForm(empty); setEditing(null)
      firstField.current?.focus()
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  const remove = async (misspelling: string) => {
    if (locked) return
    setBusy(true); setError(null)
    try {
      await api.deleteMisspelling(misspelling)
      setEntries(current => (current ?? []).filter(e => e.misspelling !== misspelling))
      if (editing === misspelling) { setEditing(null); setForm(empty) }
      setConfirmDelete(null)
      setMessage(`Deleted “${misspelling}” locally. Upload to R2 to publish.`)
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  const upload = async () => {
    if (locked) return
    setUploading(true); setError(null); setMessage('Uploading misspellings to R2…')
    try { setJobId((await api.startJob({ kind: 'misspell-upload' })).id) }
    catch (e) { setError((e as Error).message); setMessage(''); setUploading(false) }
  }

  return (
    <section className="dbg-misspell">
      <div className="dbg-head">
        <h1>Misspellings</h1>
        <span className="muted small">{entries?.length ?? 0} local · public/misspell.json</span>
        <div className="dbg-row"><button className="btn btn-primary" disabled={locked || entries === null} onClick={() => void upload()}>Upload to R2</button></div>
      </div>
      <p className="muted small">When a search on /courts finds fewer courts than a corrected search would, the page offers “Did you mean …?”. Entries here are checked first; words matching nothing are also fuzzy-matched against court names, cities and provinces.</p>
      {error && <p className="dbg-error" role="alert">{error}</p>}
      <p role="status" aria-live="polite">{message || (entries === null && !error ? 'Loading misspellings…' : '')}</p>
      <JobLog lines={lines} status={status} />

      <div className="dbg-misspell-top">
        <form className="dbg-panel dbg-form" onSubmit={e => { e.preventDefault(); void save() }}>
          <h2>{editing ? `Edit “${editing}”` : 'Add misspelling'}</h2>
          <fieldset disabled={locked} className="dbg-misspell-fields">
            <label>Misspelling<input ref={firstField} required maxLength={80} placeholder="dumagete" value={form.misspelling} onChange={e => setForm(f => ({ ...f, misspelling: e.target.value }))} /></label>
            <span className="dbg-misspell-arrow" aria-hidden="true">→</span>
            <label>Correction<input required maxLength={120} placeholder="Dumaguete" value={form.correction} onChange={e => setForm(f => ({ ...f, correction: e.target.value }))} /></label>
          </fieldset>
          {form.correction.trim() && courts && <p className="muted small">“{form.correction.trim()}” matches {filterCourts(courts, form.correction, '').length} courts.</p>}
          <div className="dbg-row"><button className="btn btn-primary" disabled={locked}>{editing ? 'Save changes' : 'Add misspelling'}</button>{editing && <button type="button" className="btn" disabled={locked} onClick={() => startEdit()}>Cancel editing</button>}</div>
        </form>
        <div className="dbg-panel dbg-form">
          <h2>Test a search</h2>
          <label>Search text<input type="search" value={test} placeholder="e.g. pikleball dumagete" onChange={e => setTest(e.target.value)} /></label>
          {preview && <p className="dbg-misspell-preview" role="status">
            {preview.before} courts for “{test.trim()}”.{' '}
            {preview.suggestion ? <>Suggests <strong>“{preview.suggestion}”</strong> ({preview.after} courts){preview.after > preview.before ? '' : ' — not shown, because it finds no more courts'}.</> : 'No suggestion.'}
          </p>}
        </div>
      </div>

      <div className="filters"><label>Filter entries<input type="search" value={query} onChange={e => setQuery(e.target.value)} /></label></div>
      <div className="dbg-table-wrap">
        <table className="dbg-table">
          <caption className="dbg-paddle-caption">{shown.length} entries</caption>
          <thead><tr><th>Misspelling</th><th>Correction</th><th>Courts matched</th><th>Actions</th></tr></thead>
          <tbody>{shown.map(entry => (
            <tr key={entry.misspelling} className={editing === entry.misspelling ? 'active' : ''}>
              <td><code>{entry.misspelling}</code></td>
              <td>{entry.correction}</td>
              <td>{courts ? <>{filterCourts(courts, entry.correction, '').length}{missing.has(entry.misspelling) && <span className="dbg-misspell-warn"> · matches no court</span>}</> : '…'}</td>
              <td><div className="dbg-row">
                <button className="dbg-link" disabled={locked} aria-label={`Edit ${entry.misspelling}`} onClick={() => startEdit(entry)}>Edit</button>
                {confirmDelete === entry.misspelling
                  ? <><button className="dbg-link dbg-danger" disabled={locked} onClick={() => void remove(entry.misspelling)}>Confirm delete</button><button className="dbg-link" disabled={locked} onClick={() => setConfirmDelete(null)}>Cancel</button></>
                  : <button className="dbg-link dbg-danger" disabled={locked} aria-label={`Delete ${entry.misspelling}`} onClick={() => setConfirmDelete(entry.misspelling)}>Delete</button>}
              </div></td>
            </tr>
          ))}</tbody>
        </table>
        {entries !== null && shown.length === 0 && <p className="dbg-empty">{entries.length ? 'No matching entries.' : 'No misspellings yet. Add your first one above.'}</p>}
      </div>
    </section>
  )
}
