import { expect, test } from 'vitest'
import { compare, parseSpecs, rate } from '../src/data/paddlenano.js'
import { comparePaddles, compareShareMeta, parseCompare, paddleName } from '../src/data/paddleCompare.ts'
import { compareChartPng, drawCompareChart, IMAGE_H, IMAGE_W } from '../src/data/paddleCompareImage.ts'
import { routeRequest } from '../worker-route.ts'

const base = { originalPrice: 1, currency: 'PHP', exchangeRateToPhp: 1, productReference: '', sourceUrl: '', pricePhp: 1000 }
const catalog = [
  { ...base, id: 'thin-power', brand: 'Acme', model: 'Acme Blaster (Elongated)', specs: '13mm | T700 Raw Carbon | Power | Elongated | 8.2 oz' },
  { ...base, id: 'thick-control', brand: 'Acme', model: 'Soft Touch', specs: '16mm | T700 Raw Carbon | Polypropylene Honeycomb | Control | Swing Wt: 108 | Twist Wt: 6.9' },
  { ...base, id: 'wood', brand: 'Woody', model: 'Starter', specs: '7-ply wood; Weight: 9.5-10.5 oz' },
  { ...base, id: 'fiberglass', brand: 'Glassy', model: 'Pop 14', specs: '14mm | Fiberglass face | Foam core | Thermoformed' },
]

test('parseSpecs reads thickness, weight and lab numbers without mistaking tolerances for weights', () => {
  const f = parseSpecs('Core: Foam (16mm); Weight: 8.11 ± 0.18 oz (230 ± 5 g); Swing Wt: 111-113; Twist Wt: 6.68; 2,350 RPM')
  expect(f).toMatchObject({ thicknessMm: 16, weightOz: 8.11, swingweight: 112, twistweight: 6.68, rpm: 2350, core: 'foam' })
})

test('scores follow the metric definitions', () => {
  const [power, control, wood] = catalog.map(rate)
  expect(power.scores.power).toBeGreaterThan(control.scores.power)
  expect(control.scores.control).toBeGreaterThan(power.scores.control)
  expect(control.scores.handSpeed).toBeGreaterThan(power.scores.handSpeed) // SW 108 is quick
  expect(control.measures.twistweight).toEqual({ value: 6.9, estimated: false })
  expect(wood.scores.spin).toBeLessThan(power.scores.spin)
  for (const p of [power, control, wood]) for (const v of Object.values(p.scores)) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(10) }
})

test('compare picks winners per metric and treats close scores as even', () => {
  const res = compare(catalog.slice(0, 3))
  expect(res.metrics.power.winner).toBe('thin-power')
  expect(res.metrics.control.winner).toBe('thick-control')
  const same = compare([catalog[0], { ...catalog[0], id: 'twin' }])
  expect(same.metrics.power.winner).toBeNull()
})

test('parseCompare dedupes, validates and caps ids', () => {
  expect(parseCompare(new URLSearchParams('compare=a,b,a,,BAD!,c,d'))).toEqual(['a', 'b', 'c'])
  expect(parseCompare(new URLSearchParams(''))).toEqual([])
})

test('comparePaddles needs at least 2 known paddles; share meta names them and points at the chart image', () => {
  expect(comparePaddles(catalog, ['thin-power', 'missing'])).toBeNull()
  expect(comparePaddles(catalog, ['thin-power', 'wood'])?.items).toHaveLength(2)
  const res = comparePaddles(catalog, ['thin-power', 'thick-control', 'wood'])!
  expect(res.items.map(paddleName)).toEqual(['Acme Blaster', 'Acme Soft Touch', 'Woody Starter'])
  const meta = compareShareMeta(res, 'Events PH')
  expect(meta.title).toBe('Acme Blaster vs Acme Soft Touch vs Woody Starter: Paddle Comparison | Events PH')
  expect(meta.description).toMatch(/^Power: Acme Blaster \(\d+\.\d\)\./)
  expect(meta.image).toBe('/og/paddle-compare.png?ids=thin-power,thick-control,wood')
  expect(meta.query).toBe('compare=thin-power,thick-control,wood')
})

test('score chart renders a valid 1200x630 PNG with bars in each paddle colour', async () => {
  const res = comparePaddles(catalog, ['thin-power', 'thick-control', 'fiberglass'])!
  const png = await compareChartPng(res)
  expect([...png.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10])
  const view = new DataView(png.buffer, png.byteOffset)
  expect([view.getUint32(16), view.getUint32(20)]).toEqual([IMAGE_W, IMAGE_H])
  const { px } = drawCompareChart(res)
  const colours = new Set<string>()
  for (let i = 0; i < px.length; i += 3) colours.add(`${px[i]},${px[i + 1]},${px[i + 2]}`)
  for (const c of ['47,125,91', '224,122,46', '62,111,176']) expect(colours.has(c)).toBe(true)
})

test('worker routes the chart image', () => {
  expect(routeRequest('/og/paddle-compare.png')).toEqual({ kind: 'compare-image' })
})
