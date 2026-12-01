import { useCallback, useEffect, useState } from 'react'
import type { Court } from '../types/court.ts'
import type { R2Snapshot } from './paddleSync.ts'
import type { PaddleCandidate } from '../data/paddleDiscovery.ts'
import type { Paddle, PaddleImageCandidate, PaddleInput } from '../types/paddle.ts'
import type { Misspelling } from '../types/misspell.ts'
import type { Boundary } from './geo.ts'

export type CourtSummary = {
  slug: string
  name: string
  city: string
  province: string
  address: string | null
  coordinates: { lat: number; lng: number } | null
  thumbnail: string | null
  images: number
  complete: boolean
  hasPhone: boolean
  hasWebsite: boolean
  hasHours: boolean
}

type PaddlePrice = { originalPrice: number; currency: string; exchangeRateToPhp: number; pricePhp: number; specs: string }
export type PaddleCsvCandidate = { id: string; brand: string; model: string; score: number; pricePhp: number; originalPrice: number; currency: string }
export type PaddleCsvReport = {
  applied: boolean
  changes: { line: number; kind: 'update' | 'add'; id: string; brand: string; model: string; csvModel: string; picked?: boolean; auto?: number; candidates?: PaddleCsvCandidate[]; before: PaddlePrice | null; after: PaddlePrice }[]
  skipped: { line: number; brand: string; model: string; reason: string; candidates?: PaddleCsvCandidate[] }[]
  rates: Record<string, number>
  paddles?: Paddle[]
}
export type Job = { id: string; kind: 'scrape' | 'upload' | 'delete' | 'paddle-upload' | 'paddle-summary' | 'misspell-upload'; status: string; lines: string[] }

export type Issue = { level: 'error' | 'warn' | 'info'; code: string; msg: string }
// Mirrors scripts/lib/seo-audit.ts (that file imports node:fs, so it can't be imported here).
export type Preview = { title: string; description: string; image: string | null; imageAlt: string | null; imageSize: string | null; card: string | null }
export type PageAudit = { path: string; url: string; scope: 'home' | 'list' | 'paddles' | 'legal' | 'court'; issues: Issue[]; preview: Preview }

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/__debug${path}`, init)
  const body = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`)
  return body
}

const json = (method: string, data: unknown): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(data),
})

// Image bodies carry x-debug: 1, a custom header other sites cannot send without a CORS preflight.
const imageHeaders = (file: Blob, extra: Record<string, string> = {}) => ({
  'content-type': file.type || 'image/jpeg',
  'x-debug': '1',
  ...extra,
})

