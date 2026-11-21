import { useEffect } from 'react'
import { Link } from 'react-router'
import { CourtSearch } from '../components/CourtSearch.tsx'
import { useCourts } from '../data/courts.ts'
import { SITE_NAME } from '../data/seo.ts'

export default function Home() {
  const { courts } = useCourts()
  useEffect(() => {
    document.title = `Pickleball Courts in the Philippines | ${SITE_NAME}`
  }, [])
  return (
    <main>
      <section className="hero">
        <div className="wrap hero-inner">
          <h1>
            Find a Pickleball Court. <span className="hero-accent">Go Play.</span>
          </h1>
          <p className="lead">Courts across the Philippines with photos, opening hours, and directions.</p>
          <CourtSearch courts={courts} />
          <Link className="hero-browse" to="/courts">
            or browse all courts →
          </Link>
        </div>
      </section>
    </main>
  )
}
