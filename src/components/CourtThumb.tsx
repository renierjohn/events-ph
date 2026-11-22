import { useState } from 'react'

/** Court photo, or the Events PH logo when there's no photo (or it fails to load). */
export function CourtThumb({ src, className, width, height }: { src: string | null; className: string; width: number; height: number }) {
  const [failed, setFailed] = useState<string | null>(null)
  if (src && failed !== src) return <img className={className} src={src} alt="" loading="lazy" width={width} height={height} onError={() => setFailed(src)} />
  return (
    <div className={`${className} card-img-empty`} aria-hidden="true">
      <img className="card-img-logo" src="/logo.png" alt="" width={64} height={64} loading="lazy" />
    </div>
  )
}
