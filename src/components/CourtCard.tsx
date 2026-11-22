import { Link } from 'react-router'
import type { CourtIndexItem } from '../types/court.ts'
import { Stars } from './Stars.tsx'
import { CourtThumb } from './CourtThumb.tsx'

export function CourtCard({ court }: { court: CourtIndexItem }) {
  return (
    <Link to={`/courts/${court.slug}`} className="card">
      <CourtThumb className="card-img" src={court.thumbnail} width={400} height={250} />
      <div className="card-body">
        <h3 className="card-title">{court.name}</h3>
        <Stars rating={court.rating} reviews={court.reviews} />
        <p className="card-meta">
          <span className="chip">{court.city}</span>
        </p>
        <span className="card-cta">Explore court <span aria-hidden="true">↗</span></span>
      </div>
    </Link>
  )
}
