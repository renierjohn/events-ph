import type { Paddle } from '../types/paddle.ts'

/** Name matching shared by the CSV import (scripts/lib/paddleCsv.ts) and store discovery (worker). */
export type PaddleMatchCandidate = { id: string; brand: string; model: string; score: number; pricePhp: number; originalPrice: number; currency: string }

// "vot" is Vietnamese for racket ("Vợt" after accents are stripped).
const FILLER = new Set(['pickleball', 'paddle', 'paddles', 'racket', 'vot', 'with', 'the'])
export const words = (value: string) => value.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
export const modelKey = (value: string) => words(value).split(' ').filter(w => w && !FILLER.has(w)).join(' ')
const containsWords = (outer: string, inner: string) => !!inner && ` ${outer} `.includes(` ${inner} `)

/** Brand matches exactly or as whole words ("SLK by Selkirk" → Selkirk). Model matches exactly after
 *  normalizing case/punctuation/filler words, else by whole-word containment when exactly one paddle fits. */
export function matchPaddle(paddles: Paddle[], brand: string, model: string): { paddle?: Paddle; brand?: string; reason?: 'brand not found' | 'model not found' | 'several paddles match' } {
  const b = words(brand)
  const sameBrand = paddles.filter(p => { const pb = words(p.brand); return pb === b || containsWords(b, pb) || containsWords(pb, b) })
  if (!sameBrand.length) return { reason: 'brand not found' }
  const known = sameBrand.find(p => words(p.brand) === b)?.brand ?? sameBrand[0].brand
  const key = modelKey(model)
  const exact = sameBrand.filter(p => modelKey(p.model) === key)
  if (exact.length === 1) return { paddle: exact[0], brand: known }
  if (exact.length > 1) return { brand: known, reason: 'several paddles match' }
  const loose = sameBrand.filter(p => { const pk = modelKey(p.model); return containsWords(pk, key) || containsWords(key, pk) })
  if (loose.length === 1) return { paddle: loose[0], brand: known }
  return { brand: known, reason: loose.length ? 'several paddles match' : 'model not found' }
}

const baseName = (model: string) => model.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').trim() || model
const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const weak = (token: string) => /^\d+(mm|oz|g)?$/.test(token)

/** Existing paddles whose model shares words with the CSV model. Each distinctive CSV word becomes a whole-word
 *  regex tested against existing models (same brand first, every brand if the brand is unknown). Sizes and
 *  bare numbers count half and cannot match on their own. Best 3, strongest first. */
export function similarPaddles(paddles: Paddle[], brand: string, model: string, limit = 3): PaddleMatchCandidate[] {
  const b = words(brand)
  const brandWords = new Set(b.split(' '))
  const sameBrand = paddles.filter(p => { const pb = words(p.brand); return pb === b || containsWords(b, pb) || containsWords(pb, b) })
  for (const p of sameBrand) for (const w of words(p.brand).split(' ')) brandWords.add(w)
  // Bracketed variant lists ("(Bạc Sparkline / Hồng Risepink)") differ by language and store, so compare the name before them.
  const tokens = [...new Set(modelKey(baseName(model)).split(' ').filter(t => t && !brandWords.has(t)))]
  if (!tokens.some(t => !weak(t))) return []
  const tests = tokens.map(t => ({ weight: weak(t) ? 0.5 : 1, strong: !weak(t), re: new RegExp(`(^| )${escapeRegex(t)}( |$)`) }))
  const total = tests.reduce((sum, t) => sum + t.weight, 0)
  return (sameBrand.length ? sameBrand : paddles).flatMap(p => {
    const key = modelKey(baseName(p.model))
    const hits = tests.filter(t => t.re.test(key))
    if (!hits.some(t => t.strong)) return []
    const own = key.split(' ').filter(w => w && !brandWords.has(w)).length || 1
    const score = Math.round((hits.reduce((sum, t) => sum + t.weight, 0) / Math.max(total, own)) * 100) / 100
    return score >= 0.25 ? [{ id: p.id, brand: p.brand, model: p.model, score, pricePhp: p.pricePhp, originalPrice: p.originalPrice, currency: p.currency }] : []
  }).sort((x, y) => y.score - x.score).slice(0, limit)
}

/** A similar paddle scoring above this is matched automatically when it is the single best candidate. */
export const AUTO_MATCH_SCORE = 0.8
export const autoMatch = (candidates: PaddleMatchCandidate[]) =>
  candidates[0] && candidates[0].score > AUTO_MATCH_SCORE && !(candidates[1] && candidates[1].score === candidates[0].score) ? candidates[0] : undefined
