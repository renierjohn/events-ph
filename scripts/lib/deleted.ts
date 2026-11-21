import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export type Deleted = { items: Array<{ slug: string; placeId: string | null }> }

export const DELETED_PATH = fileURLToPath(new URL('../deleted.json', import.meta.url))

export function loadDeleted(path = DELETED_PATH): Deleted {
  if (!existsSync(path)) return { items: [] }
  return JSON.parse(readFileSync(path, 'utf8')) as Deleted
}

export function saveDeleted(d: Deleted, path = DELETED_PATH): void {
  writeFileSync(path, JSON.stringify(d, null, 2) + '\n')
}

export function isDeleted(d: Deleted, k: { slug?: string; placeId?: string | null }): boolean {
  return d.items.some((x) => (k.slug && x.slug === k.slug) || (k.placeId && x.placeId === k.placeId))
}

export function addDeleted(d: Deleted, slug: string, placeId: string | null): void {
  if (!d.items.some((x) => x.slug === slug)) d.items.push({ slug, placeId })
}

export function removeDeleted(d: Deleted, slug: string): void {
  d.items = d.items.filter((x) => x.slug !== slug)
}
