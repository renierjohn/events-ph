import type { Court } from '../types/court.ts'

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

export function hoursSummary(hours: Court['hours']): string | null {
  if (!hours) return null
  const rows = DAYS.filter((d) => hours[d]).map((d) => `${d}: ${hours[d]}`)
  return rows.length ? rows.join('; ') : null
}

/** FAQ shown on the page and in the prebuilt HTML. Questions without data are skipped. */
export function courtFaq(c: Court): Array<{ q: string; a: string }> {
  const out: Array<{ q: string; a: string }> = []
  if (c.address) out.push({ q: `Where is ${c.name}?`, a: `${c.name} is at ${c.address}.` })
  const hours = hoursSummary(c.hours)
  if (hours) out.push({ q: `What time is ${c.name} open?`, a: `Opening hours: ${hours}. Hours can change, so call ahead.` })
  if (c.phone) out.push({ q: `How do I contact ${c.name}?`, a: `Call ${c.phone}${c.website ? ` or visit ${c.website}` : ''}.` })
  else if (c.website) out.push({ q: `How do I contact ${c.name}?`, a: `Visit ${c.website}.` })
  if (c.rating != null)
    out.push({
      q: `Is ${c.name} a good place to play pickleball?`,
      a: `It is rated ${c.rating.toFixed(1)} out of 5 on Google Maps${c.reviews != null ? ` from ${c.reviews.toLocaleString('en-US')} reviews` : ''}.`,
    })
  return out
}

export function courtDescription(c: Court): string {
  const parts = [`${c.name} is a pickleball court in ${c.city}${c.province ? `, ${c.province}` : ''}.`]
  if (c.rating != null) parts.push(`Rated ${c.rating.toFixed(1)}/5 on Google Maps.`)
  parts.push(c.hours ? 'See opening hours, photos, and directions.' : 'See photos, contact details, and directions.')
  if (c.address) parts.push(`Address: ${c.address}.`)
  return fitDescription(parts)
}

/** Joins sentences while they fit in `max` chars (meta descriptions get cut at ~160). */
export function fitDescription(parts: string[], max = 160): string {
  let out = ''
  for (const p of parts) {
    const next = out ? `${out} ${p}` : p
    if (next.length > max) break
    out = next
  }
  if (out) return out
  const cut = parts[0].slice(0, max - 1)
  return cut.slice(0, cut.lastIndexOf(' ') > 40 ? cut.lastIndexOf(' ') : cut.length).trimEnd() + '…'
}
