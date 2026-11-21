export type Route = { kind: 'r2'; key: string } | { kind: 'court'; slug: string } | { kind: 'static' }

const SLUG = '[a-z0-9][a-z0-9-]*'
const R2_FILE = new RegExp(`^/courts/(?:index\\.json|${SLUG}/[\\w-]+\\.(?:json|webp))$`)
const COURT_PAGE = new RegExp(`^/courts/(${SLUG})/?$`)

export function routeRequest(pathname: string): Route {
  if (pathname.includes('..')) return { kind: 'static' }
  if (R2_FILE.test(pathname)) return { kind: 'r2', key: pathname.slice(1) }
  const m = pathname.match(COURT_PAGE)
  if (m) return { kind: 'court', slug: m[1] }
  return { kind: 'static' }
}
