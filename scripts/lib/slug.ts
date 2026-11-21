export function slugify(name: string): string {
  const s = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return s || 'court'
}

/** `taken` maps slug -> placeId. Returns a slug free for `placeId` (or the one it already owns). */
export function uniqueSlug(name: string, city: string, placeId: string, taken: Map<string, string>): string {
  const free = (s: string) => !taken.has(s) || taken.get(s) === placeId
  const base = slugify(name)
  if (free(base)) return base
  const withCity = city ? `${base}-${slugify(city)}` : base
  if (free(withCity)) return withCity
  for (let n = 2; ; n++) {
    const s = `${withCity}-${n}`
    if (free(s)) return s
  }
}

export function isValidSlug(s: string): boolean {
  return /^[a-z0-9][a-z0-9-]*$/.test(s)
}
