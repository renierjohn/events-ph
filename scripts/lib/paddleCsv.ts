import type { Paddle } from '../../src/types/paddle.ts'
import { PaddleError, readPaddles, validatePaddleInput, writePaddles } from './paddles.ts'

/** Free, keyless exchange rates (base PHP): https://www.exchangerate-api.com/docs/free */
export const RATES_URL = 'https://open.er-api.com/v6/latest/PHP'

export type CsvPaddleRow = { line: number; brand: string; model: string; currency: string; originalPrice: number; specs: string; sourceUrl: string }
export type CsvPrice = { originalPrice: number; currency: string; exchangeRateToPhp: number; pricePhp: number; specs: string }
/** A similar existing paddle offered for a row that would otherwise be added as new (or is ambiguous). */
export type CsvCandidate = { id: string; brand: string; model: string; score: number; pricePhp: number; originalPrice: number; currency: string }
/** update: matched an existing paddle (picked: chosen by hand from candidates). add: no paddle matched, so the row becomes a new paddle. */
export type CsvChange = { line: number; kind: 'update' | 'add'; id: string; brand: string; model: string; csvModel: string; picked?: boolean; auto?: number; candidates?: CsvCandidate[]; before: CsvPrice | null; after: CsvPrice }
/** matches: CSV line → existing paddle id chosen from candidates, or '' to force a new paddle (undo an auto match). */
export type CsvImportOptions = { apply: boolean; exclude?: number[]; matches?: Record<string, string> }
export type CsvReport = {
  applied: boolean
  changes: CsvChange[]
  skipped: { line: number; brand: string; model: string; reason: string; candidates?: CsvCandidate[] }[]
  rates: Record<string, number>
  paddles?: Paddle[]
}
export type RateFetcher = (currencies: string[]) => Promise<Record<string, number>>

/** CSV header (case-insensitive, any order): Brand,Paddle Model,Original Price,Price (PHP),Specifications,Origin URL,Product URL,Image URL */
export const CSV_HEADER = ['Brand', 'Paddle Model', 'Original Price', 'Price (PHP)', 'Specifications', 'Origin URL', 'Product URL', 'Image URL']
const COLUMNS = {
  brand: 'brand', model: 'paddle model', currency: 'original currency', originalPrice: 'original price', pricePhp: 'price (php)',
  specs: 'specifications', originUrl: 'origin url', productUrl: 'product url', imageUrl: 'image url',
} as const
const SYMBOLS: [RegExp, string][] = [
  [/^(us\$|usd)/i, 'USD'], [/^(a\$|au\$|aud)/i, 'AUD'], [/^(s\$|sgd)/i, 'SGD'], [/^(rm|myr)/i, 'MYR'],
  [/^(₱|php|p(?=\s*\d))/i, 'PHP'], [/^(€|eur)/i, 'EUR'], [/^(£|gbp)/i, 'GBP'], [/^(₩|krw)/i, 'KRW'], [/^(₫|vnd)/i, 'VND'],
  [/^(¥|jpy)/i, 'JPY'], [/^(cn¥|rmb|cny)/i, 'CNY'], [/^(nt\$|twd)/i, 'TWD'], [/^(hk\$|hkd)/i, 'HKD'], [/^(c\$|ca\$|cad)/i, 'CAD'], [/^\$/, 'USD'],
]

/** "$179", "USD 179.00", "RM1,220", "179 AUD", "$189.99 USD", "$199.99 USD (Reg: $279.99)" → { amount, currency }.
 *  The first price wins (bracketed notes such as a regular price are ignored). A trailing code beats a prefix symbol,
 *  so "$189.99 SGD" is SGD. currency is null for a bare number. */
