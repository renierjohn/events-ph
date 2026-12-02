/**
 * Open-play (OP) match generator.
 * Round 1 is random. Every later round groups last round's winners against winners and losers against losers;
 * players who sat out (or just joined) fill the middle. Partners are reshuffled to avoid repeat partnerships,
 * and whoever has played the most sits out first when there are more players than court spots.
 *
 * King of the Court mode: round 1 is random; after that the winning team stays on its court and the next players
 * in line challenge them. Losers join the back of the line, so the waiting order carries from round to round.
 */
export type Format = 'doubles' | 'singles'
export type Player = { id: number; name: string; active: boolean }
export type Mode = 'op' | 'king'
export type MatchKind = 'random' | 'winners' | 'losers' | 'mixed' | 'king' | 'queue'
export type Match = { court: number; teams: [number[], number[]]; winner: 0 | 1 | null; score: [number | null, number | null]; kind: MatchKind }
export type Round = { matches: Match[]; resting: number[] }
export type LogEntry = { at: number; text: string }
/** Where the match is played: a listed court (with slug) or a name typed in by the organiser. */
export type MatchCourt = { name: string; slug?: string }
/**
 * `id`/`createdAt` mark a match created on this device (it can be published to its court page).
 * Copies opened from share links have neither, so they are never published as someone else's match.
 */
export type Session = { v: 1; id?: string; createdAt?: number; mode?: Mode; court?: MatchCourt; title: string; format: Format; courts: number; players: Player[]; rounds: Round[]; log: LogEntry[] }
export type Standing = { player: Player; played: number; wins: number; losses: number }

export const MAX_PLAYERS = 64
export const MAX_COURTS = 16
const MAX_LOG = 200
export const teamSize = (format: Format) => (format === 'doubles' ? 2 : 1)
const perMatch = (format: Format) => teamSize(format) * 2

export const modeOf = (session: Session): Mode => session.mode ?? 'op'
const KINDS: MatchKind[] = ['random', 'winners', 'losers', 'mixed', 'king', 'queue']

export function newSession(title: string, format: Format, courts: number, names: string[], now = Date.now(), mode: Mode = 'op', court: MatchCourt | null = null): Session {
  const players = cleanNames(names).map((name, id) => ({ id, name, active: true }))
  const venue = cleanCourt(court)
  return { v: 1, id: newId(), createdAt: now, mode, ...(venue ? { court: venue } : {}), title: title.trim().slice(0, 60) || 'Open play', format, courts: clampCourts(courts), players, rounds: [], log: [{ at: now, text: `Session created with ${players.length} players` }] }
}

const newId = () => {
  const bytes = new Uint8Array(12)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
}

function cleanCourt(court: MatchCourt | null | undefined): MatchCourt | null {
  const name = String(court?.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 80)
  if (!name) return null
  const slug = typeof court?.slug === 'string' && /^[a-z0-9-]{1,120}$/.test(court.slug) ? court.slug : undefined
  return slug ? { name, slug } : { name }
}

export const clampCourts = (n: number) => Math.min(MAX_COURTS, Math.max(1, Math.round(Number.isFinite(n) ? n : 1)))

/** Trim, drop blanks and case-insensitive duplicates, cap length and count. */
export function cleanNames(names: string[], existing: string[] = []): string[] {
  const seen = new Set(existing.map(n => n.toLowerCase()))
  const out: string[] = []
  for (const raw of names) {
    const name = raw.trim().replace(/\s+/g, ' ').slice(0, 40)
    if (!name || seen.has(name.toLowerCase())) continue
    seen.add(name.toLowerCase())
    out.push(name)
    if (out.length + existing.length >= MAX_PLAYERS) break
  }
  return out
}

export const parseNames = (text: string) => text.split(/[\n,;]+/)

export const log = (session: Session, text: string, now = Date.now()): Session =>
  ({ ...session, log: [{ at: now, text }, ...session.log].slice(0, MAX_LOG) })

export function standings(session: Session): Standing[] {
  const table = new Map(session.players.map(p => [p.id, { player: p, played: 0, wins: 0, losses: 0 }]))
  for (const round of session.rounds) for (const match of round.matches) {
    if (match.winner === null) continue
    match.teams.forEach((team, side) => team.forEach(id => {
      const row = table.get(id)
      if (!row) return
      row.played++
      if (side === match.winner) row.wins++; else row.losses++
    }))
  }
  return [...table.values()].sort((a, b) => b.wins - a.wins || (b.played ? b.wins / b.played : 0) - (a.played ? a.wins / a.played : 0) || a.losses - b.losses || a.player.name.localeCompare(b.player.name))
}

