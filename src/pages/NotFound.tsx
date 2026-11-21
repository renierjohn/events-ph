import { useEffect } from 'react'
import { Link } from 'react-router'

export default function NotFound() {
  useEffect(() => {
    document.title = 'Page not found | Events PH'
  }, [])
  return (
    <main className="wrap center not-found">
      <p className="eyebrow">OUT OF BOUNDS</p>
      <span className="error-number" aria-hidden="true">404<span>↗</span></span>
      <h1>Page not found</h1>
      <p className="muted">That court or page doesn’t exist. Let’s get you back in the game.</p>
      <Link className="btn" to="/courts">
        Browse pickleball courts
      </Link>
      <Link className="text-link home-link" to="/">Return home →</Link>
    </main>
  )
}
