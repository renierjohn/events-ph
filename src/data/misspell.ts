import { useEffect, useState } from 'react'
import type { CourtIndexItem } from '../types/court.ts'
import type { Misspelling } from '../types/misspell.ts'

export const fold = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
const words = (s: string) => fold(s).split(/[^a-z0-9]+/).filter(Boolean)

/** Optimal string alignment distance (Levenshtein + adjacent transpositions), capped for speed. */
export function editDistance(a: string, b: string, max = 3): number {
  if (Math.abs(a.length - b.length) > max) return max + 1
  let prev2: number[] = []
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    let best = i
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      let value = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) value = Math.min(value, prev2[j - 2] + 1)
      row.push(value)
      best = Math.min(best, value)
    }
    if (best > max) return max + 1
    prev2 = prev
    prev = row
  }
  return prev[b.length]
}

const allowed = (word: string) => (word.length <= 4 ? 1 : word.length <= 7 ? 2 : 3)

/**
 * Suggest a corrected court search, or null.
 * 1. Dictionary (public/misspell.json): whole-query match, then multi-word phrases, then single words.
 * 2. Fuzzy fallback: words that match nothing are replaced by the closest word in court names, cities and provinces.
 */
export function suggestCorrection(query: string, courts: CourtIndexItem[], dictionary: Misspelling[]): string | null {
  return suggestFrom(query, courts.map(c => `${c.name} ${c.city} ${c.province}`), dictionary)
}

/** Same as suggestCorrection, with the fuzzy fallback drawn from any searchable texts (e.g. paddle brand, model, specs). */
export function suggestFrom(query: string, texts: string[], dictionary: Misspelling[]): string | null {
  const original = query.trim().replace(/\s+/g, ' ')
  if (!original) return null
  const entries = [...dictionary].sort((a, b) => b.misspelling.length - a.misspelling.length)
  const whole = entries.find(e => fold(e.misspelling) === fold(original))
  let corrected = whole ? whole.correction : original
  if (!whole) {
    for (const entry of entries) {
      const pattern = fold(entry.misspelling).split(/\s+/).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+')
      // Fold for matching but keep the user's other words untouched.
      const re = new RegExp(`(^|[^\\p{L}\\p{N}])${pattern}(?=$|[^\\p{L}\\p{N}])`, 'giu')
      const folded = corrected.normalize('NFKD').replace(/[̀-ͯ]/g, '')
      if (re.test(folded.toLowerCase())) corrected = folded.replace(re, (_m, lead: string) => `${lead}${entry.correction}`)
    }
  }

  const haystacks = texts.map(fold)
  const vocabulary = [...new Set(texts.flatMap(words))].filter(w => w.length >= 3)
  const tokens = corrected.split(' ')
  const fixed = tokens.map(token => {
    const word = fold(token)
    if (word.length < 3 || haystacks.some(h => h.includes(word))) return token
    let best: { word: string; distance: number } | null = null
    for (const candidate of vocabulary) {
      const distance = editDistance(word, candidate, allowed(word))
      if (distance <= allowed(word) && (!best || distance < best.distance)) best = { word: candidate, distance }
    }
    if (!best) return token
    // Use the casing the data uses (e.g. "Dumaguete"), not the folded vocabulary word.
    const source = texts.join(' ').split(/[^\p{L}\p{N}]+/u).find(w => fold(w) === best!.word)
    return source ?? best.word
  })
  const result = fixed.join(' ')
  return fold(result) === fold(original) ? null : result
}

/** Public dictionary from R2. Missing or invalid data just disables dictionary suggestions. */
export function useMisspellings(): Misspelling[] {
  const [entries, setEntries] = useState<Misspelling[]>([])
  useEffect(() => {
    const controller = new AbortController()
    fetch('/misspell.json', { signal: controller.signal })
      .then(r => (r.ok ? r.json() : []))
      .then((data: unknown) => {
        if (Array.isArray(data)) setEntries(data.filter((e): e is Misspelling => !!e && typeof e.misspelling === 'string' && typeof e.correction === 'string'))
      })
      .catch(() => {})
    return () => controller.abort()
  }, [])
  return entries
}
