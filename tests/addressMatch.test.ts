import { expect, test } from 'vitest'
import { addressMismatch, cityPattern } from '../src/debug/addressMatch.ts'

test('cityPattern drops noise words and matches whole words', () => {
  expect(cityPattern('Dumaguete city')?.source).toBe('\\bDumaguete\\b')
  expect(cityPattern('Cebu Philippines')?.test('Talamban, Cebu City, 6000 Cebu')).toBe(true)
  expect(cityPattern('City')).toBeNull()
})

test('addressMismatch', () => {
  expect(addressMismatch('Davao', 'Acacia, Talomo, Davao City, 8000 Davao del Sur')).toBe(false)
  expect(addressMismatch('Dumaguete', 'Purok 2, Sibulan, 6201 Negros Oriental')).toBe(true)
  expect(addressMismatch('Taguig', 'BGC, Taguig, Metro Manila')).toBe(false)
  expect(addressMismatch('Lapu-Lapu', 'Mactan, Lapu-Lapu City, Cebu')).toBe(false)
  expect(addressMismatch('Cebu', 'Cebuano Street, Mandaue')).toBe(true)
  expect(addressMismatch('Cebu', null)).toBe(false)
  expect(addressMismatch('', 'Somewhere')).toBe(false)
})
