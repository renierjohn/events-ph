import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Paddle, PaddleInput } from '../types/paddle.ts'
import { api, useJobLog } from './api.ts'
import { JobLog } from './JobLog.tsx'
import PaddleImageEditor from './PaddleImageEditor.tsx'
import PaddleBrandImages from './PaddleBrandImages.tsx'
import PaddleCsvImport from './PaddleCsvImport.tsx'
import PaddleDiscovery from './PaddleDiscovery.tsx'
import { compareWithR2, type R2Snapshot, type SyncState } from './paddleSync.ts'
import { paddleBrandImageDir } from '../types/paddle.ts'

type Form = { [K in keyof PaddleInput]: string }
const emptyForm: Form = { brand: '', model: '', originalPrice: '0', currency: 'USD', exchangeRateToPhp: '1', pricePhp: '0', specs: '', productReference: '', sourceUrl: '' }
type SyncFilter = 'all' | SyncState | 'unsynced' | 'imageMissing'
const SYNC_LABEL: Record<SyncState, string> = { synced: 'Synced', changed: 'Changed', new: 'Not in R2' }
const SYNC_BADGE: Record<SyncState, string> = { synced: 'dbg-badge-ok', changed: 'dbg-badge-warn', new: 'dbg-badge-info' }

const toForm = (paddle: Paddle): Form => ({
  brand: paddle.brand, model: paddle.model, originalPrice: String(paddle.originalPrice),
  currency: paddle.currency, exchangeRateToPhp: String(paddle.exchangeRateToPhp),
  pricePhp: String(paddle.pricePhp), specs: paddle.specs, productReference: paddle.productReference, sourceUrl: paddle.sourceUrl,
})

