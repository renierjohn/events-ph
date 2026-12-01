import { applyUpdates, brandsForHour, manilaHour, refreshPaddles, type RefreshState } from './src/data/paddleRefresh.ts'
import { fetchStoreProducts, mergeCandidates, storeFeeds, type CandidateStore } from './src/data/paddleDiscovery.ts'
import type { Paddle } from './src/types/paddle.ts'

export interface RefreshEnv {
  ASSETS: R2Bucket
  AI: Ai
}

const CATALOG = 'paddle.json'
const STATE = 'paddle-refresh/state.json'
const CANDIDATES = 'paddle-refresh/candidates.json'
const RATES_URL = 'https://open.er-api.com/v6/latest/PHP'
const MODEL = '@cf/meta/llama-3.1-8b-instruct-fp8-fast'
// Free plan: 50 subrequests per run. Largest brand: 25 pages + rates + ≤3 store-feed calls + 6 R2 ops leaves ~12 AI calls.
const MAX_AI = 12
const PAGE_LIMIT = 2_000_000

async function phpRates(currencies: string[]): Promise<Record<string, number>> {
  const res = await fetch(RATES_URL, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(10_000) })
  const body = await res.json().catch(() => null) as { result?: string; rates?: Record<string, number> } | null
  if (!res.ok || body?.result !== 'success' || !body.rates) throw new Error('exchange rate service unavailable')
  const rates: Record<string, number> = {}
  for (const c of currencies) {
    const perPhp = c === 'PHP' ? 1 : body.rates[c]
    if (perPhp && Number.isFinite(perPhp)) rates[c] = Math.round((1 / perPhp) * 1e6) / 1e6
  }
  return rates
}

async function fetchJson(url: string): Promise<unknown | null> {
  const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; events-ph-paddle-bot/1.0; +https://events-ph.com)', accept: 'application/json' }, signal: AbortSignal.timeout(15_000) })
  if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) return null
  return res.json().catch(() => null)
}

/** New paddles on the brands' own stores (Shopify / WooCommerce feeds) → paddle-refresh/candidates.json for review. */
async function discover(env: RefreshEnv, catalog: Paddle[], brands: string[], at: Date): Promise<void> {
  let store = (await readJson<CandidateStore>(env, CANDIDATES))?.data ?? {}
  const before = JSON.stringify(store)
  for (const brand of brands) {
    for (const feed of storeFeeds(catalog, brand)) {
      const { products, platform } = await fetchStoreProducts(feed, fetchJson)
      if (!platform) { console.log(`paddle-discovery ${feed.origin}: no Shopify/WooCommerce feed`); continue }
      const merged = mergeCandidates(store, catalog, brand, products, at)
      store = merged.store
      console.log(`paddle-discovery ${feed.origin} (${platform}): ${products.length} paddle products, ${merged.added} new candidate(s)`)
    }
  }
  if (JSON.stringify(store) !== before) await env.ASSETS.put(CANDIDATES, JSON.stringify(store, null, 2), { httpMetadata: { contentType: 'application/json; charset=utf-8' } })
}

async function fetchPage(url: string): Promise<string | null> {
  const res = await fetch(url, {
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; events-ph-paddle-bot/1.0; +https://events-ph.com)', accept: 'text/html' },
    redirect: 'follow',
    signal: AbortSignal.timeout(15_000),
  })
  if (!res.ok || !(res.headers.get('content-type') ?? '').includes('html')) return null
  return (await res.text()).slice(0, PAGE_LIMIT)
}

const refineSpecs = (env: RefreshEnv) => async (paddle: Paddle, text: string): Promise<string | null> => {
  const out = await env.AI.run(MODEL, {
    max_tokens: 200,
    messages: [
      { role: 'system', content: 'You clean up pickleball paddle spec lines. Use only facts stated in the page text or the current specs; never guess. Reply with one line formatted "Key: value; Key: value" using keys such as Face, Core, Thickness, Weight, Length, Width, Handle, Grip, Shape. No prices, marketing or any other text. If the page adds nothing, repeat the current specs exactly.' },
      { role: 'user', content: `Paddle: ${paddle.brand} ${paddle.model}\nCurrent specs: ${paddle.specs || '(none)'}\n\nPage text:\n${text}` },
    ],
  }) as { response?: string }
  return out.response ?? null
}

async function readJson<T>(env: RefreshEnv, key: string): Promise<{ data: T; etag: string } | null> {
  const obj = await env.ASSETS.get(key)
  return obj ? { data: await obj.json<T>(), etag: obj.etag } : null
}

const JSON_TYPE = { contentType: 'application/json; charset=utf-8' }

/** Cron (hourly): refresh the brand(s) owning the current Manila hour, then write paddle.json if anything changed. */
export async function runPaddleRefresh(env: RefreshEnv, at: Date): Promise<void> {
  const catalog = await readJson<Paddle[]>(env, CATALOG)
  if (!catalog || !Array.isArray(catalog.data)) { console.log('paddle-refresh: no paddle.json in R2'); return }
  const brands = brandsForHour([...new Set(catalog.data.map(p => p.brand))], manilaHour(at))
  if (!brands.length) return
  const paddles = catalog.data.filter(p => brands.includes(p.brand))
  const state = (await readJson<RefreshState>(env, STATE))?.data ?? {}
  const rates = await phpRates([...new Set(paddles.map(p => p.currency))])
  const result = await refreshPaddles(paddles, { rates, fetchPage, refineSpecs: refineSpecs(env), state, maxAi: MAX_AI, now: at })
  console.log(`paddle-refresh ${brands.join(', ')}: ${result.updates.size}/${paddles.length} updated\n${result.log.join('\n')}`)

  if (result.updates.size) {
    // Conditional write: if paddle.json changed during the run (e.g. a manual upload), merge onto the newer copy once.
    let base = catalog
    for (let attempt = 0; attempt < 2; attempt++) {
      const body = JSON.stringify(applyUpdates(base.data, result.updates), null, 2) + '\n'
      const put = await env.ASSETS.put(CATALOG, body, { httpMetadata: JSON_TYPE, onlyIf: { etagMatches: base.etag } })
      if (put) break
      const fresh = attempt === 0 ? await readJson<Paddle[]>(env, CATALOG) : null
      if (!fresh) { console.error('paddle-refresh: paddle.json changed during the run; updates dropped'); return }
      base = fresh
    }
  }
  await env.ASSETS.put(STATE, JSON.stringify(result.state), { httpMetadata: JSON_TYPE })
  await discover(env, catalog.data, brands, at).catch((error: unknown) => console.error(`paddle-discovery failed: ${(error as Error).message}`))
}
