import type { Court, CourtImage } from '../../src/types/court.ts'
import { safeUrl } from './maps.ts'

export type CourtPatch = Partial<
  Pick<Court, 'name' | 'category' | 'phone' | 'website' | 'hours' | 'city' | 'province' | 'address'>
>

export function isPhotoFile(name: string): boolean {
  return /^(?:[0-9a-f]{10}|\d+)\.webp$/.test(name)
}

/** Every local edit unpublishes the court and keeps the cover/thumbnail in sync. */
function touched(c: Court, images: CourtImage[], removedFiles: string[] = []): Court {
  const files = { ...c.r2.files }
  let removed = [...(c.r2.removed ?? [])]
  for (const f of removedFiles) {
    const key = files[f]?.key
    if (key && !removed.includes(key)) removed.push(key)
    delete files[f]
  }
  // A file that is (again) in use must never be deleted from R2.
  const inUse = new Set(images.map((i) => `courts/${c.slug}/${i.file}`))
  removed = removed.filter((k) => !inUse.has(k))
  const { removed: _old, ...r2 } = c.r2
  void _old
  return {
    ...c,
    images,
    thumbnail: images[0]?.src ?? null,
    r2: { ...r2, files, complete: false, ...(removed.length ? { removed } : {}) },
  }
}

const str = (v: string | null | undefined) => {
  const t = (v ?? '').trim()
  return t ? t : null
}

export function applyPatch(c: Court, p: CourtPatch): Court {
  const next: Court = { ...c }
  if ('name' in p) {
    const v = str(p.name)
    if (!v) throw new Error('name is required')
    next.name = v
  }
  if ('city' in p) {
    const v = str(p.city)
    if (!v) throw new Error('city is required')
    next.city = v
  }
  if ('province' in p) next.province = str(p.province) ?? ''
  if ('category' in p) next.category = str(p.category)
  if ('phone' in p) next.phone = str(p.phone)
  if ('address' in p) next.address = str(p.address)
  if ('website' in p) next.website = safeUrl(str(p.website))
  if ('hours' in p) {
    const h = Object.fromEntries(
      Object.entries(p.hours ?? {})
        .map(([d, v]) => [d, str(v)] as const)
        .filter((e): e is readonly [string, string] => e[1] !== null),
    )
    next.hours = Object.keys(h).length ? h : null
  }
  return touched(next, next.images)
}

const image = (slug: string, file: string, source: string): CourtImage => ({
  file,
  src: `/courts/${slug}/${file}`,
  source,
})

export function addImage(c: Court, file: string, source: string): Court {
  if (c.images.some((i) => i.file === file)) return c
  return touched(c, [...c.images, image(c.slug, file, source)])
}

export function replaceImage(c: Court, oldFile: string, newFile: string, source = 'upload'): Court {
  const i = c.images.findIndex((x) => x.file === oldFile)
  if (i < 0) throw new Error(`no image ${oldFile}`)
  if (oldFile === newFile) return c
  const images = c.images.filter((x) => x.file !== newFile)
  const at = images.findIndex((x) => x.file === oldFile)
  images[at] = image(c.slug, newFile, source)
  return touched(c, images, [oldFile])
}

export function removeImage(c: Court, file: string): Court {
  if (!c.images.some((x) => x.file === file)) throw new Error(`no image ${file}`)
  return touched(
    c,
    c.images.filter((x) => x.file !== file),
    [file],
  )
}

export function reorderImages(c: Court, files: string[]): Court {
  const current = c.images.map((x) => x.file)
  if (files.length !== current.length || [...files].sort().join() !== [...current].sort().join())
    throw new Error('order must list every current image exactly once')
  const byFile = new Map(c.images.map((x) => [x.file, x]))
  return touched(
    c,
    files.map((f) => byFile.get(f)!),
  )
}
