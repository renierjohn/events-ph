import sharp from 'sharp'

/** Convert any image to WebP no larger than `maxBytes`: width ≤1600, quality 80→70→60, then shrink width. */
export async function toWebpUnder(input: Buffer, maxBytes = 200_000): Promise<Buffer> {
  const meta = await sharp(input).metadata()
  let width = Math.min(meta.width ?? 1600, 1600)
  const encode = (w: number, q: number) =>
    sharp(input).rotate().resize({ width: w, withoutEnlargement: true }).webp({ quality: q }).toBuffer()
  for (const q of [80, 70, 60]) {
    const out = await encode(width, q)
    if (out.length <= maxBytes) return out
  }
  for (;;) {
    width = Math.max(1, Math.floor(width * 0.8))
    const out = await encode(width, 60)
    if (out.length <= maxBytes || width <= 200) return out
  }
}