export const api = {
  paddles: () => call<Paddle[]>('/paddles'),
  paddlesR2: () => call<R2Snapshot>('/paddles-r2'),
  paddleCandidates: () => call<PaddleCandidate[]>('/paddle-candidates'),
  reviewPaddleCandidate: (url: string, action: 'add' | 'reject' | 'restore') => call<{ candidates: PaddleCandidate[]; paddles?: Paddle[]; warning?: string }>(`/paddle-candidates/${action}`, json('POST', { url })),
  importPaddleCsv: (csv: string, options: { apply: boolean; exclude?: number[]; matches?: Record<string, string> }) => call<PaddleCsvReport>('/paddle-csv', json('POST', { csv, ...options })),
  createPaddle: (input: PaddleInput) => call<Paddle>('/paddles', json('POST', input)),
  updatePaddle: (id: string, input: PaddleInput) => call<Paddle>(`/paddles/${encodeURIComponent(id)}`, json('PUT', input)),
  deletePaddle: (id: string) => call<{ deleted: string }>(`/paddles/${encodeURIComponent(id)}`, json('DELETE', {})),
  searchPaddleImages: (id: string, query: string) => call<{ query: string; results: PaddleImageCandidate[]; provider: 'google' }>(`/paddles/${encodeURIComponent(id)}/images/search`, json('POST', { query })),
  importPaddleImage: (id: string, imageUrl: string, pageUrl?: string) => call<Paddle>(`/paddles/${encodeURIComponent(id)}/images/import`, json('POST', { imageUrl, ...(pageUrl ? { pageUrl } : {}) })),
  uploadPaddleImage: (id: string, file: Blob) => call<Paddle>(`/paddles/${encodeURIComponent(id)}/image`, { method: 'POST', body: file, headers: imageHeaders(file) }),
  removePaddleImage: (id: string) => call<Paddle>(`/paddles/${encodeURIComponent(id)}/image`, json('DELETE', {})),
  importBrandImage: (brand: string, imageUrl: string, pageUrl?: string, replaceCustom = false) => call<Paddle[]>(`/paddle-brands/${encodeURIComponent(brand)}/image/import${replaceCustom ? '?replaceCustom=1' : ''}`, json('POST', { imageUrl, ...(pageUrl ? { pageUrl } : {}) })),
  uploadBrandImage: (brand: string, file: Blob, replaceCustom = false) => call<Paddle[]>(`/paddle-brands/${encodeURIComponent(brand)}/image${replaceCustom ? '?replaceCustom=1' : ''}`, { method: 'POST', body: file, headers: imageHeaders(file) }),
  applyBrandImage: (brand: string, replaceCustom = false) => call<Paddle[]>(`/paddle-brands/${encodeURIComponent(brand)}/image${replaceCustom ? '?replaceCustom=1' : ''}`, json('PUT', {})),
  removeBrandImage: (brand: string) => call<Paddle[]>(`/paddle-brands/${encodeURIComponent(brand)}/image`, json('DELETE', {})),
  misspellings: () => call<Misspelling[]>('/misspell'),
  createMisspelling: (entry: Misspelling) => call<Misspelling>('/misspell', json('POST', entry)),
  updateMisspelling: (original: string, entry: Misspelling) => call<Misspelling>(`/misspell/${encodeURIComponent(original)}`, json('PUT', entry)),
  deleteMisspelling: (misspelling: string) => call<{ deleted: string }>(`/misspell/${encodeURIComponent(misspelling)}`, json('DELETE', {})),
  courts: () => call<CourtSummary[]>('/courts'),
  court: (slug: string) => call<Court>(`/courts/${slug}`),
  patch: (slug: string, patch: Partial<Court>) => call<Court>(`/courts/${slug}`, json('PATCH', patch)),
  addPhoto: (slug: string, file: Blob) =>
    call<Court>(`/courts/${slug}/images`, { method: 'POST', body: file, headers: imageHeaders(file, { 'x-source': 'upload' }) }),
  replacePhoto: (slug: string, name: string, file: Blob) =>
    call<Court>(`/courts/${slug}/images/${name}`, { method: 'PUT', body: file, headers: imageHeaders(file) }),
  deletePhoto: (slug: string, name: string) =>
    call<Court>(`/courts/${slug}/images/${name}`, { method: 'DELETE', headers: { 'x-debug': '1' } }),
  order: (slug: string, files: string[]) => call<Court>(`/courts/${slug}/images/order`, json('POST', { files })),
  startJob: (req: Record<string, unknown>) => call<Job>('/jobs', json('POST', req)),
  stopJob: (id: string) => call<{ stopped: boolean }>(`/jobs/${id}/stop`, json('POST', {})),
  boundary: (q: string) => call<Boundary>(`/boundary?q=${encodeURIComponent(q)}`),
  seo: () => call<PageAudit[] | { error: string }>('/seo'),
}

/** Live log for a job via SSE. `onEnd` fires once with the final status. */
export function useJobLog(jobId: string | null, onEnd?: (status: string) => void) {
  const [lines, setLines] = useState<string[]>([])
  const [status, setStatus] = useState<string | null>(null)
  useEffect(() => {
    if (!jobId) return
    setLines([])
    setStatus('running')
    const es = new EventSource(`/__debug/jobs/${jobId}/stream`)
    es.onopen = () => setStatus('running')
    es.onmessage = (e) => setLines((l) => [...l.slice(-1500), e.data as string])
    es.addEventListener('end', (e) => {
      const s = (e as MessageEvent).data as string
      setStatus(s)
      onEnd?.(s)
      es.close()
    })
    // Keep EventSource alive so its automatic reconnect receives the final job status.
    es.onerror = () => setStatus('reconnecting')
    return () => es.close()
    // onEnd is intentionally not a dependency: a new callback must not restart the stream.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId])
  return { lines, status }
}

export function useCourtList() {
  const [courts, setCourts] = useState<CourtSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const reload = useCallback(() => {
    api
      .courts()
      .then((c) => {
        setCourts(c)
        setError(null)
      })
      .catch((e: Error) => setError(e.message))
  }, [])
  useEffect(reload, [reload])
  return { courts, error, reload }
}