export const currentRound = (session: Session): Round | undefined => session.rounds.at(-1)
export const roundComplete = (round: Round | undefined) => !!round && round.matches.every(m => m.winner !== null)
export const nameOf = (session: Session, id: number) => session.players.find(p => p.id === id)?.name ?? '?'

/** How many matches fit with the active players and courts. */
export function matchCount(session: Session): number {
  const active = session.players.filter(p => p.active).length
  return Math.min(session.courts, Math.floor(active / perMatch(session.format)))
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] }
  return a
}

function partnerCounts(session: Session): Map<string, number> {
  const counts = new Map<string, number>()
  for (const round of session.rounds) for (const match of round.matches) for (const team of match.teams) {
    if (team.length !== 2) continue
    const key = [...team].sort((a, b) => a - b).join('-')
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return counts
}

/** Split four players into two teams, preferring partners who haven't played together. */
function pairFour(group: number[], partners: Map<string, number>, random: () => number): [number[], number[]] {
  const [a, b, c, d] = group
  const options: [number[], number[]][] = [[[a, b], [c, d]], [[a, c], [b, d]], [[a, d], [b, c]]]
  const cost = (o: [number[], number[]]) => o.reduce((sum, team) => sum + (partners.get([...team].sort((x, y) => x - y).join('-')) ?? 0), 0)
  const best = Math.min(...options.map(cost))
  const choices = options.filter(o => cost(o) === best)
  return choices[Math.floor(random() * choices.length)]
}

/** Generate the next round. Throws with a user-facing message when it can't. */
export function generateRound(session: Session, random: () => number = Math.random, now = Date.now()): Session {
  const previous = currentRound(session)
  if (previous && !roundComplete(previous)) throw new Error('Pick a winner for every match first.')
  const matches = matchCount(session)
  const size = perMatch(session.format)
  if (matches < 1) throw new Error(`Add at least ${size} active players to make a match.`)

  if (previous && modeOf(session) === 'king') return kingRound(session, previous, matches, size, now)

  const table = new Map(standings(session).map(s => [s.player.id, s]))
  const rested = new Set(previous?.resting ?? [])
  const winners: number[] = [], losers: number[] = []
  for (const match of previous?.matches ?? []) match.teams.forEach((team, side) => (side === match.winner ? winners : losers).push(...team))
  const active = session.players.filter(p => p.active).map(p => p.id)

  // Who plays: fewest games first, then those who rested last round, then random.
  const tiebreak = new Map(shuffle(active, random).map((id, i) => [id, i]))
  const byPriority = [...active].sort((x, y) =>
    (table.get(x)?.played ?? 0) - (table.get(y)?.played ?? 0) || Number(rested.has(y)) - Number(rested.has(x)) || tiebreak.get(x)! - tiebreak.get(y)!)
  const playing = new Set(byPriority.slice(0, matches * size))
  const resting = active.filter(id => !playing.has(id))

  let order: number[]
  if (!previous) order = shuffle([...playing], random)
  else {
    const wins = (id: number) => table.get(id)?.wins ?? 0
    const middle = [...playing].filter(id => !winners.includes(id) && !losers.includes(id)).sort((x, y) => wins(y) - wins(x) || tiebreak.get(x)! - tiebreak.get(y)!)
    order = [...winners.filter(id => playing.has(id)), ...middle, ...losers.filter(id => playing.has(id))]
  }

  const partners = partnerCounts(session)
  const winnerSet = new Set(winners), loserSet = new Set(losers)
  const built: Match[] = []
  for (let i = 0; i < matches; i++) {
    const group = order.slice(i * size, (i + 1) * size)
    const teams: [number[], number[]] = size === 4 ? pairFour(group, partners, random) : [[group[0]], [group[1]]]
    // Rested / new players top up either side, so "winners" means no losers on court (and vice versa).
    const hasWinner = group.some(id => winnerSet.has(id)), hasLoser = group.some(id => loserSet.has(id))
    const kind: MatchKind = !previous ? 'random' : hasWinner && !hasLoser ? 'winners' : hasLoser && !hasWinner ? 'losers' : 'mixed'
    built.push({ court: i + 1, teams, winner: null, score: [null, null], kind })
  }
  const next = { ...session, rounds: [...session.rounds, { matches: built, resting }] }
  return log(next, `Round ${next.rounds.length} generated: ${built.length} match${built.length === 1 ? '' : 'es'}${resting.length ? `, ${resting.length} resting` : ''}`, now)
}

/**
 * King of the Court: each court's winners stay, the line (resting → newcomers → bumped winners → losers) fills the rest.
 * Losers are queued last court first, so with no one waiting the losing teams swap courts instead of a rematch.
 */
function kingRound(session: Session, previous: Round, matches: number, size: number, now: number): Session {
  const active = new Set(session.players.filter(p => p.active).map(p => p.id))
  const half = size / 2
  const stays = new Map<number, number[]>()
  const bumped: number[] = [], losers: number[] = [], seen = new Set(previous.resting)
  for (const match of [...previous.matches].reverse()) {
    match.teams.flat().forEach(id => seen.add(id))
    if (match.winner === null) continue
    const win = match.teams[match.winner], lose = match.teams[1 - match.winner]
    // A winning team keeps its court only while that court is still in play and the whole team is active.
    if (match.court <= matches && win.every(id => active.has(id))) stays.set(match.court, win)
    else bumped.unshift(...win)
    losers.push(...lose)
  }
  const staying = new Set([...stays.values()].flat())
  const newcomers = [...active].filter(id => !seen.has(id))
  const line = [...new Set([...previous.resting, ...newcomers, ...bumped, ...losers])].filter(id => active.has(id) && !staying.has(id))
  const built: Match[] = []
  for (let court = 1; court <= matches; court++) {
    const king = stays.get(court)
    const teams: [number[], number[]] = [king ?? line.splice(0, half), line.splice(0, half)]
    built.push({ court, teams, winner: null, score: [null, null], kind: king ? 'king' : 'queue' })
  }
  const next = { ...session, rounds: [...session.rounds, { matches: built, resting: line }] }
  return log(next, `Round ${next.rounds.length} generated: ${built.length} match${built.length === 1 ? '' : 'es'}${line.length ? `, ${line.length} waiting` : ''}`, now)
}

export const teamName = (session: Session, team: number[]) => team.map(id => nameOf(session, id)).join(' & ')

export function setWinner(session: Session, matchIndex: number, winner: 0 | 1 | null, now = Date.now()): Session {
  const round = currentRound(session)
  const match = round?.matches[matchIndex]
  if (!round || !match) return session
  const value = match.winner === winner ? null : winner
  const matches = round.matches.map((m, i) => (i === matchIndex ? { ...m, winner: value } : m))
  const next = { ...session, rounds: [...session.rounds.slice(0, -1), { ...round, matches }] }
  return log(next, value === null ? `Court ${match.court}: result cleared` : `Court ${match.court}: ${teamName(session, match.teams[value])} won`, now)
}

export function setScore(session: Session, matchIndex: number, side: 0 | 1, value: number | null): Session {
  const round = currentRound(session)
  const match = round?.matches[matchIndex]
  if (!round || !match) return session
  const score: [number | null, number | null] = [...match.score]
  score[side] = value === null || !Number.isFinite(value) ? null : Math.max(0, Math.min(99, Math.round(value)))
  // A complete, unequal score decides the winner automatically.
  const winner = score[0] !== null && score[1] !== null && score[0] !== score[1] ? (score[0] > score[1] ? 0 : 1) : match.winner
  const matches = round.matches.map((m, i) => (i === matchIndex ? { ...m, score, winner } : m))
  return { ...session, rounds: [...session.rounds.slice(0, -1), { ...round, matches }] }
}

export function undoRound(session: Session, now = Date.now()): Session {
  if (!session.rounds.length) return session
  return log({ ...session, rounds: session.rounds.slice(0, -1) }, `Round ${session.rounds.length} removed`, now)
}

export function addPlayers(session: Session, names: string[], now = Date.now()): Session {
  const added = cleanNames(names, session.players.map(p => p.name))
  if (!added.length) return session
  const start = Math.max(-1, ...session.players.map(p => p.id)) + 1
  const players = [...session.players, ...added.map((name, i) => ({ id: start + i, name, active: true }))]
  return log({ ...session, players }, `Added ${added.join(', ')}`, now)
}

const hasPlayed = (session: Session, id: number) => session.rounds.some(r => r.matches.some(m => m.teams.some(t => t.includes(id))))

/** Players who have played are paused instead of deleted so history stays intact. */
export function removePlayer(session: Session, id: number, now = Date.now()): Session {
  const player = session.players.find(p => p.id === id)
  if (!player) return session
  if (hasPlayed(session, id)) return togglePlayer(session, id, now, false)
  return log({ ...session, players: session.players.filter(p => p.id !== id), rounds: session.rounds.map(r => ({ ...r, resting: r.resting.filter(x => x !== id) })) }, `Removed ${player.name}`, now)
}

export function togglePlayer(session: Session, id: number, now = Date.now(), active?: boolean): Session {
  const player = session.players.find(p => p.id === id)
  if (!player) return session
  const value = active ?? !player.active
  return log({ ...session, players: session.players.map(p => (p.id === id ? { ...p, active: value } : p)) }, `${player.name} ${value ? 'is back in the rotation' : 'is taking a break'}`, now)
}

export const setCourts = (session: Session, courts: number, now = Date.now()) =>
  clampCourts(courts) === session.courts ? session : log({ ...session, courts: clampCourts(courts) }, `Courts set to ${clampCourts(courts)}`, now)

/* ---------- Share links: compact, URL-safe ---------- */

type Packed = { v: 1; m?: 'k'; k?: [string, string?]; t: string; f: 'd' | 's'; c: number; p: [string, 0 | 1][]; r: [number[][], (number | null)[][]][] }

const toBase64Url = (text: string) => {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const fromBase64Url = (value: string) => {
  const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/'))
  return new TextDecoder().decode(Uint8Array.from(binary, c => c.charCodeAt(0)))
}

/** Players, rounds and results (not the activity log) packed into a URL-safe string. */
export function encodeSession(session: Session): string {
  const index = new Map(session.players.map((p, i) => [p.id, i]))
  const packed: Packed = {
    v: 1, ...(modeOf(session) === 'king' ? { m: 'k' as const } : {}),
    ...(session.court ? { k: (session.court.slug ? [session.court.name, session.court.slug] : [session.court.name]) as [string, string?] } : {}), t: session.title, f: session.format === 'doubles' ? 'd' : 's', c: session.courts,
    p: session.players.map(p => [p.name, p.active ? 1 : 0]),
    // Each match: [teamA..., -1, teamB..., -2, winner(-1 none)], then scores.
    r: session.rounds.map(r => [
      r.matches.map(m => [...m.teams[0].map(id => index.get(id)!), -1, ...m.teams[1].map(id => index.get(id)!), -2, m.winner ?? -1, KINDS.indexOf(m.kind)]),
      [r.resting.map(id => index.get(id)!), ...r.matches.map(m => m.score)],
    ]),
  }
  return toBase64Url(JSON.stringify(packed))
}

export function decodeSession(value: string, now = Date.now()): Session | null {
  try {
    const p = JSON.parse(fromBase64Url(value)) as Packed
    if (p.v !== 1 || !Array.isArray(p.p) || !Array.isArray(p.r) || p.p.length > MAX_PLAYERS) return null
    const players = p.p.map(([name, active], id) => ({ id, name: String(name).slice(0, 40), active: active === 1 }))
    const valid = (id: unknown): id is number => Number.isInteger(id) && (id as number) >= 0 && (id as number) < players.length
    const rounds: Round[] = p.r.map(([matches, [resting, ...scores]]) => ({
      resting: (resting as number[]).filter(valid),
      matches: matches.map((m, i) => {
        const split = m.indexOf(-1), end = m.indexOf(-2)
        const teams: [number[], number[]] = [m.slice(0, split).filter(valid), m.slice(split + 1, end).filter(valid)]
        const winner = m[end + 1] === 0 || m[end + 1] === 1 ? (m[end + 1] as 0 | 1) : null
        const score = (scores[i] ?? [null, null]).map(s => (typeof s === 'number' ? s : null)) as [number | null, number | null]
        return { court: i + 1, teams, winner, score, kind: KINDS[m[end + 2]] ?? 'mixed' }
      }),
    }))
    const court = Array.isArray(p.k) ? cleanCourt({ name: p.k[0], slug: p.k[1] }) : null
    return {
      v: 1, mode: p.m === 'k' ? 'king' : 'op', ...(court ? { court } : {}), title: String(p.t || 'Open play').slice(0, 60), format: p.f === 's' ? 'singles' : 'doubles', courts: clampCourts(p.c),
      players, rounds, log: [{ at: now, text: 'Opened from a shared link' }],
    }
  } catch { return null }
}

/* ---------- Local persistence ---------- */

/** Each page keeps its own match: the homepage, and one per court. */
export const STORAGE_KEY = 'events-ph:op-match'
export const courtStorageKey = (slug: string) => `${STORAGE_KEY}:court:${slug}`
/** `mode` is the match type picked from "Create Match"; it can differ from a saved session's until a new one is created. */
export type Stored = { session: Session | null; open: boolean; mode?: Mode }

export function loadStored(key = STORAGE_KEY): Stored {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? 'null') as Stored | null
    if (value && typeof value === 'object' && (value.session === null || value.session?.v === 1)) return { session: value.session, open: !!value.open, mode: value.mode === 'king' ? 'king' : value.session ? modeOf(value.session) : 'op' }
  } catch { /* storage blocked or corrupt: start fresh */ }
  return { session: null, open: false }
}

export function saveStored(value: Stored, key = STORAGE_KEY) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* private mode / quota: keep working in memory */ }
}
