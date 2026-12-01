/**
 * Dev-only API for the /debug/* pages. `apply: 'serve'` keeps it out of production builds.
 *
 *   GET    /__debug/courts                         summary list
 *   GET    /__debug/courts/:slug                   meta.json
 *   PATCH  /__debug/courts/:slug                   CourtPatch
 *   POST   /__debug/courts/:slug/images            raw image body (x-source header optional)
 *   PUT    /__debug/courts/:slug/images/:file      raw image body, replaces in place
 *   DELETE /__debug/courts/:slug/images/:file
 *   POST   /__debug/courts/:slug/images/order      { files: string[] }
 *   POST   /__debug/jobs                           { kind: scrape|upload|delete, ... } (scrape: list → candidates only, urls → save those places)
 *   GET    /__debug/jobs/:id/stream                SSE log
 *   POST   /__debug/jobs/:id/stop
 *   GET    /__debug/seo                            audit of dist/
 *   GET    /__debug/boundary?q=place               OSM boundary polygon (Nominatim)
 *   GET    /__debug/paddle-candidates              new paddles found on brand stores (R2, written by the cron)
 *   POST   /__debug/paddle-candidates/:action      { url } add | reject | restore
 */
import { existsSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join, resolve } from 'node:path'
import type { Plugin } from 'vite'
import type { Court } from './src/types/court.ts'
import { mergeIndex, readIndex, toIndexItem, writeIndex } from './scripts/lib/courtsIndex.ts'
import {
  addImage,
  applyPatch,
  isPhotoFile,
  removeImage,
  reorderImages,
  replaceImage,
  type CourtPatch,
} from './scripts/lib/devCourts.ts'
import { rejectRequest } from './scripts/lib/devGuard.ts'
import { JobBusyError, getJob, jobEvents, runningJob, startJob, stopJob, type JobKind } from './scripts/lib/devJobs.ts'
import { photoFileName } from './scripts/lib/maps.ts'
import { auditDist } from './scripts/lib/seo-audit.ts'
import { isValidSlug } from './scripts/lib/slug.ts'
import { toWebpUnder } from './scripts/lib/webp.ts'
import { addPaddle, applyBrandImage, editPaddle, removePaddle, readPaddles, setBrandImage, setPaddleImage, PaddleError } from './scripts/lib/paddles.ts'
import { downloadPaddleImage, importBrandImage, importPaddleImage } from './scripts/lib/paddleImages.ts'
import { importPaddleCsv } from './scripts/lib/paddleCsv.ts'
import { getObject, listKeys } from './scripts/lib/r2.ts'
import { listCandidates, reviewCandidate, type ReviewAction } from './scripts/lib/paddleCandidates.ts'
import { MisspellError, readMisspellings, removeMisspelling, saveMisspelling } from './scripts/lib/misspell.ts'
import { defaultPaddleImageQuery, GoogleImageSearchError, searchGooglePaddleImages } from './scripts/lib/googlePaddleImages.ts'

const COURTS = resolve('public/courts')
const PADDLES = resolve('public/paddle.json')
const MISSPELL = resolve('public/misspell.json')
let paddleImageOperations = 0
const MAX_UPLOAD = 25 * 1024 * 1024

class HttpError extends Error {
  status: number
  constructor(status: number, msg: string) {
    super(msg)
    this.status = status
  }
}

const metaPath = (slug: string) => join(COURTS, slug, 'meta.json')

function readCourt(slug: string): Court {
  if (!isValidSlug(slug)) throw new HttpError(400, 'invalid slug')
  if (!existsSync(metaPath(slug))) throw new HttpError(404, 'no such court')
  return JSON.parse(readFileSync(metaPath(slug), 'utf8')) as Court
}

/** Atomic write, keep index.json in sync, and delete photo files nothing refers to any more. */
function saveCourt(c: Court, before?: Court) {
  const p = metaPath(c.slug)
  writeFileSync(p + '.tmp', JSON.stringify(c, null, 2) + '\n')
  renameSync(p + '.tmp', p)
  writeIndex(COURTS, mergeIndex(readIndex(COURTS), [toIndexItem(c)]))
  if (before) {
    const keep = new Set(c.images.map((i) => i.file))
    for (const i of before.images) if (!keep.has(i.file)) rmSync(join(COURTS, c.slug, i.file), { force: true })
  }
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json')
  res.end(JSON.stringify(body))
}

