type Headers = Record<string, string | string[] | undefined>

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/**
 * Blocks requests from other websites to the dev API. A cross-origin "simple" request (text/plain POST) skips the
 * CORS preflight, so mutations must carry a JSON/image content type, and any foreign Origin is refused outright.
 * Returns a reason string when the request must be rejected.
 */
export function rejectRequest(method: string, h: Headers): string | null {
  const host = one(h.host)
  const origin = one(h.origin)
  if (one(h['sec-fetch-site']) === 'cross-site') return 'cross-site request'
  if (origin) {
    try {
      if (new URL(origin).host !== host) return 'foreign origin'
    } catch {
      return 'bad origin'
    }
  }
  if (method !== 'GET' && method !== 'HEAD') {
    const type = (one(h['content-type']) ?? '').toLowerCase()
    const json = type.startsWith('application/json')
    const image = type.startsWith('image/') && one(h['x-debug']) === '1'
    if (!json && !image && !(method === 'DELETE' && one(h['x-debug']) === '1')) return 'unsupported content type'
  }
  return null
}
