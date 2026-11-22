import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import type { Misspelling } from '../../src/types/misspell.ts'

export class MisspellError extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}
const fail = (message: string): never => { throw new MisspellError(400, message) }
const key = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().trim().replace(/\s+/g, ' ')

export function validateMisspelling(value: unknown): Misspelling {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fail('Entry must be an object')
  const input = value as Record<string, unknown>
  for (const k of Object.keys(input)) if (k !== 'misspelling' && k !== 'correction') fail(`Unknown field: ${k}`)
  const text = (k: 'misspelling' | 'correction', max: number) => {
    const v = input[k]
    if (typeof v !== 'string') return fail(`${k} must be text`)
    const s = v.trim().replace(/\s+/g, ' ')
    if (!s) return fail(`${k} is required`)
    if (s.length > max) return fail(`${k} is too long (maximum ${max} characters)`)
    return s
  }
  const entry = { misspelling: text('misspelling', 80), correction: text('correction', 120) }
  if (key(entry.misspelling) === key(entry.correction)) fail('Correction must differ from the misspelling')
  return entry
}

export function readMisspellings(path: string): Misspelling[] {
  if (!existsSync(path)) return []
  try {
    const value: unknown = JSON.parse(readFileSync(path, 'utf8'))
    if (!Array.isArray(value)) throw new Error('Expected an array')
    const seen = new Set<string>()
    return value.map(entry => {
      const valid = validateMisspelling(entry)
      if (seen.has(key(valid.misspelling))) throw new Error(`Duplicate misspelling: ${valid.misspelling}`)
      seen.add(key(valid.misspelling))
      return valid
    })
  } catch (error) { throw new MisspellError(500, `Invalid misspell.json: ${(error as Error).message}`) }
}

function write(path: string, entries: Misspelling[]) {
  const sorted = [...entries].sort((a, b) => key(a.misspelling).localeCompare(key(b.misspelling)))
  writeFileSync(path + '.tmp', JSON.stringify(sorted, null, 2) + '\n')
  renameSync(path + '.tmp', path)
  return sorted
}

/** Create, or replace the entry named `original` (its misspelling) when editing. */
export function saveMisspelling(path: string, value: unknown, original?: string): Misspelling {
  const entry = validateMisspelling(value)
  const entries = readMisspellings(path)
  if (original !== undefined && !entries.some(e => key(e.misspelling) === key(original))) throw new MisspellError(404, 'Entry not found')
  const others = entries.filter(e => key(e.misspelling) !== key(original ?? ''))
  if (others.some(e => key(e.misspelling) === key(entry.misspelling))) throw new MisspellError(409, `“${entry.misspelling}” already exists`)
  write(path, [...others, entry])
  return entry
}

export function removeMisspelling(path: string, misspelling: string): string {
  const entries = readMisspellings(path)
  if (!entries.some(e => key(e.misspelling) === key(misspelling))) throw new MisspellError(404, 'Entry not found')
  write(path, entries.filter(e => key(e.misspelling) !== key(misspelling)))
  return misspelling
}
