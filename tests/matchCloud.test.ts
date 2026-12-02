// @vitest-environment jsdom
import { expect, test } from 'vitest'
import { fromCloud, groupByDate, toCloud } from '../src/data/matchCloud.ts'
import { decodeSession, encodeSession, generateRound, newSession } from '../src/data/opMatch.ts'

const day = Date.parse('2026-12-02T10:00:00+08:00')

test('new matches get an id; shared copies do not, so they are never published', () => {
  const s = newSession('Sat', 'singles', 1, ['A', 'B'], day)
  expect(s.id).toMatch(/^[a-f0-9]{24}$/)
  expect(s.createdAt).toBe(day)
  expect(decodeSession(encodeSession(s))!.id).toBeUndefined()
})

test('cloud records round-trip, skip bad rows and sort newest first', () => {
  const a = generateRound(newSession('Morning', 'singles', 1, ['A', 'B'], day - 3600_000, 'king', { name: 'Smash Club', slug: 'smash' }), () => .2)
  const b = generateRound(newSession('Noon', 'singles', 1, ['C', 'D'], day), () => .2)
  const rows = { a: toCloud(a, 'u1', day), b: toCloud(b, 'u2', day), bad: { code: 'nope', createdAt: 1 }, junk: null }
  const list = fromCloud(rows as never)
  expect(list.map(m => m.title)).toEqual(['Noon', 'Morning'])
  expect(list[1]).toMatchObject({ id: 'a', owner: 'u1', mode: 'king', court: 'Smash Club', slug: 'smash', players: 2, rounds: 1 })
  expect(list[0].slug).toBeNull()
  expect(list[1].session.rounds[0].matches).toHaveLength(1)
  expect(list[1].session.log.map(e => e.text)).toEqual(a.log.map(e => e.text))
  // Rows written before the log was uploaded still load.
  expect(fromCloud({ old: { ...toCloud(a, 'u1', day), log: undefined } } as never)[0].session.log[0].text).toBe('Opened from a shared link')
})

test('matches group by Manila day with Today / Yesterday labels', () => {
  const at = (iso: string) => ({ createdAt: Date.parse(iso) }) as never
  const groups = groupByDate([at('2026-12-02T23:30:00+08:00'), at('2026-12-02T00:10:00+08:00'), at('2026-12-01T23:59:00+08:00'), at('2026-11-20T09:00:00+08:00')], day)
  expect(groups.map(g => [g.label, g.matches.length])).toEqual([['Today', 2], ['Yesterday', 1], ['Fri, Nov 20, 2026', 1]])
})

test('unseen activity: new or updated matches light the dot until the list is opened; own match is ignored', async () => {
  const { renderHook, act } = await import('@testing-library/react')
  const { useUnseenActivity } = await import('../src/data/matchCloud.ts')
  localStorage.clear()
  const now = Date.now()
  let items = [{ id: 'mine', updatedAt: now }, { id: 'old', updatedAt: now - 3 * 86_400_000 }]
  const { result, rerender } = renderHook(() => useUnseenActivity({ court: 'smash' }, items, 'mine'))
  // Own match and old activity on a first visit: no dot.
  expect(result.current.unseen).toBe(false)
  items = [...items, { id: 'theirs', updatedAt: now - 1000 }]
  rerender()
  expect(result.current.unseen).toBe(true)
  act(() => result.current.markSeen())
  expect(result.current.unseen).toBe(false)
  expect(localStorage.getItem('events-ph:recent-seen:smash')).toBe(String(now))
  // New activity after it was seen lights it again.
  items = [...items, { id: 'theirs', updatedAt: now + 5000 }]
  rerender()
  expect(result.current.unseen).toBe(true)
})
