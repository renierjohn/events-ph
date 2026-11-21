import { Link } from 'react-router'
import { directionsUrl, distanceLabel } from '../data/courts.ts'
import type { CourtIndexItem } from '../types/court.ts'
import { Stars } from './Stars.tsx'

export function NearbyCard({
  court,
  km,
  index,
  onHover,
}: {
  court: CourtIndexItem
  km?: number
  index?: number
  onHover?: (slug: string | null) => void
}) {
  return (
    <article className="ncard" onMouseEnter={() => onHover?.(court.slug)} onMouseLeave={() => onHover?.(null)} onFocus={() => onHover?.(court.slug)} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onHover?.(null) }}>
      <Link to={`/courts/${court.slug}`} className="ncard-img-link" tabIndex={-1} aria-hidden="true">
        {index != null && <span className="ncard-num">{index}</span>}
        {km != null && <span className="ncard-dist">{distanceLabel(km)}</span>}
        {court.thumbnail ? (
          <img className="ncard-img" src={court.thumbnail} alt="" width={400} height={240} loading="lazy" />
        ) : (
          <div className="ncard-img card-img-empty">🏓</div>
        )}
      </Link>
      <div className="ncard-body">
        <h3 className="ncard-title">{court.name}</h3>
        {km != null && <span className="sr-only">{distanceLabel(km)}</span>}
        <Stars rating={court.rating} reviews={court.reviews} />
        {court.address && <p className="ncard-addr">{court.address}</p>}
        <div className="ncard-actions">
          <Link className="btn btn-primary" to={`/courts/${court.slug}`}>
            Visit
          </Link>
          <a className="btn btn-outline" href={directionsUrl(court)} target="_blank" rel="noopener">
            Directions
          </a>
        </div>
      </div>
    </article>
  )
}
