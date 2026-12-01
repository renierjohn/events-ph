// React-free court filtering shared by the SPA and the worker.
import type { CourtIndexItem } from '../types/court.ts'
import { fold } from './text.ts'

/** Popularity weight. Signed-out scrapes have no review counts, so reviews default to a neutral 9. */
export const courtWeight = (x: CourtIndexItem) => (x.rating ?? 0) * Math.log10((x.reviews ?? 9) + 1)

export function filterCourts(items: CourtIndexItem[], q: string, city: string): CourtIndexItem[] {
  // Every word must appear somewhere in name, city or province, in any order ("dumaguete pickleball" works).
  const words = fold(q).split(/\s+/).filter(Boolean)
  return items
    .filter((x) => {
      if (city && x.city !== city) return false
      const text = fold(`${x.name} ${x.city} ${x.province}`)
      return words.every((w) => text.includes(w))
    })
    .sort((a, b) => courtWeight(b) - courtWeight(a) || a.name.localeCompare(b.name))
}
