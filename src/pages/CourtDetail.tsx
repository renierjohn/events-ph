import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { CourtActions } from '../components/CourtActions.tsx'
import { FreeComments, FreeReviews } from '../components/FreeComments.tsx'
import { Gallery } from '../components/Gallery.tsx'
import { Icon } from '../components/Icon.tsx'
import { NearbyCard } from '../components/NearbyCard.tsx'
import { NearbyMap } from '../components/NearbyMap.tsx'
import PaddleCarousel from '../components/PaddleCarousel.tsx'
import { CreateMatchButton, NewDot, OpMatchBanner } from '../components/OpMatchBanner.tsx'
import { courtStorageKey } from '../data/opMatch.ts'
import { useOpMatch } from '../data/useOpMatch.ts'
import { useMatchSync, useRecentMatches, useUnseenActivity } from '../data/matchCloud.ts'
import { RecentMatches } from '../components/RecentMatches.tsx'
import { ShareBar } from '../components/ShareBar.tsx'
import { Stars } from '../components/Stars.tsx'
import { courtDescription, courtFaq } from '../data/courtFaq.ts'
import { cityPath, citySlug, courtLocality, groupCities } from '../data/cities.ts'
import { courtsWithin, nearestCourts, useCourt, useCourts } from '../data/courts.ts'
import { usePaddles } from '../data/paddles.ts'
import { SITE_URL, courtTitle } from '../data/seo.ts'
import NotFound from './NotFound.tsx'

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const RADIUS_KM = 5

