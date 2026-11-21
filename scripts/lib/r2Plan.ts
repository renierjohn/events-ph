import type { Court } from '../../src/types/court.ts'

/** Which local files need uploading, and which R2 keys must be deleted first. Always re-puts meta.json. */
export function planUpload(c: Court, localFiles: Array<{ file: string; bytes: number }>): { put: string[]; remove: string[] } {
  const put = localFiles.filter((f) => c.r2.files[f.file]?.bytes !== f.bytes).map((f) => f.file)
  return { put: [...put, 'meta.json'], remove: c.r2.removed ?? [] }
}

/** `pull` never clobbers a local meta.json that has unpublished edits. */
export function shouldPullOverwrite(local: Court | null, _remote: Court): boolean {
  void _remote
  return local === null || local.r2.complete === true
}
