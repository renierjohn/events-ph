import { Link } from 'react-router'
import { directionsUrl } from '../data/courts.ts'
import type { CourtIndexItem } from '../types/court.ts'
import { Stars } from './Stars.tsx'

export function NearbyCard({ court }: { court: CourtIndexItem }) {
  return (
    <article className="ncard">
      <Link to={`/courts/${court.slug}`} className="ncard-img-link" tabIndex={-1} aria-hidden="true">
        {court.thumbnail ? (
          <img className="ncard-img" src={court.thumbnail} alt="" width={400} height={240} loading="lazy" />
        ) : (
          <div className="ncard-img card-img-empty">🏓</div>
        )}
      </Link>
      <div className="ncard-body">
        <h3 className="ncard-title">{court.name}</h3>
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
