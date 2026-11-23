import { paddleBrandImageDir, type Paddle } from '../types/paddle.ts'

// React-free so the worker can import it.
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
