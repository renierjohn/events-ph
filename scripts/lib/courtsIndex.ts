import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Court, CourtIndexItem } from '../../src/types/court.ts'

export function toIndexItem(c: Court): CourtIndexItem {
  const { slug, name, rating, reviews, city, province, coordinates, thumbnail, address, hours } = c
  return { slug, name, rating, reviews, city, province, coordinates, thumbnail, address, ...(hours ? { hours } : {}) }
}

export function mergeIndex(existing: CourtIndexItem[], added: CourtIndexItem[]): CourtIndexItem[] {
  const map = new Map(existing.map((x) => [x.slug, x]))
  for (const x of added) map.set(x.slug, x)
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name))
}

export function readIndex(dir: string): CourtIndexItem[] {
  const f = join(dir, 'index.json')
  return existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as CourtIndexItem[]) : []
}

export function writeIndex(dir: string, items: CourtIndexItem[]): void {
  const f = join(dir, 'index.json')
  writeFileSync(f + '.tmp', JSON.stringify(items, null, 2) + '\n')
  renameSync(f + '.tmp', f)
}
