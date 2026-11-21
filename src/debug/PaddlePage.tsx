import { useEffect, useRef, useState } from 'react'
import type { Paddle, PaddleInput } from '../types/paddle.ts'
import { api, useJobLog } from './api.ts'
import { JobLog } from './JobLog.tsx'
import PaddleImageEditor from './PaddleImageEditor.tsx'

type Form = { [K in keyof PaddleInput]: string }
const emptyForm: Form = { brand: '', model: '', originalPrice: '0', currency: 'USD', exchangeRateToPhp: '1', pricePhp: '0', specs: '', productReference: '', sourceUrl: '' }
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
  const { lines, status } = useJobLog(jobId, (result) => {
    setUploading(false)
    if (result === 'done') setMessage('Paddles uploaded to R2.')
    else {
      setMessage('')
      setError(`Paddle upload ${result}. See the log for details.`)
    }
  })
  useEffect(() => {
    if (editorFocusRequest === 0) return
    editorHeading.current?.focus()
    editorHeading.current?.scrollIntoView({ block: 'start' })
  }, [editorFocusRequest])
  useEffect(() => {
    let active = true
    api.paddles().then((data) => { if (active) setPaddles(data) }).catch((e: Error) => { if (active) setError(e.message) })
    return () => { active = false }
  }, [])
  const locked = busy || uploading || imageBusy
  const imagePaddle = paddles?.find(paddle => paddle.id === imageEditing)
  const needle = query.trim().toLowerCase()
  const shown = (paddles ?? []).filter((paddle) => Object.values(paddle).join(' ').toLowerCase().includes(needle))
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
  const upload = async () => {
    if (locked) return
    setUploading(true)
    setError(null)
    setMessage('Uploading paddles to R2…')
    try { setJobId((await api.startJob({ kind: 'paddle-upload' })).id) }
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
          <button className="btn btn-primary" disabled={locked || paddles === null} onClick={() => void upload()}>Upload to R2</button>
        </div>
      </div>
      <p className="muted small">Save changes locally, then upload the full paddle list to publish it. PHP prices are preserved until you edit or calculate them.</p>
      {error && <p className="dbg-error" role="alert">{error}</p>}
      <p role="status" aria-live="polite">{message || (paddles === null && !error ? 'Loading paddles…' : '')}</p>
      <div className="filters"><label>Search paddles<input type="search" value={query} onChange={(e) => setQuery(e.target.value)} /></label></div>
      <JobLog lines={lines} status={status} />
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
      {imagePaddle && <PaddleImageEditor key={`${imagePaddle.id}-${imageOpenRequest}`} paddle={imagePaddle} disabled={busy || uploading} onBusyChange={setImageBusy} onClose={() => setImageEditing(null)} onSaved={(saved) => setPaddles(current => (current ?? []).map(paddle => paddle.id === saved.id ? saved : paddle))} />}
      <div className="dbg-table-wrap">
        <table className="dbg-table">
          <caption className="dbg-paddle-caption">{shown.length} matching paddles</caption>
          <thead><tr><th>Brand</th><th>Model</th><th>Original price</th><th>PHP price</th><th>Specs</th><th>Reference / source</th><th>Actions</th></tr></thead>
          <tbody>{shown.map((paddle) => (
            <tr key={paddle.id} className={editing === paddle.id && form ? 'active' : ''}>
              <td>{paddle.image && <img className="dbg-paddle-thumb" src={paddle.image.src} alt={`Paddle image: ${paddle.brand} ${paddle.model}`} />}{paddle.brand}</td><td>{paddle.model}</td>
              <td>{paddle.currency} {paddle.originalPrice.toLocaleString('en-PH', { minimumFractionDigits: 2 })}<div className="muted small">Rate: {paddle.exchangeRateToPhp}</div></td>
              <td>₱{paddle.pricePhp.toLocaleString('en-PH', { minimumFractionDigits: 2 })}</td><td className="dbg-paddle-specs">{paddle.specs || '—'}</td>
              <td>{paddle.productReference || '—'}{paddle.sourceUrl && <div className="dbg-paddle-source">{paddle.sourceUrl}</div>}</td>
              <td><div className="dbg-row">
                <button className="dbg-link" disabled={locked} aria-label={`Edit ${paddle.brand} ${paddle.model}`} onClick={() => open(paddle)}>Edit</button>
                <button className="dbg-link" disabled={locked} aria-label={`Images for ${paddle.brand} ${paddle.model}`} onClick={() => { setForm(null); setEditing(null); setImageEditing(paddle.id); setImageOpenRequest(request => request + 1); setConfirmDelete(null) }}>Images</button>
                {confirmDelete === paddle.id ? <><span>Delete {paddle.brand} {paddle.model}?</span><button className="dbg-link dbg-danger" disabled={locked} onClick={() => void remove(paddle.id)}>Confirm delete</button><button className="dbg-link" disabled={locked} onClick={() => setConfirmDelete(null)}>Cancel delete</button></> : <button className="dbg-link dbg-danger" disabled={locked} aria-label={`Delete ${paddle.brand} ${paddle.model}`} onClick={() => setConfirmDelete(paddle.id)}>Delete</button>}
              </div></td>
            </tr>
          ))}</tbody>
        </table>
        {paddles !== null && shown.length === 0 && <p className="dbg-empty">{paddles.length ? 'No matching paddles.' : 'No paddles yet. Add your first paddle.'}</p>}
      </div>
    </section>
  )
}