export default function PaddlePage() {
  const [paddles, setPaddles] = useState<Paddle[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [query, setQuery] = useState('')
  const [r2, setR2] = useState<R2Snapshot | null>(null)
  const [r2Error, setR2Error] = useState<string | null>(null)
  const [r2Loading, setR2Loading] = useState(true)
  const [syncFilter, setSyncFilter] = useState<SyncFilter>('all')
  const [openDiff, setOpenDiff] = useState<string | null>(null)
  // Brand groups start collapsed; expanded holds the brands opened by hand.
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const checkR2 = useCallback(() => {
    setR2Loading(true); setR2Error(null)
    api.paddlesR2().then(setR2).catch((e: Error) => setR2Error(e.message)).finally(() => setR2Loading(false))
  }, [])
  const [editing, setEditing] = useState<string | null>(null)
  const [form, setForm] = useState<Form | null>(null)
  const [imageEditing, setImageEditing] = useState<string | null>(null)
  const [imageOpenRequest, setImageOpenRequest] = useState(0)
  const [imageBusy, setImageBusy] = useState(false)
  const editorHeading = useRef<HTMLHeadingElement>(null)
  const [editorFocusRequest, setEditorFocusRequest] = useState(0)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [jobId, setJobId] = useState<string | null>(null)
  const [jobKind, setJobKind] = useState<'paddle-upload' | 'paddle-summary'>('paddle-upload')
  const { lines, status } = useJobLog(jobId, (result) => {
    setUploading(false)
    const label = jobKind === 'paddle-summary' ? 'Summary generation' : 'Paddle upload'
    if (result === 'done' && jobKind === 'paddle-upload') checkR2()
    if (result === 'done') setMessage(jobKind === 'paddle-summary' ? 'Summary written to public/paddle-summary.json.' : 'Paddles uploaded to R2.')
    else {
      setMessage('')
      setError(`${label} ${result}. See the log for details.`)
    }
  })
  useEffect(() => {
    if (editorFocusRequest === 0) return
    editorHeading.current?.focus()
    editorHeading.current?.scrollIntoView({ block: 'start' })
  }, [editorFocusRequest])
  useEffect(() => {
    let active = true
    api.paddles().then((data) => { if (active) setPaddles(data) }).catch((e: Error) => { if (active) { setPaddles(null); setError(e.message) } })
    return () => { active = false }
  }, [])
  // Runs after the catalog request so the local list loads first.
  useEffect(() => {
    let active = true
    api.paddlesR2().then(snapshot => { if (active) setR2(snapshot) }).catch((e: Error) => { if (active) setR2Error(e.message) }).finally(() => { if (active) setR2Loading(false) })
    return () => { active = false }
  }, [])
  const locked = busy || uploading || imageBusy
  const imagePaddle = paddles?.find(paddle => paddle.id === imageEditing)
  const needle = query.trim().toLowerCase()
  const sync = useMemo(() => paddles && r2 ? compareWithR2(paddles, r2) : null, [paddles, r2])
  const syncMatches = (id: string) => {
    if (syncFilter === 'all' || !sync) return true
    const s = sync.byId.get(id)
    if (!s) return false
    return syncFilter === 'unsynced' ? s.state !== 'synced' || s.imageMissing : syncFilter === 'imageMissing' ? s.imageMissing : s.state === syncFilter
  }
  const filtered = (paddles ?? []).filter((paddle) => Object.values(paddle).join(' ').toLowerCase().includes(needle) && syncMatches(paddle.id))
  // Grouped by brand (A–Z); paddles keep catalog order within a brand. Prev / next in the image editor follow this order.
  const groups = useMemo(() => {
    const byBrand = new Map<string, Paddle[]>()
    for (const paddle of filtered) {
      const key = paddle.brand.trim().toLowerCase()
      byBrand.set(key, [...(byBrand.get(key) ?? []), paddle])
    }
    return [...byBrand.entries()].map(([key, items]) => ({ key, brand: items[0].brand.trim(), paddles: items }))
      .sort((a, b) => a.brand.localeCompare(b.brand, undefined, { sensitivity: 'base' }))
  }, [filtered])
  const shown = groups.flatMap(group => group.paddles)
  // Searching or filtering by R2 status opens every group so matches are visible.
  const filtering = needle !== '' || syncFilter !== 'all'
  const isOpen = (key: string) => filtering || expanded.has(key) || groups.some(g => g.key === key && g.paddles.some(p => p.id === editing || p.id === imageEditing))
  const toggleGroup = (key: string) => setExpanded(current => { const next = new Set(current); if (next.has(key)) next.delete(key); else next.add(key); return next })
  // Prev / next follow the table as currently filtered.
  const imageIndex = shown.findIndex(paddle => paddle.id === imageEditing)
  const openImages = (id: string) => { setForm(null); setEditing(null); setImageEditing(id); setImageOpenRequest(request => request + 1); setConfirmDelete(null) }
  const imageNav = imageIndex < 0 ? undefined : {
    position: imageIndex + 1, total: shown.length,
    onPrevious: imageIndex > 0 ? () => openImages(shown[imageIndex - 1].id) : undefined,
    onNext: imageIndex < shown.length - 1 ? () => openImages(shown[imageIndex + 1].id) : undefined,
  }
  const open = (paddle?: Paddle) => {
    setImageEditing(null)
    setEditing(paddle?.id ?? null)
    setForm(paddle ? toForm(paddle) : { ...emptyForm })
    setEditorFocusRequest((request) => request + 1)
    setConfirmDelete(null)
    setError(null)
    setMessage('')
  }
  const save = async () => {
    if (!form || locked) return
    const input: PaddleInput = { ...form, originalPrice: Number(form.originalPrice), exchangeRateToPhp: Number(form.exchangeRateToPhp), pricePhp: Number(form.pricePhp) }
    setBusy(true)
    setError(null)
    try {
      const saved = editing ? await api.updatePaddle(editing, input) : await api.createPaddle(input)
      setPaddles((current) => editing ? (current ?? []).map((paddle) => paddle.id === editing ? saved : paddle) : [...(current ?? []), saved])
      setExpanded(current => new Set(current).add(saved.brand.trim().toLowerCase()))
      setForm(null)
      setEditing(null)
      setMessage('Paddle saved locally. Upload to R2 to publish.')
    } catch (e) { setError((e as Error).message) }
    finally { setBusy(false) }
  }
  const remove = async (id: string) => {
    if (locked) return
    setBusy(true)
    setError(null)
    try {
      await api.deletePaddle(id)
      setPaddles((current) => (current ?? []).filter((paddle) => paddle.id !== id))
      if (editing === id) { setForm(null); setEditing(null) }
      if (imageEditing === id) setImageEditing(null)
      setConfirmDelete(null)
      setMessage('Paddle deleted locally. Upload to R2 to publish.')
    } catch (e) { setError((e as Error).message) }
    finally { setBusy(false) }
  }
  const runJob = async (kind: 'paddle-upload' | 'paddle-summary') => {
    if (locked) return
    setUploading(true)
    setError(null)
    setForm(null); setEditing(null); setImageEditing(null)
    setJobKind(kind)
    setMessage(kind === 'paddle-summary' ? 'Generating summary…' : 'Uploading paddles to R2…')
    try { setJobId((await api.startJob({ kind })).id) }
    catch (e) { setError((e as Error).message); setMessage(''); setUploading(false) }
  }
  const set = (key: keyof Form, value: string) => setForm((current) => current && ({ ...current, [key]: value }))
  const calculate = () => {
    if (!form) return
    const price = Number(form.originalPrice) * Number(form.exchangeRateToPhp)
    if (!form.originalPrice.trim() || !form.exchangeRateToPhp.trim() || !Number.isFinite(price) || Number(form.originalPrice) < 0 || Number(form.exchangeRateToPhp) <= 0) {
      setError('Enter a valid original price and a positive exchange rate before calculating.')
      return
    }
    set('pricePhp', String(Math.round((price + Number.EPSILON) * 100) / 100))
    setError(null)
  }
  return (
    <section className="dbg-paddles">
      <div className="dbg-head">
        <h1>Paddles</h1>
        <span className="muted small">{paddles?.length ?? 0} local · public/paddle.json</span>
        <div className="dbg-row">
          <button className="btn" disabled={locked || paddles === null} onClick={() => open()}>Add paddle</button>
          <button className="btn" disabled={locked || paddles === null} title="Write public/paddle-summary.json with only each paddle's id and specs" onClick={() => void runJob('paddle-summary')}>Generate summary</button>
          <button className="btn btn-primary" disabled={locked || paddles === null} onClick={() => void runJob('paddle-upload')}>Upload to R2</button>
        </div>
      </div>
      <p className="muted small">Save changes locally, then upload the full paddle list to publish it. PHP prices are preserved until you edit or calculate them. “Generate summary” writes <code>public/paddle-summary.json</code> (<code>id</code> + <code>specs</code> only) for the paddle-compare model.</p>
      {error && <p className="dbg-error" role="alert">{error}</p>}
      <p role="status" aria-live="polite">{message || (paddles === null && !error ? 'Loading paddles…' : '')}</p>
      <div className="filters"><label>Search paddles<input type="search" value={query} onChange={(e) => setQuery(e.target.value)} /></label></div>
      <JobLog lines={lines} status={status} />
      <PaddleCsvImport locked={locked} onBusy={setBusy} onApplied={(next) => { setPaddles(next); setForm(null); setEditing(null); setImageEditing(null); setMessage('') }} />
      <PaddleDiscovery locked={locked} onBusy={setBusy} onAdded={(next, text) => { setPaddles(next); setError(null); setMessage(text) }} />
      {form && (
        <form className="dbg-panel dbg-form" onSubmit={(e) => { e.preventDefault(); void save() }}>
          <h2 ref={editorHeading} tabIndex={-1}>{editing ? 'Edit paddle' : 'Add paddle'}</h2>
          <fieldset disabled={locked} className="dbg-paddle-fields dbg-grid">
            <label>Brand<input required value={form.brand} onChange={(e) => set('brand', e.target.value)} /></label>
            <label>Model<input required value={form.model} onChange={(e) => set('model', e.target.value)} /></label>
            <label>Original price<input type="number" min="0" step="any" required value={form.originalPrice} onChange={(e) => set('originalPrice', e.target.value)} /></label>
            <label>Currency<input required pattern="[A-Za-z]{3}" maxLength={3} title="Three-letter currency code, e.g. USD or PHP" value={form.currency} onChange={(e) => set('currency', e.target.value.toUpperCase())} /></label>
            <label>Exchange rate to PHP<input type="number" min="0.000001" step="any" required value={form.exchangeRateToPhp} onChange={(e) => set('exchangeRateToPhp', e.target.value)} /></label>
            <label>PHP price<input type="number" min="0" step="0.01" required value={form.pricePhp} onChange={(e) => set('pricePhp', e.target.value)} /></label>
            <div className="dbg-span"><button type="button" className="btn" onClick={calculate}>Calculate PHP price</button><p className="muted small">Original price × exchange rate, rounded to two decimal places. This replaces the PHP price only when clicked.</p></div>
            <label className="dbg-span">Specs<textarea rows={3} value={form.specs} onChange={(e) => set('specs', e.target.value)} /></label>
            <label>Product reference<input value={form.productReference} onChange={(e) => set('productReference', e.target.value)} /></label>
            <label>Source URL<input type="url" value={form.sourceUrl} onChange={(e) => set('sourceUrl', e.target.value)} /></label>
            <div className="dbg-row dbg-span"><button className="btn btn-primary">Save paddle</button><button type="button" className="btn" onClick={() => setForm(null)}>Cancel editing</button></div>
          </fieldset>
        </form>
      )}
      {paddles && paddles.length > 0 && <PaddleBrandImages paddles={paddles} disabled={busy || uploading} onBusyChange={setImageBusy}
        onSaved={(next, text) => { setPaddles(next); setError(null); setMessage(text) }} onError={(text) => { setError(text); setMessage('') }} />}
      {imagePaddle && <PaddleImageEditor key={`${imagePaddle.id}-${imageOpenRequest}`} paddle={imagePaddle} disabled={busy || uploading} onBusyChange={setImageBusy} nav={imageNav} onClose={() => setImageEditing(null)} onSaved={(saved) => setPaddles(current => (current ?? []).map(paddle => paddle.id === saved.id ? saved : paddle))} />}
      <div className="dbg-r2-sync" aria-live="polite">
        <strong>R2 sync</strong>
        {r2Loading && <span className="muted small">Checking R2…</span>}
        {r2Error && !r2Loading && <span className="dbg-error small">Could not read R2: {r2Error}</span>}
        {sync && !r2Loading && (
          <div className="dbg-r2-filters" role="group" aria-label="Filter by R2 sync status">
            {([['all', 'All', paddles?.length ?? 0, ''], ['unsynced', 'Needs upload', (paddles ?? []).filter(p => { const s = sync.byId.get(p.id); return s && (s.state !== 'synced' || s.imageMissing) }).length, ''],
              ['synced', 'Synced', sync.counts.synced, 'dbg-badge-ok'], ['changed', 'Changed', sync.counts.changed, 'dbg-badge-warn'], ['new', 'Not in R2', sync.counts.new, 'dbg-badge-info'],
              ['imageMissing', 'Image not uploaded', sync.counts.imageMissing, 'dbg-badge-error']] as [SyncFilter, string, number, string][]).map(([f, label, count, badge]) => (
              <button key={f} type="button" className={`btn btn-sm${syncFilter === f ? ' btn-primary' : ''}`} aria-pressed={syncFilter === f} disabled={!count && f !== 'all'} onClick={() => setSyncFilter(f)}>
                {badge && <span className={`dbg-badge ${badge}`} aria-hidden="true">●</span>} {label} <span className="muted">{count}</span>
              </button>
            ))}
          </div>
        )}
        {r2 && !r2Loading && <span className="muted small">{r2.remote ? `${r2.remote.length} in R2` : 'No paddle.json in R2 yet'} · checked {new Date(r2.checkedAt).toLocaleTimeString()}</span>}
        <button type="button" className="dbg-link small" disabled={r2Loading || uploading} onClick={checkR2}>{r2 || r2Error ? 'Check again' : 'Check R2'}</button>
      </div>
      {sync && sync.deleted.length > 0 && (
        <details className="dbg-r2-deleted small">
          <summary>{sync.deleted.length} paddle(s) are in R2 but deleted locally — the next upload removes them</summary>
          <ul>{sync.deleted.map(p => <li key={p.id}>{p.brand} · {p.model} <span className="muted">({p.id})</span></li>)}</ul>
        </details>
      )}
      <div className="dbg-table-wrap">
        <table className="dbg-table">
          <caption className="dbg-paddle-caption">
            {shown.length} matching paddles in {groups.length} brand{groups.length === 1 ? '' : 's'}
            {!filtering && groups.length > 0 && <> · <button type="button" className="dbg-link" onClick={() => setExpanded(new Set(groups.map(g => g.key)))}>Expand all</button> · <button type="button" className="dbg-link" onClick={() => setExpanded(new Set())}>Collapse all</button></>}
          </caption>
          <thead><tr><th>R2</th><th>Brand</th><th>Model</th><th>Original price</th><th>PHP price</th><th>Specs</th><th>Reference / source</th><th>Actions</th></tr></thead>
          <tbody>{groups.map(group => {
            const groupOpen = isOpen(group.key)
            const summary = sync ? group.paddles.reduce((acc, p) => { const st = sync.byId.get(p.id); if (st) { acc[st.state]++; if (st.imageMissing) acc.image++ } return acc }, { synced: 0, changed: 0, new: 0, image: 0 }) : null
            return (<Fragment key={group.key}>
            <tr className="dbg-brand-row">
              <td colSpan={8}>
                <button type="button" className="dbg-brand-toggle" aria-expanded={groupOpen} disabled={filtering} onClick={() => toggleGroup(group.key)}>
                  <span className="dbg-brand-caret" aria-hidden="true">{groupOpen ? '▾' : '▸'}</span>
                  <strong>{group.brand}</strong> <span className="muted small">{group.paddles.length} paddle{group.paddles.length === 1 ? '' : 's'}</span>
                </button>
                {summary && <span className="dbg-brand-sync">
                  {summary.synced === group.paddles.length && !summary.image ? <span className="dbg-badge dbg-badge-ok">All synced</span> : <>
                    {summary.changed > 0 && <span className="dbg-badge dbg-badge-warn">{summary.changed} changed</span>}
                    {summary.new > 0 && <span className="dbg-badge dbg-badge-info">{summary.new} not in R2</span>}
                    {summary.image > 0 && <span className="dbg-badge dbg-badge-error">{summary.image} image{summary.image === 1 ? '' : 's'} not uploaded</span>}
                  </>}
                </span>}
              </td>
            </tr>
            {groupOpen && group.paddles.map((paddle) => {
            const status = sync?.byId.get(paddle.id)
            const diffOpen = openDiff === paddle.id && !!status?.diffs.length
            return (<Fragment key={paddle.id}>
            <tr className={editing === paddle.id && form ? 'active' : ''}>
              <td className="dbg-r2-cell">{!status ? <span className="muted small">{r2Loading ? '…' : '—'}</span> : <>
                {status.state === 'changed'
                  ? <button type="button" className={`dbg-badge ${SYNC_BADGE.changed} dbg-badge-button`} aria-expanded={diffOpen} title="Show what differs from R2" onClick={() => setOpenDiff(diffOpen ? null : paddle.id)}>{status.diffs.length} change{status.diffs.length > 1 ? 's' : ''} {diffOpen ? '▴' : '▾'}</button>
                  : <span className={`dbg-badge ${SYNC_BADGE[status.state]}`}>{SYNC_LABEL[status.state]}</span>}
                {status.imageMissing && <div><span className="dbg-badge dbg-badge-error" title="This image file is not in R2 yet">Image not uploaded</span></div>}
              </>}</td>
              <td>{paddle.image && <img className="dbg-paddle-thumb" src={paddle.image.src} alt={`Paddle image: ${paddle.brand} ${paddle.model}`} />}{paddle.brand}{paddle.image && <div className="muted small">{paddle.image.src.startsWith(`/paddles/${paddleBrandImageDir(paddle.brand)}/`) ? 'Brand image' : 'Own image'}</div>}</td><td>{paddle.model}</td>
              <td>{paddle.currency} {paddle.originalPrice.toLocaleString('en-PH', { minimumFractionDigits: 2 })}<div className="muted small">Rate: {paddle.exchangeRateToPhp}</div></td>
              <td>₱{paddle.pricePhp.toLocaleString('en-PH', { minimumFractionDigits: 2 })}</td><td className="dbg-paddle-specs">{paddle.specs || '—'}</td>
              <td>{paddle.productReference || '—'}{paddle.sourceUrl && <div className="dbg-paddle-source">{paddle.sourceUrl}</div>}</td>
              <td><div className="dbg-row">
                <button className="dbg-link" disabled={locked} aria-label={`Edit ${paddle.brand} ${paddle.model}`} onClick={() => open(paddle)}>Edit</button>
                <button className="dbg-link" disabled={locked} aria-label={`Images for ${paddle.brand} ${paddle.model}`} onClick={() => openImages(paddle.id)}>Images</button>
                {confirmDelete === paddle.id ? <><span>Delete {paddle.brand} {paddle.model}?</span><button className="dbg-link dbg-danger" disabled={locked} onClick={() => void remove(paddle.id)}>Confirm delete</button><button className="dbg-link" disabled={locked} onClick={() => setConfirmDelete(null)}>Cancel delete</button></> : <button className="dbg-link dbg-danger" disabled={locked} aria-label={`Delete ${paddle.brand} ${paddle.model}`} onClick={() => setConfirmDelete(paddle.id)}>Delete</button>}
              </div></td>
            </tr>
            {diffOpen && status && (
              <tr className="dbg-r2-diff"><td colSpan={8}>
                <table className="dbg-r2-diff-table"><thead><tr><th>Field</th><th>In R2 (published)</th><th>Local</th></tr></thead>
                  <tbody>{status.diffs.map(d => <tr key={d.field}><td>{d.field}</td><td className="dbg-csv-old">{d.remote}</td><td><strong>{d.local}</strong></td></tr>)}</tbody>
                </table>
              </td></tr>
            )}
            </Fragment>)
          })}
            </Fragment>)
          })}</tbody>
        </table>
        {paddles !== null && shown.length === 0 && <p className="dbg-empty">{paddles.length ? (syncFilter !== 'all' ? 'No paddles with this R2 status.' : 'No matching paddles.') : 'No paddles yet. Add your first paddle.'}</p>}
      </div>
    </section>
  )
}
