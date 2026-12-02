/**
 * Matches published to Firebase Realtime Database: every match at recent/{sessionId} (the homepage list),
 * and matches at a listed court also at matches/{courtSlug}/{sessionId} (that court's page).
 * Both copies are written together in one atomic update.
 * The creator signs in anonymously (Firebase keeps that account in this browser), and the database rules
 * (database.rules.json) only let the account that created a match change it. Everyone can read.
 * Disabled unless the VITE_FIREBASE_* variables are set.
 */
import { useEffect, useRef, useState } from 'react'
import { decodeSession, encodeSession, modeOf, type Mode, type Session } from './opMatch.ts'

export type CloudMatch = {
  owner: string; title: string; mode: Mode; format: Session['format']; court: string | null
  /** Listed court's slug (links to its page); null for typed-in or no court. */
  slug: string | null
  players: number; rounds: number; code: string; createdAt: number; updatedAt: number
  /** Activity log as JSON (the share code leaves it out), newest first, capped. */
  log?: string
}
export type RecentMatch = CloudMatch & { id: string; session: Session }

const env = import.meta.env
const config = {
  apiKey: env.VITE_FIREBASE_API_KEY, authDomain: env.VITE_FIREBASE_AUTH_DOMAIN, databaseURL: env.VITE_FIREBASE_DATABASE_URL,
  projectId: env.VITE_FIREBASE_PROJECT_ID, appId: env.VITE_FIREBASE_APP_ID,
}
export const cloudEnabled = !!(config.apiKey && config.databaseURL)
const RECENT_LIMIT = 20
/** Where a match list lives: one court's matches, or every match. */
export type MatchFeed = { court: string } | 'all'
const LOG_LIMIT = 60
const DEBOUNCE_MS = 1200

/** Firebase loads only on court pages that use it. */
let services: Promise<{ db: import('firebase/database').Database; auth: import('firebase/auth').Auth }> | null = null
function load() {
  services ??= Promise.all([import('firebase/app'), import('firebase/auth'), import('firebase/database')]).then(([{ initializeApp }, { getAuth }, { getDatabase }]) => {
    const app = initializeApp(config)
    return { db: getDatabase(app), auth: getAuth(app) }
  })
  return services
}

/** Anonymous account for this browser; created on the first match and reused after reloads. */
async function owner(): Promise<string> {
  const [{ auth }, { signInAnonymously }] = await Promise.all([load(), import('firebase/auth')])
  await auth.authStateReady()
  return auth.currentUser?.uid ?? (await signInAnonymously(auth)).user.uid
}

export const toCloud = (session: Session, uid: string, now = Date.now()): CloudMatch => ({
  owner: uid, title: session.title, mode: modeOf(session), format: session.format, court: session.court?.name ?? null, slug: session.court?.slug ?? null,
  players: session.players.filter(p => p.active).length, rounds: session.rounds.length, code: encodeSession(session),
  createdAt: session.createdAt ?? now, updatedAt: now,
  log: JSON.stringify(session.log.slice(0, LOG_LIMIT).map(e => ({ at: e.at, text: e.text.slice(0, 200) }))),
})

function parseLog(value: unknown): Session['log'] | null {
  try {
    const list = JSON.parse(String(value)) as unknown
    if (!Array.isArray(list)) return null
    return list.filter((e): e is Session['log'][number] => !!e && typeof e.at === 'number' && typeof e.text === 'string').slice(0, LOG_LIMIT)
  } catch { return null }
}

/** Valid records, newest first. Malformed rows (or ones whose code no longer decodes) are skipped. */
export function fromCloud(value: Record<string, Partial<CloudMatch>> | null): RecentMatch[] {
  const out: RecentMatch[] = []
  for (const [id, row] of Object.entries(value ?? {})) {
    if (!row || typeof row.code !== 'string' || typeof row.createdAt !== 'number') continue
    const session = decodeSession(row.code, row.updatedAt)
    const log = parseLog(row.log)
    if (session) out.push({ ...(row as CloudMatch), id, slug: typeof row.slug === 'string' ? row.slug : null, session: log ? { ...session, log } : session, mode: row.mode === 'king' ? 'king' : 'op' })
  }
  return out.sort((a, b) => b.createdAt - a.createdAt)
}

const dayKey = (at: number) => new Date(at).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
/** Group by the Manila calendar day the match was created: "Today", "Yesterday", then dates. */
export function groupByDate(matches: RecentMatch[], now = Date.now()): { label: string; matches: RecentMatch[] }[] {
  const today = dayKey(now), yesterday = dayKey(now - 86_400_000)
  const groups = new Map<string, RecentMatch[]>()
  for (const m of matches) groups.set(dayKey(m.createdAt), [...(groups.get(dayKey(m.createdAt)) ?? []), m])
  return [...groups].map(([key, list]) => ({
    label: key === today ? 'Today' : key === yesterday ? 'Yesterday'
      : new Date(list[0].createdAt).toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }),
    matches: list,
  }))
}

export type SyncStatus = 'off' | 'saving' | 'saved' | 'error'

