import type { Paddle } from '../types/paddle.ts'
import { compare, METRICS, type Comparison, type MetricKey } from './paddlenano.js'

// React-free: shared by the paddles page and the worker (share tags + score graph image for crawlers).

export const COMPARE_MIN = 2
export const COMPARE_MAX = 3
export const COMPARE_PARAM = 'compare'
export const COMPARE_IMAGE_PATH = '/og/paddle-compare.png'
export const METRIC_KEYS = Object.keys(METRICS) as MetricKey[]
/** One colour per compared paddle, in selection order (page chart + share image). */
export const COMPARE_COLORS = ['#2f7d5b', '#e07a2e', '#3e6fb0', '#c2417a', '#8a6d1f'] as const

export const METRIC_SHORT: Record<MetricKey, string> = {
  power: 'Power', pop: 'Pop', control: 'Control', handSpeed: 'Hand speed', spin: 'Spin', forgiveness: 'Forgiveness',
}
export const METRIC_HELP: Record<MetricKey, string> = {
  power: 'Drive speed: ball exit velocity on full swings like serves and baseline drives.',
  pop: 'Punch-volley speed: rebound off compact swings like blocks and counters at the kitchen.',
  control: 'Dwell time & shock absorption: easier soft dinks, drops and resets.',
  handSpeed: 'Maneuverability from swingweight: under 115 feels quick, 120+ plows through.',
  spin: 'RPM potential from grit and face (2,200+ RPM is high spin), plus grit durability.',
  forgiveness: 'Sweet-spot stability from twistweight: 6.5+ resists twisting on off-center hits.',
}

/** Paddle ids from `?compare=a,b,c`, deduped and capped. */
export function parseCompare(params: URLSearchParams): string[] {
  const raw = params.get(COMPARE_PARAM) ?? ''
  return [...new Set(raw.split(',').map(s => s.trim()).filter(s => /^[a-z0-9][a-z0-9-]{0,199}$/.test(s)))].slice(0, COMPARE_MAX)
}

export const compareQuery = (ids: string[]) => `${COMPARE_PARAM}=${ids.join(',')}`
export const compareImagePath = (ids: string[]) => `${COMPARE_IMAGE_PATH}?ids=${ids.join(',')}`

/** "Brand Model" without a duplicated brand or trailing "(…)" variant list. */
export function paddleName(p: Pick<Paddle, 'brand' | 'model'>): string {
  const model = p.model.replace(/\s*\(.*\)$/, '').trim()
  return model.toLowerCase().startsWith(p.brand.toLowerCase()) ? model : `${p.brand} ${model}`
}

export type PaddleComparison = Comparison & { items: Paddle[] }

/** Rate the selected paddles; null unless at least COMPARE_MIN of the ids exist in the catalog. */
export function comparePaddles(paddles: Paddle[], ids: string[]): PaddleComparison | null {
  const byId = new Map(paddles.map(p => [p.id, p]))
  const items = ids.map(id => byId.get(id)).filter((p): p is Paddle => !!p)
  if (items.length < COMPARE_MIN) return null
  return { ...compare(items), items }
}

export type CompareShareMeta = { title: string; shareTitle: string; description: string; image: string; imageAlt: string; query: string }

export function compareShareMeta(result: PaddleComparison, siteName: string): CompareShareMeta {
  const names = result.items.map(paddleName)
  const nameOf = new Map(result.items.map((p, i) => [p.id, names[i]]))
  const shareTitle = `${names.join(' vs ')}: Paddle Comparison`
  const lines = METRIC_KEYS.map(k => {
    const m = result.metrics[k]
    return m.winner ? `${METRIC_SHORT[k]}: ${nameOf.get(m.winner)} (${m.ranking[0].score})` : `${METRIC_SHORT[k]}: even`
  })
  const full = `${lines.join('. ')}. Scores 0–10 estimated from published specs.`
  const ids = result.items.map(p => p.id)
  return {
    title: `${shareTitle} | ${siteName}`,
    shareTitle,
    description: full.length > 300 ? `${full.slice(0, 297).trimEnd()}…` : full,
    image: compareImagePath(ids),
    imageAlt: `Score chart comparing ${names.join(', ')} on power, pop, control, hand speed, spin and forgiveness`,
    query: compareQuery(ids),
  }
}
