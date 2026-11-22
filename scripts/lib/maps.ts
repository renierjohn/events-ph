import { createHash } from 'node:crypto'
import type { Coordinates } from '../../src/types/court.ts'

export function parseCoords(url: string): Coordinates | null {
  const m = url.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/) ?? url.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/)
  return m ? { lat: Number(m[1]), lng: Number(m[2]) } : null
}

export function parsePlaceId(url: string): string | null {
  const chij = url.match(/!19s(ChIJ[\w-]+)/)
  if (chij) return chij[1]
  const hex = url.match(/!1s(0x[0-9a-f]+:0x[0-9a-f]+)/i)
  return hex ? hex[1] : null
}

// "Dink" is pickleball-only slang, so venues like "The Dink House" count even without the word pickleball.
const PICKLEBALL_RE = /pickleball|\bdink/i
// "Pickle Club", "PickleHub", "Picklers"... but "pickle" is also food, so food places are rejected.
const PICKLE_RE = /\bpickle/i
const FOOD_RE = /restaurant|food|caf[eé]|deli|bakery|grocery|market|bar\b|eatery|catering|burger|sandwich/i

export function isPickleball(name: string, category: string | null): boolean {
  const text = `${name} ${category ?? ''}`
  return PICKLEBALL_RE.test(text) || (PICKLE_RE.test(text) && !FOOD_RE.test(category ?? ''))
}

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

export function parseHours(rows: Array<[string, string]>): Record<string, string> | null {
  const out: Record<string, string> = {}
  for (const [day, hours] of rows) {
    const d = DAYS.find((x) => x.toLowerCase() === day.trim().toLowerCase())
    if (d && hours.trim()) out[d] = hours.trim()
  }
  return Object.keys(out).length ? out : null
}

export function splitPlace(place: string): { city: string; province: string } {
  const parts = place
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  if (parts.length > 1 && /^philippines$/i.test(parts[parts.length - 1])) parts.pop()
  return { city: parts[0] ?? '', province: parts[1] ?? '' }
}

export function safeUrl(url: string | null | undefined): string | null {
  return url && /^https?:\/\//i.test(url) ? url : null
}

/** Content-addressed photo name: R2 caches photos as immutable, so a name must never be reused. */
export function photoFileName(webp: Buffer): string {
  return `${createHash('sha1').update(webp).digest('hex').slice(0, 10)}.webp`
}

/** Full-size variant of a googleusercontent photo URL. */
export function bigPhoto(u: string): string {
  return u.replace(/=[^/=]*$/, '') + '=w1600-h1066-k-no'
}

/** Google's reduced "limited view" page: no review count, at most today's hours, at most one photo. */
export function isThinScrape(s: { reviews: number | null; hours: Record<string, string> | null; photos: number }): boolean {
  return s.reviews == null && Object.keys(s.hours ?? {}).length <= 1 && s.photos <= 1
}
