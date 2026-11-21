import { useEffect } from 'react'
import { Link } from 'react-router'

export default function NotFound() {
  useEffect(() => {
    document.title = 'Page not found | events-ph'
  }, [])
  return (
    <main className="wrap center">
      <h1>Page not found</h1>
      <p className="muted">That court or page doesn't exist.</p>
      <Link className="btn" to="/courts">
        Browse pickleball courts
      </Link>
    </main>
  )
}
