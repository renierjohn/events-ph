import type { Court } from '../types/court.ts'

export const SITE_URL = 'https://events-ph.com'
export const SITE_NAME = 'events-ph'
export const LIST_TITLE = `Pickleball Courts in the Philippines | ${SITE_NAME}`

export function titleCase(s: string): string {
  return s.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toUpperCase())
}

export function courtTitle(c: Pick<Court, 'name' | 'city'>): string {
  return `${c.name} — Pickleball Court in ${c.city} | ${SITE_NAME}`
}
