import { existsSync } from 'node:fs'
import type { Court, CourtImage } from '../../src/types/court.ts'

export type ScrapedFields = Pick<
  Court,
  | 'placeId'
  | 'name'
  | 'category'
  | 'rating'
  | 'reviews'
  | 'address'
  | 'phone'
  | 'website'
  | 'plusCode'
  | 'hours'
  | 'coordinates'
  | 'mapsUrl'
>

/**
 * Re-scraped data for an existing court. Keeps its slug (URLs never change) and the city/province the owner filed it
 * under; takes everything else fresh from Google. New photos replace the old ones, and old photos that were on R2 are
 * queued for deletion. If the refresh found no photos, the old ones stay.
 *
 * `limited`: Google showed its signed-out "limited view" (1 photo, no review count, today's hours). Then the refresh
 * never makes the court poorer: missing values, shorter hours and fewer photos keep what was there.
 */
export function refreshCourt(
  old: Court,
  scraped: ScrapedFields,
  images: CourtImage[],
  scrapedAt: string,
  opts: { limited?: boolean } = {},
): Court {
  const s: ScrapedFields = { ...scraped }
  if (opts.limited) {
    for (const k of ['category', 'rating', 'reviews', 'address', 'phone', 'website', 'plusCode'] as const)
      if (s[k] == null && old[k] != null) (s as Record<string, unknown>)[k] = old[k]
    if (Object.keys(old.hours ?? {}).length > Object.keys(s.hours ?? {}).length) s.hours = old.hours
  }
  const keepPhotos = images.length === 0 || (opts.limited === true && images.length < old.images.length)
  const nextImages = keepPhotos ? old.images : images
  const inUse = new Set(nextImages.map((i) => i.file))
  const removed = [...(old.r2.removed ?? [])]
  const files: Court['r2']['files'] = {}
  for (const [file, f] of Object.entries(old.r2.files)) {
    if (inUse.has(file)) files[file] = f
    else if (!removed.includes(f.key)) removed.push(f.key)
  }
  const { removed: _r, ...r2 } = old.r2
  void _r
  return {
    ...old,
    ...s,
    slug: old.slug,
    city: old.city,
    province: old.province,
    images: nextImages,
    thumbnail: nextImages[0]?.src ?? null,
    scrapedAt,
    r2: { ...r2, complete: false, files, ...(removed.length ? { removed } : {}) },
  }
}

const CHROME_PATHS = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
]

/**
 * Installed Google Chrome when available: Google often refuses sign-in in Playwright's bundled Chromium. Login and
 * scraping must use the same browser, because the saved session in the profile only works in the browser that made it.
 * SCRAPE_BROWSER=chromium forces the bundled one.
 */
export function browserChannel(
  deps: { exists: (p: string) => boolean; env: Record<string, string | undefined> } = { exists: existsSync, env: process.env },
): 'chrome' | undefined {
  if (deps.env.SCRAPE_BROWSER === 'chromium') return undefined
  return CHROME_PATHS.some(deps.exists) ? 'chrome' : undefined
}
