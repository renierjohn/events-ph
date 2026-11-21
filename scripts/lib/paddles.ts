import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import type { Paddle, PaddleImage, PaddleInput } from '../../src/types/paddle.ts'

export class PaddleError extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}

const fields = ['brand', 'model', 'originalPrice', 'currency', 'exchangeRateToPhp', 'pricePhp', 'specs', 'productReference', 'sourceUrl']
const fail = (message: string): never => { throw new PaddleError(400, message) }

export function validatePaddleInput(value: unknown): PaddleInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fail('Paddle must be an object')
  const input = value as Record<string, unknown>
  for (const key of Object.keys(input)) if (!fields.includes(key)) fail(`Unknown paddle field: ${key}`)
  const text = (key: string, max: number, required = false): string => {
    const v = input[key]
    if (typeof v !== 'string') return fail(`${key} must be text`)
    const s = v.trim()
    if (required && !s) return fail(`${key} is required`)
    if (s.length > max) return fail(`${key} is too long (maximum ${max} characters)`)
    return s
  }
  const number = (key: string, positive = false): number => {
    const n = input[key]
    if (typeof n !== 'number' || !Number.isFinite(n) || (positive ? n <= 0 : n < 0)) return fail(`${key} must be a ${positive ? 'positive' : 'non-negative'} finite number`)
    return n
  }
  const currency = text('currency', 3, true).toUpperCase()
  if (!/^[A-Z]{3}$/.test(currency)) fail('currency must be a three-letter code')
  const sourceUrl = text('sourceUrl', 2000)
  if (sourceUrl) {
    try {
      const url = new URL(sourceUrl)
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) fail('sourceUrl must be an HTTP or HTTPS URL')
    } catch { return fail('sourceUrl must be an HTTP or HTTPS URL') }
  }
  return {
    brand: text('brand', 100, true), model: text('model', 500, true),
    originalPrice: number('originalPrice'), currency, exchangeRateToPhp: number('exchangeRateToPhp', true),
    pricePhp: number('pricePhp'), specs: text('specs', 10000), productReference: text('productReference', 1000), sourceUrl,
  }
}

function validatePaddleImage(value: unknown, id: string): PaddleImage {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fail('Invalid paddle image')
  const image = value as Record<string, unknown>
  for (const key of Object.keys(image)) if (!['file', 'src', 'sourceUrl', 'pageUrl'].includes(key)) fail('Unknown paddle image field')
  if (typeof image.file !== 'string' || !/^[a-f0-9]{10}\.webp$/.test(image.file)) return fail('Invalid paddle image file')
  if (image.src !== `/paddles/${id}/${image.file}`) return fail('Invalid paddle image path')
  const link = (value: unknown, required: boolean): string | undefined => {
    if (value === undefined && !required) return undefined
    if (typeof value !== 'string' || value.length > 2000) return fail('Invalid paddle image source URL')
    if (!value) return ''
    try {
      const url = new URL(value)
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return fail('Invalid paddle image source URL')
    } catch { return fail('Invalid paddle image source URL') }
    return value
  }
  const sourceUrl = link(image.sourceUrl, true)!
  const pageUrl = link(image.pageUrl, false)
  return { file: image.file, src: image.src as string, sourceUrl, ...(pageUrl ? { pageUrl } : {}) }
}

export function readPaddles(path: string): Paddle[] {
  if (!existsSync(path)) return []
  try {
    const value: unknown = JSON.parse(readFileSync(path, 'utf8'))
    if (!Array.isArray(value)) throw new Error('Expected an array')
    const ids = new Set<string>()
    return value.map((entry: unknown) => {
      if (!entry || typeof entry !== 'object') throw new Error('Invalid entry')
      const { id, image, ...fields } = entry as Record<string, unknown>
      if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,199}$/.test(id) || ids.has(id)) throw new Error('Invalid or duplicate ID')
      ids.add(id)
      return { id, ...validatePaddleInput(fields), ...(image === undefined ? {} : { image: validatePaddleImage(image, id) }) }
    })
  } catch (error) {
    throw new PaddleError(500, `Invalid paddle catalog: ${(error as Error).message}`)
  }
}

function writePaddles(path: string, paddles: Paddle[]) {
  const temp = path + '.tmp'
  writeFileSync(temp, JSON.stringify(paddles, null, 2) + '\n')
  renameSync(temp, path)
}

function rejectDuplicate(paddles: Paddle[], input: PaddleInput, excluding?: string) {
  if (paddles.some(p => p.id !== excluding && p.brand.toLowerCase() === input.brand.toLowerCase() && p.model.toLowerCase() === input.model.toLowerCase())) {
    throw new PaddleError(409, 'A paddle with this brand and model already exists')
  }
}

export function addPaddle(path: string, value: unknown): Paddle {
  const input = validatePaddleInput(value)
  const paddles = readPaddles(path)
  rejectDuplicate(paddles, input)
  const paddle: Paddle = { id: randomUUID(), ...input }
  writePaddles(path, [...paddles, paddle])
  return paddle
}

export function editPaddle(path: string, id: string, value: unknown): Paddle {
  const input = validatePaddleInput(value)
  const paddles = readPaddles(path)
  const index = paddles.findIndex(p => p.id === id)
  if (index < 0) throw new PaddleError(404, 'Paddle not found')
  rejectDuplicate(paddles, input, id)
  const paddle: Paddle = { ...paddles[index], id, ...input }
  paddles[index] = paddle
  writePaddles(path, paddles)
  return paddle
}

export function removePaddle(path: string, id: string): string {
  const paddles = readPaddles(path)
  if (!paddles.some(p => p.id === id)) throw new PaddleError(404, 'Paddle not found')
  writePaddles(path, paddles.filter(p => p.id !== id))
  return id
}

export function setPaddleImage(path: string, id: string, image: PaddleImage | null): Paddle {
  const paddles = readPaddles(path)
  const index = paddles.findIndex(p => p.id === id)
  if (index < 0) throw new PaddleError(404, 'Paddle not found')
  if (image === null) { delete paddles[index].image }
  else { paddles[index].image = validatePaddleImage(image, id) }
  writePaddles(path, paddles)
  return paddles[index]
}
