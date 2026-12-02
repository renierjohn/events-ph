import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { CourtSearch } from '../components/CourtSearch.tsx'
import { CourtCard } from '../components/CourtCard.tsx'
import { useCourts } from '../data/courts.ts'
import { SITE_NAME, SITE_URL } from '../data/seo.ts'
import { LocationBanner, type LocationState } from '../components/LocationBanner.tsx'
import PaddleCarousel from '../components/PaddleCarousel.tsx'
import { usePaddles } from '../data/paddles.ts'
import { CreateMatchButton, OpMatchBanner } from '../components/OpMatchBanner.tsx'
import { STORAGE_KEY } from '../data/opMatch.ts'
import { useOpMatch } from '../data/useOpMatch.ts'
import { useLatestActivity, useMatchSync, useRecentMatches, useUnseenActivity } from '../data/matchCloud.ts'
import { RecentMatches } from '../components/RecentMatches.tsx'

export default function Home() {
  const { courts, error } = useCourts()
  const { paddles, error: paddlesError, retry: retryPaddles } = usePaddles()
  const [location, setLocation] = useState<LocationState | null>(null)
  const op = useOpMatch(STORAGE_KEY)
  const opButton = useRef<HTMLButtonElement>(null)
  const closeOp = () => { op.close(); requestAnimationFrame(() => opButton.current?.focus()) }
  const syncStatus = useMatchSync(op.session)
  const [recentOpen, setRecentOpen] = useState(false)
  const showRecent = recentOpen && !op.open && !location
  // Firebase loads only once the list is opened.
  const recent = useRecentMatches(showRecent ? 'all' : null)
  // While the list is closed, only the latest update is read, to light the dot.
  const latest = useLatestActivity(showRecent ? null : 'all')
  const activity = useUnseenActivity('all', recent ?? latest, op.session?.id)
  // Viewing the list (including live updates while open) marks it seen.
  useEffect(() => { if (showRecent && recent && activity.unseen) activity.markSeen(recent) }, [showRecent, recent, activity])
  const closeRecent = () => { setRecentOpen(false); requestAnimationFrame(() => opButton.current?.focus()) }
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
  const featured = useMemo(() => [...(courts ?? [])].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || (b.reviews ?? 0) - (a.reviews ?? 0)).slice(0, 4), [courts])
  useEffect(() => { document.title = `Pickleball Courts in the Philippines | ${SITE_NAME}` }, [])
  return (
    <main>
      <section className={`hero${location ? ' hero-nearby' : ''}${(op.open || showRecent) && !location ? ' hero-op' : ''}`}>
        {op.open && !location ? <OpMatchBanner mode={op.mode} syncStatus={syncStatus} courtOptions={courts} session={op.session} onChange={op.change} onClose={closeOp} shareUrl={`${SITE_URL}/`}
          shared={op.shared ? { session: op.shared, onAccept: op.acceptShared, onDecline: op.declineShared } : null} />
        : showRecent ? <RecentMatches matches={recent} embedded={false} closeLabel="Back to search" onClose={closeRecent} />
        : location ? <LocationBanner location={location} courts={courts} courtsError={error} onRetry={locate} onBack={backToSearch} /> :
        <div className="wrap hero-layout">
          <div className="hero-copy">
            <p className="eyebrow"><span className="live-dot" /> YOUR NEXT GAME STARTS HERE</p>
            <h1>Find your court.</h1>
            <p className="lead">Discover pickleball courts across the Philippines. Find your spot, bring your people, and get out and play.</p>
            <CourtSearch courts={courts} paddles={paddles} onLocate={locate} locationButtonRef={locationButton} />
            <CreateMatchButton buttonRef={opButton} onPick={op.openMatch} onRecent={() => setRecentOpen(true)} recentUnseen={activity.unseen} />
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
      <PaddleCarousel paddles={paddles} error={paddlesError} onRetry={retryPaddles} />
      {featured.length > 0 && <section className="wrap discovery-section" aria-labelledby="featured-heading"><div className="section-heading"><div><p className="eyebrow">WORTH A VISIT</p><h2 id="featured-heading">Highly rated. Ready to play.</h2></div><Link className="text-link" to="/courts?sort=rating">See all courts →</Link></div><div className="grid">{featured.map(c => <CourtCard court={c} key={c.slug} />)}</div></section>}
      <section className="wrap"><div className="play-banner"><div><p className="eyebrow">LESS SCROLLING. MORE RALLIES.</p><h2>Your next favorite court is out there.</h2><p>Check the details, plan your visit, and let the good games begin.</p></div><Link className="btn btn-primary btn-lg" to="/courts">Find a court <span aria-hidden="true">↗</span></Link></div></section>
    </main>
  )
}
