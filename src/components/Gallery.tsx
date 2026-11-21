import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { CourtImage } from '../types/court.ts'

export function Gallery({ images, name }: { images: CourtImage[]; name: string }) {
  const [current, setCurrent] = useState(0)
  const [zoom, setZoom] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const dialog = useRef<HTMLDivElement>(null)
  const close = useRef<HTMLButtonElement>(null)
  const n = images.length
  useEffect(() => {
    if (!zoom) return
    const returnFocus = trigger.current
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    // Inert the app beneath the portal, including for screen reader navigation.
    const root = document.getElementById('root')
    const wasInert = root?.inert ?? false
    if (root) root.inert = true
    close.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); setZoom(false) }
      if (n > 1 && e.key === 'ArrowRight') { e.preventDefault(); setCurrent(i => (i + 1) % n) }
      if (n > 1 && e.key === 'ArrowLeft') { e.preventDefault(); setCurrent(i => (i - 1 + n) % n) }
      if (e.key === 'Tab') {
        const buttons = dialog.current?.querySelectorAll<HTMLButtonElement>('button')
        if (!buttons?.length) return
        const first = buttons[0], last = buttons[buttons.length - 1]
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = previousOverflow
      if (root) root.inert = wasInert
      returnFocus?.focus()
    }
  }, [zoom, n])
  if (!n) return null
  const index = Math.min(current, n - 1)
  const img = images[index]
  const move = (step: number) => setCurrent(i => (Math.min(i, n - 1) + step + n) % n)
  return (
    <div className="gal">
      <button ref={trigger} type="button" className="gal-main" onClick={() => setZoom(true)} aria-label="Enlarge photo" aria-haspopup="dialog">
        <img data-testid="gallery-main" src={img.src} alt={`${name} photo ${index + 1}`} width={800} height={450} />
        <span className="gallery-hint" aria-hidden="true">⤢ View photos · {index + 1} / {n}</span>
      </button>
      {n > 1 && <div className="gal-thumbs" role="group" aria-label="Choose a court photo">{images.map((x, i) => <button key={x.file} type="button" className={`gal-thumb${i === index ? ' active' : ''}`} aria-label={`Show photo ${i + 1}`} aria-pressed={i === index} onClick={() => setCurrent(i)}><img src={x.src} alt="" width={128} height={128} loading="lazy" /></button>)}</div>}
      {zoom && createPortal(
        <div className="lightbox" onClick={e => { if (e.target === e.currentTarget) setZoom(false) }}>
          <div className="lightbox-dialog" ref={dialog} role="dialog" aria-modal="true" aria-label={`${name} photos`}>
            <button ref={close} type="button" className="lightbox-close" aria-label="Close photos" onClick={() => setZoom(false)}>✕</button>
            <img src={img.src} alt={`${name} photo ${index + 1}`} />
            <div className="lightbox-toolbar">
              {n > 1 && <button type="button" className="btn" aria-label="Previous photo" onClick={() => move(-1)}>← Previous</button>}
              <span role="status" aria-live="polite">{index + 1} / {n}</span>
              {n > 1 && <button type="button" className="btn" aria-label="Next photo" onClick={() => move(1)}>Next →</button>}
            </div>
            <p className="lightbox-help">Use arrow keys to browse · Escape to close</p>
          </div>
        </div>, document.body
      )}
    </div>
  )
}
