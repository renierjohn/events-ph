export type Route = { kind: 'r2'; key: string } | { kind: 'court'; slug: string } | { kind: 'city'; slug: string } | { kind: 'legal'; page: 'privacy' | 'terms' } | { kind: 'firelab'; slug: string | null } | { kind: 'compare-image' } | { kind: 'search' } | { kind: 'search-api' } | { kind: 'static' }

const SLUG = '[a-z0-9][a-z0-9-]*'
const R2_FILE = new RegExp(`^/courts/(?:index\\.json|${SLUG}/[\\w-]+\\.(?:json|webp))$`)
const FIRELAB_PAGE = new RegExp(`^/firelab(?:/(${SLUG}))?/?$`)
const COURT_PAGE = new RegExp(`^/courts/(${SLUG})/?$`)
const CITY_PAGE = new RegExp(`^/courts/city/(${SLUG})/?$`)

export function routeRequest(pathname: string): Route {
  if (pathname.includes('..')) return { kind: 'static' }
  if (pathname === '/misspell.json') return { kind: 'r2', key: 'misspell.json' }
  if (pathname === '/paddle.json') return { kind: 'r2', key: 'paddle.json' }
  if (pathname === '/og/paddle-compare.png') return { kind: 'compare-image' }
  if (pathname === '/search' || pathname === '/search/') return { kind: 'search' }
  if (pathname === '/api/search') return { kind: 'search-api' }
  if (/^\/paddles\/[a-z0-9][a-z0-9-]{0,199}\/[a-f0-9]{10}\.webp$/.test(pathname)) return { kind: 'r2', key: pathname.slice(1) }
  if (pathname === '/privacy' || pathname === '/privacy/') return { kind: 'legal', page: 'privacy' }
  if (pathname === '/terms' || pathname === '/terms/') return { kind: 'legal', page: 'terms' }
  const f = pathname.match(FIRELAB_PAGE)
  if (f) return { kind: 'firelab', slug: f[1] ?? null }
  if (R2_FILE.test(pathname)) return { kind: 'r2', key: pathname.slice(1) }
  const city = pathname.match(CITY_PAGE)
  if (city) return { kind: 'city', slug: city[1] }
  const m = pathname.match(COURT_PAGE)
  if (m) return { kind: 'court', slug: m[1] }
  return { kind: 'static' }
}
