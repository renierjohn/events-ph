import { expect, test } from 'vitest'
import { groupCandidates, parseCandidates, saveOutcomes } from '../src/debug/gmapCandidates.ts'

const c = (url: string, name: string, status = 'new') =>
  `@candidate ${JSON.stringify({ url, placeId: null, name, category: null, address: null, rating: null, reviews: null, pickleball: true, status })}`

test('parses candidates, ignores other lines, last line per url wins', () => {
  const list = parseCandidates(['found 2 results', c('u1', 'A'), c('u2', 'B'), '@candidate {broken', c('u1', 'A', 'saved')])
  expect(list.map((x) => [x.url, x.status])).toEqual([
    ['u1', 'saved'],
    ['u2', 'new'],
  ])
})

const r = (o: Record<string, unknown>) => `@result ${JSON.stringify(o)}`

test('save outcomes per url: results, queued while running, failed after the job ends', () => {
  const lines = [r({ url: 'a', state: 'saved', slug: 'a-court', msg: '3 photos' }), '- skipped b: deleted', r({ url: 'b', state: 'skipped', msg: 'deleted' })]
  expect(saveOutcomes(lines, ['a', 'b', 'c'], 'running')).toEqual({
    a: { state: 'saved', slug: 'a-court', msg: '3 photos' },
    b: { state: 'skipped', slug: undefined, msg: 'deleted' },
    c: { state: 'saving' },
  })
  expect(saveOutcomes(lines, ['a', 'b', 'c'], 'stopped').c).toEqual({ state: 'failed', msg: 'job stopped' })
})

test('groups pickleball and other places', () => {
  const list = parseCandidates([c('u1', 'A'), c('u2', 'B')]).map((x, i) => ({ ...x, pickleball: i === 0 }))
  const g = groupCandidates(list)
  expect([g.pickleball.map((x) => x.url), g.other.map((x) => x.url)]).toEqual([['u1'], ['u2']])
})
