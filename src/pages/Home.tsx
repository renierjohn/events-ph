import { useEffect } from 'react'
import { Link } from 'react-router'
import { SITE_NAME } from '../data/seo.ts'

export default function Home() {
  useEffect(() => {
    document.title = `${SITE_NAME} — Pickleball courts in the Philippines`
  }, [])
  return (
    <main className="wrap hero">
      <h1>Find a pickleball court near you</h1>
      <p className="lead">Courts across the Philippines with photos, hours, and directions.</p>
      <Link className="btn btn-primary" to="/courts">
        Browse courts
      </Link>
    </main>
  )
}