async function readBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const c of req) {
    size += (c as Buffer).length
    if (size > MAX_UPLOAD) throw new HttpError(413, 'file too large')
    chunks.push(c as Buffer)
  }
  return Buffer.concat(chunks)
}

async function readJson<T>(req: IncomingMessage): Promise<T> {
  try {
    return JSON.parse((await readBody(req)).toString() || '{}') as T
  } catch {
    throw new HttpError(400, 'invalid JSON')
  }
}

async function storePhoto(slug: string, req: IncomingMessage): Promise<string> {
  const raw = await readBody(req)
  if (!raw.length) throw new HttpError(400, 'empty body')
  let webp: Buffer
  try {
    webp = await toWebpUnder(raw)
  } catch {
    throw new HttpError(400, 'not an image')
  }
  const file = photoFileName(webp)
  writeFileSync(join(COURTS, slug, file), webp)
  return file
}

function courtSummaries() {
  if (!existsSync(COURTS)) return []
  return readdirSync(COURTS, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(metaPath(d.name)))
    .map((d) => JSON.parse(readFileSync(metaPath(d.name), 'utf8')) as Court)
    .map((c) => ({
      slug: c.slug,
      name: c.name,
      city: c.city,
      province: c.province,
      address: c.address,
      coordinates: c.coordinates,
      thumbnail: c.thumbnail,
      images: c.images.length,
      complete: c.r2.complete,
      hasPhone: !!c.phone,
      hasWebsite: !!c.website,
      hasHours: !!c.hours,
    }))
    .sort((a, b) => a.province.localeCompare(b.province) || a.city.localeCompare(b.city) || a.name.localeCompare(b.name))
}

// Nominatim allows ~1 req/s and asks clients to cache; boundaries don't change during a session.
const boundaries = new Map<string, { name: string; geojson: unknown }>()

type NominatimHit = { display_name: string; category?: string; type?: string; addresstype?: string; geojson?: { type: string } }
const CITY_LEVEL = new Set(['city', 'town', 'municipality'])

async function searchBoundary(q: string): Promise<NominatimHit | undefined> {
  const url = new URL('https://nominatim.openstreetmap.org/search')
  url.search = new URLSearchParams({ q, format: 'jsonv2', polygon_geojson: '1', polygon_threshold: '0.0005', countrycodes: 'ph', limit: '10' }).toString()
  const res = await fetch(url, { headers: { 'user-agent': 'courts-debug-tool/1.0', 'accept-language': 'en' } })
  if (!res.ok) throw new HttpError(502, `Nominatim HTTP ${res.status}`)
  const areas = ((await res.json()) as NominatimHit[]).filter((r) => r.geojson && /Polygon/.test(r.geojson.type))
  // A building or park can also be a polygon; only an administrative boundary is a city/municipality outline.
  // Prefer city/municipality outlines over provinces/regions with the same name ("Cebu" is both).
  const admin = areas.filter((r) => r.category === 'boundary' && r.type === 'administrative')
  return admin.find((r) => CITY_LEVEL.has(r.addresstype ?? '')) ?? admin[0] ?? areas.find((r) => r.category === 'place')
}

async function boundary(q: string) {
  const key = q.toLowerCase()
  const hit = boundaries.get(key)
  if (hit) return hit
  let found = await searchBoundary(q)
  // OSM nests cities under regions, so "Cebu City, Cebu" can miss where "Cebu City" hits.
  const head = q.split(',')[0].trim()
  if (!found && head && head !== q) {
    await new Promise((r) => setTimeout(r, 1100))
    found = await searchBoundary(head)
  }
  if (!found) throw new HttpError(404, `No city boundary found for "${q}". Try a different spelling or add the region.`)
  const out = { name: found.display_name, geojson: found.geojson }
  boundaries.set(key, out)
  return out
}

