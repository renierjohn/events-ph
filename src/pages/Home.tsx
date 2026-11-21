import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { CourtSearch } from '../components/CourtSearch.tsx'
import { CourtCard } from '../components/CourtCard.tsx'
import { useCourts } from '../data/courts.ts'
import { SITE_NAME } from '../data/seo.ts'
import { LocationBanner, type LocationState } from '../components/LocationBanner.tsx'

export default function Home() {
  const { courts, error } = useCourts()
  const [location, setLocation] = useState<LocationState | null>(null)
  const locationButton = useRef<HTMLButtonElement>(null)
  const request = useRef(0)
  const restoreFocus = useRef(false)
  useEffect(() => () => { request.current++ }, [])
  useEffect(() => {
    if (!location && restoreFocus.current) {
      locationButton.current?.focus()
      restoreFocus.current = false
    }
  }, [location])
  const locate = () => {
    const id = ++request.current
    setLocation({ status: 'locating' })
    if (!navigator.geolocation) {
      setLocation({ status: 'error', message: 'Your browser doesn’t support location access. Search for a city or court instead.' })
      return
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (request.current === id) setLocation({ status: 'ready', coordinates: { lat: coords.latitude, lng: coords.longitude }, accuracy: coords.accuracy })
      },
      ({ code }) => {
        if (request.current !== id) return
        const message = code === 1
          ? 'Location access was denied. Allow location access in your browser settings, then try again, or search by city.'
          : code === 3 ? 'Finding your location timed out. Please try again or search by city.'
          : 'Your location is unavailable right now. Check that location services are enabled, then try again.'
        setLocation({ status: 'error', message })
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    )
  }
  const backToSearch = () => {
    request.current++
    restoreFocus.current = true
    setLocation(null)
  }
  const cities = useMemo(() => {
    const counts = new Map<string, number>()
    courts?.forEach(c => { if (c.city) counts.set(c.city, (counts.get(c.city) ?? 0) + 1) })
    return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 6)
  }, [courts])
  const featured = useMemo(() => [...(courts ?? [])].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || (b.reviews ?? 0) - (a.reviews ?? 0)).slice(0, 4), [courts])
  useEffect(() => { document.title = `Pickleball Courts in the Philippines | ${SITE_NAME}` }, [])
  return (
    <main>
      <section className={`hero${location ? ' hero-nearby' : ''}`}>
        {location ? <LocationBanner location={location} courts={courts} courtsError={error} onRetry={locate} onBack={backToSearch} /> :
        <div className="wrap hero-layout">
          <div className="hero-copy">
            <p className="eyebrow"><span className="live-dot" /> YOUR NEXT GAME STARTS HERE</p>
            <h1>Find your court.<br /><span className="hero-accent">Make your move.</span></h1>
            <p className="lead">Discover pickleball courts across the Philippines. Find your spot, bring your people, and get out and play.</p>
            <CourtSearch courts={courts} onLocate={locate} locationButtonRef={locationButton} />
            <Link className="hero-browse" to="/courts">Explore all courts <span aria-hidden="true">↗</span></Link>
            <div className="hero-facts"><span>Photos & venue details</span><span>Local court discovery</span><span>Directions in a tap</span></div>
          </div>
          <div className="court-art" aria-hidden="true">
            <div className="art-label">GOOD DAYS START ON COURT.</div>
            <div className="court-drawing"><div className="court-kitchen" /><div className="court-net" /><div className="court-center court-center-top" /><div className="court-center court-center-bottom" /><div className="court-ball" /></div>
            <span className="art-caption">PICKLEBALL / PHILIPPINES</span>
            <span className="art-sticker">Meet you<br />at the court ↗</span>
          </div>
        </div>}
      </section>
      <section className="wrap discovery-section" aria-labelledby="cities-heading">
        <div className="section-heading"><div><p className="eyebrow">PLAY LOCAL</p><h2 id="cities-heading">A court closer to you.</h2></div><Link className="text-link" to="/courts">All locations →</Link></div>
        {error && <p role="status">Court locations are unavailable right now. <Link to="/courts">Try the court directory</Link>.</p>}
        {!courts && !error && <p role="status">Finding places to play…</p>}
        <div className="city-grid">{cities.map(([city, count], i) => <Link className="city-card" key={city} to={`/courts?city=${encodeURIComponent(city)}`}><span className="city-index" aria-hidden="true">0{i + 1}</span><div><h3>{city}</h3><span>{count} {count === 1 ? 'court' : 'courts'} to discover</span></div><span className="city-arrow" aria-hidden="true">↗</span></Link>)}</div>
      </section>
      {featured.length > 0 && <section className="wrap discovery-section" aria-labelledby="featured-heading"><div className="section-heading"><div><p className="eyebrow">WORTH A VISIT</p><h2 id="featured-heading">Highly rated. Ready to play.</h2></div><Link className="text-link" to="/courts?sort=rating">See all courts →</Link></div><div className="grid">{featured.map(c => <CourtCard court={c} key={c.slug} />)}</div></section>}
      <section className="wrap"><div className="play-banner"><div><p className="eyebrow">LESS SCROLLING. MORE RALLIES.</p><h2>Your next favorite court is out there.</h2><p>Check the details, plan your visit, and let the good games begin.</p></div><Link className="btn btn-primary btn-lg" to="/courts">Find a court <span aria-hidden="true">↗</span></Link></div></section>
    </main>
  )
}
