import type { Paddle } from '../types/paddle.ts'

export type R2Snapshot = { remote: Paddle[] | null; imageKeys: string[]; checkedAt: string }
export type SyncState = 'synced' | 'changed' | 'new'
export type FieldDiff = { field: string; remote: string; local: string }
export type PaddleSync = { state: SyncState; diffs: FieldDiff[]; imageMissing: boolean }
export type SyncReport = { byId: Map<string, PaddleSync>; deleted: Paddle[]; counts: Record<SyncState | 'deleted' | 'imageMissing', number> }

const FIELDS = ['brand', 'model', 'originalPrice', 'currency', 'exchangeRateToPhp', 'pricePhp', 'specs', 'productReference', 'sourceUrl'] as const
const show = (value: unknown) => value === undefined || value === '' ? '—' : String(value)

/** Compare the local catalog with what R2 serves. new: not in R2 yet; changed: some field or image differs; deleted: only in R2. */
export function compareWithR2(local: Paddle[], snapshot: R2Snapshot): SyncReport {
  const remote = new Map((snapshot.remote ?? []).map(p => [p.id, p]))
  const images = new Set(snapshot.imageKeys)
  const byId = new Map<string, PaddleSync>()
  const counts = { synced: 0, changed: 0, new: 0, deleted: 0, imageMissing: 0 }
  for (const paddle of local) {
    const imageMissing = !!paddle.image && !images.has(paddle.image.src.replace(/^\//, ''))
    const r = remote.get(paddle.id)
    const diffs: FieldDiff[] = []
    if (r) {
      for (const field of FIELDS) if (r[field] !== paddle[field]) diffs.push({ field, remote: show(r[field]), local: show(paddle[field]) })
      if (r.image?.src !== paddle.image?.src) diffs.push({ field: 'image', remote: show(r.image?.src), local: show(paddle.image?.src) })
    }
    const state: SyncState = !r ? 'new' : diffs.length ? 'changed' : 'synced'
    counts[state]++
    if (imageMissing) counts.imageMissing++
    byId.set(paddle.id, { state, diffs, imageMissing })
  }
  const ids = new Set(local.map(p => p.id))
  const deleted = [...remote.values()].filter(p => !ids.has(p.id))
  counts.deleted = deleted.length
  return { byId, deleted, counts }
}
