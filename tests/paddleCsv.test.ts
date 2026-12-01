import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { importPaddleCsv, matchPaddle, parseCsv, parseMoney, similarPaddles } from '../scripts/lib/paddleCsv.ts'
import { readPaddles, writePaddles } from '../scripts/lib/paddles.ts'
import type { Paddle } from '../src/types/paddle.ts'

const base = { originalPrice: 1, currency: 'USD', exchangeRateToPhp: 1, pricePhp: 1, specs: 'old', productReference: '', sourceUrl: '' }
const paddles: Paddle[] = [
  { id: 'cannon', brand: 'Luzz', model: 'Luzz Cannon Paddle', ...base, image: { file: 'aabbccddee.webp', src: '/paddles/cannon/aabbccddee.webp', sourceUrl: '' } },
  { id: 'luxx', brand: 'Selkirk', model: 'LUXX Control Air InfiniGrit', ...base },
  { id: 'coral', brand: 'Six Zero', model: 'Coral Pro 16mm', ...base },
  { id: 'coral-lw', brand: 'Six Zero', model: 'Coral Pro 16mm Lightweight', ...base },
  { id: 'apollon', brand: 'SlamOpus', model: 'SlamOpus Apollon 1', ...base },
]
const H = 'Brand,Paddle Model,Original Price,Price (PHP),Specifications,Origin URL,Product URL,Image URL'
const csv = `${H}
Luzz,Luzz Cannon Paddle,$87.20,1,Power | 16mm,https://x.com/,https://x.com/cannon,https://x.com/img.png
Selkirk,LUXX Control Air with InfiniGrit,"RM 1,120.00",1,"20mm | 5.52"" handle",https://x.com/,,
Six Zero,Coral Pro 16mm,AUD 240,1,,https://x.com/,,
Nope,Ghost,USD 1,1,x,,,
`
const rates = async (currencies: string[]) => Object.fromEntries(currencies.map(c => [c, ({ USD: 58, MYR: 13, AUD: 38, PHP: 1 } as Record<string, number>)[c]]))
const dirs: string[] = []
const file = () => { const dir = mkdtempSync(join(tmpdir(), 'paddle-csv-')); dirs.push(dir); const path = join(dir, 'paddle.json'); writePaddles(path, structuredClone(paddles)); return path }
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })

test('parses quoted CSV fields with escaped quotes', () => {
  expect(parseCsv('a,"b ""c"", d"\r\n1,2\n')).toEqual([['a', 'b "c", d'], ['1', '2']])
})

test('matches brand aliases, filler words, and unique partial models', () => {
  expect(matchPaddle(paddles, 'SLK by Selkirk', 'LUXX Control Air with InfiniGrit').paddle?.id).toBe('luxx')
  expect(matchPaddle(paddles, 'Slamopus', 'Slamopus APOLLON 1 16mm Pickleball Paddle').paddle?.id).toBe('apollon')
  expect(matchPaddle(paddles, 'Six Zero', 'Coral Pro 16mm').paddle?.id).toBe('coral')
  expect(matchPaddle(paddles, 'Six Zero', 'Coral').reason).toBe('several paddles match')
  expect(matchPaddle(paddles, 'Nope', 'x').reason).toBe('brand not found')
})

test('preview reports changes without writing; apply converts to PHP and updates specs', async () => {
  const path = file()
  const preview = await importPaddleCsv(path, csv, { apply: false }, rates)
  expect(preview.changes.map(c => [c.kind, c.id])).toEqual([['update', 'cannon'], ['update', 'luxx'], ['update', 'coral'], ['add', 'ghost']])
  expect(preview.changes[0].before?.pricePhp).toBe(1)
  expect(preview.skipped).toEqual([])
  expect(readPaddles(path)).toEqual(paddles)

  await importPaddleCsv(path, csv, { apply: true }, rates)
  const [cannon, luxx, coral] = readPaddles(path)
  expect(cannon).toMatchObject({ originalPrice: 87.2, currency: 'USD', exchangeRateToPhp: 58, pricePhp: 5057.6, specs: 'Power | 16mm', sourceUrl: '' })
  expect(cannon.image?.file).toBe('aabbccddee.webp')
  expect(luxx).toMatchObject({ originalPrice: 1120, currency: 'MYR', pricePhp: 14560, specs: '20mm | 5.52" handle' })
  expect(coral).toMatchObject({ originalPrice: 240, pricePhp: 9120, specs: 'old' })
  expect(readPaddles(path).at(-1)).toEqual({ id: 'ghost', brand: 'Nope', model: 'Ghost', originalPrice: 1, currency: 'USD', exchangeRateToPhp: 58, pricePhp: 58, specs: 'x', productReference: '', sourceUrl: '' })
})

