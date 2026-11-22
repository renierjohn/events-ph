import { useEffect, useRef, useState } from 'react'
import type { Paddle, PaddleImageCandidate } from '../types/paddle.ts'
import { paddleSourceUrl } from '../data/paddles.ts'
import { api } from './api.ts'

type Nav = { position: number; total: number; onPrevious?: () => void; onNext?: () => void }
type Props = { paddle: Paddle; disabled: boolean; onSaved: (paddle: Paddle) => void; onClose: () => void; onBusyChange?: (busy: boolean) => void; nav?: Nav }

function defaultQuery(paddle: Paddle) {
  const brand = paddle.brand.trim()
  const model = paddle.model.split(/[(/,;|]/)[0].trim()
  const product = model.toLowerCase().startsWith(brand.toLowerCase()) ? model : `${brand} ${model}`
  return /pickleball paddle/i.test(product) ? product : `${product} pickleball paddle`
}

export default function PaddleImageEditor({ paddle, disabled, onSaved, onClose, onBusyChange, nav }: Props) {
  const heading = useRef<HTMLHeadingElement>(null)
  const [query, setQuery] = useState(() => defaultQuery(paddle))
  const [imageUrl, setImageUrl] = useState('')
  const [results, setResults] = useState<PaddleImageCandidate[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [confirmRemove, setConfirmRemove] = useState(false)
  const locked = disabled || busy
  useEffect(() => {
    heading.current?.focus()
    heading.current?.scrollIntoView({ block: 'start' })
  }, [])
  // Alt+← / Alt+→ switch paddles without leaving the keyboard (ignored while typing a plain arrow).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || locked) return
      if (e.key === 'ArrowLeft' && nav?.onPrevious) { e.preventDefault(); nav.onPrevious() }
      if (e.key === 'ArrowRight' && nav?.onNext) { e.preventDefault(); nav.onNext() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [locked, nav])
  const perform = async (label: string, action: () => Promise<void>) => {
    if (locked) return
    setBusy(true)
    onBusyChange?.(true)
    setError(null)
    setMessage(label)
    try { await action() }
    catch (e) { setError((e as Error).message); setMessage('') }
    finally { setBusy(false); onBusyChange?.(false) }
  }
  const saveImage = async (save: () => Promise<Paddle>, removed = false) => {
    onSaved(await save())
    setConfirmRemove(false)
    setMessage(removed ? 'Image removed locally. Upload to R2 to publish.' : 'Image saved locally. Upload to R2 to publish.')
  }
  const importImage = (url: string, pageUrl?: string) => {
    if (!paddleSourceUrl(url)) { setError('Enter a direct HTTP or HTTPS image URL. You can also upload a local file.'); return }
    void perform('Importing image…', () => saveImage(() => api.importPaddleImage(paddle.id, url, pageUrl)))
  }
  const currentSource = paddle.image && paddleSourceUrl(paddle.image.pageUrl || paddle.image.sourceUrl)
  return (
    <section className="dbg-panel dbg-paddle-images" aria-labelledby={`paddle-images-${paddle.id}`}>
      <div className="dbg-head"><h2 id={`paddle-images-${paddle.id}`} ref={heading} tabIndex={-1}>Images for {paddle.brand} {paddle.model}</h2><div className="dbg-row dbg-paddle-nav">
        {nav && <>
          <button type="button" className="btn" disabled={locked || !nav.onPrevious} onClick={nav.onPrevious} aria-label="Previous paddle" title="Previous paddle (Alt+←)">← Previous</button>
          <span className="muted small" aria-live="polite">{nav.position} of {nav.total}</span>
          <button type="button" className="btn" disabled={locked || !nav.onNext} onClick={nav.onNext} aria-label="Next paddle" title="Next paddle (Alt+→)">Next →</button>
        </>}
        <button className="dbg-link" disabled={locked} onClick={onClose}>Close images</button>
      </div></div>
      <p className="muted small">Choose an image that matches this paddle. Source details are saved with imported images.</p>
      {paddle.image ? <div className="dbg-paddle-current"><img src={paddle.image.src} alt={`Current image for ${paddle.brand} ${paddle.model}`} /><div>
        {currentSource && <a href={currentSource} target="_blank" rel="noopener noreferrer">Current image source ↗</a>}
        <div className="dbg-row">{confirmRemove ? <><span>Remove this image?</span><button className="dbg-link dbg-danger" disabled={locked} onClick={() => void perform('Removing image…', () => saveImage(() => api.removePaddleImage(paddle.id), true))}>Confirm remove image</button><button className="dbg-link" disabled={locked} onClick={() => setConfirmRemove(false)}>Keep image</button></> : <button className="dbg-link dbg-danger" disabled={locked} onClick={() => setConfirmRemove(true)}>Remove image</button>}</div>
      </div></div> : <p className="muted">No image selected.</p>}
      {error && <div className="dbg-error" role="alert"><p>{error}</p><p>Upload a local image or import a direct image URL below if search is unavailable.</p></div>}
      <p role="status" aria-live="polite">{message}</p>
      <form className="dbg-form" onSubmit={(e) => { e.preventDefault(); void perform('Searching Google Images…', async () => { setResults(null); const response = await api.searchPaddleImages(paddle.id, query.trim()); setResults(response.results); setMessage(`${response.results.length} image results. Choose an image to import.`) }) }}>
        <label>Image search query<input required disabled={locked} value={query} onChange={(e) => setQuery(e.target.value)} /></label>
        <div className="dbg-row"><button className="btn" disabled={locked}>Search Google Images</button><a href={`https://www.google.com/search?udm=2&q=${encodeURIComponent(query.trim())}`} target="_blank" rel="noopener noreferrer">Open Google Images</a></div>
      </form>
      {results !== null && <div className="dbg-paddle-image-results">{results.length === 0 ? <p>No images found. Try a shorter brand and model query, or upload a local image.</p> : results.map((candidate, index) => {
        const source = paddleSourceUrl(candidate.pageUrl || candidate.imageUrl)
        const thumbnail = paddleSourceUrl(candidate.thumbnailUrl)
        return <article key={`${candidate.imageUrl}-${index}`} className="dbg-paddle-image-result">
          {thumbnail ? <img src={thumbnail} alt={candidate.title || `Image result ${index + 1}`} loading="lazy" referrerPolicy="no-referrer" /> : <p>Preview unavailable</p>}
          <p>{candidate.title || 'Paddle image'}</p>
          <div className="dbg-row">{source && <a href={source} target="_blank" rel="noopener noreferrer">Image source</a>}<button className="btn" disabled={locked || !paddleSourceUrl(candidate.imageUrl)} onClick={() => importImage(candidate.imageUrl, candidate.pageUrl)}>Use image</button></div>
        </article>
      })}</div>}
      <div className="dbg-paddle-image-fallbacks">
        <form className="dbg-form" onSubmit={(e) => { e.preventDefault(); importImage(imageUrl.trim()) }}>
          <label>Image URL<input type="url" required disabled={locked} value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="https://example.com/paddle.jpg" /></label>
          <div><button className="btn" disabled={locked}>Import image URL</button></div>
        </form>
        <label className="dbg-paddle-upload-label">Upload image file<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" disabled={locked} onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void perform('Uploading image locally…', () => saveImage(() => api.uploadPaddleImage(paddle.id, file))) }} /></label>
      </div>
    </section>
  )
}
