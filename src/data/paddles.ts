import { useCallback, useEffect, useState } from 'react'
import { paddleBrandImageDir, type Paddle } from '../types/paddle.ts'

/** The catalog has no ratings: feature its first entry per brand, preserving source order. */
export function selectFeaturedPaddles(paddles: Paddle[], limit = 6): Paddle[] {
  const brands = new Set<string>()
  return paddles.filter(paddle => {
    const brand = paddle.brand.trim().toLowerCase()
    if (!brand || brands.has(brand)) return false
    brands.add(brand)
    return true
  }).slice(0, limit)
}

function isPaddle(value: unknown): value is Paddle {
  if (!value || typeof value !== 'object') return false
  const p = value as Record<string, unknown>
  return ['id', 'brand', 'model', 'currency', 'specs', 'productReference', 'sourceUrl'].every(key => typeof p[key] === 'string')
    && ['originalPrice', 'exchangeRateToPhp', 'pricePhp'].every(key => typeof p[key] === 'number' && Number.isFinite(p[key]) && (p[key] as number) >= 0)
    && !!p.id && !!p.brand && !!p.model && (p.exchangeRateToPhp as number) > 0
}

export function paddleSourceUrl(source: string): string | null {
  try {
    const url = new URL(source)
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : null
  } catch { return null }
}

export function paddleImageSrc(paddle: Paddle): string | null {
  if (!/^[a-z0-9][a-z0-9-]{0,199}$/.test(paddle.id)) return null
  const image = paddle.image
  if (!image || typeof image !== 'object' || typeof image.file !== 'string' || !/^[a-f0-9]{10}\.webp$/.test(image.file)) return null
  const expected = [paddle.id, paddleBrandImageDir(paddle.brand)].map(dir => `/paddles/${dir}/${image.file}`)
  return expected.find(src => src === image.src) ?? null
}

export function usePaddles() {
  const [state, setState] = useState<{ paddles: Paddle[] | null; error: boolean }>({ paddles: null, error: false })
  const [attempt, setAttempt] = useState(0)
  const retry = useCallback(() => { setState({ paddles: null, error: false }); setAttempt(n => n + 1) }, [])
  useEffect(() => {
    let active = true
    const controller = new AbortController()
    fetch('/paddle.json', { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Paddle catalog unavailable')
        const data: unknown = await response.json()
        if (!Array.isArray(data) || !data.every(isPaddle)) throw new Error('Invalid paddle catalog')
        if (active) setState({ paddles: data, error: false })
      })
      .catch(() => { if (active) setState({ paddles: null, error: true }) })
    return () => { active = false; controller.abort() }
  }, [attempt])
  return { ...state, retry }
}

const fold = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')

/** Paddles whose brand + model contain every typed word; model-prefix matches first. */
export function suggestPaddles(paddles: Paddle[], q: string, limit = 4): Paddle[] {
  const words = fold(q).split(/\s+/).filter(Boolean)
  if (!words.length) return []
  return paddles
    .map(p => ({ p, text: fold(`${p.brand} ${p.model}`), model: fold(p.model) }))
    .filter(e => words.every(w => e.text.includes(w)))
    .sort((a, b) => Number(!b.model.startsWith(words[0])) - Number(!a.model.startsWith(words[0])) || a.p.model.localeCompare(b.p.model))
    .slice(0, limit)
    .map(e => e.p)
}