/** Publish this device's match, debounced, after every change: to Recent Matches, and its court's page when it has one. */
export function useMatchSync(session: Session | null): SyncStatus {
  // Result of the last write, tied to the session it wrote; anything newer is still "saving".
  const [result, setResult] = useState<{ session: Session; status: SyncStatus } | null>(null)
  const latest = useRef(session)
  useEffect(() => { latest.current = session })
  // Declared before the sync effect so it is already set when that effect cleans up on unmount.
  const leaving = useRef(false)
  useEffect(() => { leaving.current = false; return () => { leaving.current = true } }, [])
  const publishable = cloudEnabled && !!session?.id && session.rounds.length > 0
  useEffect(() => {
    if (!publishable || !session) return
    let done = false
    const write = async () => {
      if (done) return
      done = true
      try {
        const [uid, { db }, { ref, update }] = await Promise.all([owner(), load(), import('firebase/database')])
        const record = toCloud(session, uid)
        await update(ref(db), { [`recent/${session.id}`]: record, ...(record.slug ? { [`matches/${record.slug}/${session.id}`]: record } : {}) })
        setResult({ session, status: 'saved' })
      } catch { setResult({ session, status: 'error' }) }
    }
    const timer = setTimeout(() => void write(), DEBOUNCE_MS)
    // A pending edit is written right away when leaving the page or switching to another match;
    // otherwise the next change restarts the timer.
    return () => { clearTimeout(timer); if (leaving.current || latest.current?.id !== session.id) void write() }
  }, [session, publishable])
  return !publishable ? 'off' : result?.session === session ? result.status : 'saving'
}

/** Live list of recent matches (newest first) for one court or all; `null` feed subscribes to nothing. `null` result while loading. */
export function useRecentMatches(feed: MatchFeed | null): RecentMatch[] | null {
  const slug = feed === null ? null : feed === 'all' ? 'recent' : `matches/${feed.court}`
  const [state, setState] = useState<{ slug: string | null; matches: RecentMatch[] | null }>({ slug, matches: null })
  useEffect(() => {
    if (!cloudEnabled || slug === null) return
    let stop: (() => void) | null = null, cancelled = false
    void Promise.all([load(), import('firebase/database')]).then(([{ db }, { ref, query, orderByChild, limitToLast, onValue }]) => {
      if (cancelled) return
      stop = onValue(query(ref(db, slug), orderByChild('createdAt'), limitToLast(RECENT_LIMIT)),
        snap => setState({ slug, matches: fromCloud(snap.val()) }),
        () => setState({ slug, matches: [] }))
    }).catch(() => !cancelled && setState({ slug, matches: [] }))
    return () => { cancelled = true; stop?.() }
  }, [slug])
  return cloudEnabled ? (state.slug === slug ? state.matches : null) : []
}

/* ---------- "New activity" dot ---------- */

export type Activity = { id: string; updatedAt: number }
const feedPath = (feed: MatchFeed) => (feed === 'all' ? 'recent' : `matches/${feed.court}`)
const seenKey = (feed: MatchFeed) => `events-ph:recent-seen:${feed === 'all' ? 'all' : feed.court}`
/** First visit: only activity from the last day counts as new. */
const FRESH_MS = 86_400_000

/** Latest updates in a feed (two, so this device's own match can be skipped). Small read for pages that don't show the list. */
export function useLatestActivity(feed: MatchFeed | null): Activity[] {
  const path = feed === null ? null : feedPath(feed)
  const [state, setState] = useState<{ path: string | null; items: Activity[] }>({ path, items: [] })
  useEffect(() => {
    if (!cloudEnabled || path === null) return
    let stop: (() => void) | null = null, cancelled = false
    void Promise.all([load(), import('firebase/database')]).then(([{ db }, { ref, query, orderByChild, limitToLast, onValue }]) => {
      if (cancelled) return
      stop = onValue(query(ref(db, path), orderByChild('updatedAt'), limitToLast(2)), snap => {
        const items = Object.entries((snap.val() ?? {}) as Record<string, { updatedAt?: unknown }>)
          .filter(([, row]) => typeof row?.updatedAt === 'number').map(([id, row]) => ({ id, updatedAt: row.updatedAt as number }))
        setState({ path, items })
      }, () => {})
    }).catch(() => {})
    return () => { cancelled = true; stop?.() }
  }, [path])
  return state.path === path ? state.items : []
}

function readSeen(feed: MatchFeed): number | null {
  try { const v = Number(localStorage.getItem(seenKey(feed))); return Number.isFinite(v) && v > 0 ? v : null } catch { return null }
}

/**
 * Whether the feed has a match created or updated since this browser last opened its list.
 * `ownId` (this device's match) is ignored so the organiser isn't notified about their own changes.
 */
export function useUnseenActivity(feed: MatchFeed, items: Activity[], ownId?: string) {
  // Page-load time anchors the first-visit window.
  const [now] = useState(() => Date.now())
  const [seen, setSeen] = useState<{ key: string; at: number | null }>(() => ({ key: seenKey(feed), at: readSeen(feed) }))
  const current = seen.key === seenKey(feed) ? seen.at : readSeen(feed)
  const latest = Math.max(0, ...items.filter(m => m.id !== ownId).map(m => m.updatedAt))
  const unseen = latest > 0 && (current === null ? latest > now - FRESH_MS : latest > current)
  const markSeen = (list: Activity[] = items) => {
    const at = Math.max(current ?? 0, ...list.map(m => m.updatedAt))
    if (!at || at === current) return
    try { localStorage.setItem(seenKey(feed), String(at)) } catch { /* storage blocked: dot clears for this visit only */ }
    setSeen({ key: seenKey(feed), at })
  }
  return { unseen, markSeen }
}
