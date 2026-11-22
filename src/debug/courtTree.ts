import type { CourtSummary } from './api.ts'

/** Province → city → courts, in list order. Shared by the Courts and Photos debug pages. */
export type CourtTree = Map<string, Map<string, CourtSummary[]>>

export function buildTree(courts: CourtSummary[], q: string): CourtTree {
  const needle = q.trim().toLowerCase()
  const tree: CourtTree = new Map()
  for (const c of courts) {
    if (needle && !`${c.name} ${c.city} ${c.province} ${c.slug}`.toLowerCase().includes(needle)) continue
    const prov = c.province || 'Other'
    if (!tree.has(prov)) tree.set(prov, new Map())
    const cities = tree.get(prov)!
    if (!cities.has(c.city)) cities.set(c.city, [])
    cities.get(c.city)!.push(c)
  }
  return tree
}
