import type { CandidateStore, PaddleCandidate } from '../../src/data/paddleDiscovery.ts'
import type { Paddle } from '../../src/types/paddle.ts'
import { fetchPhpRates, type RateFetcher } from './paddleCsv.ts'
import { downloadPaddleImage, importPaddleImage } from './paddleImages.ts'
import { addPaddle, PaddleError, readPaddles } from './paddles.ts'
import { getObject, putObject } from './r2.ts'

/** Store-discovery candidates written by the worker cron (worker-paddle-refresh.ts). */
export const CANDIDATES_KEY = 'paddle-refresh/candidates.json'

export type CandidateDeps = {
  load: () => Promise<CandidateStore>
  save: (store: CandidateStore) => Promise<void>
  rates: RateFetcher
  image: (catalogPath: string, id: string, imageUrl: string, pageUrl: string) => Promise<void>
}

export const r2CandidateDeps: CandidateDeps = {
  load: async () => {
    const body = await getObject(CANDIDATES_KEY)
    const data: unknown = body ? JSON.parse(body.toString('utf8')) : {}
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new PaddleError(502, 'R2 candidates.json is not an object')
    return data as CandidateStore
  },
  save: (store) => putObject(CANDIDATES_KEY, JSON.stringify(store, null, 2), 'application/json; charset=utf-8'),
  rates: fetchPhpRates,
  image: async (catalogPath, id, imageUrl, pageUrl) => { await importPaddleImage(catalogPath, id, await downloadPaddleImage(imageUrl), imageUrl, pageUrl) },
}

const sorted = (store: CandidateStore): PaddleCandidate[] =>
  Object.values(store).sort((a, b) => a.brand.localeCompare(b.brand) || b.firstSeen.localeCompare(a.firstSeen) || a.title.localeCompare(b.title))

export async function listCandidates(deps: CandidateDeps = r2CandidateDeps): Promise<PaddleCandidate[]> {
  return sorted(await deps.load())
}

export type ReviewAction = 'add' | 'reject' | 'restore'
export type ReviewResult = { candidates: PaddleCandidate[]; paddles?: Paddle[]; warning?: string }

/** add: create the paddle locally (price converted to PHP, store image imported), then mark the candidate added.
 *  reject: hide it from future runs. restore: back to new. The R2 candidate list is updated in every case. */
export async function reviewCandidate(catalogPath: string, url: string, action: ReviewAction, deps: CandidateDeps = r2CandidateDeps): Promise<ReviewResult> {
  const store = await deps.load()
  const candidate = store[url]
  if (!candidate) throw new PaddleError(404, 'Candidate not found')
  let warning: string | undefined
  let paddles: Paddle[] | undefined
  if (action === 'add') {
    if (candidate.status === 'added') throw new PaddleError(409, 'Candidate was already added')
    const rate = (await deps.rates([candidate.currency]))[candidate.currency]
    const paddle = addPaddle(catalogPath, {
      brand: candidate.brand, model: candidate.title, originalPrice: candidate.price, currency: candidate.currency,
      exchangeRateToPhp: rate, pricePhp: Math.round((candidate.price * rate + Number.EPSILON) * 100) / 100,
      specs: '', productReference: '', sourceUrl: candidate.url,
    })
    if (candidate.image) {
      try { await deps.image(catalogPath, paddle.id, candidate.image, candidate.url) }
      catch (error) { warning = `Added without image: ${(error as Error).message}` }
    }
    store[url] = { ...candidate, status: 'added', paddleId: paddle.id }
    paddles = readPaddles(catalogPath)
  } else {
    store[url] = { ...candidate, status: action === 'reject' ? 'rejected' : 'new' }
  }
  await deps.save(store)
  return { candidates: sorted(store), ...(paddles ? { paddles } : {}), ...(warning ? { warning } : {}) }
}