type JobRequest = {
  kind: JobKind
  place?: string
  in?: string
  max?: number
  images?: number
  keepAll?: boolean
  list?: boolean
  urls?: string[]
  slugs?: string[]
  slug?: string
  localOnly?: boolean
}

const isMapsPlaceUrl = (v: unknown) => typeof v === 'string' && /^https:\/\/www\.google\.[a-z.]+\/maps\/place\//.test(v)

function jobArgs(r: JobRequest): string[] {
  const num = (v: unknown, name: string) => {
    const n = Number(v)
    if (!Number.isInteger(n) || n < 0 || n > 200) throw new HttpError(400, `invalid ${name}`)
    return String(n)
  }
  switch (r.kind) {
    case 'scrape': {
      if (!r.place?.trim()) throw new HttpError(400, 'place is required')
      const a = [r.place.trim()]
      if (r.in?.trim()) a.push('--in', r.in.trim())
      if (r.max != null) a.push('--max', num(r.max, 'max'))
      if (r.images != null) a.push('--images', num(r.images, 'images'))
      if (r.keepAll) a.push('--keep-all')
      if (r.list) a.push('--list')
      if (r.urls != null) {
        if (!Array.isArray(r.urls) || !r.urls.length || r.urls.length > 200) throw new HttpError(400, 'urls must list 1-200 places')
        if (!r.urls.every(isMapsPlaceUrl)) throw new HttpError(400, 'urls must be Google Maps place links')
        for (const u of r.urls) a.push('--url', u)
      }
      return a
    }
    case 'upload': {
      const slugs = r.slugs ?? []
      if (!slugs.every(isValidSlug)) throw new HttpError(400, 'invalid slug')
      return ['upload', ...slugs]
    }
    case 'delete': {
      if (!r.slug || !isValidSlug(r.slug)) throw new HttpError(400, 'invalid slug')
      return [r.slug, '--yes', ...(r.localOnly ? ['--local-only'] : [])]
    }
    case 'paddle-upload':
    case 'paddle-summary':
    case 'misspell-upload':
      return []
    default:
      throw new HttpError(400, 'unknown job kind')
  }
}

