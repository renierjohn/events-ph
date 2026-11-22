import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { convertRawPaddleCatalog } from '../scripts/lib/paddleCatalog.ts'
import { addPaddle, applyBrandImage, editPaddle, readPaddles, setBrandImage, setPaddleImage, writePaddles } from '../scripts/lib/paddles.ts'
import { paddleImageSrc } from '../src/data/paddles.ts'
import { paddleBrandImageDir } from '../src/types/paddle.ts'

const raw = {
  total_paddles: 3, total_brands: 2,
  brand_images: {
    'Six Zero': { featured_model: 'Coral', image_url: 'https://cdn.example.com/coral.png', source_page: 'https://example.com/coral' },
    Solo: { featured_model: 'X', image_url: null, source_page: 'solo.com' },
  },
  paddles: [
    { id: 1, brand: 'Six Zero', paddle_model: 'Coral Pro 16mm', original_price: 250, currency: 'usd', exchange_rate_to_php: 58, price_php: 14500, specs: 'Carbon', product_image_reference: 'Catalog', origin_source: 'sixzeropickleball.com', brand_representative_image: {} },
    { id: 2, brand: 'Six Zero', paddle_model: 'Coral Pro 16mm', original_price: 250, currency: 'USD', exchange_rate_to_php: 58, price_php: 14500, specs: '', product_image_reference: '', origin_source: 'https://sixzeropickleball.com' },
    { id: 3, brand: 'Solo', paddle_model: 'Solo X', original_price: 1, currency: 'PHP', exchange_rate_to_php: 1, price_php: 1, specs: '', product_image_reference: '', origin_source: '' },
  ],
}
const dirs: string[] = []
const file = () => { const dir = mkdtempSync(join(tmpdir(), 'events-brand-')); dirs.push(dir); return join(dir, 'paddle.json') }
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })
const image = (brand: string, file = 'aabbccddee.webp') => ({ file, src: `/paddles/${paddleBrandImageDir(brand)}/${file}`, sourceUrl: 'https://cdn.example.com/coral.png' })

test('converts a raw catalog into paddles with unique slug IDs and brand image sources', () => {
  const { paddles, brandImages } = convertRawPaddleCatalog(raw)
  expect(paddles.map(p => p.id)).toEqual(['coral-pro-16mm', 'coral-pro-16mm-2', 'solo-x'])
  expect(paddles[0]).toMatchObject({ brand: 'Six Zero', model: 'Coral Pro 16mm', originalPrice: 250, currency: 'USD', exchangeRateToPhp: 58, pricePhp: 14500, productReference: 'Catalog', sourceUrl: 'https://sixzeropickleball.com' })
  expect(paddles[2].sourceUrl).toBe('')
  expect(brandImages).toEqual([
    { brand: 'Six Zero', featuredModel: 'Coral', imageUrl: 'https://cdn.example.com/coral.png', pageUrl: 'https://example.com/coral' },
    { brand: 'Solo', featuredModel: 'X', imageUrl: null, pageUrl: 'https://solo.com' },
  ])
})

test('readPaddles explains how to convert a raw catalog', () => {
  const path = file()
  writeFileSync(path, JSON.stringify(raw))
  expect(() => readPaddles(path)).toThrow(/raw catalog.*paddles:import/)
})

test('brand image is shared by the brand, keeps own images unless replaced, and is removable', () => {
  const path = file()
  writePaddles(path, convertRawPaddleCatalog(raw).paddles)
  setPaddleImage(path, 'coral-pro-16mm-2', { file: '1122334455.webp', src: '/paddles/coral-pro-16mm-2/1122334455.webp', sourceUrl: '' })
  let paddles = setBrandImage(path, 'six zero', image('Six Zero'))
  expect(paddles[0].image?.src).toBe('/paddles/brand-six-zero/aabbccddee.webp')
  expect(paddles[1].image?.src).toBe('/paddles/coral-pro-16mm-2/1122334455.webp')
  expect(paddles[2].image).toBeUndefined()
  expect(paddleImageSrc(paddles[0])).toBe('/paddles/brand-six-zero/aabbccddee.webp')
  paddles = setBrandImage(path, 'Six Zero', image('Six Zero'), true)
  expect(paddles[1].image?.src).toBe('/paddles/brand-six-zero/aabbccddee.webp')
  const added = addPaddle(path, { brand: 'Six Zero', model: 'New', originalPrice: 1, currency: 'USD', exchangeRateToPhp: 1, pricePhp: 1, specs: '', productReference: '', sourceUrl: '' })
  expect(applyBrandImage(path, 'Six Zero').find(p => p.id === added.id)?.image?.src).toBe('/paddles/brand-six-zero/aabbccddee.webp')
  expect(() => setBrandImage(path, 'Solo', image('Six Zero'))).toThrow('Invalid paddle image path')
  paddles = setBrandImage(path, 'Six Zero', null)
  expect(paddles.every(p => !p.image)).toBe(true)
  expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual(paddles)
})

test('changing brand drops the old brand image so the catalog stays valid', () => {
  const path = file()
  writePaddles(path, convertRawPaddleCatalog(raw).paddles)
  setBrandImage(path, 'Six Zero', image('Six Zero'))
  const [paddle] = readPaddles(path)
  const { id, image: _image, ...input } = paddle
  expect(editPaddle(path, id, { ...input, brand: 'Other' }).image).toBeUndefined()
  expect(editPaddle(path, 'coral-pro-16mm-2', { ...input, model: 'Renamed' }).image?.src).toBe('/paddles/brand-six-zero/aabbccddee.webp')
  expect(readPaddles(path)).toHaveLength(3)
})
