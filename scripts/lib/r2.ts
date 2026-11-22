/**
 * R2 access through your Wrangler login — no .env keys.
 * Uses the token from `wrangler auth token` (OAuth from `wrangler login`, or CLOUDFLARE_API_TOKEN) with the
 * Cloudflare R2 REST API, which (unlike `wrangler r2 object`) can also list objects.
 * Set CLOUDFLARE_ACCOUNT_ID if your login has more than one account.
 */
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const WRANGLER = fileURLToPath(new URL('../../node_modules/wrangler/bin/wrangler.js', import.meta.url))
export const bucket = () => process.env.R2_BUCKET || 'events-ph-assets'

let auth: { token: string; account: string; at: number } | null = null

function wrangler<T>(...args: string[]): T {
  try {
    const out = execFileSync('node', [WRANGLER, ...args, '--json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } })
    return JSON.parse(out) as T
  } catch {
    throw new Error('Not logged in to Cloudflare. Run `bunx wrangler login` and try again.')
  }
}

function credentials() {
  // OAuth tokens are short-lived; ask Wrangler again (it refreshes) after 30 minutes.
  if (auth && Date.now() - auth.at < 30 * 60_000) return auth
  const { token } = wrangler<{ token: string }>('auth', 'token')
  let account = process.env.CLOUDFLARE_ACCOUNT_ID
  if (!account) {
    const { accounts } = wrangler<{ accounts: { id: string; name: string }[] }>('whoami')
    if (accounts.length !== 1) throw new Error(`Your login has ${accounts.length} accounts (${accounts.map(a => a.name).join(', ')}). Set CLOUDFLARE_ACCOUNT_ID.`)
    account = accounts[0].id
  }
  auth = { token, account, at: Date.now() }
  return auth
}

const keyPath = (key: string) => key.split('/').map(encodeURIComponent).join('/')

async function api(path: string, init: RequestInit = {}, attempt = 0): Promise<Response> {
  const { token, account } = credentials()
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/r2/buckets/${bucket()}${path}`, {
    ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` },
  })
  if ((res.status === 429 || res.status >= 500) && attempt < 4) {
    await new Promise(r => setTimeout(r, 500 * 2 ** attempt))
    return api(path, init, attempt + 1)
  }
  if (res.status === 401 && attempt === 0) { auth = null; return api(path, init, 1) }
  return res
}

async function fail(res: Response, what: string): Promise<never> {
  const body = await res.text().catch(() => '')
  throw new Error(`R2 ${what} failed (${res.status}): ${body.slice(0, 300)}`)
}

export async function putObject(key: string, body: Buffer | string, contentType: string): Promise<void> {
  const res = await api(`/objects/${keyPath(key)}`, { method: 'PUT', body: typeof body === 'string' ? body : new Uint8Array(body), headers: { 'Content-Type': contentType } })
  if (!res.ok) await fail(res, `put ${key}`)
}

export async function getObject(key: string): Promise<Buffer | null> {
  const res = await api(`/objects/${keyPath(key)}`)
  if (res.status === 404) return null
  if (!res.ok) await fail(res, `get ${key}`)
  return Buffer.from(await res.arrayBuffer())
}

export async function deleteObjects(keys: string[]): Promise<void> {
  for (const key of keys) {
    const res = await api(`/objects/${keyPath(key)}`, { method: 'DELETE' })
    if (!res.ok && res.status !== 404) await fail(res, `delete ${key}`)
  }
}

export async function listKeys(prefix: string): Promise<string[]> {
  const keys: string[] = []
  let cursor: string | undefined
  do {
    const query = new URLSearchParams({ prefix, per_page: '1000', ...(cursor ? { cursor } : {}) })
    const res = await api(`/objects?${query}`)
    if (!res.ok) await fail(res, `list ${prefix}`)
    const body = (await res.json()) as { result: { key: string }[]; result_info?: { cursor?: string; is_truncated?: boolean } }
    keys.push(...body.result.map(o => o.key))
    cursor = body.result_info?.is_truncated ? body.result_info.cursor : undefined
  } while (cursor)
  return keys
}
