import { useEffect } from 'react'
import { Link } from 'react-router'
import { SITE_NAME } from '../data/seo.ts'

export default function Home() {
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
          <Link className="btn btn-primary btn-lg" to="/courts">
            Browse Courts
          </Link>
        </div>
      </section>
    </main>
  )
}
