import { directionsUrl, websiteLabel } from '../data/courts.ts'
import type { Court } from '../types/court.ts'

export function CourtActions({ court }: { court: Court }) {
  return (
    <div className="actions">
      <a className="btn btn-primary" href={directionsUrl(court)} target="_blank" rel="noopener">
        Directions
      </a>
      {court.phone && (
        <a className="btn" href={`tel:${court.phone.replace(/[^\d+]/g, '')}`}>
          Call
        </a>
      )}
      {court.website && (
        <a className="btn" href={court.website} target="_blank" rel="noopener nofollow">
          {websiteLabel(court.website)}
        </a>
      )}
    </div>
  )
}