export default function CourtDetail() {
  const { slug = '' } = useParams()
  const { court, error, notFound } = useCourt(slug)
  const { paddles, error: paddlesError, retry: retryPaddles } = usePaddles()
  const { courts } = useCourts()
  const [hover, setHover] = useState<string | null>(null)
  const op = useOpMatch(courtStorageKey(slug))
  const opButton = useRef<HTMLButtonElement>(null)
  const closeOp = () => { op.close(); requestAnimationFrame(() => opButton.current?.focus()) }
  const syncStatus = useMatchSync(op.session)
  const recent = useRecentMatches({ court: slug })
  const [recentFor, setRecentFor] = useState<string | null>(null)
  const recentOpen = recentFor === slug && !op.open
  const recentButton = useRef<HTMLButtonElement>(null)
  const activity = useUnseenActivity({ court: slug }, recent ?? [], op.session?.id)
  useEffect(() => { if (recentOpen && recent && activity.unseen) activity.markSeen(recent) }, [recentOpen, recent, activity])
  const closeRecent = () => { setRecentFor(null); requestAnimationFrame(() => recentButton.current?.focus()) }
  const within = useMemo(() => (court && courts ? courtsWithin(court, courts, RADIUS_KM) : []), [court, courts])

  useEffect(() => {
    if (!court) return
    document.title = courtTitle(court)
    document.querySelector('meta[name="description"]')?.setAttribute('content', courtDescription(court))
  }, [court])

  if (notFound) return <NotFound />
  if (error) return <main className="wrap center"><div className="empty-state" role="alert"><h1>We couldn’t load this court</h1><p>Please check your connection and try again.</p><button className="btn btn-primary" onClick={() => window.location.reload()}>Try again</button> <Link className="btn" to="/courts">Browse all courts</Link></div></main>
  if (!court) return <main className="wrap center muted"><p role="status">Loading court details…</p></main>

  // Fallback when nothing is within 5 km: nearest courts in the same city.
  const nearby = courts && within.length === 0 ? nearestCourts(court, courts, 4) : []
  const faq = courtFaq(court)
  // Link the court's city page when that city has one (2+ courts).
  const cityName = courtLocality(court)
  const cityCrumb = courts && groupCities(courts).some(c => c.slug === citySlug(cityName)) ? { name: cityName, slug: citySlug(cityName) } : null
  const { lat, lng } = court.coordinates
  const url = `${SITE_URL}/courts/${court.slug}`
  const hours = DAYS.filter((d) => court.hours?.[d])

  return (
    <main>
      <section className="wrap court-top">
        <nav className="crumbs" aria-label="Breadcrumb">
          <Link to="/">Home</Link>
          <span aria-hidden="true">/</span>
          <Link to="/courts">Courts</Link>
          <span aria-hidden="true">/</span>
          {cityCrumb && <><Link to={cityPath(cityCrumb.slug)}>{cityCrumb.name}</Link><span aria-hidden="true">/</span></>}
          <span className="crumbs-here" aria-current="page">{court.name}</span>
        </nav>
        <h1 className="court-title">{court.name}</h1>
        <div className="meta-line">
          <Stars rating={court.rating} reviews={court.reviews} />
          {court.category && <span className="tag">{court.category}</span>}
          <span>{court.city}</span>
        </div>
        <ShareBar url={url} title={court.name} />

        {op.open ? <OpMatchBanner mode={op.mode} syncStatus={syncStatus} court={{ name: court.name, slug: court.slug }} embedded session={op.session} onChange={op.change} onClose={closeOp} closeLabel="Back to court" shareUrl={url}
          shared={op.shared ? { session: op.shared, onAccept: op.acceptShared, onDecline: op.declineShared } : null} defaultTitle={`Open play at ${court.name}`.slice(0, 60)} /> :
        recentOpen && recent ? <RecentMatches matches={recent} courtName={court.name} onClose={closeRecent} /> :
        <div className="court-grid">
          <div className="court-media">
            {court.images.length ? (
              <Gallery images={court.images} name={court.name} />
            ) : (
              <div className="gal-empty" aria-hidden="true"><img className="card-img-logo" src="/logo.png" alt="" width={96} height={96} /></div>
            )}
            <FreeComments />
          </div>
          <aside className="court-side">
            <CreateMatchButton buttonRef={opButton} className="op-cta-court" onPick={op.openMatch} />
            {!!recent?.length && <button ref={recentButton} type="button" className="btn btn-outline op-cta op-cta-court" onClick={() => setRecentFor(slug)}><Icon name="clock" />Recent Matches ({recent.length}){activity.unseen && <NewDot />}</button>}
            <Link className="btn btn-outline op-cta op-cta-court" to="/firelab"><img className="op-cta-logo" src="/logo.png" alt="" width={20} height={20} />Explore FireLab</Link>
            <div className="info-card">
              <h2 className="info-heading">Plan your visit</h2>
              <ul className="info-list">
                {court.address && (
                  <li>
                    <Icon name="pin" />
                    <span>{court.address}</span>
                  </li>
                )}
                {court.phone && (
                  <li>
                    <Icon name="phone" />
                    <a href={`tel:${court.phone.replace(/[^\d+]/g, '')}`}>{court.phone}</a>
                  </li>
                )}
                {court.website && (
                  <li>
                    <Icon name="globe" />
                    <a href={court.website} target="_blank" rel="noopener nofollow" className="truncate">
                      {court.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}
                    </a>
                  </li>
                )}
                {court.plusCode && (
                  <li>
                    <Icon name="hash" />
                    <span>{court.plusCode}</span>
                  </li>
                )}
                {hours.length > 0 && (
                  <li>
                    <Icon name="clock" />
                    <table className="hours">
                      <caption className="sr-only">Opening hours for {court.name}</caption>
                      <tbody>
                        {hours.map((d) => (
                          <tr key={d}>
                            <th scope="row">{d}</th>
                            <td>{court.hours?.[d]}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </li>
                )}
              </ul>
              <CourtActions court={court} />
            </div>
            <iframe
              className="map"
              title={`Map of ${court.name}`}
              src={`https://maps.google.com/maps?q=${lat},${lng}&z=16&output=embed`}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
            />
            <FreeReviews />
          </aside>
        </div>}
      </section>

      <section className="wrap around">
        <h2>Around {court.name}</h2>
        <p className="muted around-sub">
          {within.length
            ? `Pickleball courts within ${RADIUS_KM} km · focus or hover a card to highlight its pin · select a pin for details`
            : `No other pickleball courts within ${RADIUS_KM} km yet.`}
        </p>
        <NearbyMap court={court} nearby={within} radiusKm={RADIUS_KM} highlight={hover} />
        {within.length > 0 && (
          <>
            <div className="around-head">
              <h3>Courts near {court.name}</h3>
              <span className="muted small">Straight-line distance</span>
            </div>
            <div className="ncards">
              {within.slice(0, 8).map(({ court: c, km }, i) => (
                <NearbyCard key={c.slug} court={c} km={km} index={i + 1} onHover={setHover} />
              ))}
            </div>
          </>
        )}
      </section>

      {faq.length > 0 && (
        <section className="faq-wrap">
          <h2>Frequently asked questions</h2>
          <div className="faq">
            {faq.map((f) => (
              <details key={f.q} className="faq-item">
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </section>
      )}

      {nearby.length > 0 && (
        <section className="more">
          <div className="wrap">
            <h2>More courts in {court.city}</h2>
            <div className="ncards">
              {nearby.map((c) => (
                <NearbyCard key={c.slug} court={c} />
              ))}
            </div>
          </div>
        </section>
      )}
      {/* Hide the section entirely if the catalog fails; a court page shouldn't show a paddle error. */}
      {!paddlesError && <div className="court-paddles"><PaddleCarousel paddles={paddles} error={false} onRetry={retryPaddles} /></div>}
    </main>
  )
}