test('new rows use the catalog brand name; excluded lines, ambiguous and duplicate rows are not written', async () => {
  const path = file()
  const rows = `${H}
SLK by Selkirk,SLK Brand New,MYR 100,,new,https://asia.selkirk.com/,asia.selkirk.com/x,
Six Zero,Coral,AUD 1,,,,,
Luzz,Luzz Cannon Paddle,$2,,,,,
Luzz,Luzz Cannon Paddle,$3,,,,,
Luzz,Luzz Pro ZZ,$4,,,,,
`
  const report = await importPaddleCsv(path, rows, { apply: true, exclude: [6] }, rates)
  expect(report.skipped).toEqual([
    { line: 3, brand: 'Six Zero', model: 'Coral', reason: 'several paddles match', candidates: [expect.objectContaining({ id: 'coral' }), expect.objectContaining({ id: 'coral-lw' })] },
    { line: 5, brand: 'Luzz', model: 'Luzz Cannon Paddle', reason: 'same paddle as line 4' },
  ])
  const saved = readPaddles(path)
  expect(saved).toHaveLength(6)
  expect(saved.at(-1)).toMatchObject({ id: 'slk-brand-new', brand: 'Selkirk', pricePhp: 1300, sourceUrl: 'https://asia.selkirk.com/x' })
  expect(saved.find(p => p.id === 'cannon')?.originalPrice).toBe(2)
  expect(saved.some(p => p.model === 'Luzz Pro ZZ')).toBe(false)
})

test('accepts an Original Currency column and optional URL columns', async () => {
  const path = file()
  const rows = `Brand,Paddle Model,Original Currency,Original Price,Price (PHP),Specifications,Origin URL,Image URL
Luzz,Luzz Cannon Paddle,VND,5700000.0,14097.35,"Face: T700; Weight: 230 ± 5g",https://x.vn/,https://x.vn/a.png
Luzz,Luzz Brand New,MYR,$100,,,https://x.my/p,
Luzz,Luzz Bad,XX,1,,,,
`
  const vnd = async (currencies: string[]) => Object.fromEntries(currencies.map(c => [c, ({ VND: 0.0025, MYR: 13 } as Record<string, number>)[c]]))
  const report = await importPaddleCsv(path, rows, { apply: true }, vnd)
  expect(report.skipped).toEqual([expect.objectContaining({ line: 4, reason: 'invalid Original Currency "XX"' })])
  const saved = readPaddles(path)
  expect(saved.find(p => p.id === 'cannon')).toMatchObject({ originalPrice: 5700000, currency: 'VND', pricePhp: 14250, specs: 'Face: T700; Weight: 230 ± 5g' })
  expect(saved.at(-1)).toMatchObject({ model: 'Luzz Brand New', currency: 'MYR', originalPrice: 100, sourceUrl: 'https://x.my/p' })
})

test('rejects the old header and lists the expected one', async () => {
  const path = file()
  await expect(importPaddleCsv(path, 'Brand,Model,Original Currency,Original Price,Sale Price Original,Specs\nLuzz,x,USD,1,,', { apply: false }, rates))
    .rejects.toThrow(`CSV is missing column(s): Paddle Model. Expected header: ${H} (Original Currency optional)`)
  expect(JSON.parse(readFileSync(path, 'utf8'))).toHaveLength(5)
})

test('new rows list similar existing paddles; picking one turns the row into an update', async () => {
  const path = file()
  const rows = `${H}
SlamOpus,SlamOpus Apollon Two Pro,$6,,new specs,,,
Luzz,Luzz Totally Different,$7,,,,,
`
  const preview = await importPaddleCsv(path, rows, { apply: false }, rates)
  expect(preview.changes.map(c => [c.kind, c.candidates?.map(x => x.id)])).toEqual([['add', ['apollon']], ['add', undefined]])
  const report = await importPaddleCsv(path, rows, { apply: true, matches: { 2: 'apollon' } }, rates)
  expect(report.changes[0]).toMatchObject({ kind: 'update', id: 'apollon', picked: true, csvModel: 'SlamOpus Apollon Two Pro' })
  const saved = readPaddles(path)
  expect(saved.find(p => p.id === 'apollon')).toMatchObject({ model: 'SlamOpus Apollon 1', originalPrice: 6, specs: 'new specs' })
  expect(saved).toHaveLength(6)
  await expect(importPaddleCsv(path, rows, { apply: false, matches: { 2: 'gone' } }, rates)).rejects.toThrow(/no longer exists/)
})

