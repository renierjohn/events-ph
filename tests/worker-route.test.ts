import { expect, test } from 'vitest'
import { routeRequest } from '../worker-route.ts'

test.each([
  ['/courts/bgc/1.webp', { kind: 'r2', key: 'courts/bgc/1.webp' }],
  ['/courts/bgc/meta.json', { kind: 'r2', key: 'courts/bgc/meta.json' }],
  ['/courts/index.json', { kind: 'r2', key: 'courts/index.json' }],
  ['/paddle.json', { kind: 'r2', key: 'paddle.json' }],
  ['/misspell.json', { kind: 'r2', key: 'misspell.json' }],
  ['/paddles/example/aabbccddee.webp', { kind: 'r2', key: 'paddles/example/aabbccddee.webp' }],
  ['/paddles/example/../../private.webp', { kind: 'static' }],
  ['/courts/bgc', { kind: 'court', slug: 'bgc' }],
  ['/courts/bgc/', { kind: 'court', slug: 'bgc' }],
  ['/courts/city/cebu', { kind: 'city', slug: 'cebu' }],
  ['/courts/city/cebu/', { kind: 'city', slug: 'cebu' }],
  ['/courts/city/../x', { kind: 'static' }],
  ['/courts', { kind: 'static' }],
  ['/search', { kind: 'search' }],
  ['/search/', { kind: 'search' }],
  ['/api/search', { kind: 'search-api' }],
  ['/courts/', { kind: 'static' }],
  ['/', { kind: 'static' }],
  ['/privacy', { kind: 'legal', page: 'privacy' }],
  ['/privacy/', { kind: 'legal', page: 'privacy' }],
  ['/terms', { kind: 'legal', page: 'terms' }],
  ['/terms/', { kind: 'legal', page: 'terms' }],
  ['/firelab', { kind: 'firelab', slug: null }],
  ['/firelab/', { kind: 'firelab', slug: null }],
  ['/firelab/how-to-play-pickleball', { kind: 'firelab', slug: 'how-to-play-pickleball' }],
  ['/firelab/how-to-play-pickleball/', { kind: 'firelab', slug: 'how-to-play-pickleball' }],
  ['/firelab/a/b', { kind: 'static' }],
  ['/firelab/../x', { kind: 'static' }],
  ['/assets/x.js', { kind: 'static' }],
  ['/courts/../x.json', { kind: 'static' }],
  ['/courts/bgc/../../secret.json', { kind: 'static' }],
  ['/courts/bgc/evil.html', { kind: 'static' }],
])('%s', (path, expected) => {
  expect(routeRequest(path)).toEqual(expected)
})
