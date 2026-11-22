import type { Paddle } from '../types/paddle.ts'

/** Facets derived from free-text brand, model and specs. A paddle can match several values per facet (e.g. "14mm / 16mm"). */
export const FACETS = [
  { key: 'brand', label: 'Brand' },
  { key: 'thickness', label: 'Core thickness' },
  { key: 'shape', label: 'Shape / size' },
  { key: 'weight', label: 'Weight' },
  { key: 'feel', label: 'Feel / play style' },
  { key: 'face', label: 'Face material' },
  { key: 'core', label: 'Core type' },
  { key: 'level', label: 'Level' },
  { key: 'price', label: 'Price (PHP)' },
] as const
export type FacetKey = (typeof FACETS)[number]['key']
export type PaddleFacets = Record<FacetKey, string[]>
export type FacetSelection = Partial<Record<FacetKey, string[]>>

/** Display order for values; anything not listed sorts alphabetically after. */
const ORDER: Partial<Record<FacetKey, string[]>> = {
  thickness: ['12–13mm', '14mm', '15mm', '16mm'],
  shape: ['Elongated', 'Hybrid', 'Widebody', 'Standard'],
  weight: ['Lightweight (< 7.8 oz)', 'Midweight (7.8–8.2 oz)', 'Heavy (> 8.2 oz)'],
  feel: ['Power', 'Control', 'Spin', 'Soft / foam', 'Forgiving'],
  face: ['Carbon fiber', 'Kevlar', 'Fiberglass', 'Wood', 'Composite'],
  core: ['Foam', 'Polymer honeycomb'],
  level: ['Beginner / recreational', 'Pro / tournament'],
  price: ['Under ₱5,000', '₱5,000–9,999', '₱10,000–14,999', '₱15,000+'],
}

const has = (text: string, pattern: RegExp) => pattern.test(text)

export function paddleFacets(paddle: Paddle): PaddleFacets {
  const text = `${paddle.model} ; ${paddle.specs}`.toLowerCase()
  const add = (list: string[], value: string, when: boolean) => { if (when && !list.includes(value)) list.push(value) }

  const thickness: string[] = []
  for (const match of text.matchAll(/(\d{1,2}(?:\.\d+)?)\s*mm/g)) {
    const mm = Number(match[1])
    if (mm < 11 || mm > 20) continue
    add(thickness, mm < 13.5 ? '12–13mm' : mm < 14.5 ? '14mm' : mm < 15.5 ? '15mm' : '16mm', true)
  }

  const shape: string[] = []
  add(shape, 'Elongated', has(text, /elongated|\bel2?\b|invikta|dynasty|crbn ?1\b|ath-xc-el/))
  add(shape, 'Hybrid', has(text, /hybrid(?! pickleball paddle)|tempo|crbn ?2\b|integra/) || has(text, /\bhybrid shape|shape: hybrid/))
  add(shape, 'Widebody', has(text, /wide ?body|widebody|crbn ?3\b/))
  add(shape, 'Standard', has(text, /\bquad\b|modquad|standard shape|crbn ?4\b|wooden|youth/))

  const weight: string[] = []
  const ounces = [...text.matchAll(/(\d(?:\.\d+)?)\s*(?:-|–|to)\s*(\d(?:\.\d+)?)\s*oz|(\d(?:\.\d+)?)\s*oz/g)]
    .map(m => m[3] ? [Number(m[3]), Number(m[3])] : [Number(m[1]), Number(m[2])])
  for (const [low, high] of ounces) {
    add(weight, 'Lightweight (< 7.8 oz)', low < 7.8)
    add(weight, 'Midweight (7.8–8.2 oz)', low <= 8.2 && high >= 7.8)
    add(weight, 'Heavy (> 8.2 oz)', high > 8.2)
  }
  add(weight, 'Lightweight (< 7.8 oz)', has(text, /lightweight|featherweight|youth/))

  const face: string[] = []
  add(face, 'Kevlar', has(text, /kevlar|\bkvl\d/))
  add(face, 'Fiberglass', has(text, /fiberglass|fibreglass/))
  add(face, 'Wood', has(text, /wood/))
  add(face, 'Carbon fiber', has(text, /carbon|t700|t800|crbn|infinigrit|endura ?grit/) && !face.includes('Wood'))
  add(face, 'Composite', has(text, /composite/))

  const core: string[] = []
  add(core, 'Foam', has(text, /foam|\beva\b|\bepp\b|\bmpp\b/))
  add(core, 'Polymer honeycomb', has(text, /honeycomb(?! handle)|polymer core|polypropylene|\bpp\b|sstcore|powerflex/))

  const feel: string[] = []
  const thin = thickness.some(t => t === '12–13mm' || t === '14mm')
  const thick = thickness.includes('16mm')
  add(feel, 'Power', thin || has(text, /power|pop|boost|thunder|elongated/))
  add(feel, 'Control', thick || has(text, /control|wide ?body/))
  add(feel, 'Spin', has(text, /raw carbon|grit|textured|sharktooth|carbon-grit|rough|t700/))
  add(feel, 'Soft / foam', core.includes('Foam'))
  add(feel, 'Forgiving', has(text, /wide ?body|sweet spot|forgiv|beginner|recreational/))

  const level: string[] = []
  const beginner = has(text, /beginner|recreational|lifestyle|youth|training|wooden|wood construction/) || paddle.pricePhp > 0 && paddle.pricePhp < 4000
  add(level, 'Beginner / recreational', beginner)
  add(level, 'Pro / tournament', has(text, /\bpro\b|level: pro|tour|signature|flagship|limited edition|usap|upa/) && !beginner)

  const price: string[] = []
  const php = paddle.pricePhp
  if (php > 0) price.push(php < 5000 ? 'Under ₱5,000' : php < 10000 ? '₱5,000–9,999' : php < 15000 ? '₱10,000–14,999' : '₱15,000+')

  return { brand: [paddle.brand.trim()], thickness, shape, weight, feel, face, core, level, price }
}

