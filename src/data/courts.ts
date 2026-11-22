import { useEffect, useState } from 'react'
import type { Coordinates, Court, CourtIndexItem } from '../types/court.ts'

const fold = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()

/** Popularity weight. Signed-out scrapes have no review counts, so reviews default to a neutral 9. */
const weight = (x: CourtIndexItem) => (x.rating ?? 0) * Math.log10((x.reviews ?? 9) + 1)

export function filterCourts(items: CourtIndexItem[], q: string, city: string): CourtIndexItem[] {
  // Every word must appear somewhere in name, city or province, in any order ("dumaguete pickleball" works).
  const words = fold(q).split(/\s+/).filter(Boolean)
  return items
    .filter((x) => {
      if (city && x.city !== city) return false
      const text = fold(`${x.name} ${x.city} ${x.province}`)
      return words.every((w) => text.includes(w))
    })
    .sort((a, b) => weight(b) - weight(a) || a.name.localeCompare(b.name))
}

/** Autocomplete: matches name, city or province. Name-prefix matches first, then by popularity. */
export function suggestCourts(items: CourtIndexItem[], q: string, limit = 6): CourtIndexItem[] {
  const needle = fold(q.trim())
  if (!needle) return []
  const rank = (x: CourtIndexItem) => {
    const name = fold(x.name)
    if (name.startsWith(needle)) return 0
    if (name.includes(needle)) return 1
    return fold(`${x.city} ${x.province}`).includes(needle) ? 2 : -1
  }
  return items
    .map((x) => ({ x, r: rank(x) }))
    .filter((e) => e.r >= 0)
    .sort((a, b) => a.r - b.r || weight(b.x) - weight(a.x) || a.x.name.localeCompare(b.x.name))
    .slice(0, limit)
    .map((e) => e.x)
}

export function useCourts(): { courts: CourtIndexItem[] | null; error: boolean } {
  const [state, setState] = useState<{ courts: CourtIndexItem[] | null; error: boolean }>({ courts: null, error: false })
  useEffect(() => {
    let alive = true
    fetch('/courts/index.json')
      .then((r) => (r.ok ? (r.json() as Promise<CourtIndexItem[]>) : Promise.reject(new Error(String(r.status)))))
      .then((courts) => alive && setState({ courts, error: false }))
      .catch(() => alive && setState({ courts: null, error: true }))
    return () => {
      alive = false
    }
  }, [])
  return state
}

type CourtState = { court: Court | null; error: boolean; notFound: boolean; slug: string | null }

export function useCourt(slug: string): { court: Court | null; error: boolean; notFound: boolean } {
  const [state, setState] = useState<CourtState>({ court: null, error: false, notFound: false, slug: null })
  useEffect(() => {
    let alive = true
    fetch(`/courts/${encodeURIComponent(slug)}/meta.json`)
      .then(async (r) => {
        if (!alive) return
        // A missing file is a 404 on R2, but the Vite dev server answers with index.html.
        const isJson = (r.headers.get('content-type') ?? '').includes('json')
        if (r.status === 404 || (r.ok && !isJson)) return setState({ court: null, error: false, notFound: true, slug })
        if (!r.ok) throw new Error(String(r.status))
        setState({ court: (await r.json()) as Court, error: false, notFound: false, slug })
      })
      .catch(() => alive && setState({ court: null, error: true, notFound: false, slug }))
    return () => {
      alive = false
    }
  }, [slug])
  // Hide the previous court while a new slug loads.
  return state.slug === slug ? state : { court: null, error: false, notFound: false }
}

export function directionsUrl(c: { coordinates: Coordinates; placeId?: string }): string {
  const { lat, lng } = c.coordinates
  const base = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
  return c.placeId ? `${base}&destination_place_id=${c.placeId}` : base
}

export function websiteLabel(url: string): 'Facebook' | 'Website' {
  try {
    const host = new URL(url).hostname.toLowerCase()
    return /(^|\.)(facebook\.com|fb\.com)$/.test(host) ? 'Facebook' : 'Website'
  } catch {
    return 'Website'
  }
}

export function haversine(a: Coordinates, b: Coordinates): number {
  const R = 6371
  const rad = (d: number) => (d * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

export function nearestCourts(c: Court, all: CourtIndexItem[], n = 6): CourtIndexItem[] {
  return all
    .filter((x) => x.slug !== c.slug && x.city === c.city)
    .map((x) => ({ x, d: haversine(c.coordinates, x.coordinates) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, n)
    .map(({ x }) => x)
}

export type NearbyCourt = { court: CourtIndexItem; km: number }

/** Other courts within `km` (straight line, any city), nearest first. */
export function courtsWithin(c: Pick<Court, 'slug' | 'coordinates'>, all: CourtIndexItem[], km = 5): NearbyCourt[] {
  return all
    .filter((x) => x.slug !== c.slug)
    .map((court) => ({ court, km: haversine(c.coordinates, court.coordinates) }))
    .filter((x) => x.km <= km)
    .sort((a, b) => a.km - b.km)
}

export function distanceLabel(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)} m away`
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km away`
}
