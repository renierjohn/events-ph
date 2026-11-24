export type MetricKey = 'power' | 'pop' | 'control' | 'handSpeed' | 'spin' | 'forgiveness'
export type Scores = Record<MetricKey, number>
export type PaddleSpecInput = { id: string; specs: string }
export type Measure = { value: number; estimated: boolean }

export type PaddleRating = {
  id: string
  style: 'power' | 'control' | 'all-court'
  scores: Scores
  measures: {
    swingweight: Measure
    twistweight: Measure
    rpm: Measure & { highSpin: boolean }
    spinDurability: 'high' | 'medium' | 'low' | 'unknown'
  }
  confidence: number
  features: Record<string, unknown>
  reasons: Record<MetricKey, string[]>
}

export type MetricResult = { label: string; winner: string | null; margin: number; ranking: { id: string; score: number }[] }
export type Comparison = { paddles: PaddleRating[]; metrics: Record<MetricKey, MetricResult>; wins: Record<string, number>; summary: string[] }

export const METRICS: Record<MetricKey, { label: string; unit: string | null }>
export function parseSpecs(specs?: string): Record<string, unknown>
export function rate(paddle: PaddleSpecInput): PaddleRating
export function compare(...paddles: (PaddleSpecInput | PaddleRating | (PaddleSpecInput | PaddleRating)[])[]): Comparison
export function createModel(data: PaddleSpecInput[]): {
  rate: (query: string) => PaddleRating
  compare: (...ids: (string | string[])[]) => Comparison
  top: (metric: MetricKey, n?: number) => PaddleRating[]
  all: () => PaddleRating[]
}