const tokens = (query: string) => query.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').split(/\s+/).filter(Boolean)
const searchable = (paddle: Paddle, facets: PaddleFacets) =>
  [paddle.brand, paddle.model, paddle.specs, paddle.productReference, ...Object.values(facets).flat()].join(' ').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')

export type IndexedPaddle = { paddle: Paddle; facets: PaddleFacets; text: string }
export const indexPaddles = (paddles: Paddle[]): IndexedPaddle[] => paddles.map(paddle => {
  const facets = paddleFacets(paddle)
  return { paddle, facets, text: searchable(paddle, facets) }
})

/** Every keyword must appear; within a facet any selected value matches (OR); across facets all must match (AND). */
export function matches(entry: IndexedPaddle, query: string, selection: FacetSelection, skip?: FacetKey): boolean {
  if (!tokens(query).every(token => entry.text.includes(token))) return false
  return FACETS.every(({ key }) => {
    const wanted = selection[key]
    return key === skip || !wanted?.length || wanted.some(value => entry.facets[key].includes(value))
  })
}

/** Counts per value, computed with the other facets applied so each count shows what selecting it would return. */
export function facetCounts(entries: IndexedPaddle[], query: string, selection: FacetSelection): Record<FacetKey, { value: string; count: number }[]> {
  const result = {} as Record<FacetKey, { value: string; count: number }[]>
  for (const { key } of FACETS) {
    const counts = new Map<string, number>()
    for (const entry of entries) for (const value of entry.facets[key]) counts.set(value, counts.get(value) ?? 0)
    for (const entry of entries) if (matches(entry, query, selection, key)) for (const value of entry.facets[key]) counts.set(value, (counts.get(value) ?? 0) + 1)
    const order = ORDER[key] ?? []
    const rank = (value: string) => { const i = order.indexOf(value); return i < 0 ? order.length : i }
    result[key] = [...counts].map(([value, count]) => ({ value, count })).sort((a, b) => rank(a.value) - rank(b.value) || a.value.localeCompare(b.value))
  }
  return result
}
