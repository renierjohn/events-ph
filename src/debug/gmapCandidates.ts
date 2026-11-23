/** Search results printed by `scripts/gmap.ts --list` as `@candidate {json}` lines. */
export type Candidate = {
  url: string
  placeId: string | null
  name: string
  category: string | null
  address: string | null
  rating: number | null
  reviews: number | null
  pickleball: boolean
  status: 'new' | 'saved' | 'deleted' | 'error'
  slug?: string
  error?: string
}

export type SaveOutcome = { state: 'saving' | 'saved' | 'skipped' | 'failed'; slug?: string; msg?: string }

const PREFIX = '@candidate '

/** Candidates in log order; a replayed log (SSE reconnect) repeats lines, so the last line per url wins. */
export function parseCandidates(lines: string[]): Candidate[] {
  const byUrl = new Map<string, Candidate>()
  for (const line of lines) {
    if (!line.startsWith(PREFIX)) continue
    try {
      const c = JSON.parse(line.slice(PREFIX.length)) as Candidate
      if (c && typeof c.url === 'string') byUrl.set(c.url, c)
    } catch {
      // A partial line is ignored.
    }
  }
  return [...byUrl.values()]
}

/** Outcomes of a `--url` save job, keyed by url, from its `@result {json}` lines. Urls without a result are
 *  still queued while the job runs, and failed once it has ended. */
export function saveOutcomes(lines: string[], urls: string[], status: string | null): Record<string, SaveOutcome> {
  const out: Record<string, SaveOutcome> = {}
  for (const line of lines) {
    if (!line.startsWith('@result ')) continue
    try {
      const r = JSON.parse(line.slice('@result '.length)) as SaveOutcome & { url: string }
      if (r && typeof r.url === 'string') out[r.url] = { state: r.state, slug: r.slug, msg: r.msg }
    } catch {
      // A partial line is ignored.
    }
  }
  const ended = status !== null && status !== 'running' && status !== 'reconnecting'
  for (const url of urls) out[url] ??= ended ? { state: 'failed', msg: `job ${status}` } : { state: 'saving' }
  return out
}

/** Pickleball places first, then the rest (errors included) for a manual check. */
export function groupCandidates(list: Candidate[]): { pickleball: Candidate[]; other: Candidate[] } {
  return { pickleball: list.filter((c) => c.pickleball), other: list.filter((c) => !c.pickleball) }
}
