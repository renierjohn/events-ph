// Words scraped city values often carry that the street address usually doesn't ("Cebu Philippines", "Dumaguete city").
const NOISE = /\b(?:city|of|philippines|province)\b/gi
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Regex for the city's core name as a whole word, e.g. "Dumaguete city Negros Oriental" → /\bDumaguete\s+Negros\s+Oriental\b/i. */
export function cityPattern(city: string): RegExp | null {
  const core = city.replace(NOISE, ' ').trim().split(/[\s,]+/).filter(Boolean)
  return core.length ? new RegExp(`\\b${core.map(escape).join('[\\s,]+')}\\b`, 'i') : null
}

/** True when the address doesn't mention the city. Courts with no address or no city aren't flagged. */
export function addressMismatch(city: string, address: string | null): boolean {
  const re = cityPattern(city)
  if (!re || !address?.trim()) return false
  return !re.test(address)
}
