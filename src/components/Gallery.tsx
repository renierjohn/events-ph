import { useEffect, useState } from 'react'
import type { CourtImage } from '../types/court.ts'

export function Gallery({ images, name }: { images: CourtImage[]; name: string }) {
  const [open, setOpen] = useState<number | null>(null)
  useEffect(() => {
    if (open === null) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(null)
      if (e.key === 'ArrowRight') setOpen((i) => (i === null ? i : (i + 1) % images.length))
      if (e.key === 'ArrowLeft') setOpen((i) => (i === null ? i : (i - 1 + images.length) % images.length))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, images.length])
  if (!images.length) return null
  return (
    <>
      <div className={`gallery gallery-${Math.min(images.length, 5)}`}>
        {images.slice(0, 5).map((img, i) => (
          <button key={img.file} type="button" className="gallery-item" onClick={() => setOpen(i)}>
            <img src={img.src} alt={`${name} photo ${i + 1}`} loading={i ? 'lazy' : 'eager'} />
          </button>
        ))}
      </div>
      {open !== null && (
        <div className="lightbox" role="dialog" aria-label={`${name} photos`} onClick={() => setOpen(null)}>
          <img src={images[open].src} alt={`${name} photo ${open + 1}`} />
          <span className="lightbox-count">
            {open + 1} / {images.length}
          </span>
        </div>
      )}
    </>
  )
}
