import { routeRequest } from './worker-route.ts'

interface Env {
  STATIC: Fetcher
  ASSETS: R2Bucket
}

const IMMUTABLE = 'public, max-age=31536000, immutable'
const SHORT = 'public, max-age=300'

let redirects: Record<string, string> | null = null

async function loadRedirects(env: Env, origin: string): Promise<Record<string, string>> {
  if (redirects) return redirects
  const res = await env.STATIC.fetch(new Request(`${origin}/redirects.json`))
  redirects = res.ok ? ((await res.json()) as Record<string, string>) : {}
  return redirects
}

async function staticFile(env: Env, origin: string, path: string): Promise<Response> {
  return env.STATIC.fetch(new Request(`${origin}${path}`))
}

/** SPA shell with an explicit status (404 pages must not be indexed). */
async function shell(env: Env, origin: string, status: number): Promise<Response> {
  const res = await staticFile(env, origin, '/index.html')
  const headers = new Headers(res.headers)
  headers.set('cache-control', 'no-cache')
  if (status === 404) headers.set('x-robots-tag', 'noindex')
  return new Response(res.body, { status, headers })
}

async function serveR2(env: Env, key: string, req: Request): Promise<Response> {
  const obj = await env.ASSETS.get(key, { onlyIf: req.headers })
  if (!obj) return new Response('Not found', { status: 404, headers: { 'x-robots-tag': 'noindex' } })
  const headers = new Headers()
  obj.writeHttpMetadata(headers)
  headers.set('etag', obj.httpEtag)
  headers.set('cache-control', key.endsWith('.webp') ? IMMUTABLE : SHORT)
  if (!headers.has('content-type'))
    headers.set('content-type', key.endsWith('.webp') ? 'image/webp' : 'application/json; charset=utf-8')
  if (!('body' in obj)) return new Response(null, { status: 304, headers })
  return new Response(req.method === 'HEAD' ? null : (obj as R2ObjectBody).body, { headers })
}

async function serveCourt(env: Env, origin: string, slug: string): Promise<Response> {
  const to = (await loadRedirects(env, origin))[slug]
  if (to) return Response.redirect(`${origin}${to}`, 301)
  const prebuilt = await staticFile(env, origin, `/courts/${slug}.html`)
  if (prebuilt.ok) return prebuilt
  // Published to R2 after the last deploy: no prebuilt page yet, but the SPA can render it.
  const meta = await env.ASSETS.get(`courts/${slug}/meta.json`)
  if (meta) {
    const m = (await meta.json()) as { r2?: { complete?: boolean } }
    if (m.r2?.complete) return shell(env, origin, 200)
  }
  return shell(env, origin, 404)
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url)
    const { origin, pathname } = url
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405 })

    const route = routeRequest(pathname)
    if (route.kind === 'legal') {
      if (pathname.endsWith('/')) return Response.redirect(`${origin}/${route.page}${url.search}`, 301)
      return staticFile(env, origin, `/${route.page}.html`)
    }
    if (route.kind === 'firelab') {
      if (pathname.endsWith('/')) return Response.redirect(`${origin}${pathname.slice(0, -1)}${url.search}`, 301)
      const res = await staticFile(env, origin, route.slug ? `/firelab/${route.slug}.html` : '/firelab/index.html')
      return res.status === 404 ? shell(env, origin, 404) : res
    }
    if (route.kind === 'r2') {
      const res = await serveR2(env, route.key, req)
      // Preview builds (KEEP_COURTS=1) ship court data in dist/; production builds strip it, so this stays a 404 there.
      if (res.status === 404) {
        const local = await staticFile(env, origin, pathname)
        if (local.ok) return local
      }
      return res
    }
    if (route.kind === 'court') return serveCourt(env, origin, route.slug)

    if (pathname === '/courts/') return Response.redirect(`${origin}/courts`, 301)
    if (pathname === '/paddles/') return Response.redirect(`${origin}/paddles${url.search}`, 301)
    // Prebuilt crawler pages; filters live in the query string, so /paddles?brand=X shares one canonical page.
    const path = pathname === '/' ? '/home.html' : pathname === '/courts' ? '/courts/index.html' : pathname === '/paddles' ? '/paddles.html' : pathname
    const res = await staticFile(env, origin, path === pathname ? path + url.search : path)
    if (res.status === 404 && !/\.[a-z0-9]+$/i.test(pathname)) return shell(env, origin, 404)
    return res
  },
} satisfies ExportedHandler<Env>
