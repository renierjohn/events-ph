import { describe, expect, test } from 'vitest'
import { slugify, uniqueSlug } from '../scripts/lib/slug.ts'

describe('slugify', () => {
  test('strips accents and punctuation', () => {
    expect(slugify('Parañaque Pickleball & Sports Hub')).toBe('paranaque-pickleball-sports-hub')
  })
  test('collapses whitespace and dashes', () => {
    expect(slugify('  BGC  Pickleball—Hub!! ')).toBe('bgc-pickleball-hub')
  })
  test('never empty', () => {
    expect(slugify('🏓')).toBe('court')
  })
})

describe('uniqueSlug', () => {
  test('appends city on collision', () => {
    expect(uniqueSlug('Pickleball Court', 'Cebu City', 'P2', new Map([['pickleball-court', 'P1']]))).toBe(
      'pickleball-court-cebu-city',
    )
  })
  test('appends counter when city slug also taken', () => {
    const taken = new Map([
      ['pickleball-court', 'P1'],
      ['pickleball-court-cebu-city', 'P3'],
    ])
    expect(uniqueSlug('Pickleball Court', 'Cebu City', 'P2', taken)).toBe('pickleball-court-cebu-city-2')
  })
  test('keeps existing slug for same place', () => {
    expect(uniqueSlug('Pickleball Court', 'Cebu City', 'P1', new Map([['pickleball-court', 'P1']]))).toBe(
      'pickleball-court',
    )
  })
})
