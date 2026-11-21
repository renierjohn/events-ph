import { useEffect, useState } from 'react'
import type { CourtImage } from '../types/court.ts'

/** Large photo with a thumbnail strip; clicking the large photo opens a lightbox. */
export function Gallery({ images, name }: { images: CourtImage[]; name: string }) {
  const [current, setCurrent] = useState(0)
  const [zoom, setZoom] = useState(false)
  const n = images.length
  useEffect(() => {
    if (!zoom) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoom(false)
      if (e.key === 'ArrowRight') setCurrent((i) => (i + 1) % n)
      if (e.key === 'ArrowLeft') setCurrent((i) => (i - 1 + n) % n)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [zoom, n])
  if (!n) return null
  const img = images[Math.min(current, n - 1)]
  return (
    <div className="gal">
      <button type="button" className="gal-main" onClick={() => setZoom(true)} aria-label="Enlarge photo">
        <img data-testid="gallery-main" src={img.src} alt={`${name} photo ${current + 1}`} width={800} height={450} />
      </button>
      {n > 1 && (
        <div className="gal-thumbs">
          {images.map((x, i) => (
            <button
              key={x.file}
              type="button"
              className={`gal-thumb${i === current ? ' active' : ''}`}
              aria-label={`Show photo ${i + 1}`}
              onClick={() => setCurrent(i)}
            >
              <img src={x.src} alt="" width={128} height={128} loading="lazy" />
            </button>
          ))}
        </div>
      )}
      {zoom && (
        <div className="lightbox" role="dialog" aria-label={`${name} photos`} onClick={() => setZoom(false)}>
          <img src={img.src} alt={`${name} photo ${current + 1}`} />
          <span className="lightbox-count">
            {current + 1} / {n}
          </span>
        </div>
      )}
    </div>
  )
}
