import type { Paddle } from '../../src/types/paddle.ts'
import { isRawPaddleCatalog, PaddleError, validatePaddleInput } from './paddles.ts'

export type BrandImageSource = { brand: string; featuredModel: string; imageUrl: string | null; pageUrl: string }

const slug = (value: string) => value.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 190).replace(/-+$/, '') || 'paddle'
const httpUrl = (value: unknown) => {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text) return ''
  return /^https?:\/\//i.test(text) ? text : `https://${text}`
}

/** Convert a scraped catalog ({ brand_images, paddles: [{ paddle_model, original_price, … }] }) to Paddle[]. */
export function convertRawPaddleCatalog(value: unknown): { paddles: Paddle[]; brandImages: BrandImageSource[] } {
  if (!isRawPaddleCatalog(value)) throw new PaddleError(400, 'Expected a raw catalog with brand_images and paddles')
  const ids = new Set<string>()
  const paddles = value.paddles.map((entry, index) => {
    if (!entry || typeof entry !== 'object') throw new PaddleError(400, `Paddle ${index + 1} is not an object`)
    const raw = entry as Record<string, unknown>
    let input
    try {
      input = validatePaddleInput({
        brand: raw.brand, model: raw.paddle_model, originalPrice: raw.original_price, currency: raw.currency,
        exchangeRateToPhp: raw.exchange_rate_to_php, pricePhp: raw.price_php, specs: raw.specs ?? '',
        productReference: raw.product_image_reference ?? '', sourceUrl: httpUrl(raw.origin_source),
      })
    } catch (error) { throw new PaddleError(400, `Paddle ${index + 1} (${String(raw.paddle_model ?? '')}): ${(error as Error).message}`) }
    const base = slug(input.model)
    let id = base
    for (let n = 2; ids.has(id); n++) id = `${base}-${n}`
    ids.add(id)
    return { id, ...input }
  })
  const brands = new Map(paddles.map(p => [p.brand.toLowerCase(), p.brand]))
  const brandImages = Object.entries(value.brand_images).flatMap(([name, info]) => {
    const brand = brands.get(name.trim().toLowerCase())
    if (!brand || !info || typeof info !== 'object') return []
    const i = info as Record<string, unknown>
    return [{ brand, featuredModel: typeof i.featured_model === 'string' ? i.featured_model : '', imageUrl: typeof i.image_url === 'string' && i.image_url ? i.image_url : null, pageUrl: httpUrl(i.source_page) }]
  })
  return { paddles, brandImages }
}