export function parseMoney(value: string): { amount: number; currency: string | null } | null {
  let text = value.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').trim()
  if (!text) return null
  let suffixCode: string | null = null
  const suffix = text.match(/\s*([A-Za-z]{3})\.?$/)
  if (suffix && /\d/.test(text.slice(0, -suffix[0].length))) { suffixCode = suffix[1].toUpperCase(); text = text.slice(0, -suffix[0].length).trim() }
  let prefixCode: string | null = null
  // Longer prefixes first so "US$" is not read as "$", "CN¥" not as "¥".
  for (const [pattern, code] of [...SYMBOLS].sort((x, y) => y[0].source.length - x[0].source.length)) {
    const m = text.match(pattern)
    if (m) { prefixCode = code; text = text.slice(m[0].length).trim(); break }
  }
  if (!prefixCode) { const code = text.match(/^([A-Za-z]{3})\s*(?=\d)/); if (code) { prefixCode = code[1].toUpperCase(); text = text.slice(code[0].length) } }
  const amount = Number(text.replace(/[,\s]/g, ''))
  return Number.isFinite(amount) && amount >= 0 && /\d/.test(text) ? { amount, currency: suffixCode ?? prefixCode } : null
}

/** RFC 4180-style CSV: quoted fields, "" escapes, CRLF or LF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++ }
      else if (c === '"') quoted = false
      else field += c
    } else if (c === '"' && field === '') quoted = true
    else if (c === ',') { row.push(field); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(field); rows.push(row); row = []; field = ''
    } else field += c
  }
  if (quoted) throw new PaddleError(400, 'CSV has an unclosed quote')
  if (field !== '' || row.length) { row.push(field); rows.push(row) }
  return rows.filter(r => r.some(cell => cell.trim()))
}

/** Rows that could not be read (bad price, unknown currency) are returned in invalid instead of failing the import.
 *  Price: Original Price in the Original Currency column's currency, or with its symbol/code ("$179", "RM 1,220",
 *  "AUD 309"); without one, Price (PHP)
 *  is used as a PHP price. Source URL: Product URL, else Origin URL. Image URL is not used. */
export function parsePaddleCsv(text: string): { rows: CsvPaddleRow[]; invalid: { line: number; brand: string; model: string; reason: string }[] } {
  const [header, ...body] = parseCsv(text.replace(/^\uFEFF/, ''))
  if (!header) throw new PaddleError(400, 'CSV is empty')
  const cols = header.map(h => h.trim().toLowerCase())
  // Only Brand, Paddle Model and a price are required; the other columns are optional.
  const has = (field: keyof typeof COLUMNS) => cols.includes(COLUMNS[field])
  const missing = [!has('brand') && 'Brand', !has('model') && 'Paddle Model', !has('originalPrice') && !has('pricePhp') && 'Original Price (or Price (PHP))'].filter(Boolean)
  if (missing.length) throw new PaddleError(400, `CSV is missing column(s): ${missing.join(', ')}. Expected header: ${CSV_HEADER.join(',')} (Original Currency optional)`)
  const at = (row: string[], field: keyof typeof COLUMNS) => has(field) ? (row[cols.indexOf(COLUMNS[field])] ?? '').trim() : ''
  const rows: CsvPaddleRow[] = []
  const invalid: { line: number; brand: string; model: string; reason: string }[] = []
  body.forEach((row, i) => {
    const line = i + 2
    const brand = at(row, 'brand'), model = at(row, 'model')
    const bad = (reason: string) => invalid.push({ line, brand, model, reason })
    if (!brand || !model) return bad('Brand and Paddle Model are required')
    const columnCurrency = at(row, 'currency').toUpperCase()
    if (columnCurrency && !/^[A-Z]{3}$/.test(columnCurrency)) return bad(`invalid Original Currency "${at(row, 'currency')}"`)
    const parsed = parseMoney(at(row, 'originalPrice'))
    // An Original Currency cell wins over a symbol in the price ("$" is ambiguous).
    const original = parsed && { amount: parsed.amount, currency: columnCurrency || parsed.currency }
    const php = parseMoney(at(row, 'pricePhp'))
    if (at(row, 'originalPrice') && !original) return bad(`invalid Original Price "${at(row, 'originalPrice')}"`)
    if (at(row, 'pricePhp') && !php) return bad(`invalid Price (PHP) "${at(row, 'pricePhp')}"`)
    let price: Pick<CsvPaddleRow, 'currency' | 'originalPrice'>
    if (original?.currency) price = { currency: original.currency, originalPrice: original.amount }
    else if (php) price = { currency: 'PHP', originalPrice: php.amount }
    else if (original) return bad(`currency unknown for Original Price "${at(row, 'originalPrice')}" — write it like "$179" or "USD 179", or fill Price (PHP)`)
    else return bad('no price')
    rows.push({ line, brand, model, ...price, specs: at(row, 'specs'), sourceUrl: at(row, 'productUrl') || at(row, 'originUrl') })
  })
  return { rows, invalid }
}

