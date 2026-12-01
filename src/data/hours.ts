/** Google Maps opening hours ("7 AM to 11 PM", "5 to 9:30 PM, …", "Open 24 hours", "Closed") as minute ranges. */

export type Hours = Record<string, string> | null | undefined
/** day: 0 = Sunday. minute: minutes since midnight. */
export type Clock = { day: number; minute: number }

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const DAY_MINUTES = 24 * 60
const LATE = 22 * 60
const TIME = /^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?$/i

const toMinutes = (hour: number, minute: number, meridiem: string) => ((hour % 12) + (meridiem.toUpperCase() === 'PM' ? 12 : 0)) * 60 + minute

/** Ranges as [open, close] minutes; close may pass 1440 when the venue closes after midnight. */
export function parseRanges(text: string): [number, number][] {
  const s = text.replace(/[  ]/g, ' ').replace(/\s*[–—-]\s*/g, ' to ').trim()
  if (/24 hours/i.test(s)) return [[0, DAY_MINUTES]]
  const ranges: [number, number][] = []
  for (const part of s.split(',')) {
    const [a, b] = part.split(/\s+to\s+/i).map(x => x.trim().match(TIME))
    if (!a || !b || !b[3]) continue
    const close = toMinutes(Number(b[1]), Number(b[2] ?? 0), b[3])
    let open = toMinutes(Number(a[1]), Number(a[2] ?? 0), a[3] ?? b[3])
    // "11 to 2 PM": an inherited meridiem that puts the start after the end means the start is the other half of the day.
    if (!a[3] && open > close && close !== 0) open = toMinutes(Number(a[1]), Number(a[2] ?? 0), b[3].toUpperCase() === 'PM' ? 'AM' : 'PM')
    ranges.push([open, close <= open ? close + DAY_MINUTES : close])
  }
  return ranges
}

const dayRanges = (hours: Hours, day: number) => parseRanges(hours?.[DAYS[(day + 7) % 7]] ?? '')

export function isOpenAt(hours: Hours, { day, minute }: Clock): boolean {
  if (!hours) return false
  if (dayRanges(hours, day).some(([o, c]) => minute >= o && minute < c)) return true
  return dayRanges(hours, day - 1).some(([, c]) => c > DAY_MINUTES && minute + DAY_MINUTES < c)
}

/** Closes at 10 PM or later on at least one day. */
export const closesLate = (hours: Hours) => !!hours && DAYS.some((_, d) => dayRanges(hours, d).some(([, c]) => c >= LATE))

export const open24 = (hours: Hours) => !!hours && DAYS.some((_, d) => dayRanges(hours, d).some(([o, c]) => o === 0 && c >= DAY_MINUTES))

/** Current weekday and minute in the Philippines, whatever the browser's time zone. */
export function manilaClock(date = new Date()): Clock {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', weekday: 'long', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(date)
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? ''
  return { day: DAYS.indexOf(get('weekday')), minute: Number(get('hour')) * 60 + Number(get('minute')) }
}
