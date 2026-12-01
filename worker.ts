import { routeRequest } from './worker-route.ts'
import { paddleShareMetaFor, paddleShareQuery, PADDLE_SITE_NAME } from './src/data/paddleShare.ts'
import { comparePaddles, compareShareMeta, parseCompare } from './src/data/paddleCompare.ts'
import { compareChartPng, IMAGE_H, IMAGE_W } from './src/data/paddleCompareImage.ts'
import type { Paddle } from './src/types/paddle.ts'
import type { CourtIndexItem } from './src/types/court.ts'
import { manilaClock } from './src/data/hours.ts'
import { runPaddleRefresh } from './worker-paddle-refresh.ts'
import { guideSummaries, siteSearch, type GuideSummary } from './src/data/siteSearch.ts'

interface Env {
  STATIC: Fetcher
  ASSETS: R2Bucket
  AI: Ai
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
async function shell(env: Env, origin: string, status: number, noindex = false): Promise<Response> {
  const res = await staticFile(env, origin, '/index.html')
  const headers = new Headers(res.headers)
  headers.set('cache-control', 'no-cache')
  if (status === 404 || noindex) headers.set('x-robots-tag', 'noindex')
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

const SITE_URL = 'https://events-ph.com'
const PADDLES_TTL_MS = 5 * 60_000
let paddleCache: { at: number; paddles: Paddle[] } | null = null

async function loadPaddles(env: Env, origin: string): Promise<Paddle[] | null> {
  if (paddleCache && Date.now() - paddleCache.at < PADDLES_TTL_MS) return paddleCache.paddles
  try {
    const obj = await env.ASSETS.get('paddle.json')
    // Preview builds ship the catalog in dist/ instead of R2.
    const data: unknown = obj ? await obj.json() : await (await staticFile(env, origin, '/paddle.json')).json()
    if (!Array.isArray(data)) return null
    paddleCache = { at: Date.now(), paddles: data as Paddle[] }
    return paddleCache.paddles
  } catch {
    return null
  }
}

const SEARCH_TTL_MS = 5 * 60_000
let courtCache: { at: number; courts: CourtIndexItem[] } | null = null
let guideCache: { at: number; guides: GuideSummary[] } | null = null

async function loadCourts(env: Env, origin: string): Promise<CourtIndexItem[]> {
  if (courtCache && Date.now() - courtCache.at < SEARCH_TTL_MS) return courtCache.courts
  try {
    const obj = await env.ASSETS.get('courts/index.json')
    // Preview builds ship the index in dist/ instead of R2.
    const data: unknown = obj ? await obj.json() : await (await staticFile(env, origin, '/courts/index.json')).json()
    courtCache = { at: Date.now(), courts: Array.isArray(data) ? (data as CourtIndexItem[]) : [] }
  } catch {
    courtCache = { at: Date.now(), courts: [] }
  }
  return courtCache.courts
}

async function loadGuides(env: Env, origin: string): Promise<GuideSummary[]> {
  if (guideCache && Date.now() - guideCache.at < SEARCH_TTL_MS) return guideCache.guides
  try {
    guideCache = { at: Date.now(), guides: guideSummaries(await (await staticFile(env, origin, '/firelab.json')).json()) }
  } catch {
    guideCache = { at: Date.now(), guides: [] }
  }
  return guideCache.guides
}

/**
 * GET /api/search?q=<anything>&limit=<1-50>: courts, paddles and FireLab guides for one query, as JSON.
 * The machine-readable twin of /search, advertised in OpenSearch, llms.txt and the agent skill.
 */
async function serveSearchApi(env: Env, origin: string, req: Request, url: URL): Promise<Response> {
  const q = url.searchParams.get('q') ?? ''
  const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit')) || 20))
  const [courts, paddles, guides] = await Promise.all([loadCourts(env, origin), loadPaddles(env, origin), loadGuides(env, origin)])
  const body = JSON.stringify(siteSearch({ q, courts, paddles: paddles ?? [], guides, now: manilaClock(), limit, origin: SITE_URL }))
  const headers = {
    'content-type': 'application/json; charset=utf-8',
    // "Open now" depends on the time, so keep caches short.
    'cache-control': 'public, max-age=60',
    'access-control-allow-origin': '*',
    'x-robots-tag': 'noindex',
  }
  return new Response(req.method === 'HEAD' ? null : body, { headers })
}

type ShareTags = { title: string; description: string; url: string; image: string; imageAlt: string; png?: boolean }

/**
 * Crawlers (Facebook, X, Messenger) don't run JS, so a filtered /paddles?brand=X link gets share tags written here:
 * title/description from the filters and the first result's image. Canonical stays /paddles.
 * A /paddles?compare=a,b,c link gets the comparison summary and its score chart (/og/paddle-compare.png).
 */
async function servePaddles(env: Env, origin: string, url: URL): Promise<Response> {
  const page = await staticFile(env, origin, '/paddles.html')
  const compareIds = parseCompare(url.searchParams)
  const query = paddleShareQuery(url.searchParams)
  if (!page.ok || (!query && !compareIds.length)) return page
  const paddles = await loadPaddles(env, origin)
  if (!paddles) return page
  let tags: ShareTags | null = null
  const result = compareIds.length ? comparePaddles(paddles, compareIds) : null
  if (result) {
    const m = compareShareMeta(result, PADDLE_SITE_NAME)
    tags = { title: m.title, description: m.description, url: `${SITE_URL}/paddles?${m.query}`, image: SITE_URL + m.image, imageAlt: m.imageAlt, png: true }
  } else if (query) {
    const meta = paddleShareMetaFor(paddles, url.searchParams)
    if (meta) tags = { title: meta.title, description: meta.description, url: `${SITE_URL}/paddles?${meta.query}`, image: meta.image.startsWith('http') ? meta.image : SITE_URL + meta.image, imageAlt: meta.imageAlt }
  }
  if (!tags) return page
  const t = tags
  const set = (content: string) => ({ element: (el: Element) => { el.setAttribute('content', content) } })
  const drop = { element: (el: Element) => { el.remove() } }
  const headers = new Headers(page.headers)
  headers.set('cache-control', SHORT)
  return new HTMLRewriter()
    .on('title', { element: el => { el.setInnerContent(t.title) } })
    .on('meta[name="description"]', set(t.description))
    .on('meta[property="og:title"]', set(t.title))
    .on('meta[property="og:description"]', set(t.description))
    .on('meta[property="og:url"]', set(t.url))
    .on('meta[property="og:image"]', set(t.image))
    .on('meta[property="og:image:secure_url"]', set(t.image))
    .on('meta[property="og:image:alt"]', set(t.imageAlt))
    // The banner's size/type no longer describe a paddle photo; the compare chart has a known size.
    .on('meta[property="og:image:type"]', t.png ? set('image/png') : drop)
    .on('meta[property="og:image:width"]', t.png ? set(String(IMAGE_W)) : drop)
    .on('meta[property="og:image:height"]', t.png ? set(String(IMAGE_H)) : drop)
    .on('meta[name="twitter:card"]', set('summary_large_image'))
    .on('meta[name="twitter:title"]', set(t.title))
    .on('meta[name="twitter:description"]', set(t.description))
    .on('meta[name="twitter:image"]', set(t.image))
    .on('meta[name="twitter:image:alt"]', set(t.imageAlt))
    .transform(new Response(page.body, { status: page.status, headers }))
}

/** 1200×630 PNG score chart for /paddles?compare=… share previews; cached at the edge for a day. */
async function serveCompareImage(env: Env, origin: string, req: Request, url: URL, ctx: ExecutionContext): Promise<Response> {
  const ids = parseCompare(new URLSearchParams({ compare: url.searchParams.get('ids') ?? '' }))
  const cacheKey = new Request(`${origin}/og/paddle-compare.png?ids=${ids.join(',')}`)
  const cache = (caches as unknown as { default: Cache }).default
  const hit = await cache.match(cacheKey)
  if (hit) return req.method === 'HEAD' ? new Response(null, hit) : hit
  const paddles = await loadPaddles(env, origin)
  const result = paddles && comparePaddles(paddles, ids)
  if (!result) return new Response('Not found', { status: 404, headers: { 'x-robots-tag': 'noindex' } })
  const png = await compareChartPng(result)
  const res = new Response(png, { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=86400', 'x-robots-tag': 'noindex' } })
  ctx.waitUntil(cache.put(cacheKey, res.clone()))
  return req.method === 'HEAD' ? new Response(null, res) : res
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
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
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
    if (route.kind === 'city') {
      if (pathname.endsWith('/')) return Response.redirect(`${origin}/courts/city/${route.slug}${url.search}`, 301)
      const page = await staticFile(env, origin, `/courts/city/${route.slug}.html`)
      return page.ok ? page : shell(env, origin, 404)
    }
    if (route.kind === 'compare-image') return serveCompareImage(env, origin, req, url, ctx)
    if (route.kind === 'search-api') return serveSearchApi(env, origin, req, url)
    if (route.kind === 'search') {
      if (pathname.endsWith('/')) return Response.redirect(`${origin}/search${url.search}`, 301)
      return shell(env, origin, 200, true)
    }

    if (pathname === '/courts/') return Response.redirect(`${origin}/courts`, 301)
    if (pathname === '/paddles/') return Response.redirect(`${origin}/paddles${url.search}`, 301)
    if (pathname === '/paddles') return servePaddles(env, origin, url)
    // Prebuilt crawler pages; filters live in the query string, so /paddles?brand=X shares one canonical page.
    const path = pathname === '/' ? '/home.html' : pathname === '/courts' ? '/courts/index.html' : pathname === '/paddles' ? '/paddles.html' : pathname
    const res = await staticFile(env, origin, path === pathname ? path + url.search : path)
    if (res.status === 404 && !/\.[a-z0-9]+$/i.test(pathname)) return shell(env, origin, 404)
    return res
  },
  /** Hourly cron (wrangler.toml): refresh one brand's prices, exchange rates and specs in R2 paddle.json. */
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(runPaddleRefresh(env, new Date(controller.scheduledTime)))
  },
} satisfies ExportedHandler<Env>