test('a single candidate scoring over 80% is matched automatically; matches "" forces a new paddle', async () => {
  const path = file()
  const rows = `${H}
Luzz,Luzz Storm Cannon,$5,,,,,
`
  writePaddles(path, [...structuredClone(paddles), { id: 'blaze', brand: 'Luzz', model: 'Luzz Blaze Edge Pro Max', ...base }])
  const rows2 = `${H}
Luzz,Blaze Edge Pro Max 2,$5,,,,,
`
  const low = await importPaddleCsv(path, rows, { apply: false }, rates)
  expect(low.changes[0]).toMatchObject({ kind: 'add' })
  const high = await importPaddleCsv(path, rows2, { apply: false }, rates)
  expect(high.changes[0]).toMatchObject({ kind: 'update', id: 'blaze', auto: 0.89 })
  const undone = await importPaddleCsv(path, rows2, { apply: false, matches: { 2: '' } }, rates)
  expect(undone.changes[0]).toMatchObject({ kind: 'add', candidates: [expect.objectContaining({ id: 'blaze' })] })
})

test('similarPaddles ignores brand words and does not match on sizes alone', () => {
  expect(similarPaddles(paddles, 'Six Zero', 'Coral Pro Max 16mm').map(c => c.id)).toEqual(['coral', 'coral-lw'])
  expect(similarPaddles(paddles, 'Six Zero', 'Six Zero 16mm')).toEqual([])
  expect(similarPaddles(paddles, 'Unknown', 'Cannon X')[0]?.id).toBe('cannon')
})

test('parseMoney reads symbols, codes and plain numbers', () => {
  expect(parseMoney('$179.00')).toEqual({ amount: 179, currency: 'USD' })
  expect(parseMoney('US$ 1,299')).toEqual({ amount: 1299, currency: 'USD' })
  expect(parseMoney('RM1,220')).toEqual({ amount: 1220, currency: 'MYR' })
  expect(parseMoney('A$309')).toEqual({ amount: 309, currency: 'AUD' })
  expect(parseMoney('309 AUD')).toEqual({ amount: 309, currency: 'AUD' })
  expect(parseMoney('₱11,418.95')).toEqual({ amount: 11418.95, currency: 'PHP' })
  expect(parseMoney('$189.99 USD')).toEqual({ amount: 189.99, currency: 'USD' })
  expect(parseMoney('$199.99 USD (Reg: $279.99)')).toEqual({ amount: 199.99, currency: 'USD' })
  expect(parseMoney('RM 859.00 MYR')).toEqual({ amount: 859, currency: 'MYR' })
  expect(parseMoney('$189.99 SGD')).toEqual({ amount: 189.99, currency: 'SGD' })
  expect(parseMoney('179')).toEqual({ amount: 179, currency: null })
  expect(parseMoney('call us')).toBeNull()
})

test('accepts Brand,Paddle Model,Original Price,Price (PHP),Specifications,Origin URL,Product URL,Image URL', async () => {
  const path = file()
  const rows = `${H}
Luzz,Luzz Cannon Paddle,$109.00,"6,953.44",Power | 16mm,https://luzz.com/,https://luzz.com/cannon,https://luzz.com/img.png
Six Zero,Coral Pro 16mm,,"13,066.13",16mm,,,
SlamOpus,SlamOpus Apollon 1,59,"3,763.79",,https://slamopus.com/,,
Luzz,Luzz Mystery,59,,,,,
`
  const report = await importPaddleCsv(path, rows, { apply: true }, rates)
  expect(report.skipped).toEqual([expect.objectContaining({ line: 5, reason: expect.stringContaining('currency unknown') })])
  const saved = readPaddles(path)
  expect(saved.find(p => p.id === 'cannon')).toMatchObject({ originalPrice: 109, currency: 'USD', pricePhp: 6322, specs: 'Power | 16mm' })
  expect(saved.find(p => p.id === 'coral')).toMatchObject({ originalPrice: 13066.13, currency: 'PHP', exchangeRateToPhp: 1, pricePhp: 13066.13 })
  expect(saved.find(p => p.id === 'apollon')).toMatchObject({ currency: 'PHP', pricePhp: 3763.79 })
})


test('updates moving the PHP price by less than ₱100 are skipped and not written', async () => {
  const path = file()
  // cannon: 1 → 100 (+99, skipped); coral: 1 → 101 (+100, updated)
  const small = `${H}\nLuzz,Luzz Cannon Paddle,PHP 100,1,new specs,,,\nSix Zero,Coral Pro 16mm,PHP 101,1,,,,\n`
  const report = await importPaddleCsv(path, small, { apply: true }, rates)
  expect(report.changes.map(c => c.id)).toEqual(['coral'])
  expect(report.skipped).toEqual([expect.objectContaining({ line: 2, reason: 'price change under ₱100 (+99 PHP)' })])
  const saved = readPaddles(path)
  expect(saved.find(p => p.id === 'cannon')).toMatchObject({ pricePhp: 1, specs: 'old' })
  expect(saved.find(p => p.id === 'coral')).toMatchObject({ pricePhp: 101 })
})
