export type PaddleInput = {
  brand: string
  model: string
  originalPrice: number
  currency: string
  exchangeRateToPhp: number
  pricePhp: number
  specs: string
  productReference: string
  sourceUrl: string
}

export type PaddleImage = { file: string; src: string; sourceUrl: string; pageUrl?: string }
export type PaddleImageCandidate = { imageUrl: string; thumbnailUrl: string; title: string; pageUrl?: string; width?: number; height?: number }
export type Paddle = PaddleInput & { id: string; image?: PaddleImage }

/** Brand images are shared by every paddle of a brand: /paddles/brand-<slug>/<hash>.webp */
export function paddleBrandSlug(brand: string): string {
  return brand.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 180) || 'brand'
}
export const paddleBrandImageDir = (brand: string) => `brand-${paddleBrandSlug(brand)}`
