import { describe, expect, test } from 'vitest'
import { isPickleball, parseCoords, parseHours, parsePlaceId, splitPlace } from '../scripts/lib/maps.ts'

const URL_A =
  'https://www.google.com/maps/place/BGC+Hub/@14.55,121.05,17z/data=!3m1!4b1!4m6!3m5!1s0x3397c8f:0xabc!8m2!3d14.5501!4d121.0502!16s%2Fg%2F11x!19sChIJabc123?entry=ttu'

describe('parseCoords', () => {
  test('reads !3d!4d', () => expect(parseCoords(URL_A)).toEqual({ lat: 14.5501, lng: 121.0502 }))
  test('falls back to @lat,lng', () =>
    expect(parseCoords('https://www.google.com/maps/place/X/@10.5,122.9,15z')).toEqual({ lat: 10.5, lng: 122.9 }))
  test('null when absent', () => expect(parseCoords('https://www.google.com/maps/search/x')).toBeNull())
})

describe('parsePlaceId', () => {
  test('prefers ChIJ', () => expect(parsePlaceId(URL_A)).toBe('ChIJabc123'))
  test('falls back to hex id', () =>
    expect(parsePlaceId('https://www.google.com/maps/place/X/data=!4m2!3m1!1s0x33:0xab')).toBe('0x33:0xab'))
})

describe('isPickleball', () => {
  test('category match', () => expect(isPickleball('BGC Hub', 'Pickleball court')).toBe(true))
  test('rejects stores', () => expect(isPickleball("Toby's Sports", 'Sporting goods store')).toBe(false))
  test('name match with null category', () => expect(isPickleball('Pickleball Zone', null)).toBe(true))
  test('dink in name', () => expect(isPickleball('The Dink House', 'Sports club')).toBe(true))
  test('dinks/dinkers in name', () => expect(isPickleball('Dinkers Club Cebu', null)).toBe(true))
  test('pickle in name', () => expect(isPickleball('Pickle Club Davao', 'Sports club')).toBe(true))
  test('picklers in name', () => expect(isPickleball('Cebu Picklers', null)).toBe(true))
  test('pickle food place', () => expect(isPickleball('The Pickle Jar', 'Restaurant')).toBe(false))
  test('pickleball always wins', () => expect(isPickleball('Pickleball Cafe & Courts', 'Cafe')).toBe(true))
  test('dink inside another word', () => expect(isPickleball('Kadinkan Store', null)).toBe(false))
})

describe('parseHours', () => {
  test('normalizes day names', () => expect(parseHours([['monday', '6 AM–10 PM']])).toEqual({ Monday: '6 AM–10 PM' }))
  test('null when empty', () => expect(parseHours([])).toBeNull())
})

describe('splitPlace', () => {
  test('drops trailing Philippines', () =>
    expect(splitPlace('Cebu City, Cebu, Philippines')).toEqual({ city: 'Cebu City', province: 'Cebu' }))
  test('city and province', () =>
    expect(splitPlace('Taguig, Metro Manila')).toEqual({ city: 'Taguig', province: 'Metro Manila' }))
  test('single part', () => expect(splitPlace('Bacolod')).toEqual({ city: 'Bacolod', province: '' }))
})

import { bigPhoto, isThinScrape } from '../scripts/lib/maps.ts'

describe('photos and thin pages', () => {
  test('bigPhoto upsizes googleusercontent URLs', () => {
    expect(bigPhoto('https://lh3.googleusercontent.com/p/AF1Qip=w408-h272-k-no')).toBe(
      'https://lh3.googleusercontent.com/p/AF1Qip=w1600-h1066-k-no',
    )
  })
  test('isThinScrape: no reviews, ≤1 hours row and ≤1 photo', () => {
    expect(isThinScrape({ reviews: null, hours: { Saturday: 'x' }, photos: 1 })).toBe(true)
    expect(isThinScrape({ reviews: 115, hours: { Saturday: 'x' }, photos: 1 })).toBe(false)
    expect(isThinScrape({ reviews: null, hours: null, photos: 6 })).toBe(false)
  })
})
