/**
 * One query → courts, paddles and guides (React-free: used by the worker's /api/search for crawlers and AI agents).
 * The query is fanned out: court intents (open now, best, in <city>) and paddle intents (soft, carbon, under 5k)
 * are parsed separately, each content type is searched with its own filters, and the results come back together.
 */
import type { CourtIndexItem } from '../types/court.ts'
import type { Paddle } from '../types/paddle.ts'
import { searchCourts } from './courtQuery.ts'
import { isOpenAt, type Clock } from './hours.ts'
import { paddleImageSrc } from './paddleImage.ts'
import { paddleListHref, paddleTitle, searchPaddles } from './paddleQuery.ts'
import { fold } from './text.ts'

export type GuideSummary = { slug: string; title: string; description: string; category: string }
export type SiteSearchInput = { q: string; courts: CourtIndexItem[]; paddles: Paddle[]; guides: GuideSummary[]; now: Clock; limit: number; origin: string }

export function siteSearch({ q, courts, paddles, guides, now, limit, origin }: SiteSearchInput) {
  const query = q.trim().slice(0, 200)
  const abs = (path: string) => (path.startsWith('http') ? path : `${origin}${path}`)
  const paddleSearch = searchPaddles(paddles, query)
  const paddlesOnly = paddleSearch.query.scope === 'paddles'
  const courtSearch = query && !paddlesOnly ? searchCourts(courts, { q: query, city: '', now }) : null
  const courtResults = courtSearch?.results ?? []
  const paddleResults = query ? paddleSearch.results : []
  const words = fold(query).split(/\s+/).filter(Boolean)
  const guideResults = words.length ? guides.filter(g => { const t = fold(`${g.title} ${g.description} ${g.category}`); return words.every(w => t.includes(w)) }) : []
  return {
    query,
    understood: {
      courts: courtSearch ? { text: courtSearch.query.text, filters: courtSearch.query.labels.filter(l => !courtSearch.relaxed.includes(l)), relaxed: courtSearch.relaxed } : null,
      paddles: { text: paddleSearch.query.text, filters: paddleSearch.query.labels, scope: paddleSearch.query.scope },
    },
    counts: { courts: courtResults.length, paddles: paddleResults.length, guides: guideResults.length },
    courts: courtResults.slice(0, limit).map(c => ({
      name: c.name, url: abs(`/courts/${c.slug}`), city: c.city, province: c.province, address: c.address,
      rating: c.rating, reviews: c.reviews, coordinates: c.coordinates, openNow: c.hours ? isOpenAt(c.hours, now) : null,
      details: abs(`/courts/${c.slug}/meta.json`),
    })),
    paddles: paddleResults.slice(0, limit).map(p => {
      const image = paddleImageSrc(p)
      return { name: paddleTitle(p), brand: p.brand, model: p.model, pricePhp: p.pricePhp, specs: p.specs, image: image ? abs(image) : null, url: abs(`/paddles?q=${encodeURIComponent(p.model)}`) }
    }),
    guides: guideResults.slice(0, limit).map(g => ({ title: g.title, description: g.description, category: g.category, url: abs(`/firelab/${g.slug}`) })),
    links: {
      results: abs(`/search?q=${encodeURIComponent(query)}`),
      // Only for lists that have results; null tells an agent there is nothing to browse there.
      allCourts: courtResults.length ? abs(`/courts?q=${encodeURIComponent(query)}`) : null,
      allPaddles: paddleResults.length ? abs(paddleListHref(paddleSearch.query)) : null,
    },
    notes: 'Opening hours are from Google Maps (Asia/Manila time); paddle prices are estimates in PHP.',
  }
}

/** Keeps only the fields search needs from firelab.json; skips anything malformed. */
export function guideSummaries(data: unknown): GuideSummary[] {
  if (!Array.isArray(data)) return []
  return data.flatMap(a => {
    if (!a || typeof a !== 'object') return []
    const { slug, title, description, category } = a as Record<string, unknown>
    return [slug, title, description, category].every(v => typeof v === 'string') ? [{ slug, title, description, category } as GuideSummary] : []
  })
}
