import { useMemo } from 'react'
import { Link, useParams } from 'react-router'
import { CourtCard } from '../components/CourtCard.tsx'
import { cityFacts, cityFaq, cityPath, groupCities, hoursLine, relatedCities } from '../data/cities.ts'
import { useCourts } from '../data/courts.ts'
import { fitDescription } from '../data/courtFaq.ts'
import { usePageMeta } from '../data/pageMeta.ts'
import { SITE_NAME, SITE_URL } from '../data/seo.ts'
import type { CourtIndexItem } from '../types/court.ts'
import NotFound from './NotFound.tsx'

/** /courts/city/<slug>: the in-app version of the prebuilt city page (same data and sections, see seo-body.ts). */
export default function CityCourts() {
  const { slug = '' } = useParams()
  const { courts, error } = useCourts()
  const cities = useMemo(() => (courts ? groupCities(courts) : []), [courts])
  const city = cities.find(c => c.slug === slug)
  const facts = city ? cityFacts(city) : null
  const title = city ? `Pickleball Courts in ${city.name} (${city.courts.length}) | ${SITE_NAME}` : `Pickleball Courts | ${SITE_NAME}`
  const description = city && facts ? fitDescription([`${facts.count} pickleball courts in ${city.name} with opening hours, ratings, photos and directions.`, facts.late.length ? `${facts.late.length} open until 10 PM or later.` : '']) : ''
  usePageMeta(title, description, `${SITE_URL}${cityPath(slug)}`)

  if (error) return <main className="wrap center"><div className="empty-state" role="alert"><h1>We couldn’t load the courts</h1><p>Please check your connection and try again.</p><button className="btn btn-primary" onClick={() => window.location.reload()}>Try again</button></div></main>
  if (!courts) return <main className="wrap center muted"><p role="status">Finding courts…</p></main>
  if (!city || !facts) return <NotFound />

  const shortList = (list: CourtIndexItem[]) => (
    <ul className="city-list">{list.slice(0, 10).map(c => <li key={c.slug}><Link to={`/courts/${c.slug}`}>{c.name}</Link>{hoursLine(c.hours) && <span className="muted"> · {hoursLine(c.hours)}</span>}{c.rating != null && <span className="muted"> · {c.rating.toFixed(1)}★</span>}</li>)}</ul>
  )
  const related = relatedCities(city, cities)
  return (
    <main className="wrap directory city-page">
      <nav className="crumbs" aria-label="Breadcrumb"><Link to="/">Home</Link><span aria-hidden="true">/</span><Link to="/courts">Courts</Link><span aria-hidden="true">/</span><span className="crumbs-here" aria-current="page">{city.name}</span></nav>
      <div className="directory-heading"><div>
        <p className="eyebrow">{city.province && city.province !== city.name ? city.province.toUpperCase() : 'PICKLEBALL COURTS'}</p>
        <h1>Pickleball Courts in {city.name}</h1>
        <p className="lead">{facts.count} courts{facts.averageRating != null && <> · average rating {facts.averageRating.toFixed(1)}★</>}{facts.late.length > 0 && <> · {facts.late.length} open late</>}{facts.allDay.length > 0 && <> · {facts.allDay.length} open 24 hours</>}</p>
      </div></div>
      <p className="search-try"><Link className="chip search-try-btn" to={`/search?q=${encodeURIComponent(`${city.name} open now`)}`}>Open now in {city.name}</Link><Link className="chip search-try-btn" to={`/courts?q=${encodeURIComponent(city.name)}`}>Filter and sort</Link></p>

      <section className="search-section" aria-labelledby="city-all">
        <h2 id="city-all">All {facts.count} courts in {city.name}</h2>
        <div className="grid" aria-label="Court results">{city.courts.map(c => <CourtCard key={c.slug} court={c} />)}</div>
      </section>

      <div className="city-columns">
        {facts.rated.length > 0 && <section aria-labelledby="city-top"><h2 id="city-top">Highest rated</h2>{shortList(facts.rated.slice(0, 5))}</section>}
        {facts.late.length > 0 && <section aria-labelledby="city-late"><h2 id="city-late">Open late</h2>{shortList(facts.late)}</section>}
        {facts.allDay.length > 0 && <section aria-labelledby="city-24"><h2 id="city-24">Open 24 hours</h2>{shortList(facts.allDay)}</section>}
      </div>

      <section className="faq-wrap" aria-labelledby="city-faq">
        <h2 id="city-faq">FAQ</h2>
        <div className="faq">{cityFaq(city, facts).map(f => <div className="faq-item" key={f.q}><h3>{f.q}</h3><p>{f.a}</p></div>)}</div>
      </section>

      {related.length > 0 && <section className="search-section" aria-labelledby="city-related"><h2 id="city-related">Pickleball courts near {city.name}</h2><p className="search-try">{related.map(c => <Link key={c.slug} className="chip search-try-btn" to={cityPath(c.slug)}>{c.name} · {c.courts.length}</Link>)}</p></section>}
    </main>
  )
}
