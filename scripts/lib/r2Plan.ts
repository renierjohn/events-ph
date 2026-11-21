import type { Court, CourtIndexItem } from '../../src/types/court.ts'
import { mergeIndex } from './courtsIndex.ts'

/** Which local files need uploading, and which R2 keys must be deleted first. Always re-puts meta.json. */
export function planUpload(c: Court, localFiles: Array<{ file: string; bytes: number }>): { put: string[]; remove: string[] } {
  const put = localFiles.filter((f) => c.r2.files[f.file]?.bytes !== f.bytes).map((f) => f.file)
  const inUse = new Set(c.images.map((i) => `courts/${c.slug}/${i.file}`))
  return { put: [...put, 'meta.json'], remove: (c.r2.removed ?? []).filter((k) => !inUse.has(k)) }
}

/** `pull` never clobbers a local meta.json that has unpublished edits. */
export function shouldPullOverwrite(local: Court | null, _remote: Court): boolean {
  void _remote
  return local === null || local.r2.complete === true
}

/** R2 index = remote index, minus removed slugs, with this machine's published courts added/replaced. */
export function buildRemoteIndex(
  remote: CourtIndexItem[],
  localPublished: CourtIndexItem[],
  removedSlugs: string[],
): CourtIndexItem[] {
  const drop = new Set(removedSlugs)
  return mergeIndex(
    remote.filter((x) => !drop.has(x.slug)),
    localPublished.filter((x) => !drop.has(x.slug)),
  )
}

/** Local courts marked published whose meta.json no longer exists on R2 (deleted elsewhere). */
export function staleLocalSlugs(local: Court[], remoteSlugs: Set<string>): string[] {
  return local.filter((c) => c.r2.complete && !remoteSlugs.has(c.slug)).map((c) => c.slug)
}
