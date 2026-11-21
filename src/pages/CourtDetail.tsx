import { useEffect } from 'react'
import { Link, useParams } from 'react-router'
import { CourtActions } from '../components/CourtActions.tsx'
import { CourtCard } from '../components/CourtCard.tsx'
import { Gallery } from '../components/Gallery.tsx'
import { Stars } from '../components/Stars.tsx'
import { courtDescription, courtFaq } from '../data/courtFaq.ts'
import { nearestCourts, useCourt, useCourts, websiteLabel } from '../data/courts.ts'
import { courtTitle } from '../data/seo.ts'
import NotFound from './NotFound.tsx'

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

export default function CourtDetail() {
  const { slug = '' } = useParams()
  const { court, error, notFound } = useCourt(slug)
  const { courts } = useCourts()

  useEffect(() => {
    if (!court) return
    document.title = courtTitle(court)
    document.querySelector('meta[name="description"]')?.setAttribute('content', courtDescription(court))
  }, [court])

  if (notFound) return <NotFound />
  if (error) return <main className="wrap center muted">Couldn't load this court. Please try again.</main>
  if (!court) return <main className="wrap center muted">Loading…</main>

  const nearby = courts ? nearestCourts(court, courts) : []
  const faq = courtFaq(court)
  const { lat, lng } = court.coordinates

  return (
    <main className="wrap">
      <nav className="crumbs small" aria-label="Breadcrumb">
        <Link to="/courts">Courts</Link> › <span>{court.city}</span> › <span className="muted">{court.name}</span>
      </nav>
      <h1>{court.name}</h1>
      <p className="meta-line">
        <Stars rating={court.rating} reviews={court.reviews} />
        {court.category && <span className="muted">{court.category}</span>}
      </p>

      <Gallery images={court.images} name={court.name} />

      <div className="detail">
        <section className="detail-main">
          <CourtActions court={court} />
          <h2>Location</h2>
          <iframe
            className="map"
            title={`Map of ${court.name}`}
            src={`https://maps.google.com/maps?q=${lat},${lng}&z=16&output=embed`}
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          />
          {faq.length > 0 && (
            <>
              <h2>FAQ</h2>
              <div className="faq">
                {faq.map((f) => (
                  <details key={f.q}>
                    <summary>{f.q}</summary>
                    <p>{f.a}</p>
                  </details>
                ))}
              </div>
            </>
          )}
        </section>

        <aside className="detail-side">
          <dl className="facts">
            {court.address && (
              <>
                <dt>Address</dt>
                <dd>{court.address}</dd>
              </>
            )}
            {court.phone && (
              <>
                <dt>Phone</dt>
                <dd>
                  <a href={`tel:${court.phone.replace(/[^\d+]/g, '')}`}>{court.phone}</a>
                </dd>
              </>
            )}
            {court.website && (
              <>
                <dt>{websiteLabel(court.website)}</dt>
                <dd>
                  <a href={court.website} target="_blank" rel="noopener nofollow">
                    {court.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}
                  </a>
                </dd>
              </>
            )}
            {court.plusCode && (
              <>
                <dt>Plus code</dt>
                <dd>{court.plusCode}</dd>
              </>
            )}
          </dl>
          {court.hours && (
            <table className="hours">
              <caption>Opening hours</caption>
              <tbody>
                {DAYS.filter((d) => court.hours?.[d]).map((d) => (
                  <tr key={d}>
                    <th scope="row">{d}</th>
                    <td>{court.hours?.[d]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </aside>
      </div>

      {nearby.length > 0 && (
        <>
          <h2>More courts in {court.city}</h2>
          <div className="grid">
            {nearby.map((c) => (
              <CourtCard key={c.slug} court={c} />
            ))}
          </div>
        </>
      )}
    </main>
  )
}
