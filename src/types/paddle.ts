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