function streamJob(id: string, res: ServerResponse) {
  const job = getJob(id)
  if (!job) throw new HttpError(404, 'no such job')
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' })
  const line = (l: string) => res.write(`data: ${l.replace(/\n/g, ' ')}\n\n`)
  const end = (status: string) => {
    res.write(`event: end\ndata: ${status}\n\n`)
    res.end()
  }
  for (const l of job.lines) line(l)
  if (job.status !== 'running') return end(job.status)
  const onLine = (l: string) => line(l)
  const onEnd = (s: string) => {
    cleanup()
    end(s)
  }
  const cleanup = () => {
    jobEvents.off(`line:${id}`, onLine)
    jobEvents.off(`end:${id}`, onEnd)
  }
  jobEvents.on(`line:${id}`, onLine)
  jobEvents.on(`end:${id}`, onEnd)
  res.on('close', cleanup)
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', 'http://local')
  const parts = url.pathname.replace(/^\/__debug\/?/, '').split('/').filter(Boolean).map(decodeURIComponent)
  const m = req.method ?? 'GET'
  const denied = rejectRequest(m, req.headers)
  if (denied) throw new HttpError(403, denied)
  // Jobs rewrite meta.json/index.json; an edit now would be overwritten when the job finishes.
  const busy = runningJob()
  if (busy && ['courts', 'paddles', 'paddle-brands', 'paddle-csv', 'misspell'].includes(parts[0]) && m !== 'GET') throw new HttpError(409, `wait for the ${busy.kind} job to finish`)

  if (parts[0] === 'misspell') {
    if (parts.length === 1 && m === 'GET') return send(res, 200, readMisspellings(MISSPELL))
    if (parts.length === 1 && m === 'POST') return send(res, 201, saveMisspelling(MISSPELL, await readJson<unknown>(req)))
    if (parts.length === 2 && m === 'PUT') return send(res, 200, saveMisspelling(MISSPELL, await readJson<unknown>(req), parts[1]))
    if (parts.length === 2 && m === 'DELETE') return send(res, 200, { deleted: removeMisspelling(MISSPELL, parts[1]) })
  }

  // Shared brand images: /paddle-brands/<brand>/image[/import]. ?replaceCustom=1 also overwrites per-paddle images.
  if (parts[0] === 'paddle-brands' && parts.length >= 3 && parts[2] === 'image') {
    const brand = parts[1]
    const replaceCustom = url.searchParams.get('replaceCustom') === '1'
    if (parts.length === 3 && m === 'DELETE') return send(res, 200, setBrandImage(PADDLES, brand, null))
    if (parts.length === 3 && m === 'PUT') return send(res, 200, applyBrandImage(PADDLES, brand, replaceCustom))
    const importing = parts.length === 4 && parts[3] === 'import' && m === 'POST'
    if (importing || (parts.length === 3 && m === 'POST')) {
      const body = importing ? await readJson<{ imageUrl?: unknown; pageUrl?: unknown }>(req) : undefined
      if (body && (typeof body.imageUrl !== 'string' || (body.pageUrl !== undefined && typeof body.pageUrl !== 'string'))) throw new HttpError(400, 'imageUrl and pageUrl must be URLs')
      const upload = body ? undefined : await readBody(req)
      if (runningJob()) throw new HttpError(409, 'Wait for the active job to finish')
      paddleImageOperations++
      try {
        const buffer = upload ?? await downloadPaddleImage(body!.imageUrl as string)
        return send(res, 200, await importBrandImage(PADDLES, brand, buffer, body ? body.imageUrl as string : '', body?.pageUrl as string | undefined, replaceCustom))
      } finally { paddleImageOperations-- }
    }
  }

  // What R2 currently serves, for the per-paddle sync status in /debug/paddle. Read-only.
  if (parts[0] === 'paddles-r2' && parts.length === 1 && m === 'GET') {
    try {
      const [catalog, imageKeys] = await Promise.all([getObject('paddle.json'), listKeys('paddles/')])
      const remote: unknown = catalog ? JSON.parse(catalog.toString('utf8')) : null
      if (remote !== null && !Array.isArray(remote)) throw new Error('R2 paddle.json is not an array')
      return send(res, 200, { remote, imageKeys, checkedAt: new Date().toISOString() })
    } catch (error) { throw new HttpError(502, (error as Error).message) }
  }
  // Store-discovery candidates (R2 paddle-refresh/candidates.json): list, then add / reject / restore one.
  if (parts[0] === 'paddle-candidates' && parts.length === 1 && m === 'GET') return send(res, 200, await listCandidates())
  if (parts[0] === 'paddle-candidates' && parts.length === 2 && m === 'POST' && ['add', 'reject', 'restore'].includes(parts[1])) {
    const body = await readJson<{ url?: unknown }>(req)
    if (typeof body.url !== 'string' || !body.url) throw new HttpError(400, 'url is required')
    if (parts[1] === 'add' && (runningJob() || paddleImageOperations)) throw new HttpError(409, 'Wait for the active job to finish')
    paddleImageOperations++
    try { return send(res, 200, await reviewCandidate(PADDLES, body.url, parts[1] as ReviewAction)) }
    finally { paddleImageOperations-- }
  }
  // CSV price/spec update: preview (apply=false) or write (apply=true).
  if (parts[0] === 'paddle-csv' && parts.length === 1 && m === 'POST') {
    const body = await readJson<{ csv?: unknown; apply?: unknown; exclude?: unknown; matches?: unknown }>(req)
    if (typeof body.csv !== 'string' || !body.csv.trim()) throw new HttpError(400, 'csv is required')
    if (body.exclude !== undefined && (!Array.isArray(body.exclude) || !body.exclude.every(Number.isInteger))) throw new HttpError(400, 'exclude must list line numbers')
    if (body.matches !== undefined && (!body.matches || typeof body.matches !== 'object' || Array.isArray(body.matches) || !Object.entries(body.matches).every(([line, id]) => /^\d+$/.test(line) && typeof id === 'string'))) throw new HttpError(400, 'matches must map line numbers to paddle IDs')
    if (body.apply === true && paddleImageOperations) throw new HttpError(409, 'Wait for the image import to finish')
    return send(res, 200, await importPaddleCsv(PADDLES, body.csv, { apply: body.apply === true, exclude: body.exclude as number[] | undefined, matches: body.matches as Record<string, string> | undefined }))
  }
  if (parts[0] === 'paddles') {
    const paddle = parts[1] ? readPaddles(PADDLES).find(p => p.id === parts[1]) : undefined
    if (parts.length > 1 && !paddle) throw new HttpError(404, 'Paddle not found')
    if (parts.length === 4 && parts[2] === 'images' && parts[3] === 'search' && m === 'POST' && paddle) {
      const body = await readJson<{ query?: unknown }>(req)
      if (body.query !== undefined && typeof body.query !== 'string') throw new HttpError(400, 'query must be text')
      const query = typeof body.query === 'string' && body.query.trim() ? body.query.trim() : defaultPaddleImageQuery(paddle)
      return send(res, 200, { query, provider: 'google', results: await searchGooglePaddleImages(query) })
    }
    if (parts.length === 4 && parts[2] === 'images' && parts[3] === 'import' && m === 'POST') {
      const body = await readJson<{ imageUrl?: unknown; pageUrl?: unknown }>(req)
      if (typeof body.imageUrl !== 'string' || (body.pageUrl !== undefined && typeof body.pageUrl !== 'string')) throw new HttpError(400, 'imageUrl and pageUrl must be URLs')
      if (runningJob()) throw new HttpError(409, 'Wait for the active job to finish')
      paddleImageOperations++
      try {
        const buffer = await downloadPaddleImage(body.imageUrl)
        return send(res, 200, await importPaddleImage(PADDLES, parts[1], buffer, body.imageUrl, body.pageUrl as string | undefined))
      } finally { paddleImageOperations-- }
    }
    if (parts.length === 3 && parts[2] === 'image') {
      if (m === 'DELETE') return send(res, 200, setPaddleImage(PADDLES, parts[1], null))
      if (m === 'POST') {
        const buffer = await readBody(req)
        if (runningJob()) throw new HttpError(409, 'Wait for the active job to finish')
        paddleImageOperations++
        try { return send(res, 200, await importPaddleImage(PADDLES, parts[1], buffer, '')) }
        finally { paddleImageOperations-- }
      }
    }
    if (parts.length === 1 && m === 'GET') return send(res, 200, readPaddles(PADDLES))
    if (parts.length === 1 && m === 'POST') {
      const input = await readJson<unknown>(req)
      if (runningJob()) throw new HttpError(409, 'Wait for the active job to finish')
      return send(res, 201, addPaddle(PADDLES, input))
    }
    if (parts.length === 2 && m === 'PUT') {
      const input = await readJson<unknown>(req)
      if (runningJob()) throw new HttpError(409, 'Wait for the active job to finish')
      return send(res, 200, editPaddle(PADDLES, parts[1], input))
    }
    if (parts.length === 2 && m === 'DELETE') return send(res, 200, { deleted: removePaddle(PADDLES, parts[1]) })
  }

  if (parts[0] === 'courts') {
    if (parts.length === 1 && m === 'GET') return send(res, 200, courtSummaries())
    const slug = parts[1]
    if (!isValidSlug(slug)) throw new HttpError(400, 'invalid slug')
    if (parts.length === 2) {
      if (m === 'GET') return send(res, 200, readCourt(slug))
      if (m === 'PATCH') {
        const before = readCourt(slug)
        let next: Court
        try {
          next = applyPatch(before, await readJson<CourtPatch>(req))
        } catch (e) {
          throw e instanceof HttpError ? e : new HttpError(400, (e as Error).message)
        }
        saveCourt(next)
        return send(res, 200, next)
      }
    }
    if (parts[2] === 'images') {
      const before = readCourt(slug)
      const guard = (fn: () => Court) => {
        try {
          return fn()
        } catch (e) {
          throw new HttpError(400, (e as Error).message)
        }
      }
      if (parts.length === 3 && m === 'POST') {
        const file = await storePhoto(slug, req)
        const src = String(req.headers['x-source'] ?? 'upload').slice(0, 500)
        const next = addImage(before, file, src)
        saveCourt(next, before)
        return send(res, 200, next)
      }
      if (parts.length === 4 && parts[3] === 'order' && m === 'POST') {
        const { files } = await readJson<{ files: string[] }>(req)
        const next = guard(() => reorderImages(before, files ?? []))
        saveCourt(next, before)
        return send(res, 200, next)
      }
      const file = parts[3]
      if (parts.length === 4 && !isPhotoFile(file)) throw new HttpError(400, 'invalid file name')
      if (parts.length === 4 && m === 'PUT') {
        if (!before.images.some((i) => i.file === file)) throw new HttpError(404, 'no such image')
        const newFile = await storePhoto(slug, req)
        const next = guard(() => replaceImage(before, file, newFile))
        saveCourt(next, before)
        return send(res, 200, next)
      }
      if (parts.length === 4 && m === 'DELETE') {
        const next = guard(() => removeImage(before, file))
        saveCourt(next, before)
        return send(res, 200, next)
      }
    }
  }

  if (parts[0] === 'jobs') {
    if (parts.length === 1 && m === 'POST') {
      if (paddleImageOperations) throw new HttpError(409, 'Wait for the paddle image import to finish')
      const r = await readJson<JobRequest>(req)
      if (paddleImageOperations) throw new HttpError(409, 'Wait for the paddle image import to finish')
      try {
        return send(res, 200, startJob(r.kind, jobArgs(r)))
      } catch (e) {
        if (e instanceof JobBusyError) throw new HttpError(409, e.message)
        throw e
      }
    }
    if (parts.length === 3 && parts[2] === 'stream' && m === 'GET') return streamJob(parts[1], res)
    if (parts.length === 3 && parts[2] === 'stop' && m === 'POST') return send(res, 200, { stopped: stopJob(parts[1]) })
  }

  if (parts[0] === 'boundary' && parts.length === 1 && m === 'GET') {
    const q = url.searchParams.get('q')?.trim()
    if (!q) throw new HttpError(400, 'q is required')
    return send(res, 200, await boundary(q))
  }

  if (parts[0] === 'seo' && m === 'GET') {
    if (!existsSync(resolve('dist/index.html'))) return send(res, 200, { error: 'Run `bun run build` first.' })
    return send(res, 200, auditDist(resolve('dist')))
  }

  throw new HttpError(404, 'not found')
}