// "vot" is Vietnamese for racket ("Vợt" after accents are stripped).
const FILLER = new Set(['pickleball', 'paddle', 'paddles', 'racket', 'vot', 'with', 'the'])
const words = (value: string) => value.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const modelKey = (value: string) => words(value).split(' ').filter(w => w && !FILLER.has(w)).join(' ')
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
export function similarPaddles(paddles: Paddle[], brand: string, model: string, limit = 3): CsvCandidate[] {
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
const autoMatch = (candidates: CsvCandidate[]) =>
  candidates[0] && candidates[0].score > AUTO_MATCH_SCORE && !(candidates[1] && candidates[1].score === candidates[0].score) ? candidates[0] : undefined

const slug = (value: string) => words(value).replace(/ +/g, '-').slice(0, 190).replace(/-+$/, '') || 'paddle'
const httpUrl = (value: string) => !value ? '' : /^https?:\/\//i.test(value) ? value : `https://${value}`

let rateCache: { at: number; rates: Record<string, number> } | null = null
export const fetchPhpRates: RateFetcher = async (currencies) => {
  if (!rateCache || Date.now() - rateCache.at > 10 * 60_000) rateCache = { at: Date.now(), rates: await loadPhpRates() }
  const all = rateCache.rates
  const rates: Record<string, number> = {}
  for (const currency of currencies) {
    const perPhp = currency === 'PHP' ? 1 : all[currency]
    if (!perPhp || !Number.isFinite(perPhp)) throw new PaddleError(400, `No exchange rate for ${currency}`)
    rates[currency] = Math.round((1 / perPhp) * 1e6) / 1e6
  }
  return rates
}

/** Units of each currency per 1 PHP. Cached 10 minutes so re-previews do not refetch. */
async function loadPhpRates(): Promise<Record<string, number>> {
  const res = await fetch(RATES_URL, { signal: AbortSignal.timeout(10_000), headers: { accept: 'application/json' } })
  const body = await res.json().catch(() => null) as { result?: string; rates?: Record<string, number> } | null
  if (!res.ok || body?.result !== 'success' || !body.rates) throw new PaddleError(502, 'Exchange rate service is unavailable')
  return body.rates
}

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

/** Match CSV rows to paddles: matched rows update price (converted to PHP) and specs; unmatched rows become new
 *  paddles and list similar existing paddles to pick from (options.matches). Ambiguous rows are skipped with
 *  candidates. Writes only when apply is true; lines in exclude are left out. */
export async function importPaddleCsv(path: string, csv: string, options: CsvImportOptions, getRates: RateFetcher = fetchPhpRates): Promise<CsvReport> {
  const { rows, invalid } = parsePaddleCsv(csv)
  const paddles = readPaddles(path)
  const byId = new Map(paddles.map(p => [p.id, p]))
  const exclude = new Set(options.exclude ?? [])
  const skipped: CsvReport['skipped'] = [...invalid]
  const planned: { row: CsvPaddleRow; paddle?: Paddle; picked: boolean; auto?: number; brand: string }[] = []
  const claimed = new Map<string, number>()
  for (const row of rows) {
    const chosenId = options.matches?.[String(row.line)]
    const chosen = chosenId ? byId.get(chosenId) : undefined
    if (chosenId && !chosen) throw new PaddleError(400, `Line ${row.line}: picked paddle ${chosenId} no longer exists`)
    const forceNew = chosenId === ''
    let { paddle, brand, reason } = chosen ? { paddle: chosen, brand: chosen.brand, reason: undefined } : matchPaddle(paddles, row.brand, row.model)
    let auto: number | undefined
    if (!paddle && !forceNew) {
      const best = autoMatch(similarPaddles(paddles, row.brand, row.model))
      if (best) { paddle = byId.get(best.id); brand = paddle?.brand; reason = undefined; auto = best.score }
    }
    if (forceNew && reason === 'several paddles match') reason = undefined
    if (reason === 'several paddles match') {
      skipped.push({ line: row.line, brand: row.brand, model: row.model, reason, candidates: similarPaddles(paddles, row.brand, row.model, 5) })
      continue
    }
    const target = paddle ? `id:${paddle.id}` : `new:${words(brand ?? row.brand)}|${modelKey(row.model)}`
    const earlier = claimed.get(target)
    if (earlier) { skipped.push({ line: row.line, brand: row.brand, model: row.model, reason: `same paddle as line ${earlier}` }); continue }
    claimed.set(target, row.line)
    planned.push({ row, paddle, picked: !!chosen, auto, brand: brand ?? row.brand })
  }
  const rates = planned.length ? await getRates([...new Set(planned.map(p => p.row.currency))]) : {}
  const ids = new Set(paddles.map(p => p.id))
  const changes: CsvChange[] = []
  const pick = (p: CsvPrice): CsvPrice => ({ originalPrice: p.originalPrice, currency: p.currency, exchangeRateToPhp: p.exchangeRateToPhp, pricePhp: p.pricePhp, specs: p.specs })
  const existing = [...paddles]
  for (const { row, paddle, picked, auto, brand } of planned) {
    const originalPrice = row.originalPrice
    const rate = rates[row.currency]
    const price = { originalPrice, currency: row.currency, exchangeRateToPhp: rate, pricePhp: round2(originalPrice * rate) }
    const included = !exclude.has(row.line)
    if (paddle) {
      const { id, image, ...current } = paddle
      let next
      try { next = validatePaddleInput({ ...current, ...price, specs: row.specs || current.specs }) }
      catch (error) { throw new PaddleError(400, `Line ${row.line}: ${(error as Error).message}`) }
      changes.push({ line: row.line, kind: 'update', id, brand: paddle.brand, model: paddle.model, csvModel: row.model, ...(picked ? { picked } : {}), ...(auto ? { auto } : {}), before: pick(current), after: pick(next) })
      if (included) Object.assign(paddle, next, { id, ...(image ? { image } : {}) })
    } else {
      let input
      try { input = validatePaddleInput({ brand, model: row.model, ...price, specs: row.specs, productReference: '', sourceUrl: httpUrl(row.sourceUrl) }) }
      catch (error) { throw new PaddleError(400, `Line ${row.line}: ${(error as Error).message}`) }
      const base = slug(input.model)
      let id = base
      for (let n = 2; ids.has(id); n++) id = `${base}-${n}`
      ids.add(id)
      const candidates = similarPaddles(existing, row.brand, row.model)
      changes.push({ line: row.line, kind: 'add', id, brand: input.brand, model: input.model, csvModel: row.model, ...(candidates.length ? { candidates } : {}), before: null, after: pick(input) })
      if (included) paddles.push({ id, ...input })
    }
  }
  const write = options.apply && changes.some(c => !exclude.has(c.line))
  if (write) writePaddles(path, paddles)
  return { applied: write, changes, skipped, rates, ...(options.apply ? { paddles } : {}) }
}
