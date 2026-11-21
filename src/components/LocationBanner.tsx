import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { courtsWithin } from '../data/courts.ts'
import type { Coordinates, CourtIndexItem } from '../types/court.ts'
import { NearbyCard } from './NearbyCard.tsx'
import { NearbyMap } from './NearbyMap.tsx'
import { Icon } from './Icon.tsx'

export type LocationState =
  | { status: 'locating' }
  | { status: 'error'; message: string }
  | { status: 'ready'; coordinates: Coordinates; accuracy: number }

export function LocationBanner({ location, courts, courtsError, onRetry, onBack }: {
  location: LocationState
  courts: CourtIndexItem[] | null
  courtsError: boolean
  onRetry: () => void
  onBack: () => void
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  const [highlight, setHighlight] = useState<string | null>(null)
  const coordinates = location.status === 'ready' ? location.coordinates : null
  const nearby = useMemo(() => coordinates && courts ? courtsWithin({ slug: '', coordinates }, courts, 5) : [], [coordinates, courts])
  useEffect(() => { heading.current?.focus() }, [])
  return (
    <div className="wrap location-banner">
      <div className="location-heading">
        <div><p className="eyebrow">YOUR LOCATION. YOUR NEXT GAME.</p><h1 ref={heading} tabIndex={-1}>Your next game, nearby.</h1><p className="muted">Explore pickleball courts within 5 km of your current location.</p></div>
        <div className="location-actions"><button type="button" className="btn btn-outline" onClick={onBack}>Back to search</button><button type="button" className="btn btn-primary" onClick={onRetry} disabled={location.status === 'locating'}><Icon name="nav" />{location.status === 'error' ? 'Try location again' : location.status === 'locating' ? 'Locating…' : 'Update location'}</button></div>
      </div>
      <div className={location.status === 'locating' ? 'location-placeholder' : 'sr-only'} role="status" aria-live="polite" aria-atomic="true">
        {location.status === 'locating' ? <><Icon name="nav" /><p>Finding your location…</p><span className="small muted">Allow location access in your browser to find nearby courts.</span></> : location.status === 'ready' ? courtsError ? 'Your location was found, but nearby court data could not be loaded.' : !courts ? 'Your location was found. Loading nearby courts…' : `Location found. ${nearby.length} court${nearby.length === 1 ? '' : 's'} within 5 km, nearest first.` : ''}
      </div>
      {location.status === 'error' && <div className="empty-state" role="alert"><Icon name="nav" /><h2>We couldn’t find your location</h2><p>{location.message}</p><Link className="text-link" to="/courts">Browse all courts →</Link></div>}
      {location.status === 'ready' && <>
        <NearbyMap location={location.coordinates} nearby={nearby} radiusKm={5} highlight={highlight} fullscreen />
        <p className="location-note small muted">The blue marker is your location. Distances are measured in a straight line.{location.accuracy > 1000 && ' Your location is approximate. Enable precise location for more accurate results.'}</p>
        <section aria-labelledby="nearby-results-heading" className="location-results">
          <div className="section-heading"><div><h2 id="nearby-results-heading">Courts within 5 km</h2><p>{courtsError ? 'Nearby court data could not be loaded.' : !courts ? 'Loading nearby courts…' : `${nearby.length} court${nearby.length === 1 ? '' : 's'} within 5 km`}</p></div><span className="small muted">Nearest first</span></div>
          {courtsError && <div className="empty-state" role="alert"><p>Check your connection, or explore the court directory.</p><Link className="btn btn-outline" to="/courts">Browse all courts</Link></div>}
          {courts && nearby.length === 0 && <div className="empty-state"><h3>No courts within 5 km yet</h3><p>Try updating your location or explore courts in another area.</p><Link className="btn btn-outline" to="/courts">Browse all courts</Link></div>}
          <div className="ncards">{nearby.map(({ court, km }, index) => <NearbyCard key={court.slug} court={court} km={km} index={index + 1} onHover={setHighlight} />)}</div>
        </section>
      </>}
    </div>
  )
}