export function devDebug(): Plugin {
  return {
    name: 'dev-debug',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/paddles', (req, res, next) => {
        const match = (req.url ?? '').split('?')[0].match(/^\/([a-z0-9][a-z0-9-]{0,199})\/([a-f0-9]{10}\.webp)$/)
        if (!match) return next()
        const file = resolve('public/paddles', match[1], match[2])
        if (!existsSync(file)) return next()
        res.setHeader('content-type', 'image/webp')
        res.setHeader('cache-control', 'no-cache')
        res.end(readFileSync(file))
      })
      // Serve court photos straight from disk: Vite's public-file list can lag behind files the editor just wrote.
      server.middlewares.use('/courts', (req, res, next) => {
        const m = (req.url ?? '').split('?')[0].match(/^\/([a-z0-9][a-z0-9-]*)\/([^/]+)$/)
        if (!m || !isValidSlug(m[1]) || !isPhotoFile(m[2])) return next()
        const file = join(COURTS, m[1], m[2])
        if (!existsSync(file)) return next()
        res.setHeader('content-type', 'image/webp')
        res.setHeader('cache-control', 'no-cache')
        res.end(readFileSync(file))
      })
      server.middlewares.use('/__debug', (req, res) => {
        req.url = '/__debug' + (req.url ?? '')
        handle(req, res).catch((e: unknown) => {
          if (res.headersSent) return res.end()
          const status = e instanceof HttpError || e instanceof PaddleError || e instanceof MisspellError || e instanceof GoogleImageSearchError ? e.status : 500
          send(res, status, { error: (e as Error).message })
        })
      })
    },
  }
}
