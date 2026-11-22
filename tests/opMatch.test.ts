import { expect, test } from 'vitest'
import {
  addPlayers, cleanNames, decodeSession, encodeSession, generateRound, matchCount, newSession, removePlayer,
  roundComplete, setScore, setWinner, standings, togglePlayer, undoRound, type Session,
} from '../src/data/opMatch.ts'

/** Deterministic PRNG so rounds are reproducible. */
const seeded = (seed = 1) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646 }
const names = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fe', 'Gil', 'Hal']
const ids = (s: Session, round = -1) => s.rounds.at(round)!.matches.flatMap(m => m.teams.flat())
const winAll = (s: Session, side: 0 | 1 = 0) => s.rounds.at(-1)!.matches.reduce((acc, _m, i) => setWinner(acc, i, side), s)

test('names are cleaned, de-duplicated case-insensitively and capped', () => {
  expect(cleanNames([' Ana ', 'ana', '', 'Ben  Cruz'])).toEqual(['Ana', 'Ben Cruz'])
  expect(cleanNames(['Ana', 'Cy'], ['ANA'])).toEqual(['Cy'])
})

test('round 1 uses every player once across courts', () => {
  const s = generateRound(newSession('Sat', 'doubles', 2, names), seeded())
  expect(s.rounds).toHaveLength(1)
  expect(s.rounds[0].matches.every(m => m.kind === 'random' && m.teams.every(t => t.length === 2))).toBe(true)
  expect(new Set(ids(s)).size).toBe(8)
  expect(s.rounds[0].resting).toEqual([])
})

test('next round needs every result, then pits winners vs winners and losers vs losers with new partners', () => {
  let s = generateRound(newSession('Sat', 'doubles', 2, names), seeded(7))
  expect(() => generateRound(s)).toThrow('Pick a winner')
  s = winAll(s)
  expect(roundComplete(s.rounds[0])).toBe(true)
  const winners = s.rounds[0].matches.flatMap(m => m.teams[0])
  const oldPartners = new Set(s.rounds[0].matches.flatMap(m => m.teams.map(t => [...t].sort().join('-'))))
  s = generateRound(s, seeded(3))
  const [court1, court2] = s.rounds[1].matches
  expect(court1.kind).toBe('winners')
  expect(court2.kind).toBe('losers')
  expect(court1.teams.flat().sort()).toEqual([...winners].sort())
  for (const team of [...court1.teams, ...court2.teams]) expect(oldPartners.has([...team].sort().join('-'))).toBe(false)
})

test('extra players rotate: whoever rested plays next', () => {
  let s = generateRound(newSession('Sat', 'doubles', 1, names.slice(0, 6)), seeded(5))
  const rested = s.rounds[0].resting
  expect(rested).toHaveLength(2)
  s = generateRound(winAll(s), seeded(9))
  expect(rested.every(id => ids(s).includes(id))).toBe(true)
  expect(s.rounds[1].resting).toHaveLength(2)
  expect(s.rounds[1].resting.some(id => rested.includes(id))).toBe(false)
})

test('rested players top up a winners or losers court without making it mixed', () => {
  let s = generateRound(newSession('Sat', 'doubles', 2, [...names, 'Ivy', 'Jo']), seeded(2))
  s = generateRound(winAll(s), seeded(4))
  expect(s.rounds[1].matches.map(m => m.kind)).toEqual(['winners', 'losers'])
})

test('singles, scores decide winners, standings count results', () => {
  let s = generateRound(newSession('Singles', 'singles', 3, names.slice(0, 4)), seeded())
  expect(s.rounds[0].matches).toHaveLength(2)
  s = setScore(s, 0, 0, 11)
  expect(s.rounds[0].matches[0].winner).toBeNull()
  s = setScore(s, 0, 1, 7)
  expect(s.rounds[0].matches[0].winner).toBe(0)
  s = setWinner(s, 1, 1)
  const table = standings(s)
  expect(table.slice(0, 2).every(r => r.wins === 1)).toBe(true)
  expect(table.reduce((n, r) => n + r.played, 0)).toBe(4)
  expect(setWinner(s, 1, 1).rounds[0].matches[1].winner).toBeNull()
})

test('players can join, take a break and be removed; matches fit the active count', () => {
  let s = newSession('Sat', 'doubles', 4, names.slice(0, 4))
  expect(matchCount(s)).toBe(1)
  s = addPlayers(s, ['Eli', 'ana', 'Fe', 'Gil', 'Hal'])
  expect(s.players.map(p => p.name)).toEqual(['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fe', 'Gil', 'Hal'])
  expect(matchCount(s)).toBe(2)
  s = generateRound(s, seeded())
  s = removePlayer(s, 0)
  expect(s.players.find(p => p.id === 0)?.active).toBe(false)
  expect(matchCount(s)).toBe(1)
  s = togglePlayer(s, 0)
  expect(matchCount(s)).toBe(2)
  s = undoRound(s)
  expect(s.rounds).toHaveLength(0)
  expect(removePlayer(s, 7).players).toHaveLength(7)
  expect(s.log[0].text).toBe('Round 1 removed')
})

test('share codes round-trip players, rounds, results and scores', () => {
  let s = generateRound(newSession('Ñino’s open play', 'doubles', 2, names), seeded())
  s = setScore(winAll(s, 1), 0, 0, 5)
  s = togglePlayer(s, 3)
  const code = encodeSession(s)
  expect(code).toMatch(/^[A-Za-z0-9_-]+$/)
  const back = decodeSession(code)!
  expect(back.title).toBe('Ñino’s open play')
  expect(back.players).toEqual(s.players)
  expect(back.rounds).toEqual(s.rounds)
  expect(back.log[0].text).toBe('Opened from a shared link')
  expect(decodeSession('not-valid')).toBeNull()
})
