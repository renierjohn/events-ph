import { directionsUrl, websiteLabel } from '../data/courts.ts'
import type { Court } from '../types/court.ts'
import { Icon } from './Icon.tsx'

/** Sidebar actions: Directions (primary), Website/Facebook (outline), Call (icon). Missing data hides a button. */
export function CourtActions({ court }: { court: Court }) {
  return (
    <div className="actions">
      <a className="btn btn-primary act-main" href={directionsUrl(court)} target="_blank" rel="noopener">
        <Icon name="nav" />
        Directions
      </a>
      {court.website && (
        <a className="btn btn-outline act-main" href={court.website} target="_blank" rel="noopener nofollow">
          {websiteLabel(court.website)}
        </a>
      )}
      {court.phone && (
        <a className="btn btn-outline act-icon" href={`tel:${court.phone.replace(/[^\d+]/g, '')}`} aria-label="Call" title="Call">
          <Icon name="phone" />
        </a>
      )}
    </div>
  )
}
