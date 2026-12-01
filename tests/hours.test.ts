import { describe, expect, test } from 'vitest'
import { closesLate, isOpenAt, manilaClock, open24, parseRanges } from '../src/data/hours.ts'

const week = (v: string) => Object.fromEntries(['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map(d => [d, v]))
const h = (n: number) => n * 60

describe('parseRanges', () => {
  test('plain AM/PM range', () => expect(parseRanges('7 AM to 11 PM')).toEqual([[h(7), h(23)]]))
  test('start inherits the end meridiem', () => expect(parseRanges('5 to 9:30 PM')).toEqual([[h(17), h(21) + 30]]))
  test('12 to 11 AM starts at midnight', () => expect(parseRanges('12 to 11 AM')).toEqual([[0, h(11)]]))
  test('closing at 12 AM is end of day', () => expect(parseRanges('4 PM to 12 AM')).toEqual([[h(16), h(24)]]))
  test('several ranges', () => expect(parseRanges('6 to 11 AM, 6 to 11 PM')).toEqual([[h(6), h(11)], [h(18), h(23)]]))
  test('past midnight', () => expect(parseRanges('6 PM to 2 AM')).toEqual([[h(18), h(26)]]))
  test('24 hours and closed', () => {
    expect(parseRanges('Open 24 hours')).toEqual([[0, h(24)]])
    expect(parseRanges('Closed')).toEqual([])
  })
  test('narrow no-break spaces and dashes', () => expect(parseRanges('7 AM–11 PM')).toEqual([[h(7), h(23)]]))
  test('unparseable gives []', () => expect(parseRanges('Hours might differ')).toEqual([]))
})

describe('isOpenAt', () => {
  const hours = week('7 AM to 11 PM')
  test('inside and outside', () => {
    expect(isOpenAt(hours, { day: 1, minute: h(8) })).toBe(true)
    expect(isOpenAt(hours, { day: 1, minute: h(23) })).toBe(false)
    expect(isOpenAt(hours, { day: 1, minute: h(6) })).toBe(false)
  })
  test('yesterday past midnight still counts', () => {
    const late = { ...week('Closed'), Friday: '6 PM to 2 AM' }
    expect(isOpenAt(late, { day: 6, minute: h(1) })).toBe(true)
    expect(isOpenAt(late, { day: 6, minute: h(3) })).toBe(false)
  })
  test('Saturday past midnight rolls into Sunday', () => {
    expect(isOpenAt({ ...week('Closed'), Saturday: '6 PM to 2 AM' }, { day: 0, minute: h(1) })).toBe(true)
  })
  test('no hours is never open', () => expect(isOpenAt(null, { day: 1, minute: h(8) })).toBe(false))
})

describe('closesLate / open24', () => {
  test('late means 10 PM or later on any day', () => {
    expect(closesLate(week('7 AM to 10 PM'))).toBe(true)
    expect(closesLate(week('7 AM to 9 PM'))).toBe(false)
    expect(closesLate({ ...week('7 AM to 9 PM'), Friday: '7 AM to 12 AM' })).toBe(true)
    expect(closesLate(null)).toBe(false)
  })
  test('open24 needs some day open all day', () => {
    expect(open24(week('Open 24 hours'))).toBe(true)
    expect(open24(week('7 AM to 11 PM'))).toBe(false)
  })
})

test('manilaClock uses Asia/Manila (UTC+8)', () => {
  // 2026-12-01T16:30Z is Wednesday 00:30 in Manila.
  expect(manilaClock(new Date('2026-12-01T16:30:00Z'))).toEqual({ day: 3, minute: 30 })
})
